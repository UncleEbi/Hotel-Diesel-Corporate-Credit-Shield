-- ============================================================================
-- Leakage Shield — demo seed (Yenagoa pilot property)
-- ============================================================================
-- Run AFTER 20260101000000_schema.sql.
--
-- Auth users are NOT created here: Supabase's auth schema refuses direct
-- inserts in a normal project. Instead:
--   1. Create four users in Authentication > Users (see docs/SUPABASE.md).
--   2. Replace the five UUIDs in the `users` CTE below (or keep them and use
--      "Add user" with an explicit UUID via the Admin API).
--   3. Run this file. It links profiles to those auth ids.
--
-- If you would rather skip Auth while designing, the DEMO_USERS block at the
-- bottom can attach profiles to already-seeded auth users only. Nothing here
-- ever writes to auth.users.
-- ============================================================================

begin;

-- Fixed ids keep re-runs idempotent and match the client demo dataset.
-- Replace with your own auth user ids before running in production.
do $$
declare
  v_property uuid := '9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10';
  v_owner    uuid := '11111111-1111-4111-8111-111111111111';
  v_acct     uuid := '22222222-2222-4222-8222-222222222222';
  v_event    uuid := '33333333-3333-4333-8333-333333333333';
  v_op       uuid := '44444444-4444-4444-8444-444444444444';
  v_main     uuid := 'a1000000-0000-4000-8000-000000000001';
  v_backup   uuid := 'a1000000-0000-4000-8000-000000000002';
  v_ngo      uuid := 'c1000000-0000-4000-8000-000000000001';
  v_ncdmb    uuid := 'c1000000-0000-4000-8000-000000000002';
  v_spdc     uuid := 'c1000000-0000-4000-8000-000000000003';
  v_moh      uuid := 'c1000000-0000-4000-8000-000000000004';
  v_zenith   uuid := 'c1000000-0000-4000-8000-000000000005';
  v_coop     uuid := 'c1000000-0000-4000-8000-000000000006';
  v_b1       uuid := 'e1000000-0000-4000-8000-000000000001';
  v_b2       uuid := 'e1000000-0000-4000-8000-000000000002';
  v_b3       uuid := 'e1000000-0000-4000-8000-000000000003';
  v_b4       uuid := 'e1000000-0000-4000-8000-000000000004';
  v_b5       uuid := 'e1000000-0000-4000-8000-000000000005';
  v_b6       uuid := 'e1000000-0000-4000-8000-000000000006';
  v_b7       uuid := 'e1000000-0000-4000-8000-000000000007';
  v_b8       uuid := 'e1000000-0000-4000-8000-000000000008';
  v_today    date := (now() at time zone 'Africa/Lagos')::date;
  v_available uuid[];
begin
  insert into public.properties
    (id, name, city, subscription_status, diesel_price_ngn, bank_name, account_name, account_number, created_at)
  values
    (v_property, 'Riverside Court Hotel & Event Centre', 'Yenagoa', 'pilot', 1450,
     'Zenith Bank', 'Riverside Court Hospitality Ltd', '1014728833', now() - interval '120 days')
  on conflict (id) do nothing;

  -- Attach profiles only to auth users that actually exist.
  select array_agg(id) into v_available
    from auth.users
   where id in (v_owner, v_acct, v_event, v_op);

  if v_available is not null then
    insert into public.user_profiles (id, property_id, full_name, role, phone)
    select u.id, v_property, d.full_name, d.role, d.phone
      from (values
        (v_owner, 'Ebiere Brisibe',  'owner_gm',     '0803 411 9082'),
        (v_acct,  'Tunde Adeyemi',   'accountant',   '0806 552 7719'),
        (v_event, 'Ngozi Eze',       'event_mgr',    '0705 338 4420'),
        (v_op,    'Samuel Idowu',    'gen_operator', '0814 220 6653')
      ) as d(id, full_name, role, phone)
      join auth.users u on u.id = d.id
    on conflict (id) do update
      set property_id = excluded.property_id,
          full_name   = excluded.full_name,
          role        = excluded.role,
          phone       = excluded.phone;
  end if;

  -- If no auth users were seeded, profiles cannot be created (FK to auth.users).
  -- Diesel history below still seeds with a NULL-safe fallback for logged_by.
  if v_available is null then
    raise notice 'No matching auth users found. Create the four demo users, then re-run this seed.';
  end if;

  insert into public.generators
    (id, property_id, name, kva_rating, tank_capacity_liters, expected_burn_rate_lph, tolerance_pct, is_active)
  values
    (v_main,   v_property, '250kVA Mikano Main', 250, 600, 32.0, 15.0, true),
    (v_backup, v_property, '100kVA Perkins Backup', 100, 250, 14.5, 15.0, true)
  on conflict (id) do nothing;

  if v_available is null then
    -- Nothing further can be seeded without a valid logged_by / created_by.
    raise notice 'Seed stopped before transactional data: needs at least one user profile.';
    return;
  end if;

  -- ---------------------------------------------------------------- deliveries
  insert into public.diesel_deliveries
    (property_id, generator_id, liters_supplied, cost_per_liter_ngn, supplier_name,
     waybill_photo_url, logged_by, delivered_at, created_at)
  values
    (v_property, v_main,   500, 1445, 'NNPC Retail — Yenagoa Depot',
      'demo://waybill/nnpc-500l', v_op, (v_today - 12) + time '11:20', now() - interval '12 days'),
    (v_property, v_main,   290, 1462, 'Aiteo Energy Services',
      'demo://waybill/aiteo-290l', v_op, (v_today - 11) + time '11:00', now() - interval '11 days'),
    (v_property, v_main,   300, 1472, 'Bayelsa Petro Link',
      'demo://waybill/bayelsa-300l', v_op, (v_today - 7) + time '11:00', now() - interval '7 days'),
    (v_property, v_main,   250, 1486, 'NNPC Retail — Yenagoa Depot',
      'demo://waybill/nnpc-250l', v_op, (v_today - 4) + time '11:00', now() - interval '4 days'),
    (v_property, v_main,   200, 1490, 'Aiteo Energy Services',
      'demo://waybill/aiteo-200l', v_op, (v_today - 2) + time '11:00', now() - interval '2 days'),
    (v_property, v_backup, 210, 1460, 'NNPC Retail — Yenagoa Depot',
      'demo://waybill/nnpc-210l', v_op, (v_today - 12) + time '05:30', now() - interval '12 days'),
    (v_property, v_backup,  80, 1478, 'Aiteo Energy Services',
      'demo://waybill/aiteo-80l', v_op, (v_today - 6) + time '05:30', now() - interval '6 days'),
    (v_property, v_backup,  30, 1495, 'Bayelsa Petro Link',
      'demo://waybill/bayelsa-30l', v_op, (v_today - 3) + time '05:30', now() - interval '3 days'),
    (v_property, v_main,   200, 1510, 'NNPC Retail — Yenagoa Depot',
      'demo://waybill/nnpc-200l', v_op, v_today + time '09:00', now());

  -- ------------------------------------------------------------- shift logs
  -- Deliberately seeded leaks: idle drop, abnormal burn, zero drop.
  insert into public.generator_logs
    (property_id, generator_id, shift_date, start_time, stop_time, hour_meter_start,
     hour_meter_stop, dipstick_start_liters, dipstick_stop_liters,
     refilled_during_shift_liters, dipstick_photo_url, logged_by, created_at)
  values
    -- Main generator, continuous tank ledger
    (v_property, v_main, v_today - 12, (v_today - 12) + time '18:00', (v_today - 12) + time '23:30',
      1240.0, 1245.5, 256, 80,  0, 'demo://dipstick/80l',  v_op, now() - interval '12 days'),
    (v_property, v_main, v_today - 11, (v_today - 11) + time '18:00', (v_today - 11) + time '23:00',
      1245.5, 1250.5, 342, 182, 0, 'demo://dipstick/182l', v_op, now() - interval '11 days'), -- +28 L idle
    (v_property, v_main, v_today - 7,  (v_today - 7)  + time '18:00', (v_today - 7)  + time '23:00',
      1256.0, 1261.0, 482, 322, 0, 'demo://dipstick/322l', v_op, now() - interval '7 days'),
    (v_property, v_main, v_today - 4,  (v_today - 4)  + time '18:00', (v_today - 3)  + time '01:00',
      1268.0, 1275.0, 572, 300, 0, 'demo://dipstick/300l', v_op, now() - interval '4 days'), -- +21.4%
    (v_property, v_main, v_today - 2,  (v_today - 2)  + time '19:00', (v_today - 2)  + time '22:00',
      1281.0, 1284.0, 500, 500, 0, 'demo://dipstick/500l', v_op, now() - interval '2 days'), -- zero drop
    (v_property, v_main, v_today - 1,  (v_today - 1)  + time '18:00', (v_today - 1)  + time '23:00',
      1290.0, 1295.0, 500, 340, 0, 'demo://dipstick/340l', v_op, now() - interval '1 day'),
    -- Backup generator
    (v_property, v_backup, v_today - 12, (v_today - 12) + time '07:00', (v_today - 12) + time '10:00',
      860.0, 863.0, 210, 166.5, 0, 'demo://dipstick/166l', v_op, now() - interval '12 days'),
    (v_property, v_backup, v_today - 6,  (v_today - 6)  + time '06:30', (v_today - 6)  + time '09:30',
      880.0, 883.0, 246.5, 203, 0, 'demo://dipstick/203l', v_op, now() - interval '6 days'),
    (v_property, v_backup, v_today - 1,  (v_today - 1)  + time '07:00', (v_today - 1)  + time '10:30',
      890.0, 893.5, 233, 161.25, 0, 'demo://dipstick/161l', v_op, now() - interval '1 day'); -- +41.4%

  -- ------------------------------------------------------------------ debtors
  insert into public.corporate_debtors
    (id, property_id, organization_name, contact_person, contact_phone, contact_email, credit_limit_ngn, notes)
  values
    (v_ngo,    v_property, 'Bayelsa Rural Water Initiative', 'Dr. Perekeme Agbe',   '0803 456 7890', 'p.agbe@brwi-ngo.org',        1500000, 'NGO. LPO signed by programme director.'),
    (v_ncdmb,  v_property, 'NCDMB Vendors Association',       'Mrs. Ibifuro George', '0805 222 1188', 'accounts@ncdmb-vendors.ng',  2000000, 'Corporate body. Requires LPO on every invoice.'),
    (v_spdc,   v_property, 'SPDC Wellness Club',              'Emeka Nwosu',         '0807 990 1122', 'e.nwosu@spdc-club.ng',       3000000, 'Pays by cheque within 7 days.'),
    (v_moh,    v_property, 'Bayelsa State Ministry of Health', 'Mrs. Blessing Odi',  '0809 771 3344', null,                         2500000, 'Government. Monthly warrant cycle.'),
    (v_zenith, v_property, 'Zenith Energy Services Ltd',      'Chinedu Obi',         '0813 615 2200', 'chinedu@zenithenergy.ng',    1000000, 'Oil servicing firm. 14-day terms.'),
    (v_coop,   v_property, 'Tombia Fisheries Cooperative',    'Mrs. Ebi Angaye',     '0703 448 9012', null,                          400000, 'Two failed promises to pay.')
  on conflict (id) do nothing;

  -- ----------------------------------------------------------------- bookings
  insert into public.event_bookings
    (id, property_id, debtor_id, event_title, hall_name, event_date, base_fee_ngn,
     extras_total_ngn, amount_paid_ngn, due_date, status, lpo_photo_url, created_by, created_at)
  values
    (v_b1, v_property, v_ngo,    'Rivers of Hope NGO Seminar',  'Okaka Hall',       v_today - 38, 1200000, 0, 0, v_today - 20, 'unpaid', 'demo://lpo/brwi',  v_event, now() - interval '58 days'),
    (v_b2, v_property, v_ncdmb,  'NCDMB Vendor Retreat',        'Grand Ballroom',   v_today - 45, 2500000, 0, 0, v_today - 30, 'unpaid', 'demo://lpo/ncdmb', v_event, now() - interval '65 days'),
    (v_b3, v_property, v_spdc,   'SPDC Wellness Club Dinner',   'Riverside Terrace', v_today - 12, 850000, 0, 0, v_today - 5,  'unpaid', null,               v_event, now() - interval '32 days'),
    (v_b4, v_property, v_moh,    'Ministry of Health Q4 Review', 'Okaka Hall',      v_today - 2,  1450000, 0, 0, v_today + 12, 'unpaid', 'demo://lpo/moh',   v_event, now() - interval '22 days'),
    (v_b5, v_property, null,     'Ebi & Tare Wedding Reception', 'Grand Ballroom',  v_today - 18, 1800000, 0, 0, v_today - 10, 'unpaid', null,               v_event, now() - interval '38 days'),
    (v_b6, v_property, v_ncdmb,  'Bayelsa Oil & Gas Summit',    'Grand Ballroom',   v_today + 9,  3200000, 0, 0, v_today + 20, 'unpaid', 'demo://lpo/summit', v_event, now() - interval '20 days'),
    (v_b7, v_property, v_coop,   'Fisheries Co-op AGM',         'Okaka Hall',       v_today - 70, 320000,  0, 0, v_today - 60, 'unpaid', null,               v_event, now() - interval '90 days'),
    (v_b8, v_property, v_zenith, 'Zenith Energy Staff Party',   'Riverside Terrace', v_today - 100, 780000, 0, 0, v_today - 85, 'unpaid', null,               v_event, now() - interval '120 days')
  on conflict (id) do nothing;

  -- ------------------------------------------------------------------- extras
  insert into public.event_extras
    (booking_id, property_id, item_description, quantity, unit_price_ngn,
     client_rep_name, client_signature_url, logged_by, created_at)
  values
    (v_b1, v_property, 'Extra generator hours (evening extension)', 8,  25000, 'Dr. Perekeme Agbe',  'demo://signature/agbe',  v_event, now() - interval '30 days'),
    (v_b1, v_property, 'PA system & wireless microphones',           1,  85000, 'Dr. Perekeme Agbe',  'demo://signature/agbe',  v_event, now() - interval '29 days'),
    (v_b1, v_property, 'Catering add-on — jollof & small chops',     50, 4500,  'Dr. Perekeme Agbe',  'demo://signature/agbe',  v_event, now() - interval '28 days'),
    (v_b4, v_property, 'Extra generator hours (standby)',            6,  25000, 'Mrs. Blessing Odi',  'demo://signature/odi',   v_event, now() - interval '2 days'),
    (v_b4, v_property, 'Projector & screen hire',                    1,  75000, 'Mrs. Blessing Odi',  null,                     v_event, now() - interval '2 days'),
    (v_b5, v_property, 'Extra generator hours (late reception)',     10, 25000, 'Tare Douye',         'demo://signature/douye', v_event, now() - interval '18 days'),
    (v_b5, v_property, 'Chair damage — 4 pieces',                    4,  15000, 'Tare Douye',         'demo://signature/douye', v_event, now() - interval '18 days'),
    (v_b2, v_property, 'Additional security for LPO guests',         1,  40000, 'Mrs. Ibifuro George', null,                    v_event, now() - interval '40 days'),
    (v_b8, v_property, 'Generator hours beyond package',             3,  20000, 'Chinedu Obi',        null,                     v_event, now() - interval '98 days');

  -- ----------------------------------------------------------------- payments
  insert into public.payments
    (property_id, booking_id, amount_ngn, method, reference, received_at, recorded_by, created_at)
  values
    (v_property, v_b1,  600000, 'transfer', 'ZEN-4471',  v_today - 36,  v_acct, now() - interval '36 days'),
    (v_property, v_b1,  400000, 'transfer', 'ZEN-4610',  v_today - 25,  v_acct, now() - interval '25 days'),
    (v_property, v_b2, 1000000, 'cheque',   'CHQ-008812', v_today - 41, v_acct, now() - interval '41 days'),
    (v_property, v_b3,  850000, 'transfer', 'GTB-90331', v_today - 8,   v_acct, now() - interval '8 days'),
    (v_property, v_b4,  500000, 'transfer', 'UBA-77420', v_today - 3,   v_acct, now() - interval '3 days'),
    (v_property, v_b5, 2110000, 'transfer', 'ZEN-5120',  v_today - 16,  v_acct, now() - interval '16 days'),
    (v_property, v_b6, 1500000, 'transfer', 'ZEN-5218',  v_today - 4,   v_acct, now() - interval '4 days'),
    (v_property, v_b8,  100000, 'cash',     'REC-0091',  v_today - 90,  v_acct, now() - interval '90 days');

  raise notice 'Leakage Shield demo seed complete for property %', v_property;
end;
$$;

commit;

-- Nudge any invoices that are past due into 'overdue' (normally a nightly job).
select public.mark_overdue_bookings();
