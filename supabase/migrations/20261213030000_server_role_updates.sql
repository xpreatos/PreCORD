create or replace function public.can_manage_server_roles(p_server_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    exists (
      select 1
      from public.servers s
      where s.id = p_server_id
        and s.owner_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.server_member_roles smr
      join public.server_roles manager_role
        on manager_role.id = smr.role_id
       and manager_role.server_id = smr.server_id
      where smr.server_id = p_server_id
        and smr.user_id = (select auth.uid())
        and manager_role.permissions ->> 'manageRoles' = 'true'
    );
$function$;

revoke all on function public.can_manage_server_roles(uuid)
  from public, anon;
grant execute on function public.can_manage_server_roles(uuid)
  to authenticated;

drop policy if exists "Server managers can update server roles"
  on public.server_roles;

create policy "Server managers can update server roles"
on public.server_roles
for update
to authenticated
using (public.can_manage_server_roles(server_id))
with check (public.can_manage_server_roles(server_id));
