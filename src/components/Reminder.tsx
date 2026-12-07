import { money, moneyCompact, toWaNumber } from "../lib/format";
import type { EventBooking, Property } from "../lib/types";
import { IconWhatsApp } from "./icons";

export function reminderMessage(booking: EventBooking, property: Property, custom?: string): string {
  if (custom) return custom;
  const org = booking.organization_name ?? "Valued client";
  const ref = booking.event_title;
  const balance = money(booking.balance_due_ngn);
  return [
    `Dear ${org},`,
    "",
    `Our records show an outstanding balance of ${balance} on ${ref} (${booking.event_date}), due ${booking.due_date ?? "on receipt"}.`,
    "",
    `Kindly settle to ${property.account_name}, ${property.bank_name} ${property.account_number}, quoting "${ref}".`,
    "",
    "If payment has already been made, please share the transfer reference so we can reconcile.",
    "",
    `Thank you,`,
    `${property.name} — Accounts`,
  ].join("\n");
}

export function whatsappHref(phone: string | null | undefined, message: string): string {
  const num = toWaNumber(phone ?? "");
  return `https://wa.me/${num}?text=${encodeURIComponent(message)}`;
}

export function WhatsAppButton({
  booking,
  property,
  phone,
  message,
  label = "WhatsApp reminder",
  onSent,
}: {
  booking: EventBooking;
  property: Property;
  phone?: string | null;
  message?: string;
  label?: string;
  onSent?: () => void;
}) {
  const target = phone ?? booking.contact_phone ?? "";
  const href = whatsappHref(target, reminderMessage(booking, property, message));
  return (
    <a
      className="btn btn-wa btn-sm"
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={() => onSent?.()}
      title={target ? `Open WhatsApp chat with ${target}` : "No phone on file"}
    >
      <IconWhatsApp size={15} />
      {label}
      <span className="tiny muted hide-xs" style={{ marginLeft: 2 }}>
        {moneyCompact(booking.balance_due_ngn)}
      </span>
    </a>
  );
}
