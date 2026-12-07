-- Local-only RLS matrix test. Run after schema + seed.
-- Assumes the auth shim and the four demo auth users exist.
--
-- Simulates Supabase's request context: switch to the `authenticated` role
-- and set request.jwt.claim.sub, exactly like PostgREST does.

\set ON_ERROR_STOP on

-- Helper: expect a statement to affect 0 rows or raise.
create or replace function public.pg_temp_expect_blocked(label text, stmt text)
returns void language plpgsql as $$
declare
  v_rows integer;
begin
  begin
    execute stmt;
    get diagnostics v_rows = row_count;
    if v_rows > 0 then
      raise exception 'FAIL %: expected blocked, % rows affected', label, v_rows;
    end if;
    raise notice 'PASS %: blocked (0 rows)', label;
  exception
    when others then
      if sqlerrm like 'FAIL %' then raise; end if;
      raise notice 'PASS %: rejected (%)', label, sqlerrm;
  end;
end;
$$;

grant execute on function public.pg_temp_expect_blocked(text, text) to authenticated;

-- ---------------------------------------------------------------- operator
begin;
  set local role authenticated;
  set local request.jwt.claim.sub = '44444444-4444-4444-8444-444444444444';

  do $$
  declare n integer;
  begin
    select count(*) into n from public.generator_logs;
    if n = 0 then raise exception 'FAIL operator: cannot read shift logs'; end if;
    raise notice 'PASS operator: reads % shift logs', n;

    select count(*) into n from public.event_bookings;
    if n <> 0 then raise exception 'FAIL operator: sees bookings'; end if;
    raise notice 'PASS operator: bookings hidden';

    select count(*) into n from public.audit_log;
    if n <> 0 then raise exception 'FAIL operator: sees audit log'; end if;
    raise notice 'PASS operator: audit hidden';

    select count(*) into n from public.corporate_debtors;
    if n <> 0 then raise exception 'FAIL operator: sees debtors'; end if;
    raise notice 'PASS operator: debtors hidden';
  end;
  $$;

  -- Can log a shift, cannot forge someone else's name.
  insert into public.generator_logs
    (property_id, generator_id, shift_date, start_time, stop_time, hour_meter_start,
     hour_meter_stop, dipstick_start_liters, dipstick_stop_liters, logged_by)
  values ('9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10', 'a1000000-0000-4000-8000-000000000001',
          current_date, now() + interval '3 days', now() + interval '3 days 5 hours',
          1400, 1405, 300, 140, '44444444-4444-4444-8444-444444444444');

  select public.pg_temp_expect_blocked('operator forging logged_by',
    $q$ insert into public.generator_logs
        (property_id, generator_id, shift_date, start_time, stop_time,
         dipstick_start_liters, dipstick_stop_liters, logged_by)
        values ('9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10', 'a1000000-0000-4000-8000-000000000001',
                current_date, now() + interval '6 days', now() + interval '6 days 2 hours',
                295, 295, '11111111-1111-4111-8111-111111111111') $q$);

  select public.pg_temp_expect_blocked('operator editing a shift log',
    $q$ update public.generator_logs set dipstick_stop_liters = 1 where logged_by = '44444444-4444-4444-8444-444444444444' $q$);

  select public.pg_temp_expect_blocked('operator recording a payment',
    $q$ insert into public.payments (property_id, booking_id, amount_ngn, recorded_by)
        values ('9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10','e1000000-0000-4000-8000-000000000001',
                1000,'44444444-4444-4444-8444-444444444444') $q$);

  select public.pg_temp_expect_blocked('operator changing a baseline',
    $q$ update public.generators set expected_burn_rate_lph = 1 where id = 'a1000000-0000-4000-8000-000000000001' $q$);
rollback;

-- --------------------------------------------------------------- event mgr
begin;
  set local role authenticated;
  set local request.jwt.claim.sub = '33333333-3333-4333-8333-333333333333';

  do $$
  declare n integer;
  begin
    select count(*) into n from public.generator_logs;
    if n = 0 then raise exception 'FAIL event_mgr: cannot read shift logs (read-only expected)'; end if;
    raise notice 'PASS event_mgr: shift logs are readable';

    select count(*) into n from public.audit_log;
    if n <> 0 then raise exception 'FAIL event_mgr: sees audit log'; end if;
    raise notice 'PASS event_mgr: audit hidden';
  end;
  $$;

  -- Logs a signed extra on an unsettled booking.
  insert into public.event_extras
    (booking_id, property_id, item_description, quantity, unit_price_ngn,
     client_rep_name, client_signature_url, logged_by)
  values ('e1000000-0000-4000-8000-000000000004','9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10',
          'Extra generator hours (test)', 2, 25000, 'Mrs. Blessing Odi',
          'demo://signature/test','33333333-3333-4333-8333-333333333333');

  do $$
  declare v_total numeric;
  begin
    select extras_total_ngn into v_total
      from public.event_bookings where id = 'e1000000-0000-4000-8000-000000000004';
    if v_total <> 275000 then
      raise exception 'FAIL event_mgr: extras total is % (expected 275000)', v_total;
    end if;
    raise notice 'PASS event_mgr: extra rolled into booking total (%)', v_total;
  end;
  $$;

  -- Cannot touch the balance.
  select public.pg_temp_expect_blocked('event_mgr changing base fee',
    $q$ update public.event_bookings set base_fee_ngn = 1 where id = 'e1000000-0000-4000-8000-000000000004' $q$);

  select public.pg_temp_expect_blocked('event_mgr changing amount paid',
    $q$ update public.event_bookings set amount_paid_ngn = 0 where id = 'e1000000-0000-4000-8000-000000000004' $q$);

  -- Cannot delete a signed extra.
  select public.pg_temp_expect_blocked('event_mgr deleting a signed extra',
    $q$ delete from public.event_extras where client_signature_url is not null $q$);

  -- Cannot add an extra to a settled booking.
  select public.pg_temp_expect_blocked('event_mgr adding to settled booking',
    $q$ insert into public.event_extras
        (booking_id, property_id, item_description, quantity, unit_price_ngn, logged_by)
        values ('e1000000-0000-4000-8000-000000000003','9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10',
                'Late charge', 1, 1000, '33333333-3333-4333-8333-333333333333') $q$);

  select public.pg_temp_expect_blocked('event_mgr changing a credit limit',
    $q$ update public.corporate_debtors set credit_limit_ngn = 1
        where id = 'c1000000-0000-4000-8000-000000000001' $q$);

  select public.pg_temp_expect_blocked('event_mgr logging a shift',
    $q$ insert into public.generator_logs
        (property_id, generator_id, shift_date, start_time, stop_time,
         dipstick_start_liters, dipstick_stop_liters, logged_by)
        values ('9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10','a1000000-0000-4000-8000-000000000001',
                current_date, now() + interval '8 days', now() + interval '8 days 1 hour',
                300, 299, '33333333-3333-4333-8333-333333333333') $q$);
rollback;

-- -------------------------------------------------------------- accountant
begin;
  set local role authenticated;
  set local request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';

  do $$
  declare n integer;
  begin
    select count(*) into n from public.audit_log;
    if n = 0 then raise exception 'FAIL accountant: cannot read audit log'; end if;
    raise notice 'PASS accountant: audit readable (% rows)', n;
  end;
  $$;

  insert into public.payments (property_id, booking_id, amount_ngn, method, reference, recorded_by)
  values ('9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10','e1000000-0000-4000-8000-000000000001',
          50000,'transfer','TEST-1','22222222-2222-4222-8222-222222222222');

  do $$
  declare v_paid numeric; v_status text;
  begin
    select amount_paid_ngn, status into v_paid, v_status
      from public.event_bookings where id = 'e1000000-0000-4000-8000-000000000001';
    if v_paid <> 1050000 then
      raise exception 'FAIL accountant: payment not rolled up (%)', v_paid;
    end if;
    raise notice 'PASS accountant: payment rolled up to %', v_paid;
    if v_status <> 'overdue' then
      raise exception 'FAIL accountant: status should stay overdue, got %', v_status;
    end if;
    raise notice 'PASS accountant: status preserved';
  end;
  $$;

  select public.pg_temp_expect_blocked('accountant logging a shift (read-only)',
    $q$ insert into public.generator_logs
        (property_id, generator_id, shift_date, start_time, stop_time,
         dipstick_start_liters, dipstick_stop_liters, logged_by)
        values ('9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10','a1000000-0000-4000-8000-000000000001',
                current_date, now() + interval '9 days', now() + interval '9 days 1 hour',
                300, 299, '22222222-2222-4222-8222-222222222222') $q$);

  -- May change baselines.
  update public.generators set expected_burn_rate_lph = 33.5
   where id = 'a1000000-0000-4000-8000-000000000001';

  do $$ begin
    raise notice 'PASS accountant: baseline change allowed';
  end; $$;
rollback;

-- --------------------------------------------------------------- owner / GM
begin;
  set local role authenticated;
  set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';

  do $$
  declare n integer;
  begin
    select count(*) into n from public.audit_log;
    if n = 0 then raise exception 'FAIL owner: cannot read audit log'; end if;
    select count(*) into n from public.corporate_debtors;
    if n = 0 then raise exception 'FAIL owner: cannot read debtors'; end if;
    raise notice 'PASS owner: full read access (% audit rows)', n;
  end;
  $$;

  -- Corrections are a new row, not an edit.
  insert into public.generator_logs
    (property_id, generator_id, shift_date, start_time, stop_time, hour_meter_start,
     hour_meter_stop, dipstick_start_liters, dipstick_stop_liters, refilled_during_shift_liters,
     logged_by, correction_of)
  select property_id, generator_id, shift_date, start_time, stop_time, hour_meter_start,
         hour_meter_stop, dipstick_start_liters, dipstick_stop_liters, 10,
         '11111111-1111-4111-8111-111111111111', id
    from public.generator_logs where anomaly_flag limit 1;

  do $$ begin
    raise notice 'PASS owner: correction entry accepted as a new row';
  end; $$;

  select public.pg_temp_expect_blocked('owner trying to delete a shift log',
    $q$ delete from public.generator_logs where anomaly_flag $q$);

  select public.pg_temp_expect_blocked('owner trying to edit a shift log',
    $q$ update public.generator_logs set refilled_during_shift_liters = 99 where anomaly_flag $q$);
rollback;

-- ------------------------------------------------- unauthenticated visitor
begin;
  set local role anon;
  do $$
  declare n integer;
  begin
    begin
      select count(*) into n from public.generator_logs;
      raise exception 'FAIL anon: read % shift logs', n;
    exception when insufficient_privilege then
      raise notice 'PASS anon: no table access';
    end;
  end;
  $$;
rollback;

-- ------------------------------------------------------ cross-property wall
insert into public.properties (id, name, city)
values ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'Other City Hotel', 'Port Harcourt')
on conflict (id) do nothing;

begin;
  set local role authenticated;
  set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';

  do $$
  declare n integer;
  begin
    select count(*) into n from public.properties
     where id = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    if n <> 0 then raise exception 'FAIL: owner can see another property'; end if;
    raise notice 'PASS: cross-property rows are invisible';
  end;
  $$;

  select public.pg_temp_expect_blocked('writing into another property',
    $q$ insert into public.corporate_debtors
        (property_id, organization_name, contact_person, contact_phone)
        values ('ffffffff-ffff-4fff-8fff-ffffffffffff','Thief Ltd','Nobody','08000000000') $q$);
rollback;

-- --------------------------------------------------- anomaly reviews (RLS)
begin;
  set local role authenticated;
  set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111'; -- owner

  do $$
  declare
    v_log   uuid;
    v_clean uuid;
  begin
    select id into v_log from public.generator_logs where anomaly_flag limit 1;
    select id into v_clean from public.generator_logs where not anomaly_flag limit 1;

    insert into public.anomaly_reviews
      (property_id, log_id, outcome, note, reviewed_by)
    values ('9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10', v_log, 'confirmed',
            'Owner recorded the judgement for the RLS matrix.', 
            '11111111-1111-4111-8111-111111111111');
    raise notice 'PASS: owner may review a flagged shift';

    begin
      insert into public.anomaly_reviews
        (property_id, log_id, outcome, note, reviewed_by)
      values ('9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10', v_clean, 'confirmed',
              'Trying to review a clean shift.', '11111111-1111-4111-8111-111111111111');
      raise exception 'FAIL: clean shift accepted a review';
    exception when others then
      if sqlerrm like 'FAIL %' then raise; end if;
      raise notice 'PASS: clean shift review rejected (%)', sqlerrm;
    end;

    begin
      insert into public.anomaly_reviews
        (property_id, log_id, outcome, note, reviewed_by)
      values ('9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10', v_log, 'confirmed',
              'Filing a review in someone else''s name.', 
              '22222222-2222-4222-8222-222222222222');
      raise exception 'FAIL: review accepted a forged reviewer';
    exception when others then
      if sqlerrm like 'FAIL %' then raise; end if;
      raise notice 'PASS: forged reviewer rejected (%)', sqlerrm;
    end;
  end;
  $$;
rollback;

begin;
  set local role authenticated;
  set local request.jwt.claim.sub = '44444444-4444-4444-8444-444444444444'; -- gen_operator

  do $$
  declare v_log uuid;
  begin
    select id into v_log from public.generator_logs where anomaly_flag limit 1;
    if v_log is null then raise exception 'FAIL: no flagged shift to test'; end if;

    begin
      insert into public.anomaly_reviews
        (property_id, log_id, outcome, note, reviewed_by)
      values ('9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10', v_log, 'explained',
              'Operator grading their own shift.', 
              '44444444-4444-4444-8444-444444444444');
      raise exception 'FAIL: operator was allowed to review a flag';
    exception when others then
      if sqlerrm like 'FAIL %' then raise; end if;
      raise notice 'PASS: operator denied review (%)', sqlerrm;
    end;
  end;
  $$;
rollback;

begin;
  set local role authenticated;
  set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111'; -- owner
  do $$
  declare n integer;
  begin
    select count(*) into n from public.v_generator_log_metrics
     where property_id = '9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10';
    if n = 0 then raise exception 'FAIL: view returned nothing for the owner'; end if;
    raise notice 'PASS: review columns visible through the metrics view';
  end;
  $$;
rollback;

drop function if exists public.pg_temp_expect_blocked(text, text);
