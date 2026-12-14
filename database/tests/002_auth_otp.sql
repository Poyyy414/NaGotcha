-- NaGotcha! OTP database-function tests.
-- Run only after 20261208_email_otp.sql. Test rows are rolled back.

begin;

delete from public.auth_otp_challenges
where email = 'otp-test@example.invalid' or ip_hash = 'TEST-IP-HASH';

do $$
declare
  v_result text;
  v_created record;
begin
  select * into v_created
  from public.create_auth_otp(
    'otp-test@example.invalid',
    'signup',
    'TEST-CODE-HASH',
    now() + interval '10 minutes',
    'TEST-IP-HASH'
  );

  if v_created.result <> 'created' then
    raise exception 'OTP challenge was not created: %', v_created.result;
  end if;

  select public.consume_auth_otp(
    'otp-test@example.invalid', 'signup', 'WRONG-HASH'
  ) into v_result;
  if v_result <> 'invalid' then
    raise exception 'Wrong OTP hash was not rejected: %', v_result;
  end if;

  select public.consume_auth_otp(
    'otp-test@example.invalid', 'signup', 'TEST-CODE-HASH'
  ) into v_result;
  if v_result <> 'valid' then
    raise exception 'Correct OTP hash was not accepted: %', v_result;
  end if;

  select public.consume_auth_otp(
    'otp-test@example.invalid', 'signup', 'TEST-CODE-HASH'
  ) into v_result;
  if v_result <> 'missing' then
    raise exception 'Consumed OTP was reusable: %', v_result;
  end if;

  raise notice 'NaGotcha OTP tests passed';
end
$$;

rollback;
