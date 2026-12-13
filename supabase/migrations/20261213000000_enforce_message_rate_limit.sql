create table if not exists public.message_rate_limit_events (
  user_id uuid not null references auth.users (id) on delete cascade,
  sent_at timestamptz not null default pg_catalog.clock_timestamp()
);

create index if not exists message_rate_limit_events_user_sent_at_idx
  on public.message_rate_limit_events (user_id, sent_at desc);

alter table public.message_rate_limit_events enable row level security;
revoke all on table public.message_rate_limit_events from public, anon, authenticated;

create or replace function public.enforce_message_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_now timestamptz;
  v_message_count integer;
  v_last_sent_at timestamptz;
begin
  v_user_id := coalesce(
    nullif(pg_catalog.to_jsonb(new) ->> 'sender_id', '')::uuid,
    nullif(pg_catalog.to_jsonb(new) ->> 'user_id', '')::uuid
  );

  if v_user_id is null then
    raise exception using
      errcode = 'P0001',
      message = 'MESSAGE_RATE_LIMIT: brak identyfikatora nadawcy.';
  end if;

  if auth.uid() is not null and auth.uid() is distinct from v_user_id then
    raise exception using
      errcode = '42501',
      message = 'Nie możesz wysłać wiadomości jako inny użytkownik.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 0)
  );

  v_now := pg_catalog.clock_timestamp();

  delete from public.message_rate_limit_events
  where user_id = v_user_id
    and sent_at < v_now - interval '10 seconds';

  select count(*)::integer, max(sent_at)
    into v_message_count, v_last_sent_at
  from public.message_rate_limit_events
  where user_id = v_user_id
    and sent_at >= v_now - interval '10 seconds';

  if v_last_sent_at > v_now - interval '750 milliseconds' then
    raise exception using
      errcode = 'P0001',
      message = 'MESSAGE_RATE_LIMIT: odczekaj chwilę przed kolejną wiadomością.';
  end if;

  if v_message_count >= 6 then
    raise exception using
      errcode = 'P0001',
      message = 'MESSAGE_RATE_LIMIT: limit to 6 wiadomości na 10 sekund.';
  end if;

  insert into public.message_rate_limit_events (user_id, sent_at)
  values (v_user_id, v_now);

  return new;
end;
$function$;

revoke all on function public.enforce_message_rate_limit() from public, anon, authenticated;

drop trigger if exists enforce_direct_message_rate_limit on public.direct_messages;
create trigger enforce_direct_message_rate_limit
before insert on public.direct_messages
for each row execute function public.enforce_message_rate_limit();

drop trigger if exists enforce_server_message_rate_limit on public.server_messages;
create trigger enforce_server_message_rate_limit
before insert on public.server_messages
for each row execute function public.enforce_message_rate_limit();
