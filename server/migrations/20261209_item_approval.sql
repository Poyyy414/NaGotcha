-- NaGotcha! migration: admin approval of item reports
-- Safe to run more than once in the Supabase SQL Editor.
do $$
declare
  added_review_status boolean := false;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'items'
      and column_name = 'review_status'
  ) then
    alter table public.items
      add column review_status text not null default 'pending'
        constraint items_review_status_check
        check (review_status in ('pending', 'approved', 'rejected'));
    added_review_status := true;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'items'
      and column_name = 'reviewed_by'
  ) then
    alter table public.items
      add column reviewed_by bigint references public.users(user_id);
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'items'
      and column_name = 'reviewed_at'
  ) then
    alter table public.items add column reviewed_at timestamptz;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'items'
      and column_name = 'review_note'
  ) then
    alter table public.items add column review_note text;
  end if;

  -- Only reports that predate the first installation are approved automatically.
  -- This must not run again, because later pending reports require admin review.
  if added_review_status then
    update public.items set review_status = 'approved';
  end if;
end
$$;

-- Repair constraints too if an older migration stopped after adding columns.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.items'::regclass
      and conname = 'items_pending_review_metadata_check'
  ) then
    alter table public.items
      add constraint items_pending_review_metadata_check
      check (review_status <> 'pending' or (reviewed_by is null and reviewed_at is null));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.items'::regclass
      and conname = 'items_rejected_review_note_check'
  ) then
    alter table public.items
      add constraint items_rejected_review_note_check
      check (review_status <> 'rejected' or review_note is not null);
  end if;
end
$$;

create index if not exists items_review_queue
  on public.items (review_status, status, created_at);
create index if not exists items_reviewed_by_idx
  on public.items (reviewed_by)
  where reviewed_by is not null;

create or replace function public.review_item(
  p_item bigint,
  p_admin bigint,
  p_decision text,
  p_note text
)
returns void
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;

  if not exists (
    select 1 from public.users
    where user_id = p_admin and role = 'admin' and deleted_at is null
  ) then
    raise exception 'Admin only';
  end if;

  if p_decision = 'rejected' and coalesce(btrim(p_note), '') = '' then
    raise exception 'A reason is required when rejecting';
  end if;

  if char_length(coalesce(p_note, '')) > 300 then
    raise exception 'The rejection reason must be 300 characters or fewer';
  end if;

  update public.items
  set review_status = p_decision,
      reviewed_by = p_admin,
      reviewed_at = now(),
      review_note = case when p_decision = 'rejected' then btrim(p_note) else null end
  where item_id = p_item and review_status = 'pending' and status = 'active';

  if not found then
    raise exception 'Item is not waiting for review';
  end if;
end
$$;

-- Claims are allowed only on approved, active found items.
create or replace function public.check_claim()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
declare
  item_record public.items;
begin
  select * into item_record
  from public.items
  where item_id = new.item_id
  for update;

  if item_record.status <> 'active'
    or item_record.report_type <> 'found'
    or item_record.review_status <> 'approved'
  then
    raise exception 'Only approved, active found items can be claimed';
  end if;

  if item_record.reporter_id = new.claimant_id then
    raise exception 'You cannot claim your own report';
  end if;

  if exists (
    select 1 from public.claims
    where item_id = new.item_id and status = 'approved'
  ) then
    raise exception 'This item is pending handover';
  end if;

  return new;
end
$$;

revoke execute on function public.review_item(bigint, bigint, text, text)
  from public, anon, authenticated;
grant execute on function public.review_item(bigint, bigint, text, text)
  to service_role;

notify pgrst, 'reload schema';
