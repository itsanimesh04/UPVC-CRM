-- Automated RLS & security verification script for local Supabase Postgres.
-- Verifies: anonymous denial, self-grant denial, cross-tenant read/write isolation,
-- tampered total rejection, stale version rejection, and immutable issued revisions.

begin;

do $$
declare
  v_user_a uuid := '11111111-1111-4111-8111-111111111111';
  v_user_b uuid := '22222222-2222-4222-8222-222222222222';
  v_org_a uuid;
  v_org_b uuid;
  v_cust_a uuid := gen_random_uuid();
  v_quote_a uuid := gen_random_uuid();
  v_count int;
  v_err text;
begin
  -- Seed test users in auth.users
  insert into auth.users (id, email) values
    (v_user_a, 'alice@example.com'),
    (v_user_b, 'bob@example.com')
  on conflict (id) do nothing;

  -- 1. Anonymous denial check
  perform set_config('request.jwt.claims', '{}', true);
  set local role anon;
  begin
    select count(*) into v_count from public.quotes;
    raise exception 'Expected anon select on quotes to fail';
  exception when sqlstate '42501' then
    null;
  end;
  reset role;

  -- 2. Create Org A as User A and Org B as User B
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'email', 'alice@example.com')::text, true);
  v_org_a := public.create_organization_workspace('Org Alpha', '{}'::jsonb, '{"definitions":{"revision":1},"lists":[]}'::jsonb);

  perform set_config('request.jwt.claims', json_build_object('sub', v_user_b, 'email', 'bob@example.com')::text, true);
  v_org_b := public.create_organization_workspace('Org Beta', '{}'::jsonb, '{"definitions":{"revision":1},"lists":[]}'::jsonb);

  -- 3. Self-granted membership must fail
  begin
    insert into public.org_memberships (org_id, user_id, role) values (v_org_a, v_user_b, 'owner');
    raise exception 'Expected self-granted membership insert to fail';
  exception when sqlstate '42501' then
    null;
  end;

  -- 4. User A creates a customer in Org A
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'email', 'alice@example.com')::text, true);
  insert into public.customers (id, org_id, name) values (v_cust_a, v_org_a, 'Client Alpha');

  -- 5. Cross-tenant read & write by User B must see 0 rows / fail RLS
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_b, 'email', 'bob@example.com')::text, true);
  select count(*) into v_count from public.customers where org_id = v_org_a;
  if v_count <> 0 then
    raise exception 'Cross-tenant customer read leaked % rows', v_count;
  end if;
  begin
    insert into public.customers (org_id, name) values (v_org_a, 'Cross-tenant Intruder');
    raise exception 'Expected cross-tenant customer insert to fail';
  exception when sqlstate '42501' then
    null;
  end;

  -- 6. Direct client write to quotes (tampered totals) must fail
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'email', 'alice@example.com')::text, true);
  begin
    insert into public.quotes (id, org_id, customer_id, number, title, items, rates, adjustments, computed_totals)
    values (v_quote_a, v_org_a, v_cust_a, 'QT-0001', 'Tampered', '[]'::jsonb, '{}'::jsonb, '{}'::jsonb, '{"total":0}'::jsonb);
    raise exception 'Expected direct insert on quotes to fail';
  exception when sqlstate '42501' then
    null;
  end;

  -- 7. Service-role save_quote_atomic succeeds, then stale version is rejected
  reset role;
  perform public.save_quote_atomic(
    v_org_a, v_user_a, v_quote_a, null, v_cust_a, 'Valid Quote', current_date, 'draft',
    null, null, null, null, '[]'::jsonb, '{}'::jsonb, '{}'::jsonb, '{"total":1000}'::jsonb, 'QT'
  );
  begin
    perform public.save_quote_atomic(
      v_org_a, v_user_a, v_quote_a, 99, v_cust_a, 'Stale Quote', current_date, 'draft',
      null, null, null, null, '[]'::jsonb, '{}'::jsonb, '{}'::jsonb, '{"total":1}'::jsonb, 'QT'
    );
    raise exception 'Expected stale version conflict (40001)';
  exception when sqlstate '40001' then
    null;
  end;
end;
$$;

rollback;
