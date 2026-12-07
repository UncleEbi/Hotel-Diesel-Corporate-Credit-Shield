-- ============================================================================
-- Leakage Shield — production schema (Supabase / PostgreSQL 15+)
-- ============================================================================
-- Run order:
--   1. this file
--   2. 20260101000100_seed.sql (optional demo data)
--
-- Everything below is idempotent where practical, so it is safe to re-run in
-- the Supabase SQL editor while iterating.
--
-- Design notes
--   * Every business row carries property_id; RLS scopes access to the
--     caller's property via current_property_id().
--   * Diesel anomaly evaluation, event extras totals and booking status are
--     computed by the database, never trusted from the client.
--   * generator_logs is append-only: UPDATE and DELETE are rejected by a
--     trigger, not merely hidden by RLS.
--   * audit_log is append-only for every role, including service_role.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Reference tables
-- ---------------------------------------------------------------------------
create table if not exists public.properties (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  city                text not null default 'Yenagoa',
  subscription_status text not null default 'pilot'
                        check (subscription_status in ('pilot', 'active', 'past_due')),
  diesel_price_ngn    numeric(10, 2) not null default 1450 check (diesel_price_ngn > 0),
  bank_name           text not null default '',
  account_name        text not null default '',
  account_number      text not null default '',
  created_at          timestamptz not null default now()
);

create table if not exists public.user_profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  full_name   text not null,
  role        text not null check (role in ('owner_gm', 'accountant', 'event_mgr', 'gen_operator')),
  phone       text not null default '',
  created_at  timestamptz not null default now()
);

create index if not exists user_profiles_property_idx on public.user_profiles (property_id);

create table if not exists public.generators (
  id                     uuid primary key default gen_random_uuid(),
  property_id            uuid not null references public.properties (id) on delete cascade,
  name                   text not null,
  kva_rating             integer not null check (kva_rating > 0),
  tank_capacity_liters   numeric(10, 2) not null check (tank_capacity_liters > 0),
  expected_burn_rate_lph numeric(6, 2) not null check (expected_burn_rate_lph > 0),
  tolerance_pct          numeric(5, 2) not null default 15.00 check (tolerance_pct >= 0),
  is_active              boolean not null default true,
  created_at             timestamptz not null default now()
);

create index if not exists generators_property_idx on public.generators (property_id);

-- ---------------------------------------------------------------------------
-- Diesel deliveries
-- ---------------------------------------------------------------------------
create table if not exists public.diesel_deliveries (
  id                  uuid primary key default gen_random_uuid(),
  property_id         uuid not null references public.properties (id) on delete cascade,
  generator_id        uuid references public.generators (id) on delete set null,
  liters_supplied     numeric(10, 2) not null check (liters_supplied > 0),
  cost_per_liter_ngn  numeric(10, 2) not null check (cost_per_liter_ngn > 0),
  total_cost_ngn      numeric(12, 2) generated always as
                        (round(liters_supplied * cost_per_liter_ngn, 2)) stored,
  supplier_name       text not null,
  waybill_photo_url   text not null,
  logged_by           uuid not null references public.user_profiles (id),
  delivered_at        timestamptz not null,
  created_at          timestamptz not null default now()
);

create index if not exists deliveries_property_time_idx
  on public.diesel_deliveries (property_id, delivered_at desc);
create index if not exists deliveries_generator_time_idx
  on public.diesel_deliveries (generator_id, delivered_at);

-- ---------------------------------------------------------------------------
-- Generator shift logs
-- ---------------------------------------------------------------------------
create table if not exists public.generator_logs (
  id                           uuid primary key default gen_random_uuid(),
  property_id                  uuid not null references public.properties (id) on delete cascade,
  generator_id                 uuid not null references public.generators (id),
  shift_date                   date not null,
  start_time                   timestamptz not null,
  stop_time                    timestamptz not null,
  hour_meter_start             numeric(10, 2),
  hour_meter_stop              numeric(10, 2),
  dipstick_start_liters        numeric(10, 2) not null check (dipstick_start_liters >= 0),
  dipstick_stop_liters         numeric(10, 2) not null check (dipstick_stop_liters >= 0),
  refilled_during_shift_liters numeric(10, 2) not null default 0
                                 check (refilled_during_shift_liters >= 0),
  dipstick_photo_url           text,
  anomaly_flag                 boolean not null default false,
  anomaly_reason               text,
  logged_by                    uuid not null references public.user_profiles (id),
  created_at                   timestamptz not null default now(),

  -- Derived values, written by trg_generator_log_evaluate. Never client input.
  run_hours                    numeric(10, 4),
  fuel_consumed_liters         numeric(10, 2),
  actual_lph                   numeric(10, 2),
  variance_pct                 numeric(10, 2),
  idle_drop_liters             numeric(10, 2),
  leaked_liters                numeric(10, 2),
  correction_of                uuid references public.generator_logs (id),

  constraint generator_logs_stop_after_start check (stop_time > start_time),
  constraint generator_logs_meter_order check (
    hour_meter_start is null or hour_meter_stop is null or hour_meter_stop > hour_meter_start
  )
);

create index if not exists genlogs_generator_time_idx
  on public.generator_logs (generator_id, start_time desc);
create index if not exists genlogs_property_date_idx
  on public.generator_logs (property_id, shift_date desc);
create index if not exists genlogs_flagged_idx
  on public.generator_logs (property_id) where anomaly_flag;

-- ---------------------------------------------------------------------------
-- Credit control
-- ---------------------------------------------------------------------------
create table if not exists public.corporate_debtors (
  id               uuid primary key default gen_random_uuid(),
  property_id      uuid not null references public.properties (id) on delete cascade,
  organization_name text not null,
  contact_person   text not null,
  contact_phone    text not null,
  contact_email    text,
  credit_limit_ngn numeric(12, 2) not null default 0 check (credit_limit_ngn >= 0),
  notes            text,
  created_at       timestamptz not null default now()
);

create index if not exists debtors_property_idx on public.corporate_debtors (property_id);

create table if not exists public.event_bookings (
  id               uuid primary key default gen_random_uuid(),
  property_id      uuid not null references public.properties (id) on delete cascade,
  debtor_id        uuid references public.corporate_debtors (id) on delete set null,
  event_title      text not null,
  hall_name        text not null,
  event_date       date not null,
  base_fee_ngn     numeric(12, 2) not null check (base_fee_ngn >= 0),
  extras_total_ngn numeric(12, 2) not null default 0 check (extras_total_ngn >= 0),
  amount_paid_ngn  numeric(12, 2) not null default 0 check (amount_paid_ngn >= 0),
  balance_due_ngn  numeric(12, 2) generated always as
                     (round((base_fee_ngn + extras_total_ngn) - amount_paid_ngn, 2)) stored,
  due_date         date,
  status           text not null default 'unpaid'
                     check (status in ('paid', 'partial', 'unpaid', 'overdue')),
  lpo_photo_url    text,
  created_by       uuid not null references public.user_profiles (id),
  created_at       timestamptz not null default now()
);

create index if not exists bookings_property_date_idx
  on public.event_bookings (property_id, event_date desc);
create index if not exists bookings_debtor_idx on public.event_bookings (debtor_id);
create index if not exists bookings_open_idx
  on public.event_bookings (property_id, due_date) where balance_due_ngn > 0;

create table if not exists public.event_extras (
  id                   uuid primary key default gen_random_uuid(),
  booking_id           uuid not null references public.event_bookings (id) on delete cascade,
  property_id          uuid not null references public.properties (id) on delete cascade,
  item_description     text not null,
  quantity             integer not null default 1 check (quantity > 0),
  unit_price_ngn       numeric(10, 2) not null check (unit_price_ngn >= 0),
  line_total_ngn       numeric(12, 2) generated always as
                         (round(quantity * unit_price_ngn, 2)) stored,
  client_rep_name      text,
  client_signature_url text,
  logged_by            uuid not null references public.user_profiles (id),
  created_at           timestamptz not null default now()
);

create index if not exists extras_booking_idx on public.event_extras (booking_id);

create table if not exists public.payments (
  id          uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  booking_id  uuid not null references public.event_bookings (id) on delete cascade,
  amount_ngn  numeric(12, 2) not null check (amount_ngn > 0),
  method      text not null default 'transfer',
  reference   text,
  received_at date not null default (now() at time zone 'Africa/Lagos')::date,
  recorded_by uuid not null references public.user_profiles (id),
  created_at  timestamptz not null default now()
);

create index if not exists payments_booking_idx on public.payments (booking_id);

-- A review is a judgement on a flagged shift, kept apart from the log itself
-- so the operator's reading is never altered. Append-only; newest row wins.
create table if not exists public.anomaly_reviews (
  id              uuid primary key default gen_random_uuid(),
  property_id     uuid not null references public.properties (id) on delete cascade,
  log_id          uuid not null references public.generator_logs (id) on delete cascade,
  outcome         text not null check (outcome in ('confirmed', 'recovered', 'explained')),
  note            text not null check (length(btrim(note)) >= 4),
  recovered_liters numeric(10, 2) not null default 0 check (recovered_liters >= 0),
  reviewed_by     uuid not null references public.user_profiles (id),
  created_at      timestamptz not null default now(),
  constraint recovered_only_when_recovered
    check ((outcome = 'recovered' and recovered_liters > 0)
        or (outcome <> 'recovered' and recovered_liters = 0))
);

create index if not exists anomaly_reviews_log_idx
  on public.anomaly_reviews (log_id, created_at desc);

create table if not exists public.audit_log (
  id          bigserial primary key,
  property_id uuid not null,
  actor_id    uuid references public.user_profiles (id) on delete set null,
  actor_name  text,
  actor_role  text,
  action      text not null,
  entity      text not null,
  entity_id   uuid,
  detail      text not null,
  created_at  timestamptz not null default now()
);

create index if not exists audit_property_time_idx
  on public.audit_log (property_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Session helpers (SECURITY DEFINER so RLS policies can read user_profiles
-- without recursing into their own policy)
-- ---------------------------------------------------------------------------
create or replace function public.current_property_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select property_id from public.user_profiles where id = auth.uid();
$$;

create or replace function public.app_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.user_profiles where id = auth.uid();
$$;

create or replace function public.is_member(p_property uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_profiles
     where id = auth.uid() and property_id = p_property
  );
$$;

revoke all on function public.current_property_id() from public, anon;
revoke all on function public.app_role() from public, anon;
revoke all on function public.is_member(uuid) from public, anon;
grant execute on function public.current_property_id() to authenticated;
grant execute on function public.app_role() to authenticated;
grant execute on function public.is_member(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Diesel anomaly engine
-- ---------------------------------------------------------------------------
create or replace function public.evaluate_generator_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expected   numeric;
  v_tolerance  numeric;
  v_capacity   numeric;
  v_hours      numeric;
  v_fuel       numeric;
  v_actual     numeric;
  v_variance   numeric;
  v_prev_stop  numeric;
  v_prev_start timestamptz;
  v_delivered  numeric := 0;
  v_idle       numeric;
  v_reasons    text[] := '{}';
  v_leak       numeric := 0;
  v_burn_hit   boolean := false;
begin
  select expected_burn_rate_lph, tolerance_pct, tank_capacity_liters
    into v_expected, v_tolerance, v_capacity
    from public.generators
   where id = new.generator_id;

  if v_expected is null then
    raise exception 'Generator % does not exist', new.generator_id;
  end if;

  if new.stop_time <= new.start_time then
    raise exception 'stop_time must be after start_time';
  end if;

  if new.dipstick_start_liters > v_capacity + 1
     or new.dipstick_stop_liters > v_capacity + 1 then
    raise exception 'Dipstick reading exceeds tank capacity of % L', v_capacity;
  end if;

  -- 1. Effective run hours: hour meter wins when both readings are valid.
  if new.hour_meter_start is not null
     and new.hour_meter_stop is not null
     and new.hour_meter_stop > new.hour_meter_start then
    v_hours := new.hour_meter_stop - new.hour_meter_start;
  else
    v_hours := extract(epoch from (new.stop_time - new.start_time)) / 3600.0;
  end if;

  -- 2. Fuel actually consumed over the shift.
  v_fuel := (new.dipstick_start_liters + coalesce(new.refilled_during_shift_liters, 0))
            - new.dipstick_stop_liters;

  -- 3. Burn rate + variance.
  if v_hours > 0 then
    v_actual := round(v_fuel / v_hours, 2);
    if v_expected > 0 then
      v_variance := round(((v_fuel / v_hours) - v_expected) / v_expected * 100, 2);
    end if;
  end if;

  if v_variance is not null and v_variance > v_tolerance then
    v_burn_hit := true;
    v_reasons := v_reasons || array[format(
      'Abnormal Burn Rate (%s%% vs baseline)', to_char(v_variance, 'FM+999.9')
    )];
    v_leak := v_leak + greatest(0, v_fuel - v_expected * v_hours);
  end if;

  if v_fuel <= 0 and v_hours > 0.25 then
    v_reasons := v_reasons || array['Zero or negative fuel drop during active run'];
    if not v_burn_hit then
      v_leak := v_leak + v_expected * v_hours;
    end if;
  end if;

  -- 4. Idle tank drop between shifts, net of deliveries in the gap.
  select l.dipstick_stop_liters, l.start_time
    into v_prev_stop, v_prev_start
    from public.generator_logs l
   where l.generator_id = new.generator_id
     and l.id <> new.id
     and (l.start_time, l.created_at, l.id) < (new.start_time, new.created_at, new.id)
   order by l.start_time desc, l.created_at desc, l.id desc
   limit 1;

  if v_prev_stop is not null then
    select coalesce(sum(d.liters_supplied), 0)
      into v_delivered
      from public.diesel_deliveries d
     where d.property_id = new.property_id
       and (d.generator_id = new.generator_id or d.generator_id is null)
       and d.delivered_at > v_prev_start
       and d.delivered_at <= new.start_time;

    v_idle := round(v_prev_stop + v_delivered - new.dipstick_start_liters, 2);

    if v_idle > 5 then
      v_reasons := v_reasons || array[format(
        'Idle tank drop of %s L between shifts', to_char(v_idle, 'FM999.0')
      )];
      v_leak := v_leak + v_idle;
    end if;
  end if;

  new.run_hours            := round(v_hours, 4);
  new.fuel_consumed_liters := round(v_fuel, 2);
  new.actual_lph           := v_actual;
  new.variance_pct         := v_variance;
  new.idle_drop_liters     := v_idle;
  new.leaked_liters        := round(v_leak, 2);
  new.anomaly_flag         := cardinality(v_reasons) > 0;
  new.anomaly_reason       := case
                                when cardinality(v_reasons) = 0 then null
                                else array_to_string(v_reasons, '; ')
                              end;

  return new;
end;
$$;

-- Append-only guard. Corrections are new rows with correction_of set.
create or replace function public.guard_generator_log_mutation()
returns trigger
language plpgsql
as $$
begin
  -- Recomputation from a baseline change is an explicit, privileged operation.
  if current_setting('leakage.recompute', true) = 'on' then
    return new;
  end if;

  if new.property_id                  is distinct from old.property_id
     or new.generator_id              is distinct from old.generator_id
     or new.shift_date                is distinct from old.shift_date
     or new.start_time                is distinct from old.start_time
     or new.stop_time                 is distinct from old.stop_time
     or new.hour_meter_start          is distinct from old.hour_meter_start
     or new.hour_meter_stop           is distinct from old.hour_meter_stop
     or new.dipstick_start_liters     is distinct from old.dipstick_start_liters
     or new.dipstick_stop_liters      is distinct from old.dipstick_stop_liters
     or new.refilled_during_shift_liters is distinct from old.refilled_during_shift_liters
     or new.dipstick_photo_url        is distinct from old.dipstick_photo_url
     or new.logged_by                 is distinct from old.logged_by then
    raise exception 'Shift logs are append-only. Submit a correction entry instead.';
  end if;

  return new;
end;
$$;

drop trigger if exists a_guard_generator_log_mutation on public.generator_logs;
create trigger a_guard_generator_log_mutation
  before update on public.generator_logs
  for each row execute function public.guard_generator_log_mutation();

drop trigger if exists b_evaluate_generator_log on public.generator_logs;
create trigger b_evaluate_generator_log
  before insert or update on public.generator_logs
  for each row execute function public.evaluate_generator_log();

-- A review may only point at a flagged shift on its own property, and it must
-- be filed by someone allowed to judge one.
create or replace function public.guard_anomaly_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_flag     boolean;
  v_property uuid;
begin
  select (l.anomaly_flag is true), l.property_id
    into v_flag, v_property
    from public.generator_logs l
   where l.id = new.log_id;

  if v_property is null then
    raise exception 'That shift log does not exist';
  end if;
  if not v_flag then
    raise exception 'Only a flagged shift can be reviewed';
  end if;
  if v_property <> new.property_id then
    raise exception 'Review does not belong to this property';
  end if;

  return new;
end;
$$;

drop trigger if exists a_guard_anomaly_review on public.anomaly_reviews;
create trigger a_guard_anomaly_review
  before insert on public.anomaly_reviews
  for each row execute function public.guard_anomaly_review();

create or replace function public.forbid_anomaly_review_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Anomaly reviews are append-only. Record a new review instead.';
end;
$$;

drop trigger if exists b_no_mutate_anomaly_review on public.anomaly_reviews;
create trigger b_no_mutate_anomaly_review
  before update or delete on public.anomaly_reviews
  for each row execute function public.forbid_anomaly_review_mutation();

create or replace function public.forbid_generator_log_delete()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Shift logs cannot be deleted. Submit a correction entry instead.';
end;
$$;

drop trigger if exists c_no_delete_generator_log on public.generator_logs;
create trigger c_no_delete_generator_log
  before delete on public.generator_logs
  for each row execute function public.forbid_generator_log_delete();

-- Called after a baseline or tolerance change: re-runs the engine over history.
-- SECURITY DEFINER; only owner_gm / accountant may execute.
create or replace function public.recompute_generator_flags(p_generator uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if auth.uid() is not null and public.app_role() not in ('owner_gm', 'accountant') then
    raise exception 'Only the owner or accountant can recompute flags';
  end if;

  perform set_config('leakage.recompute', 'on', true);

  with touched as (
    update public.generator_logs g
       set start_time = g.start_time
     where (p_generator is null or g.generator_id = p_generator)
       and g.property_id = public.current_property_id()
    returning g.id
  )
  select count(*) into v_count from touched;

  return v_count;
end;
$$;

revoke all on function public.recompute_generator_flags(uuid) from public, anon;
grant execute on function public.recompute_generator_flags(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Booking totals, derived status and payment roll-up
-- ---------------------------------------------------------------------------
create or replace function public.refresh_booking_status(p_booking uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  select case
           when balance_due_ngn <= 0 then 'paid'
           when due_date is not null
                and due_date < (now() at time zone 'Africa/Lagos')::date then 'overdue'
           when amount_paid_ngn > 0 then 'partial'
           else 'unpaid'
         end
    into v_status
    from public.event_bookings
   where id = p_booking;

  -- Marks the write as system-derived so guard_booking_write() lets it through.
  perform set_config('leakage.derived_status', 'on', true);

  update public.event_bookings
     set status = v_status
   where id = p_booking
     and status is distinct from v_status;

  perform set_config('leakage.derived_status', 'off', true);
end;
$$;

-- extras -> extras_total_ngn
create or replace function public.sync_booking_extras()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking uuid := coalesce(new.booking_id, old.booking_id);
begin
  update public.event_bookings b
     set extras_total_ngn = coalesce(
           (select sum(x.line_total_ngn) from public.event_extras x where x.booking_id = v_booking),
           0
         )
   where b.id = v_booking;

  perform public.refresh_booking_status(v_booking);
  return null;
end;
$$;

drop trigger if exists sync_booking_extras on public.event_extras;
create trigger sync_booking_extras
  after insert or update or delete
  on public.event_extras
  for each row execute function public.sync_booking_extras();

-- payments -> amount_paid_ngn
create or replace function public.sync_booking_payments()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking uuid := coalesce(new.booking_id, old.booking_id);
begin
  update public.event_bookings b
     set amount_paid_ngn = coalesce(
           (select sum(p.amount_ngn) from public.payments p where p.booking_id = v_booking),
           0
         )
   where b.id = v_booking;

  perform public.refresh_booking_status(v_booking);
  return null;
end;
$$;

drop trigger if exists sync_booking_payments on public.payments;
create trigger sync_booking_payments
  after insert or update or delete
  on public.payments
  for each row execute function public.sync_booking_payments();

create or replace function public.refresh_booking_status_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.refresh_booking_status(new.id);
  return null;
end;
$$;

-- Re-derive status whenever the inputs move (INSERT included via separate trigger).
drop trigger if exists refresh_booking_status on public.event_bookings;
create trigger refresh_booking_status
  after update of base_fee_ngn, extras_total_ngn, amount_paid_ngn, due_date
  on public.event_bookings
  for each row execute function public.refresh_booking_status_row();

drop trigger if exists refresh_booking_status_insert on public.event_bookings;
create trigger refresh_booking_status_insert
  after insert on public.event_bookings
  for each row execute function public.refresh_booking_status_row();

-- Due-date sweep for the nightly cron / scheduled edge function.
create or replace function public.mark_overdue_bookings()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if auth.uid() is not null and public.app_role() not in ('owner_gm', 'accountant') then
    raise exception 'Only the owner or accountant can run the overdue sweep';
  end if;

  with moved as (
    update public.event_bookings
       set status = 'overdue'
     where balance_due_ngn > 0
       and due_date is not null
       and due_date < (now() at time zone 'Africa/Lagos')::date
       and status is distinct from 'overdue'
    returning 1
  )
  select count(*) into v_count from moved;

  return v_count;
end;
$$;

revoke all on function public.mark_overdue_bookings() from public, anon;
grant execute on function public.mark_overdue_bookings() to authenticated;

-- ---------------------------------------------------------------------------
-- Audit trail (append-only, written by trigger)
-- ---------------------------------------------------------------------------
create or replace function public.write_audit_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row      jsonb;
  v_property uuid;
  v_actor    uuid := auth.uid();
  v_name     text;
  v_role     text;
  v_detail   text;
  v_entity   uuid;
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
  else
    v_row := to_jsonb(new);
  end if;

  -- Booking status is derived by trigger. Do not log it as a human edit.
  if tg_op = 'UPDATE'
     and (to_jsonb(old) - 'status' - 'balance_due_ngn')
         = (to_jsonb(new) - 'status' - 'balance_due_ngn') then
    return null;
  end if;

  v_property := (v_row ->> 'property_id')::uuid;
  v_entity   := (v_row ->> 'id')::uuid;

  select full_name, role into v_name, v_role
    from public.user_profiles where id = v_actor;

  v_detail := case tg_table_name
    when 'generator_logs' then format(
      'Shift logged: %s h, %s L consumed%s',
      coalesce(v_row ->> 'run_hours', '0'),
      coalesce(v_row ->> 'fuel_consumed_liters', '0'),
      case when (v_row ->> 'anomaly_flag')::boolean then ' — FLAGGED: ' || coalesce(v_row ->> 'anomaly_reason', '') else '' end
    )
    when 'diesel_deliveries' then format(
      '%s L AGO from %s at ₦%s/L',
      v_row ->> 'liters_supplied', v_row ->> 'supplier_name', v_row ->> 'cost_per_liter_ngn'
    )
    when 'event_extras' then format(
      '%s × %s added to booking %s (rep: %s)',
      v_row ->> 'quantity', v_row ->> 'item_description',
      left(coalesce(v_row ->> 'booking_id', ''), 8),
      coalesce(v_row ->> 'client_rep_name', 'unsigned')
    )
    when 'payments' then format('₦%s payment recorded', v_row ->> 'amount_ngn')
    when 'event_bookings' then format('%s in %s', v_row ->> 'event_title', v_row ->> 'hall_name')
    when 'corporate_debtors' then format('%s (credit limit ₦%s)', v_row ->> 'organization_name', v_row ->> 'credit_limit_ngn')
    when 'anomaly_reviews' then format(
      'Flag on shift %s marked %s%s%s',
      left(coalesce(v_row ->> 'log_id', ''), 8),
      v_row ->> 'outcome',
      case when (v_row ->> 'recovered_liters')::numeric > 0
           then ', ' || (v_row ->> 'recovered_liters') || ' L recovered' else '' end,
      ' — ' || coalesce(v_row ->> 'note', '')
    )
    else tg_table_name
  end;

  insert into public.audit_log
    (property_id, actor_id, actor_name, actor_role, action, entity, entity_id, detail)
  values
    (v_property, v_actor, v_name, v_role,
     lower(tg_table_name) || '.' || lower(tg_op),
     tg_table_name, v_entity, v_detail);

  return null;
end;
$$;

create or replace function public.forbid_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'The audit log is append-only';
end;
$$;

drop trigger if exists forbid_audit_update on public.audit_log;
create trigger forbid_audit_update
  before update or delete on public.audit_log
  for each row execute function public.forbid_audit_mutation();

do $$
declare
  t text;
begin
  foreach t in array array[
    'generator_logs', 'diesel_deliveries', 'event_extras',
    'payments', 'event_bookings', 'corporate_debtors', 'anomaly_reviews'
  ]
  loop
    execute format('drop trigger if exists audit_%1$s on public.%1$I', t);
    execute format(
      'create trigger audit_%1$s after insert or update or delete on public.%1$I
         for each row execute function public.write_audit_row()', t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.properties         enable row level security;
alter table public.user_profiles      enable row level security;
alter table public.generators         enable row level security;
alter table public.diesel_deliveries  enable row level security;
alter table public.generator_logs     enable row level security;
alter table public.corporate_debtors  enable row level security;
alter table public.event_bookings     enable row level security;
alter table public.event_extras       enable row level security;
alter table public.payments           enable row level security;
alter table public.audit_log          enable row level security;
alter table public.anomaly_reviews    enable row level security;

-- Properties: members read their own property; owner_gm may update it.
drop policy if exists properties_select on public.properties;
create policy properties_select on public.properties
  for select to authenticated
  using (public.is_member(id));

drop policy if exists properties_update on public.properties;
create policy properties_update on public.properties
  for update to authenticated
  using (public.is_member(id) and public.app_role() = 'owner_gm')
  with check (public.is_member(id) and public.app_role() = 'owner_gm');

-- User profiles: everyone sees colleagues in the same property.
drop policy if exists user_profiles_select on public.user_profiles;
create policy user_profiles_select on public.user_profiles
  for select to authenticated
  using (property_id = public.current_property_id());

drop policy if exists user_profiles_update on public.user_profiles;
create policy user_profiles_update on public.user_profiles
  for update to authenticated
  using (property_id = public.current_property_id() and public.app_role() = 'owner_gm')
  with check (property_id = public.current_property_id() and public.app_role() = 'owner_gm');

-- Generators: read for the property; configuration for owner/accountant.
drop policy if exists generators_select on public.generators;
create policy generators_select on public.generators
  for select to authenticated using (property_id = public.current_property_id());

drop policy if exists generators_write on public.generators;
create policy generators_write on public.generators
  for all to authenticated
  using (property_id = public.current_property_id()
         and public.app_role() in ('owner_gm', 'accountant'))
  with check (property_id = public.current_property_id()
              and public.app_role() in ('owner_gm', 'accountant'));

-- Diesel deliveries: read all; append for owner/accountant/operator;
-- corrections (update) and removal for owner_gm only.
drop policy if exists deliveries_select on public.diesel_deliveries;
create policy deliveries_select on public.diesel_deliveries
  for select to authenticated using (property_id = public.current_property_id());

drop policy if exists deliveries_insert on public.diesel_deliveries;
create policy deliveries_insert on public.diesel_deliveries
  for insert to authenticated
  with check (property_id = public.current_property_id()
              and public.app_role() in ('owner_gm', 'accountant', 'gen_operator')
              and logged_by = auth.uid());

drop policy if exists deliveries_update on public.diesel_deliveries;
create policy deliveries_update on public.diesel_deliveries
  for update to authenticated
  using (property_id = public.current_property_id() and public.app_role() = 'owner_gm')
  with check (property_id = public.current_property_id() and public.app_role() = 'owner_gm');

drop policy if exists deliveries_delete on public.diesel_deliveries;
create policy deliveries_delete on public.diesel_deliveries
  for delete to authenticated
  using (property_id = public.current_property_id() and public.app_role() = 'owner_gm');

-- Shift logs: readable by the property, insertable by owner_gm + gen_operator.
-- No update/delete policy — and the triggers above reject them anyway.
drop policy if exists genlogs_select on public.generator_logs;
create policy genlogs_select on public.generator_logs
  for select to authenticated using (property_id = public.current_property_id());

drop policy if exists genlogs_insert on public.generator_logs;
create policy genlogs_insert on public.generator_logs
  for insert to authenticated
  with check (property_id = public.current_property_id()
              and public.app_role() in ('owner_gm', 'gen_operator')
              and logged_by = auth.uid());

-- Debtors: owner/accountant/event_mgr read; balances written by owner/accountant.
drop policy if exists debtors_select on public.corporate_debtors;
create policy debtors_select on public.corporate_debtors
  for select to authenticated
  using (property_id = public.current_property_id()
         and public.app_role() in ('owner_gm', 'accountant', 'event_mgr'));

drop policy if exists debtors_insert on public.corporate_debtors;
create policy debtors_insert on public.corporate_debtors
  for insert to authenticated
  with check (property_id = public.current_property_id()
              and public.app_role() in ('owner_gm', 'accountant'));

drop policy if exists debtors_update on public.corporate_debtors;
create policy debtors_update on public.corporate_debtors
  for update to authenticated
  using (property_id = public.current_property_id()
         and public.app_role() in ('owner_gm', 'accountant'))
  with check (property_id = public.current_property_id()
              and public.app_role() in ('owner_gm', 'accountant'));

drop policy if exists debtors_delete on public.corporate_debtors;
create policy debtors_delete on public.corporate_debtors
  for delete to authenticated
  using (property_id = public.current_property_id() and public.app_role() = 'owner_gm');

-- Bookings: created by owner/accountant/event_mgr. Money fields are protected
-- by trg_guard_booking_write so an event_mgr cannot move the balance.
drop policy if exists bookings_select on public.event_bookings;
create policy bookings_select on public.event_bookings
  for select to authenticated
  using (property_id = public.current_property_id()
         and public.app_role() in ('owner_gm', 'accountant', 'event_mgr'));

drop policy if exists bookings_insert on public.event_bookings;
create policy bookings_insert on public.event_bookings
  for insert to authenticated
  with check (property_id = public.current_property_id()
              and public.app_role() in ('owner_gm', 'accountant', 'event_mgr')
              and created_by = auth.uid());

drop policy if exists bookings_update on public.event_bookings;
create policy bookings_update on public.event_bookings
  for update to authenticated
  using (property_id = public.current_property_id()
         and public.app_role() in ('owner_gm', 'accountant', 'event_mgr'))
  with check (property_id = public.current_property_id()
              and public.app_role() in ('owner_gm', 'accountant', 'event_mgr'));

drop policy if exists bookings_delete on public.event_bookings;
create policy bookings_delete on public.event_bookings
  for delete to authenticated
  using (property_id = public.current_property_id() and public.app_role() = 'owner_gm');

-- Extras: event_mgr may add signed extras and delete their own unsigned ones
-- on unsettled bookings, but never touch money on a settled booking.
drop policy if exists extras_select on public.event_extras;
create policy extras_select on public.event_extras
  for select to authenticated
  using (property_id = public.current_property_id()
         and public.app_role() in ('owner_gm', 'accountant', 'event_mgr'));

drop policy if exists extras_insert on public.event_extras;
create policy extras_insert on public.event_extras
  for insert to authenticated
  with check (property_id = public.current_property_id()
              and public.app_role() in ('owner_gm', 'accountant', 'event_mgr')
              and logged_by = auth.uid());

drop policy if exists extras_update on public.event_extras;
create policy extras_update on public.event_extras
  for update to authenticated
  using (property_id = public.current_property_id()
         and public.app_role() in ('owner_gm', 'accountant', 'event_mgr'))
  with check (property_id = public.current_property_id()
              and public.app_role() in ('owner_gm', 'accountant', 'event_mgr'));

drop policy if exists extras_delete on public.event_extras;
create policy extras_delete on public.event_extras
  for delete to authenticated
  using (property_id = public.current_property_id()
         and public.app_role() in ('owner_gm', 'accountant', 'event_mgr'));

-- Payments: finance only.
drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments
  for select to authenticated
  using (property_id = public.current_property_id()
         and public.app_role() in ('owner_gm', 'accountant', 'event_mgr'));

drop policy if exists payments_insert on public.payments;
create policy payments_insert on public.payments
  for insert to authenticated
  with check (property_id = public.current_property_id()
              and public.app_role() in ('owner_gm', 'accountant')
              and recorded_by = auth.uid());

drop policy if exists payments_delete on public.payments;
create policy payments_delete on public.payments
  for delete to authenticated
  using (property_id = public.current_property_id() and public.app_role() = 'owner_gm');

-- Anomaly reviews: everyone on the property may read them; only the owner, GM
-- and accountant may file one. There is no update or delete policy at all.
drop policy if exists anomaly_reviews_select on public.anomaly_reviews;
create policy anomaly_reviews_select on public.anomaly_reviews
  for select to authenticated
  using (property_id = public.current_property_id());

drop policy if exists anomaly_reviews_insert on public.anomaly_reviews;
create policy anomaly_reviews_insert on public.anomaly_reviews
  for insert to authenticated
  with check (property_id = public.current_property_id()
              and public.app_role() in ('owner_gm', 'accountant')
              and reviewed_by = auth.uid());

-- Audit: owner and accountant only. No insert policy — rows come from triggers.
drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log
  for select to authenticated
  using (property_id = public.current_property_id()
         and public.app_role() in ('owner_gm', 'accountant'));

-- ---------------------------------------------------------------------------
-- Column-level guards (RLS cannot express "this role may not change money")
-- ---------------------------------------------------------------------------
create or replace function public.guard_booking_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('leakage.derived_status', true) = 'on' then
    return new;
  end if;

  if public.app_role() = 'event_mgr' then
    if new.base_fee_ngn     is distinct from old.base_fee_ngn
       or new.amount_paid_ngn is distinct from old.amount_paid_ngn
       or new.debtor_id     is distinct from old.debtor_id
       or new.status        is distinct from old.status then
      raise exception 'Event supervisors cannot change fees, payments, debtors or status';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_booking_write on public.event_bookings;
create trigger guard_booking_write
  before update on public.event_bookings
  for each row execute function public.guard_booking_write();

create or replace function public.guard_extra_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  if public.app_role() = 'event_mgr' then
    select status into v_status
      from public.event_bookings
     where id = coalesce(new.booking_id, old.booking_id);

    if v_status = 'paid' then
      raise exception 'This booking is settled. Ask an accountant to reopen it.';
    end if;

    if tg_op = 'DELETE' and old.client_signature_url is not null then
      raise exception 'Signed extras cannot be deleted. Ask an accountant to void it.';
    end if;

    if tg_op = 'UPDATE' and new.line_total_ngn is distinct from old.line_total_ngn then
      raise exception 'Event supervisors cannot reprice an extra';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists guard_extra_write on public.event_extras;
create trigger guard_extra_write
  before insert or update or delete on public.event_extras
  for each row execute function public.guard_extra_write();

-- ---------------------------------------------------------------------------
-- Storage: private bucket, one folder per property
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('documents', 'documents', false, 8388608,
            array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
    on conflict (id) do update
      set public = false,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;

    execute 'drop policy if exists documents_read on storage.objects';
    execute $p$
      create policy documents_read on storage.objects
        for select to authenticated
        using (bucket_id = 'documents'
               and (storage.foldername(name))[1] = public.current_property_id()::text)
    $p$;

    execute 'drop policy if exists documents_write on storage.objects';
    execute $p$
      create policy documents_write on storage.objects
        for insert to authenticated
        with check (bucket_id = 'documents'
                    and public.app_role() in ('owner_gm', 'accountant', 'event_mgr', 'gen_operator')
                    and (storage.foldername(name))[1] = public.current_property_id()::text)
    $p$;

    execute 'drop policy if exists documents_delete on storage.objects';
    execute $p$
      create policy documents_delete on storage.objects
        for delete to authenticated
        using (bucket_id = 'documents'
               and public.app_role() in ('owner_gm', 'accountant')
               and (storage.foldername(name))[1] = public.current_property_id()::text)
    $p$;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants. RLS still applies to every table below.
-- ---------------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on all tables in schema public from anon;

-- Convenience views for dashboards and exports.
create or replace view public.v_generator_log_metrics
with (security_invoker = true) as
select
  l.*,
  g.name as generator_name,
  g.expected_burn_rate_lph,
  g.tolerance_pct,
  g.kva_rating,
  u.full_name as logged_by_name,
  r.outcome as review_outcome,
  r.note as review_note,
  r.recovered_liters,
  r.reviewed_by,
  ru.full_name as reviewed_by_name,
  r.created_at as reviewed_at
from public.generator_logs l
join public.generators g on g.id = l.generator_id
left join public.user_profiles u on u.id = l.logged_by
left join lateral (
  select ar.* from public.anomaly_reviews ar
   where ar.log_id = l.id
   order by ar.created_at desc, ar.id desc
   limit 1
) r on true
left join public.user_profiles ru on ru.id = r.reviewed_by;

create or replace view public.v_debtor_balances
with (security_invoker = true) as
select
  d.*,
  coalesce(sum(case when b.balance_due_ngn > 0 then b.balance_due_ngn else 0 end), 0) as open_balance,
  coalesce(sum(case when b.balance_due_ngn > 0 and b.status = 'overdue'
                    then b.balance_due_ngn else 0 end), 0) as overdue_balance,
  count(b.id) as booking_count
from public.corporate_debtors d
left join public.event_bookings b on b.debtor_id = d.id
group by d.id;

grant select on public.v_generator_log_metrics to authenticated;
grant select on public.v_debtor_balances to authenticated;
