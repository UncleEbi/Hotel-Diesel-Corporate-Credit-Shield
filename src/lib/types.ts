export type Role = "owner_gm" | "accountant" | "event_mgr" | "gen_operator";
export type SubscriptionStatus = "pilot" | "active" | "past_due";
export type BookingStatus = "paid" | "partial" | "unpaid" | "overdue";

export interface Property {
  id: string;
  name: string;
  city: string;
  subscription_status: SubscriptionStatus;
  diesel_price_ngn: number;
  bank_name: string;
  account_name: string;
  account_number: string;
  created_at: string;
}

export interface UserProfile {
  id: string;
  property_id: string;
  full_name: string;
  role: Role;
  phone: string;
  created_at: string;
}

export interface Generator {
  id: string;
  property_id: string;
  name: string;
  kva_rating: number;
  tank_capacity_liters: number;
  expected_burn_rate_lph: number;
  tolerance_pct: number;
  is_active: number;
}

export interface DieselDelivery {
  id: string;
  property_id: string;
  generator_id: string | null;
  liters_supplied: number;
  cost_per_liter_ngn: number;
  total_cost_ngn: number;
  supplier_name: string;
  waybill_photo_url: string;
  logged_by: string;
  delivered_at: string;
  created_at: string;
  generator_name?: string | null;
  logged_by_name?: string | null;
}

export interface GeneratorLog {
  id: string;
  property_id: string;
  generator_id: string;
  shift_date: string;
  start_time: string;
  stop_time: string;
  hour_meter_start: number | null;
  hour_meter_stop: number | null;
  dipstick_start_liters: number;
  dipstick_stop_liters: number;
  refilled_during_shift_liters: number;
  dipstick_photo_url: string | null;
  anomaly_flag: number;
  anomaly_reason: string | null;
  run_hours: number | null;
  fuel_consumed_liters: number | null;
  actual_lph: number | null;
  variance_pct: number | null;
  idle_drop_liters: number | null;
  leaked_liters: number | null;
  logged_by: string;
  created_at: string;
  generator_name?: string;
  expected_burn_rate_lph?: number;
  tolerance_pct?: number;
  logged_by_name?: string;
  /** Latest review of the flag, if any. NULL/undefined → still open. */
  review_outcome?: "open" | "confirmed" | "recovered" | "explained" | null;
  review_note?: string | null;
  recovered_liters?: number | null;
  reviewed_by?: string | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
}

export type ReviewOutcome = "confirmed" | "recovered" | "explained";

export interface AnomalyReview {
  id: string;
  property_id: string;
  log_id: string;
  outcome: "open" | "confirmed" | "recovered" | "explained";
  note: string;
  recovered_liters: number;
  reviewed_by: string;
  created_at: string;
  reviewed_by_name?: string | null;
}

export interface CorporateDebtor {
  id: string;
  property_id: string;
  organization_name: string;
  contact_person: string;
  contact_phone: string;
  contact_email: string | null;
  credit_limit_ngn: number;
  notes: string | null;
  created_at: string;
  open_balance?: number;
  overdue_balance?: number;
  booking_count?: number;
}

export interface EventBooking {
  id: string;
  property_id: string;
  debtor_id: string | null;
  event_title: string;
  hall_name: string;
  event_date: string;
  base_fee_ngn: number;
  extras_total_ngn: number;
  amount_paid_ngn: number;
  balance_due_ngn: number;
  due_date: string | null;
  status: BookingStatus;
  lpo_photo_url: string | null;
  created_by: string;
  created_at: string;
  organization_name?: string | null;
  contact_phone?: string | null;
  extras_count?: number;
  days_overdue?: number;
}

export interface EventExtra {
  id: string;
  booking_id: string;
  property_id: string;
  item_description: string;
  quantity: number;
  unit_price_ngn: number;
  line_total_ngn: number;
  client_rep_name: string | null;
  client_signature_url: string | null;
  logged_by: string;
  created_at: string;
  logged_by_name?: string | null;
}

export interface Payment {
  id: string;
  property_id: string;
  booking_id: string;
  amount_ngn: number;
  method: string;
  reference: string | null;
  received_at: string;
  recorded_by: string;
  created_at: string;
  recorded_by_name?: string | null;
}

export interface AuditEntry {
  id: string;
  property_id: string;
  actor_id: string;
  action: string;
  entity: string;
  entity_id: string | null;
  detail: string;
  created_at: string;
  actor_name?: string;
  actor_role?: Role;
}

export interface TeamMember extends UserProfile {
  initials: string;
}
