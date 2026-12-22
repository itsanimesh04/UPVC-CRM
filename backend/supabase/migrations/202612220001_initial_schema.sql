-- Phase 5C · Multi-tenant WinQuoter (Sill) schema
-- Every business table is scoped by org_id with tenant-scoped composite foreign keys.

create type public.org_role as enum ('owner', 'admin', 'estimator', 'workshop', 'viewer');
create type public.quote_status as enum ('draft', 'quoted', 'won', 'lost');
create type public.revision_approval_state as enum ('pending', 'approved', 'rejected', 'superseded');
create type public.order_status as enum (
  'confirmed',
  'in_production',
  'ready',
  'dispatched',
  'installed',
  'completed',
  'cancelled'
);

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  settings jsonb not null default '{}'::jsonb,
  quote_seq bigint not null default 0 check (quote_seq >= 0),
  order_seq bigint not null default 0 check (order_seq >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.org_memberships (
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.org_role not null default 'estimator',
  display_name text not null default '' check (char_length(display_name) <= 120),
  email text not null default '' check (char_length(email) <= 200),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);

create index idx_org_memberships_user_org on public.org_memberships (user_id, org_id);
create index idx_org_memberships_org_role on public.org_memberships (org_id, role);

create table public.org_invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (char_length(trim(email)) between 3 and 200),
  role public.org_role not null check (role <> 'owner'),
  invited_by uuid not null references auth.users(id) on delete restrict,
  accepted_at timestamptz,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  unique (org_id, id)
);

create index idx_org_invitations_email on public.org_invitations (lower(email), accepted_at);

create table public.catalog_masters (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  revision integer not null default 1 check (revision > 0),
  definitions jsonb not null,
  lists jsonb not null,
  default_list text not null,
  version integer not null default 1 check (version > 0),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.customers (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  gstin text not null default '',
  notes text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (id),
  unique (org_id, id)
);

create index idx_customers_org_name on public.customers (org_id, name);

create table public.quotes (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null,
  number text not null check (number ~ '^[A-Za-z0-9-]+-[0-9]{4,}$'),
  title text not null check (char_length(trim(title)) between 1 and 120),
  quote_date date not null default current_date,
  status public.quote_status not null default 'draft',
  version integer not null default 1 check (version > 0),
  book jsonb,
  paper jsonb,
  installation jsonb,
  extras jsonb,
  items jsonb not null,
  rates jsonb not null,
  adjustments jsonb not null,
  computed_totals jsonb not null,
  locked_revision_id uuid,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (id),
  unique (org_id, id),
  unique (org_id, number),
  foreign key (org_id, customer_id) references public.customers (org_id, id) on delete restrict
);

create index idx_quotes_org_customer on public.quotes (org_id, customer_id);
create index idx_quotes_org_status on public.quotes (org_id, status);

create table public.quote_revisions (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  quote_id uuid not null,
  revision integer not null check (revision > 0),
  label text not null check (char_length(label) between 2 and 16),
  note text not null default '',
  provisional boolean not null default false,
  snapshot jsonb not null,
  computed_totals jsonb not null,
  approval_state public.revision_approval_state not null default 'pending',
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  decided_by_name text,
  decision_note text,
  customer_reference text,
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  primary key (id),
  unique (org_id, id),
  unique (org_id, quote_id, revision),
  foreign key (org_id, quote_id) references public.quotes (org_id, id) on delete cascade
);

create index idx_quote_revisions_org_quote on public.quote_revisions (org_id, quote_id, revision desc);

create table public.orders (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  quote_id uuid not null,
  revision_id uuid,
  revision_label text not null default 'Direct',
  order_number text not null check (order_number ~ '^[A-Za-z0-9-]+-[0-9]{4,}$'),
  customer_id uuid not null,
  title text not null check (char_length(trim(title)) between 1 and 120),
  status public.order_status not null default 'confirmed',
  due_date date,
  po_number text not null default '',
  notes text not null default '',
  version integer not null default 1 check (version > 0),
  snapshot jsonb not null,
  computed_totals jsonb not null,
  production jsonb not null default '{}'::jsonb,
  installation jsonb,
  payments jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (id),
  unique (org_id, id),
  unique (org_id, order_number),
  foreign key (org_id, quote_id) references public.quotes (org_id, id) on delete restrict,
  foreign key (org_id, revision_id) references public.quote_revisions (org_id, id) on delete restrict,
  foreign key (org_id, customer_id) references public.customers (org_id, id) on delete restrict
);

create index idx_orders_org_status on public.orders (org_id, status);
create index idx_orders_org_quote on public.orders (org_id, quote_id);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index idx_audit_logs_org_created on public.audit_logs (org_id, created_at desc);
