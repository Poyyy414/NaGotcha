-- NaGotcha! database security-contract tests.
-- Read-only checks; safe to rerun after all migrations.

do $$
declare
  v_table text;
  v_function regprocedure;
begin
  foreach v_table in array array['users', 'items', 'claims', 'auth_otp_challenges'] loop
    if not exists (
      select 1 from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = v_table
        and c.relrowsecurity
    ) then
      raise exception 'RLS is not enabled on public.%', v_table;
    end if;

    if has_table_privilege('anon', format('public.%I', v_table), 'select')
      or has_table_privilege('authenticated', format('public.%I', v_table), 'select')
    then
      raise exception 'Direct browser SELECT is allowed on public.%', v_table;
    end if;
  end loop;

  foreach v_function in array array[
    'public.create_auth_otp(text,text,text,timestamp with time zone,text)'::regprocedure,
    'public.consume_auth_otp(text,text,text)'::regprocedure,
    'public.review_item(bigint,bigint,text,text)'::regprocedure,
    'public.review_claim(bigint,bigint,text,text)'::regprocedure,
    'public.complete_handover(bigint,bigint)'::regprocedure
  ] loop
    if has_function_privilege('anon', v_function, 'execute')
      or has_function_privilege('authenticated', v_function, 'execute')
    then
      raise exception 'Browser role can execute restricted function %', v_function;
    end if;
  end loop;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public' and indexname = 'claims_one_approved_per_item_idx'
  ) then
    raise exception 'Approved-claim uniqueness index is missing';
  end if;

  raise notice 'NaGotcha security contract tests passed';
end
$$;
