-- Local-only sanity checks for the migration. Run after schema + seed.
-- Each check raises on failure so the psql run exits non-zero.

\set ON_ERROR_STOP on

do $$
declare
  n integer;
  v_flagged integer;
  v_idle integer;
  v_burn integer;
  v_zero integer;
  v_balance numeric;
  v_status text;
  v_audit integer;
begin
  -- 1. Anomaly engine produced exactly the intended flags.
  select count(*) into v_flagged from public.generator_logs where anomaly_flag;
  if v_flagged <> 4 then
    raise exception 'expected 4 flagged shifts, got %', v_flagged;
  end if;

  select count(*) into v_idle from public.generator_logs
   where anomaly_reason like 'Idle tank drop of%';
  if v_idle <> 1 then
    raise exception 'expected 1 idle-drop flag, got %', v_idle;
  end if;

  select count(*) into v_burn from public.generator_logs
   where anomaly_reason like 'Abnormal Burn Rate%';
  if v_burn <> 2 then
    raise exception 'expected 2 burn-rate flags, got %', v_burn;
  end if;

  select count(*) into v_zero from public.generator_logs
   where anomaly_reason like 'Zero or negative%';
  if v_zero <> 1 then
    raise exception 'expected 1 zero-drop flag, got %', v_zero;
  end if;

  -- 2. Extras totals rolled up onto bookings.
  select extras_total_ngn into v_balance
    from public.event_bookings where event_title = 'Rivers of Hope NGO Seminar';
  if v_balance <> 510000 then
    raise exception 'NGO extras total expected 510000, got %', v_balance;
  end if;

  -- 3. Payments rolled into amount_paid_ngn and status derived.
  select amount_paid_ngn, status into v_balance, v_status
    from public.event_bookings where event_title = 'SPDC Wellness Club Dinner';
  if v_balance <> 850000 or v_status <> 'paid' then
    raise exception 'SPDC expected paid 850000, got % / %', v_balance, v_status;
  end if;

  select status into v_status
    from public.event_bookings where event_title = 'Bayelsa Oil & Gas Summit';
  if v_status <> 'partial' then
    raise exception 'Summit expected partial, got %', v_status;
  end if;

  select status into v_status
    from public.event_bookings where event_title = 'NCDMB Vendor Retreat';
  if v_status <> 'overdue' then
    raise exception 'NCDMB expected overdue, got %', v_status;
  end if;

  -- 4. Audit trail was written by triggers.
  select count(*) into v_audit from public.audit_log;
  if v_audit < 10 then
    raise exception 'expected audit rows, got %', v_audit;
  end if;

  raise notice 'PASS: % flagged shifts, % audit rows', v_flagged, v_audit;
end;
$$;

-- 5. Append-only guard on shift logs.
do $$
begin
  begin
    update public.generator_logs set dipstick_stop_liters = 1 where anomaly_flag;
    raise exception 'FAIL: shift log update was allowed';
  exception when others then
    if sqlerrm not like '%append-only%' then
      raise;
    end if;
  end;
end;
$$;

do $$
begin
  begin
    delete from public.generator_logs where anomaly_flag;
    raise exception 'FAIL: shift log delete was allowed';
  exception when others then
    if sqlerrm not like '%cannot be deleted%' then
      raise;
    end if;
  end;
end;
$$;

-- 6. Audit log is immutable.
do $$
begin
  begin
    update public.audit_log set detail = 'tampered';
    raise exception 'FAIL: audit update was allowed';
  exception when others then
    if sqlerrm not like '%append-only%' then
      raise;
    end if;
  end;
end;
$$;

-- 7. Generated columns cannot be written directly.
do $$
begin
  begin
    insert into public.diesel_deliveries
      (property_id, liters_supplied, cost_per_liter_ngn, total_cost_ngn, supplier_name,
       waybill_photo_url, logged_by, delivered_at)
    values (
      '9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10', 10, 1000, 1, 'x', 'x',
      (select id from public.user_profiles limit 1), now()
    );
    raise exception 'FAIL: generated column accepted a manual value';
  exception when others then
    if sqlerrm not like '%non-DEFAULT%' and sqlerrm not like '%GENERATED%' then
      raise;
    end if;
  end;
end;
$$;

-- 8. Anomaly reviews: a flagged shift can be closed out, the log is untouched,
--    and the review itself cannot be edited or deleted.
do $$
declare
  v_prop   uuid := '9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10';
  v_log    uuid;
  v_owner  uuid;
  v_before text;
  v_after  text;
  v_outcome text;
  v_liters numeric;
begin
  select id into v_log from public.generator_logs
   where property_id = v_prop and anomaly_flag
   order by start_time desc limit 1;
  select id into v_owner from public.user_profiles
   where property_id = v_prop and role = 'owner_gm' limit 1;

  select to_jsonb(l)::text into v_before from public.generator_logs l where l.id = v_log;

  insert into public.anomaly_reviews
    (property_id, log_id, outcome, note, recovered_liters, reviewed_by)
  values (v_prop, v_log, 'recovered', 'Fuel returned to the tank after the count.',
          12.5, v_owner);

  select to_jsonb(l)::text into v_after from public.generator_logs l where l.id = v_log;
  if v_before <> v_after then
    raise exception 'FAIL: review mutated the shift log';
  end if;

  select review_outcome, recovered_liters into v_outcome, v_liters
    from public.v_generator_log_metrics where id = v_log;
  if v_outcome <> 'recovered' or v_liters <> 12.5 then
    raise exception 'FAIL: view shows % / % litres', v_outcome, v_liters;
  end if;

  begin
    update public.anomaly_reviews set note = 'rewritten' where log_id = v_log;
    raise exception 'FAIL: review update was allowed';
  exception when others then
    if sqlerrm not like '%append-only%' then raise; end if;
  end;

  begin
    delete from public.anomaly_reviews where log_id = v_log;
    raise exception 'FAIL: review delete was allowed';
  exception when others then
    if sqlerrm not like '%append-only%' then raise; end if;
  end;

  raise notice 'PASS: review closed a flag without touching the log';
end;
$$;

-- 9. A review cannot be attached to a clean shift, and 'recovered' must carry litres.
do $$
declare
  v_prop  uuid := '9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10';
  v_clean uuid;
  v_flag  uuid;
  v_owner uuid;
begin
  select id into v_clean from public.generator_logs
   where property_id = v_prop and not anomaly_flag limit 1;
  select id into v_flag from public.generator_logs
   where property_id = v_prop and anomaly_flag limit 1;
  select id into v_owner from public.user_profiles
   where property_id = v_prop and role = 'owner_gm' limit 1;

  begin
    insert into public.anomaly_reviews (property_id, log_id, outcome, note, reviewed_by)
    values (v_prop, v_clean, 'confirmed', 'Trying to review a clean shift.', v_owner);
    raise exception 'FAIL: clean shift accepted a review';
  exception when others then
    if sqlerrm not like '%flagged shift%' then raise; end if;
  end;

  begin
    insert into public.anomaly_reviews (property_id, log_id, outcome, note, reviewed_by)
    values (v_prop, v_flag, 'recovered', 'No litres given on a recovery.', v_owner);
    raise exception 'FAIL: recovered review accepted zero litres';
  exception when check_violation then
    null;
  end;

  raise notice 'PASS: review shape guards hold';
end;
$$;
