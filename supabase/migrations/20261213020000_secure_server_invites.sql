drop policy if exists "Authenticated users can view invites"
  on public.server_invites;

create policy "Members can view server invites"
on public.server_invites
for select
to authenticated
using (
  exists (
    select 1
    from public.server_members sm
    where sm.server_id = server_invites.server_id
      and sm.user_id = (select auth.uid())
  )
);

drop policy if exists "Users can create their invites"
  on public.server_invites;

create policy "Server managers can create invites"
on public.server_invites
for insert
to authenticated
with check (
  created_by = (select auth.uid())
  and (
    exists (
      select 1
      from public.servers s
      where s.id = server_invites.server_id
        and s.owner_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.server_member_roles smr
      join public.server_roles sr
        on sr.id = smr.role_id
       and sr.server_id = smr.server_id
      where smr.server_id = server_invites.server_id
        and smr.user_id = (select auth.uid())
        and sr.permissions ->> 'manageInvites' = 'true'
    )
  )
);

drop policy if exists "Server managers can revoke invites"
  on public.server_invites;

create policy "Server managers can revoke invites"
on public.server_invites
for delete
to authenticated
using (
  exists (
    select 1
    from public.servers s
    where s.id = server_invites.server_id
      and s.owner_id = (select auth.uid())
  )
  or exists (
    select 1
    from public.server_member_roles smr
    join public.server_roles sr
      on sr.id = smr.role_id
     and sr.server_id = smr.server_id
    where smr.server_id = server_invites.server_id
      and smr.user_id = (select auth.uid())
      and sr.permissions ->> 'manageInvites' = 'true'
  )
);

create or replace function public.redeem_server_invite(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_invite public.server_invites%rowtype;
  v_inserted_count integer;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception using
      errcode = '42501',
      message = 'Zaloguj się, aby dołączyć do serwera.';
  end if;

  select *
    into v_invite
  from public.server_invites
  where code = btrim(coalesce(p_code, ''))
  limit 1;

  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'Zaproszenie jest nieprawidłowe lub zostało unieważnione.';
  end if;

  insert into public.server_members (server_id, user_id)
  values (v_invite.server_id, v_user_id)
  on conflict (server_id, user_id) do nothing;

  get diagnostics v_inserted_count = row_count;

  if v_inserted_count > 0 then
    update public.server_invites
    set uses = coalesce(uses, 0) + 1
    where code = v_invite.code;
  end if;

  return pg_catalog.jsonb_build_object(
    'server_id', v_invite.server_id,
    'already_member', v_inserted_count = 0
  );
end;
$function$;

revoke all on function public.redeem_server_invite(text)
  from public, anon, authenticated;
grant execute on function public.redeem_server_invite(text)
  to authenticated;
