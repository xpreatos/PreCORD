alter table public.server_messages
  add column if not exists edited_at timestamptz;

create or replace function public.edit_server_message(
  p_message_id uuid,
  p_content text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_message public.server_messages%rowtype;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Zaloguj się, aby edytować wiadomość.';
  end if;

  if nullif(pg_catalog.btrim(coalesce(p_content, '')), '') is null then
    raise exception using errcode = '22023', message = 'Treść wiadomości nie może być pusta.';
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
    raise exception using errcode = '42501', message = 'Nie masz uprawnień do edytowania tej wiadomości.';
  end if;

  update public.server_messages
  set content = pg_catalog.btrim(p_content),
      edited_at = pg_catalog.now()
  where id = p_message_id
  returning * into v_message;

  return pg_catalog.jsonb_build_object(
    'id', v_message.id,
    'content', v_message.content,
    'edited_at', v_message.edited_at
  );
end;
$function$;

revoke all on function public.edit_server_message(uuid, text)
  from public, anon, authenticated;
grant execute on function public.edit_server_message(uuid, text)
  to authenticated;
