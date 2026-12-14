drop policy if exists "Authorized users can delete server messages"
  on public.server_messages;

create policy "Authorized users can delete server messages"
on public.server_messages
for delete
to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1
    from public.servers s
    where s.id = server_messages.server_id
      and s.owner_id = (select auth.uid())
  )
  or exists (
    select 1
    from public.server_member_roles smr
    join public.server_roles sr
      on sr.id = smr.role_id
     and sr.server_id = smr.server_id
    where smr.server_id = server_messages.server_id
      and smr.user_id = (select auth.uid())
      and sr.permissions ->> 'manageMessages' = 'true'
  )
);

create or replace function public.delete_server_message(
  p_message_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_message public.server_messages%rowtype;
  v_deleted_id uuid;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Zaloguj się, aby usunąć wiadomość.';
  end if;

  select *
    into v_message
  from public.server_messages
  where id = p_message_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Nie znaleziono wiadomości.';
  end if;

  if v_message.user_id is distinct from v_user_id and not (
    exists (
      select 1
      from public.servers s
      where s.id = v_message.server_id
        and s.owner_id = v_user_id
    )
    or exists (
      select 1
      from public.server_member_roles smr
      join public.server_roles sr
        on sr.id = smr.role_id
       and sr.server_id = smr.server_id
      where smr.server_id = v_message.server_id
        and smr.user_id = v_user_id
        and sr.permissions ->> 'manageMessages' = 'true'
    )
  ) then
    raise exception using errcode = '42501', message = 'Nie masz uprawnień do usuwania tej wiadomości.';
  end if;

  delete from public.server_messages
  where id = p_message_id
  returning id into v_deleted_id;

  if v_deleted_id is null then
    raise exception using errcode = 'P0002', message = 'Wiadomość nie została usunięta.';
  end if;

  return pg_catalog.jsonb_build_object('id', v_deleted_id);
end;
$function$;

revoke all on function public.delete_server_message(uuid)
  from public, anon, authenticated;
grant execute on function public.delete_server_message(uuid)
  to authenticated;
