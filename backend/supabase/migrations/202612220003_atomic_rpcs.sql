-- Phase 5C · Atomic transactional RPCs with optimistic locking and role enforcement

create or replace function public.create_organization_workspace(
  p_name text,
  p_settings jsonb,
  p_master jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := coalesce(auth.jwt() ->> 'email', '');
  v_display text := coalesce(auth.jwt() -> 'user_metadata' ->> 'display_name', split_part(v_email, '@', 1), 'Owner');
  v_org_id uuid;
  v_slug text;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_name is null or char_length(trim(p_name)) = 0 then
    raise exception 'Organization name is required.' using errcode = '22023';
  end if;

  v_slug := regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g');
  v_slug := trim(both '-' from left(v_slug, 48)) || '-' || substr(gen_random_uuid()::text, 1, 6);

  insert into public.organizations (name, slug, settings)
  values (trim(p_name), v_slug, coalesce(p_settings, '{}'::jsonb))
  returning id into v_org_id;

  insert into public.org_memberships (org_id, user_id, role, display_name, email)
  values (v_org_id, v_uid, 'owner', v_display, v_email);

  insert into public.catalog_masters (org_id, revision, definitions, lists, default_list, updated_by)
  values (
    v_org_id,
    coalesce((p_master -> 'definitions' ->> 'revision')::integer, 1),
    p_master -> 'definitions',
    p_master -> 'lists',
    coalesce(p_master ->> 'defaultList', 'retail'),
    v_uid
  );

  insert into public.audit_logs (org_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_org_id, v_uid, 'org_created', 'organization', v_org_id, jsonb_build_object('name', trim(p_name)));

  return v_org_id;
end;
$$;

create or replace function public.accept_org_invitation(p_invitation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_display text := coalesce(auth.jwt() -> 'user_metadata' ->> 'display_name', split_part(v_email, '@', 1), 'Member');
  v_inv public.org_invitations%rowtype;
begin
  if v_uid is null or v_email = '' then
    raise exception 'Verified email authentication required.' using errcode = '42501';
  end if;

  select * into v_inv
  from public.org_invitations
  where id = p_invitation_id
  for update;

  if not found or v_inv.accepted_at is not null or v_inv.expires_at < now() then
    raise exception 'Invitation is invalid or expired.' using errcode = '22023';
  end if;

  if lower(v_inv.email) <> v_email then
    raise exception 'Invitation does not match the signed-in email.' using errcode = '42501';
  end if;

  insert into public.org_memberships (org_id, user_id, role, display_name, email)
  values (v_inv.org_id, v_uid, v_inv.role, v_display, v_email)
  on conflict (org_id, user_id) do update set role = excluded.role;

  update public.org_invitations set accepted_at = now() where id = v_inv.id;

  insert into public.audit_logs (org_id, actor_id, action, entity_type, entity_id)
  values (v_inv.org_id, v_uid, 'invite_accepted', 'org_membership', v_inv.id);

  return v_inv.org_id;
end;
$$;

create or replace function public.save_quote_atomic(
  p_org_id uuid,
  p_actor_id uuid,
  p_quote_id uuid,
  p_expected_version integer,
  p_customer_id uuid,
  p_title text,
  p_quote_date date,
  p_status public.quote_status,
  p_book jsonb,
  p_paper jsonb,
  p_installation jsonb,
  p_extras jsonb,
  p_items jsonb,
  p_rates jsonb,
  p_adjustments jsonb,
  p_computed_totals jsonb,
  p_prefix text default 'QT'
)
returns public.quotes
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := coalesce(p_actor_id, auth.uid());
  v_existing public.quotes%rowtype;
  v_result public.quotes%rowtype;
  v_seq bigint;
  v_number text;
begin
  if v_uid is null or not exists (
    select 1 from public.org_memberships m
    where m.org_id = p_org_id and m.user_id = v_uid
      and m.role = any(array['owner','admin','estimator']::public.org_role[])
  ) then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  perform set_config('app.trusted_write', 'on', true);

  select * into v_existing
  from public.quotes
  where org_id = p_org_id and id = p_quote_id
  for update;

  if not found then
    update public.organizations
    set quote_seq = quote_seq + 1, updated_at = now()
    where id = p_org_id
    returning quote_seq into v_seq;

    v_number := coalesce(nullif(trim(p_prefix), ''), 'QT') || '-' || lpad(v_seq::text, 4, '0');

    insert into public.quotes (
      id, org_id, customer_id, number, title, quote_date, status, version,
      book, paper, installation, extras, items, rates, adjustments, computed_totals, updated_by
    ) values (
      p_quote_id, p_org_id, p_customer_id, v_number, trim(p_title), p_quote_date, p_status, 1,
      p_book, p_paper, p_installation, p_extras, p_items, p_rates, p_adjustments, p_computed_totals, v_uid
    )
    returning * into v_result;
  else
    if p_expected_version is null or v_existing.version <> p_expected_version then
      raise exception 'Stale quote version. Refresh before saving.' using errcode = '40001';
    end if;
    if v_existing.locked_revision_id is not null then
      raise exception 'Quote revision is locked. Start a new draft revision first.' using errcode = '42501';
    end if;

    update public.quotes
    set
      customer_id = p_customer_id,
      title = trim(p_title),
      quote_date = p_quote_date,
      status = p_status,
      version = version + 1,
      book = p_book,
      paper = p_paper,
      installation = p_installation,
      extras = p_extras,
      items = p_items,
      rates = p_rates,
      adjustments = p_adjustments,
      computed_totals = p_computed_totals,
      updated_by = v_uid,
      updated_at = now()
    where org_id = p_org_id and id = p_quote_id
    returning * into v_result;
  end if;

  return v_result;
end;
$$;

create or replace function public.issue_quote_revision_atomic(
  p_org_id uuid,
  p_actor_id uuid,
  p_quote_id uuid,
  p_expected_version integer,
  p_note text,
  p_provisional boolean,
  p_snapshot jsonb,
  p_computed_totals jsonb,
  p_actor_name text
)
returns public.quote_revisions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := coalesce(p_actor_id, auth.uid());
  v_quote public.quotes%rowtype;
  v_next_rev integer;
  v_rev public.quote_revisions%rowtype;
begin
  if v_uid is null or not exists (
    select 1 from public.org_memberships m
    where m.org_id = p_org_id and m.user_id = v_uid
      and m.role = any(array['owner','admin','estimator']::public.org_role[])
  ) then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  perform set_config('app.trusted_write', 'on', true);

  select * into v_quote
  from public.quotes
  where org_id = p_org_id and id = p_quote_id
  for update;

  if not found then
    raise exception 'Quote not found.' using errcode = '22023';
  end if;
  if p_expected_version is not null and v_quote.version <> p_expected_version then
    raise exception 'Stale quote version. Refresh before issuing revision.' using errcode = '40001';
  end if;

  select coalesce(max(revision), 0) + 1 into v_next_rev
  from public.quote_revisions
  where org_id = p_org_id and quote_id = p_quote_id;

  update public.quote_revisions
  set approval_state = 'superseded'
  where org_id = p_org_id and quote_id = p_quote_id and approval_state = 'pending';

  insert into public.quote_revisions (
    org_id, quote_id, revision, label, note, provisional, snapshot, computed_totals,
    approval_state, created_by, created_by_name
  ) values (
    p_org_id, p_quote_id, v_next_rev, 'R' || v_next_rev::text, coalesce(p_note, ''),
    coalesce(p_provisional, false), p_snapshot, p_computed_totals,
    'pending', v_uid, coalesce(p_actor_name, '')
  )
  returning * into v_rev;

  update public.quotes
  set
    status = 'quoted',
    locked_revision_id = v_rev.id,
    computed_totals = p_computed_totals,
    version = version + 1,
    updated_by = v_uid,
    updated_at = now()
  where org_id = p_org_id and id = p_quote_id;

  insert into public.audit_logs (org_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_org_id, v_uid, 'revision_issued', 'quote_revision', v_rev.id, jsonb_build_object('label', v_rev.label));

  return v_rev;
end;
$$;

create or replace function public.decide_quote_revision_atomic(
  p_org_id uuid,
  p_quote_id uuid,
  p_revision_id uuid,
  p_decision public.revision_approval_state,
  p_actor_name text,
  p_decision_note text,
  p_customer_ref text
)
returns public.quote_revisions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_rev public.quote_revisions%rowtype;
begin
  if not app.has_org_role(p_org_id, array['owner','admin']::public.org_role[]) then
    raise exception 'Only owner or admin can record approvals.' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Invalid approval decision.' using errcode = '22023';
  end if;

  perform set_config('app.trusted_write', 'on', true);

  select * into v_rev
  from public.quote_revisions
  where org_id = p_org_id and quote_id = p_quote_id and id = p_revision_id
  for update;

  if not found or v_rev.approval_state = 'superseded' then
    raise exception 'Revision cannot be decided.' using errcode = '22023';
  end if;

  update public.quote_revisions
  set
    approval_state = p_decision,
    decided_at = now(),
    decided_by = v_uid,
    decided_by_name = coalesce(p_actor_name, ''),
    decision_note = nullif(trim(coalesce(p_decision_note, '')), ''),
    customer_reference = nullif(trim(coalesce(p_customer_ref, '')), '')
  where org_id = p_org_id and id = p_revision_id
  returning * into v_rev;

  if p_decision = 'approved' then
    update public.quotes
    set status = 'won', version = version + 1, updated_by = v_uid, updated_at = now()
    where org_id = p_org_id and id = p_quote_id;
  end if;

  insert into public.audit_logs (org_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_org_id, v_uid, 'revision_' || p_decision::text, 'quote_revision', v_rev.id, jsonb_build_object('ref', p_customer_ref));

  return v_rev;
end;
$$;

create or replace function public.unlock_quote_draft_atomic(
  p_org_id uuid,
  p_quote_id uuid,
  p_expected_version integer
)
returns public.quotes
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_quote public.quotes%rowtype;
begin
  if not app.has_org_role(p_org_id, array['owner','admin','estimator']::public.org_role[]) then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  perform set_config('app.trusted_write', 'on', true);

  update public.quotes
  set
    status = 'draft',
    locked_revision_id = null,
    version = version + 1,
    updated_by = v_uid,
    updated_at = now()
  where org_id = p_org_id and id = p_quote_id and version = p_expected_version
  returning * into v_quote;

  if not found then
    raise exception 'Stale quote version or not found.' using errcode = '40001';
  end if;

  return v_quote;
end;
$$;

create or replace function public.create_order_atomic(
  p_org_id uuid,
  p_actor_id uuid,
  p_quote_id uuid,
  p_revision_id uuid,
  p_due_date date,
  p_po_number text,
  p_notes text,
  p_snapshot jsonb,
  p_computed_totals jsonb,
  p_production jsonb,
  p_installation jsonb,
  p_prefix text default 'ORD'
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := coalesce(p_actor_id, auth.uid());
  v_quote public.quotes%rowtype;
  v_rev_label text := 'Direct';
  v_seq bigint;
  v_order_num text;
  v_order public.orders%rowtype;
begin
  if v_uid is null or not exists (
    select 1 from public.org_memberships m
    where m.org_id = p_org_id and m.user_id = v_uid
      and m.role = any(array['owner','admin','estimator']::public.org_role[])
  ) then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  perform set_config('app.trusted_write', 'on', true);

  select * into v_quote from public.quotes where org_id = p_org_id and id = p_quote_id for update;
  if not found then
    raise exception 'Quote not found.' using errcode = '22023';
  end if;

  if p_revision_id is not null then
    select label into v_rev_label from public.quote_revisions
    where org_id = p_org_id and quote_id = p_quote_id and id = p_revision_id;
    if not found then
      raise exception 'Revision not found for quote.' using errcode = '22023';
    end if;
  end if;

  update public.organizations
  set order_seq = order_seq + 1, updated_at = now()
  where id = p_org_id
  returning order_seq into v_seq;

  v_order_num := coalesce(nullif(trim(p_prefix), ''), 'ORD') || '-' || lpad(v_seq::text, 4, '0');

  insert into public.orders (
    org_id, quote_id, revision_id, revision_label, order_number, customer_id, title,
    status, due_date, po_number, notes, snapshot, computed_totals, production, installation, created_by
  ) values (
    p_org_id, p_quote_id, p_revision_id, v_rev_label, v_order_num, v_quote.customer_id, v_quote.title,
    'confirmed', p_due_date, coalesce(p_po_number, ''), coalesce(p_notes, ''),
    p_snapshot, p_computed_totals, coalesce(p_production, '{}'::jsonb), p_installation, v_uid
  )
  returning * into v_order;

  if v_quote.status <> 'won' then
    update public.quotes set status = 'won', version = version + 1, updated_at = now()
    where org_id = p_org_id and id = p_quote_id;
  end if;

  insert into public.audit_logs (org_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_org_id, v_uid, 'order_created', 'order', v_order.id, jsonb_build_object('orderNumber', v_order.order_number));

  return v_order;
end;
$$;

create or replace function public.update_order_atomic(
  p_org_id uuid,
  p_order_id uuid,
  p_expected_version integer,
  p_status public.order_status,
  p_due_date date,
  p_po_number text,
  p_notes text,
  p_production jsonb,
  p_installation jsonb,
  p_payments jsonb
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.orders%rowtype;
  v_order public.orders%rowtype;
begin
  if not app.has_org_role(p_org_id, array['owner','admin','estimator','workshop']::public.org_role[]) then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  perform set_config('app.trusted_write', 'on', true);

  select * into v_existing from public.orders where org_id = p_org_id and id = p_order_id for update;
  if not found then
    raise exception 'Order not found.' using errcode = '22023';
  end if;
  if v_existing.version <> p_expected_version then
    raise exception 'Stale order version. Refresh before updating.' using errcode = '40001';
  end if;

  -- Workshop users can update status, production checklist and installation progress only, not payments.
  if p_payments is distinct from v_existing.payments
     and not app.has_org_role(p_org_id, array['owner','admin','estimator']::public.org_role[]) then
    raise exception 'Only sales or admin roles can record payments.' using errcode = '42501';
  end if;

  update public.orders
  set
    status = p_status,
    due_date = p_due_date,
    po_number = coalesce(p_po_number, ''),
    notes = coalesce(p_notes, ''),
    production = coalesce(p_production, '{}'::jsonb),
    installation = p_installation,
    payments = coalesce(p_payments, '[]'::jsonb),
    version = version + 1,
    updated_at = now()
  where org_id = p_org_id and id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

-- Restrict RPC execution strictly:
-- Client-callable RPCs perform internal auth/role validation and never accept client-computed totals.
-- Price-writing RPCs (save_quote_atomic, issue_quote_revision_atomic, create_order_atomic) are service_role ONLY
-- so Edge Functions must authenticate the user, verify role, load trusted catalog data, and recompute totals server-side.
revoke all on function public.create_organization_workspace(text, jsonb, jsonb) from public, anon;
revoke all on function public.accept_org_invitation(uuid) from public, anon;
revoke all on function public.save_quote_atomic(uuid, uuid, uuid, integer, uuid, text, date, public.quote_status, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text) from public, anon, authenticated;
revoke all on function public.issue_quote_revision_atomic(uuid, uuid, uuid, integer, text, boolean, jsonb, jsonb, text) from public, anon, authenticated;
revoke all on function public.decide_quote_revision_atomic(uuid, uuid, uuid, public.revision_approval_state, text, text, text) from public, anon;
revoke all on function public.unlock_quote_draft_atomic(uuid, uuid, integer) from public, anon;
revoke all on function public.create_order_atomic(uuid, uuid, uuid, uuid, date, text, text, jsonb, jsonb, jsonb, jsonb, text) from public, anon, authenticated;
revoke all on function public.update_order_atomic(uuid, uuid, integer, public.order_status, date, text, text, jsonb, jsonb, jsonb) from public, anon;

grant execute on function public.create_organization_workspace(text, jsonb, jsonb) to authenticated;
grant execute on function public.accept_org_invitation(uuid) to authenticated;
grant execute on function public.save_quote_atomic(uuid, uuid, uuid, integer, uuid, text, date, public.quote_status, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text) to service_role;
grant execute on function public.issue_quote_revision_atomic(uuid, uuid, uuid, integer, text, boolean, jsonb, jsonb, text) to service_role;
grant execute on function public.decide_quote_revision_atomic(uuid, uuid, uuid, public.revision_approval_state, text, text, text) to authenticated;
grant execute on function public.unlock_quote_draft_atomic(uuid, uuid, integer) to authenticated;
grant execute on function public.create_order_atomic(uuid, uuid, uuid, uuid, date, text, text, jsonb, jsonb, jsonb, jsonb, text) to service_role;
grant execute on function public.update_order_atomic(uuid, uuid, integer, public.order_status, date, text, text, jsonb, jsonb, jsonb) to authenticated;
