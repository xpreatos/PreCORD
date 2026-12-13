create table if not exists public.server_invite_deliveries (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  invite_code text not null,
  server_name text not null,
  sender_name text not null,
  sender_username text,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'expired')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

create unique index if not exists server_invite_deliveries_pending_unique
  on public.server_invite_deliveries (recipient_id, invite_code)
  where status = 'pending';

create index if not exists server_invite_deliveries_recipient_pending_idx
  on public.server_invite_deliveries (recipient_id, created_at)
  where status = 'pending';

alter table public.server_invite_deliveries enable row level security;
grant select on table public.server_invite_deliveries to authenticated;

drop policy if exists "Recipients can view their server invites"
  on public.server_invite_deliveries;

create policy "Recipients can view their server invites"
on public.server_invite_deliveries
for select
to authenticated
using (recipient_id = (select auth.uid()));

create or replace function public.send_server_invite_to_friend(
  p_server_id uuid,
  p_recipient_id uuid,
  p_invite_code text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_invite public.server_invites%rowtype;
  v_server_name text;
  v_sender_name text;
  v_sender_username text;
  v_delivery_id uuid;
  v_user_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Sign in to send a server invite.';
  end if;

  if p_recipient_id is null or p_recipient_id = v_user_id then
    raise exception using errcode = '22023', message = 'Choose a different friend.';
  end if;

  select *
    into v_invite
  from public.server_invites
  where server_id = p_server_id
    and code = btrim(coalesce(p_invite_code, ''))
  limit 1;

  if not found then
    raise exception using errcode = 'P0002', message = 'This invite is invalid or has been revoked.';
  end if;

  if not (
    exists (
      select 1
      from public.servers s
      where s.id = p_server_id
        and s.owner_id = v_user_id
    )
    or exists (
      select 1
      from public.server_member_roles smr
      join public.server_roles sr
        on sr.id = smr.role_id
       and sr.server_id = smr.server_id
      where smr.server_id = p_server_id
        and smr.user_id = v_user_id
        and sr.permissions ->> 'manageInvites' = 'true'
    )
  ) then
    raise exception using errcode = '42501', message = 'You cannot send invites for this server.';
  end if;

  if not exists (
    select 1
    from public.friendships f
    where (f.user1_id = v_user_id and f.user2_id = p_recipient_id)
       or (f.user2_id = v_user_id and f.user1_id = p_recipient_id)
  ) then
    raise exception using errcode = '42501', message = 'You can only invite a friend.';
  end if;

  if exists (
    select 1
    from public.server_members sm
    where sm.server_id = p_server_id
      and sm.user_id = p_recipient_id
  ) then
    raise exception using errcode = '23505', message = 'This friend is already a member.';
  end if;

  select s.name
    into v_server_name
  from public.servers s
  where s.id = p_server_id;

  select coalesce(p.display_name, p.username), p.username
    into v_sender_name, v_sender_username
  from public.profiles p
  where p.id = v_user_id;

  insert into public.server_invite_deliveries (
    server_id,
    sender_id,
    recipient_id,
    invite_code,
    server_name,
    sender_name,
    sender_username
  )
  values (
    p_server_id,
    v_user_id,
    p_recipient_id,
    v_invite.code,
    coalesce(v_server_name, 'Serwer'),
    coalesce(v_sender_name, v_sender_username, 'Znajomy'),
    v_sender_username
  )
  on conflict (recipient_id, invite_code) where status = 'pending'
  do nothing
  returning id into v_delivery_id;

  if v_delivery_id is null then
    raise exception using errcode = '23505', message = 'This invite is already pending.';
  end if;

  return v_delivery_id;
end;
$function$;

create or replace function public.respond_to_server_invite(
  p_delivery_id uuid,
  p_accept boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_delivery public.server_invite_deliveries%rowtype;
  v_invite public.server_invites%rowtype;
  v_inserted_count integer := 0;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Sign in to respond to a server invite.';
  end if;

  select *
    into v_delivery
  from public.server_invite_deliveries
  where id = p_delivery_id
    and recipient_id = v_user_id
    and status = 'pending'
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'This server invite is no longer pending.';
  end if;

  if coalesce(p_accept, false) then
    select *
      into v_invite
    from public.server_invites
    where server_id = v_delivery.server_id
      and code = v_delivery.invite_code
    limit 1;

    if not found then
      update public.server_invite_deliveries
      set status = 'expired', responded_at = now()
      where id = v_delivery.id;

      return pg_catalog.jsonb_build_object('status', 'expired');
    end if;

    insert into public.server_members (server_id, user_id)
    values (v_delivery.server_id, v_user_id)
    on conflict (server_id, user_id) do nothing;

    get diagnostics v_inserted_count = row_count;

    if v_inserted_count > 0 then
      update public.server_invites
      set uses = coalesce(uses, 0) + 1
      where server_id = v_delivery.server_id
        and code = v_delivery.invite_code;
    end if;

    update public.server_invite_deliveries
    set status = 'accepted', responded_at = now()
    where id = v_delivery.id;

    return pg_catalog.jsonb_build_object(
      'status', 'accepted',
      'server_id', v_delivery.server_id,
      'already_member', v_inserted_count = 0
    );
  end if;

  update public.server_invite_deliveries
  set status = 'declined', responded_at = now()
  where id = v_delivery.id;

  return pg_catalog.jsonb_build_object('status', 'declined');
end;
$function$;

revoke all on function public.send_server_invite_to_friend(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.send_server_invite_to_friend(uuid, uuid, text)
  to authenticated;

revoke all on function public.respond_to_server_invite(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.respond_to_server_invite(uuid, boolean)
  to authenticated;

do $publication$
begin
  if exists (
    select 1
    from pg_catalog.pg_publication
    where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'server_invite_deliveries'
  ) then
    execute 'alter publication supabase_realtime add table public.server_invite_deliveries';
  end if;
end;
$publication$;
