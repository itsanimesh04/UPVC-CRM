-- Phase 5C · Row-Level Security, least-privilege grants and anti-tampering triggers

create schema if not exists app;
revoke all on schema app from public, anon, authenticated;

-- Helper functions run as definer with explicit search_path to avoid recursive RLS lookups.
create or replace function app.is_org_member(target_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.org_memberships m
    where m.org_id = target_org
      and m.user_id = auth.uid()
  );
$$;

create or replace function app.has_org_role(target_org uuid, allowed public.org_role[])
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.org_memberships m
    where m.org_id = target_org
      and m.user_id = auth.uid()
      and m.role = any(allowed)
  );
$$;

revoke all on function app.is_org_member(uuid) from public, anon;
revoke all on function app.has_org_role(uuid, public.org_role[]) from public, anon;
grant execute on function app.is_org_member(uuid) to authenticated;
grant execute on function app.has_org_role(uuid, public.org_role[]) to authenticated;

-- Force RLS on every exposed table.
alter table public.organizations enable row level security;
alter table public.organizations force row level security;

alter table public.org_memberships enable row level security;
alter table public.org_memberships force row level security;

alter table public.org_invitations enable row level security;
alter table public.org_invitations force row level security;

alter table public.catalog_masters enable row level security;
alter table public.catalog_masters force row level security;

alter table public.customers enable row level security;
alter table public.customers force row level security;

alter table public.quotes enable row level security;
alter table public.quotes force row level security;

alter table public.quote_revisions enable row level security;
alter table public.quote_revisions force row level security;

alter table public.orders enable row level security;
alter table public.orders force row level security;

alter table public.audit_logs enable row level security;
alter table public.audit_logs force row level security;

-- Revoke broad default privileges and grant least privilege explicitly.
revoke all on all tables in schema public from anon, authenticated, public;
revoke all on all sequences in schema public from anon, authenticated, public;

grant select, update on public.organizations to authenticated;
grant select, update, delete on public.org_memberships to authenticated;
grant select, insert, delete on public.org_invitations to authenticated;
grant select, insert, update on public.catalog_masters to authenticated;
grant select, insert, update, delete on public.customers to authenticated;
grant select on public.quotes to authenticated;
grant select on public.quote_revisions to authenticated;
grant select on public.orders to authenticated;
grant select on public.audit_logs to authenticated;

-- Organizations: members read; owner/admin update name or business settings only.
create policy orgs_select_member on public.organizations
  for select to authenticated
  using (app.is_org_member(id));

create policy orgs_update_admin on public.organizations
  for update to authenticated
  using (app.has_org_role(id, array['owner','admin']::public.org_role[]))
  with check (app.has_org_role(id, array['owner','admin']::public.org_role[]));

-- Memberships: members view roster; admins manage non-owners; NO direct insert (prevents self-grant).
create policy memberships_select_member on public.org_memberships
  for select to authenticated
  using (app.is_org_member(org_id));

create policy memberships_update_admin on public.org_memberships
  for update to authenticated
  using (
    app.has_org_role(org_id, array['owner','admin']::public.org_role[])
    and role <> 'owner'
  )
  with check (
    app.has_org_role(org_id, array['owner','admin']::public.org_role[])
    and role <> 'owner'
  );

create policy memberships_delete_admin on public.org_memberships
  for delete to authenticated
  using (
    (app.has_org_role(org_id, array['owner','admin']::public.org_role[]) and role <> 'owner')
    or (user_id = auth.uid() and role <> 'owner')
  );

-- Invitations: owner/admin manage org invites; invitees can inspect invites addressed to their verified JWT email.
create policy invites_select on public.org_invitations
  for select to authenticated
  using (
    app.has_org_role(org_id, array['owner','admin']::public.org_role[])
    or lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

create policy invites_insert_admin on public.org_invitations
  for insert to authenticated
  with check (
    app.has_org_role(org_id, array['owner','admin']::public.org_role[])
    and invited_by = auth.uid()
    and role <> 'owner'
  );

create policy invites_delete_admin on public.org_invitations
  for delete to authenticated
  using (app.has_org_role(org_id, array['owner','admin']::public.org_role[]));

-- Catalog masters: all org members read; owner/admin write.
create policy catalog_select_member on public.catalog_masters
  for select to authenticated
  using (app.is_org_member(org_id));

create policy catalog_insert_admin on public.catalog_masters
  for insert to authenticated
  with check (app.has_org_role(org_id, array['owner','admin']::public.org_role[]));

create policy catalog_update_admin on public.catalog_masters
  for update to authenticated
  using (app.has_org_role(org_id, array['owner','admin']::public.org_role[]))
  with check (app.has_org_role(org_id, array['owner','admin']::public.org_role[]));

-- Customers: all org members read; sales roles (owner/admin/estimator) write; admin delete.
create policy customers_select_member on public.customers
  for select to authenticated
  using (app.is_org_member(org_id));

create policy customers_insert_sales on public.customers
  for insert to authenticated
  with check (app.has_org_role(org_id, array['owner','admin','estimator']::public.org_role[]));

create policy customers_update_sales on public.customers
  for update to authenticated
  using (app.has_org_role(org_id, array['owner','admin','estimator']::public.org_role[]))
  with check (app.has_org_role(org_id, array['owner','admin','estimator']::public.org_role[]));

create policy customers_delete_admin on public.customers
  for delete to authenticated
  using (app.has_org_role(org_id, array['owner','admin']::public.org_role[]));

-- Quotes, Revisions, Orders & Audit Logs: members read; mutations flow through trusted server functions/RPCs.
create policy quotes_select_member on public.quotes
  for select to authenticated
  using (app.is_org_member(org_id));

create policy revisions_select_member on public.quote_revisions
  for select to authenticated
  using (app.is_org_member(org_id));

create policy orders_select_member on public.orders
  for select to authenticated
  using (app.is_org_member(org_id));

create policy audit_select_admin on public.audit_logs
  for select to authenticated
  using (app.has_org_role(org_id, array['owner','admin']::public.org_role[]));

-- Defense-in-depth triggers: block direct tampering with authoritative totals, locked revisions, or immutable snapshots.
create or replace function app.require_trusted_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if current_setting('app.trusted_write', true) is distinct from 'on' then
    raise exception 'Direct client writes to authoritative records are prohibited.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function app.block_revision_mutation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if current_setting('app.trusted_write', true) is distinct from 'on' then
    raise exception 'Issued revisions are immutable.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.snapshot is distinct from old.snapshot or new.computed_totals is distinct from old.computed_totals or new.revision is distinct from old.revision) then
    raise exception 'Issued revision snapshot and totals cannot be modified.' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function app.require_trusted_write() from public, anon, authenticated;
revoke all on function app.block_revision_mutation() from public, anon, authenticated;

create trigger trg_quotes_trusted_write
  before insert or update on public.quotes
  for each row execute function app.require_trusted_write();

create trigger trg_revisions_immutable
  before insert or update on public.quote_revisions
  for each row execute function app.block_revision_mutation();

create trigger trg_orders_trusted_write
  before insert or update on public.orders
  for each row execute function app.require_trusted_write();
