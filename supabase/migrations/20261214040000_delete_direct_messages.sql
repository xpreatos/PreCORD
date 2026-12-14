create or replace function public.delete_direct_message(
  p_message_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_message public.direct_messages%rowtype;
  v_deleted_id uuid;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Zaloguj się, aby usunąć wiadomość.';
  end if;

  select *
    into v_message
  from public.direct_messages
  where id = p_message_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Nie znaleziono wiadomości prywatnej.';
  end if;

  if v_message.sender_id is distinct from v_user_id then
    raise exception using errcode = '42501', message = 'Możesz usuwać tylko własne wiadomości.';
  end if;

  delete from public.direct_messages
  where id = p_message_id
  returning id into v_deleted_id;

  if v_deleted_id is null then
    raise exception using errcode = 'P0002', message = 'Wiadomość prywatna nie została usunięta.';
  end if;

  return pg_catalog.jsonb_build_object('id', v_deleted_id);
end;
$function$;

revoke all on function public.delete_direct_message(uuid)
  from public, anon, authenticated;
grant execute on function public.delete_direct_message(uuid)
  to authenticated;
