-- NaGotcha! database workflow tests.
-- Run only after schema.sql and all server/migrations files.
-- All fake rows use example.invalid addresses and are rolled back.

begin;

do $$
declare
  v_admin bigint;
  v_reporter bigint;
  v_claimant_one bigint;
  v_claimant_two bigint;
  v_item bigint;
  v_second_item bigint;
  v_claim_one bigint;
  v_claim_two bigint;
  v_blocked boolean;
begin
  insert into public.users (full_name, email, password_hash, role, email_verified)
  values ('TEST Admin', 'db-admin@example.invalid', 'TEST-NOT-A-REAL-HASH', 'admin', true)
  returning user_id into v_admin;

  insert into public.users (full_name, email, password_hash, email_verified)
  values ('TEST Reporter', 'db-reporter@example.invalid', 'TEST-NOT-A-REAL-HASH', true)
  returning user_id into v_reporter;

  insert into public.users (full_name, email, password_hash, email_verified)
  values ('TEST Claimant One', 'db-claimant-one@example.invalid', 'TEST-NOT-A-REAL-HASH', true)
  returning user_id into v_claimant_one;

  insert into public.users (full_name, email, password_hash, email_verified)
  values ('TEST Claimant Two', 'db-claimant-two@example.invalid', 'TEST-NOT-A-REAL-HASH', true)
  returning user_id into v_claimant_two;

  insert into public.items (
    reporter_id, title, description, category, location_text,
    item_date, report_type
  ) values (
    v_reporter, 'TEST Found Phone', 'TEST workflow item', 'Electronics',
    'TEST Library', current_date, 'found'
  ) returning item_id into v_item;

  if (select review_status from public.items where item_id = v_item) <> 'pending' then
    raise exception 'New reports must start pending';
  end if;

  v_blocked := false;
  begin
    insert into public.claims (item_id, claimant_id, proof_description)
    values (v_item, v_claimant_one, 'TEST proof before approval');
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'A claim before report approval was accepted';
  end if;

  v_blocked := false;
  begin
    perform public.review_item(v_item, v_claimant_one, 'approved', null);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'A non-admin reviewed an item';
  end if;

  v_blocked := false;
  begin
    perform public.review_item(v_item, v_admin, 'rejected', '');
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'An item rejection without a reason was accepted';
  end if;

  perform public.review_item(v_item, v_admin, 'approved', null);

  insert into public.claims (item_id, claimant_id, proof_description)
  values (v_item, v_claimant_one, 'TEST private proof one')
  returning claim_id into v_claim_one;

  insert into public.claims (item_id, claimant_id, proof_description)
  values (v_item, v_claimant_two, 'TEST private proof two')
  returning claim_id into v_claim_two;

  v_blocked := false;
  begin
    perform public.review_claim(v_claim_one, v_admin, 'rejected', '');
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'A claim rejection without a reason was accepted';
  end if;

  perform public.review_claim(v_claim_one, v_admin, 'approved', 'TEST proof matched');

  if (select status from public.claims where claim_id = v_claim_one) <> 'approved' then
    raise exception 'The selected claim was not approved';
  end if;
  if (select status from public.claims where claim_id = v_claim_two) <> 'rejected' then
    raise exception 'The competing pending claim was not auto-rejected';
  end if;

  v_blocked := false;
  begin
    perform public.review_claim(v_claim_one, v_admin, 'rejected', 'TEST late review');
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'An already decided claim was reviewed twice';
  end if;

  insert into public.items (
    reporter_id, title, description, category, location_text,
    item_date, report_type
  ) values (
    v_reporter, 'TEST Second Found Item', 'TEST no approved claim', 'Other',
    'TEST Office', current_date, 'found'
  ) returning item_id into v_second_item;
  perform public.review_item(v_second_item, v_admin, 'approved', null);

  v_blocked := false;
  begin
    perform public.complete_handover(v_second_item, v_admin);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'Handover without an approved claim was accepted';
  end if;

  perform public.complete_handover(v_item, v_admin);
  if not exists (
    select 1 from public.items
    where item_id = v_item and status = 'returned'
      and handed_over_by = v_admin and handed_over_at is not null
  ) then
    raise exception 'Completed handover did not record return metadata';
  end if;

  v_blocked := false;
  begin
    insert into public.claims (item_id, claimant_id, proof_description)
    values (v_item, v_claimant_two, 'TEST proof after return');
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'A returned item accepted another claim';
  end if;

  raise notice 'NaGotcha workflow tests passed';
end
$$;

rollback;
