-- NaGotcha! migration: admin claim review and completed handovers.
-- Apply after 20261209_item_approval.sql. Safe to run more than once.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'items'
      and column_name = 'handed_over_by'
  ) then
    alter table public.items add column handed_over_by bigint;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'items'
      and column_name = 'handed_over_at'
  ) then
    alter table public.items add column handed_over_at timestamptz;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.items'::regclass
      and conname = 'items_handed_over_by_fkey'
  ) then
    alter table public.items
      add constraint items_handed_over_by_fkey
      foreign key (handed_over_by) references public.users(user_id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.items'::regclass
      and conname = 'items_returned_metadata_check'
  ) then
    alter table public.items
      add constraint items_returned_metadata_check
      check (
        (status = 'returned') =
        (handed_over_by is not null and handed_over_at is not null)
      );
  end if;
end
$$;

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
create index if not exists items_handed_over_by_idx
  on public.items (handed_over_by)
  where handed_over_by is not null;

create or replace function public.review_claim(
  p_claim bigint,
  p_admin bigint,
  p_decision text,
  p_note text
)
returns void
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_item bigint;
begin
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;

  if p_decision = 'rejected' and coalesce(btrim(p_note), '') = '' then
    raise exception 'A reason is required when rejecting';
  end if;

  if char_length(coalesce(p_note, '')) > 300 then
    raise exception 'The review note must be 300 characters or fewer';
  end if;

  if not exists (
    select 1 from public.users
    where user_id = p_admin and role = 'admin' and deleted_at is null
  ) then
    raise exception 'Admin only';
  end if;

  select item_id into v_item
  from public.claims
  where claim_id = p_claim;

  if not found then
    raise exception 'Claim is not pending';
  end if;

  -- Serializes all decisions for the same item, preventing two approvals.
  perform 1 from public.items
  where item_id = v_item and status = 'active'
  for update;

  if not found then
    raise exception 'Item is not active';
  end if;

  update public.claims
  set status = p_decision,
      reviewed_by = p_admin,
      review_note = nullif(btrim(p_note), ''),
      reviewed_at = now()
  where claim_id = p_claim and status = 'pending';

  if not found then
    raise exception 'Claim is not pending';
  end if;

  if p_decision = 'approved' then
    update public.claims
    set status = 'rejected',
        reviewed_by = p_admin,
        review_note = 'Another claim was approved',
        reviewed_at = now()
    where item_id = v_item and status = 'pending';
  end if;
end
$$;

create or replace function public.complete_handover(
  p_item bigint,
  p_admin bigint
)
returns void
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.users
    where user_id = p_admin and role = 'admin' and deleted_at is null
  ) then
    raise exception 'Admin only';
  end if;

  update public.items
  set status = 'returned',
      handed_over_by = p_admin,
      handed_over_at = now()
  where item_id = p_item
    and status = 'active'
    and exists (
      select 1 from public.claims
      where item_id = p_item and status = 'approved'
    );

  if not found then
    raise exception 'Item needs to be active with an approved claim';
  end if;
end
$$;

-- Claims are allowed only for approved, active found-item reports.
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

  if not found then
    raise exception 'Item not found';
  end if;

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

drop trigger if exists claim_rules on public.claims;
create trigger claim_rules
before insert on public.claims
for each row execute function public.check_claim();

revoke all on function public.review_claim(bigint, bigint, text, text)
  from public, anon, authenticated;
grant execute on function public.review_claim(bigint, bigint, text, text)
  to service_role;

revoke all on function public.complete_handover(bigint, bigint)
  from public, anon, authenticated;
grant execute on function public.complete_handover(bigint, bigint)
  to service_role;

revoke all on function public.check_claim()
  from public, anon, authenticated;
grant execute on function public.check_claim()
  to service_role;

notify pgrst, 'reload schema';
