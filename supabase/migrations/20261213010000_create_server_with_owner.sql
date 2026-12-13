create or replace function public.create_server_with_owner(
  p_name text,
  p_description text default '',
  p_icon text default '🌐'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_name text;
  v_description text;
  v_server public.servers%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception using
      errcode = '42501',
      message = 'Zaloguj się, aby utworzyć serwer.';
  end if;

  v_name := pg_catalog.btrim(coalesce(p_name, ''));
  v_description := pg_catalog.btrim(coalesce(p_description, ''));

  if v_name = '' then
    raise exception using
      errcode = '22023',
      message = 'Nazwa serwera nie może być pusta.';
  end if;

  if pg_catalog.char_length(v_name) > 40 then
    raise exception using
      errcode = '22023',
      message = 'Nazwa serwera może mieć maksymalnie 40 znaków.';
  end if;

  if pg_catalog.char_length(v_description) > 120 then
    raise exception using
      errcode = '22023',
      message = 'Opis serwera może mieć maksymalnie 120 znaków.';
  end if;

  insert into public.servers (owner_id, name, description, icon)
  values (
    v_user_id,
    v_name,
    v_description,
    coalesce(nullif(p_icon, ''), '🌐')
  )
  returning * into v_server;

  insert into public.server_members (server_id, user_id)
  values (v_server.id, v_user_id);

  insert into public.server_channels (server_id, name)
  values (v_server.id, 'ogólny');

  return pg_catalog.to_jsonb(v_server);
end;
$function$;

revoke all on function public.create_server_with_owner(text, text, text)
  from public, anon, authenticated;
grant execute on function public.create_server_with_owner(text, text, text)
  to authenticated;
