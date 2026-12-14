-- NaGotcha! base schema for a new Supabase/PostgreSQL project.
-- Apply this file first, then every file in server/migrations by filename order.
-- This script is intended for a clean project. It never inserts demo or real users.

begin;

create table if not exists public.users (
  user_id bigint generated always as identity,
  full_name text not null,
  email text not null,
  password_hash text not null,
  role text not null default 'user',
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint users_pkey primary key (user_id),
  constraint users_full_name_check
    check (char_length(btrim(full_name)) between 1 and 120),
  constraint users_email_check
    check (char_length(email) between 3 and 254 and email = lower(btrim(email))),
  constraint users_password_hash_check check (char_length(password_hash) > 0),
  constraint users_role_check check (role in ('user', 'admin'))
);

create unique index if not exists users_email_unique
  on public.users (lower(email));
create index if not exists users_role_active_idx
  on public.users (role, user_id)
  where deleted_at is null;

create table if not exists public.items (
  item_id bigint generated always as identity,
  reporter_id bigint not null,
  title text not null,
  description text not null,
  category text not null,
  location_text text not null,
  item_date date not null,
  report_type text not null,
  status text not null default 'active',
  image_name text,
  created_at timestamptz not null default now(),
  handed_over_by bigint,
  handed_over_at timestamptz,
  constraint items_pkey primary key (item_id),
  constraint items_reporter_id_fkey foreign key (reporter_id)
    references public.users(user_id),
  constraint items_handed_over_by_fkey foreign key (handed_over_by)
    references public.users(user_id),
  constraint items_title_check
    check (char_length(btrim(title)) between 1 and 120),
  constraint items_description_check
    check (char_length(btrim(description)) between 1 and 2000),
  constraint items_category_check
    check (char_length(btrim(category)) between 1 and 80),
  constraint items_location_text_check
    check (char_length(btrim(location_text)) between 1 and 200),
  constraint items_report_type_check check (report_type in ('lost', 'found')),
  constraint items_status_check check (status in ('active', 'archived', 'returned')),
  constraint items_returned_metadata_check
    check (
      (status = 'returned') =
      (handed_over_by is not null and handed_over_at is not null)
    )
);

create index if not exists items_reporter_created_idx
  on public.items (reporter_id, created_at desc);
create index if not exists items_browse_idx
  on public.items (status, report_type, category, created_at desc);
create index if not exists items_handed_over_by_idx
  on public.items (handed_over_by)
  where handed_over_by is not null;

create table if not exists public.claims (
  claim_id bigint generated always as identity,
  item_id bigint not null,
  claimant_id bigint not null,
  proof_description text not null,
  status text not null default 'pending',
  reviewed_by bigint,
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  constraint claims_pkey primary key (claim_id),
  constraint claims_item_id_fkey foreign key (item_id)
    references public.items(item_id),
  constraint claims_claimant_id_fkey foreign key (claimant_id)
    references public.users(user_id),
  constraint claims_reviewed_by_fkey foreign key (reviewed_by)
    references public.users(user_id),
  constraint claims_proof_description_check
    check (char_length(btrim(proof_description)) between 1 and 1000),
  constraint claims_status_check check (status in ('pending', 'approved', 'rejected')),
  constraint claims_pending_review_metadata_check
    check ((status = 'pending') = (reviewed_by is null and reviewed_at is null)),
  constraint claims_review_note_length_check
    check (review_note is null or char_length(review_note) <= 300)
);

create unique index if not exists claims_one_pending_per_claimant_idx
  on public.claims (item_id, claimant_id)
  where status = 'pending';
create unique index if not exists claims_one_approved_per_item_idx
  on public.claims (item_id)
  where status = 'approved';
create index if not exists claims_item_status_idx
  on public.claims (item_id, status);
create index if not exists claims_claimant_created_idx
  on public.claims (claimant_id, created_at desc);
create index if not exists claims_reviewer_idx
  on public.claims (reviewed_by)
  where reviewed_by is not null;

-- The Express server is the only database client and uses service_role.
-- RLS plus explicit revokes prevent direct browser access to private rows.
alter table public.users enable row level security;
alter table public.items enable row level security;
alter table public.claims enable row level security;

revoke all on table public.users, public.items, public.claims
  from public, anon, authenticated;
grant select, insert, update, delete on table public.users, public.items, public.claims
  to service_role;
grant usage, select on all sequences in schema public to service_role;

commit;

notify pgrst, 'reload schema';
