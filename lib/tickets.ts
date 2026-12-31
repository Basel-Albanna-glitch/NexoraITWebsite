// Support tickets: types and rules shared by the browser and the server.
import { EMAIL_RE, SERVICES, type Service } from "./contact";
import type { Locale } from "./i18n";

/** open = waiting for us · progress = we're on it · waiting = waiting for the customer · solved */
export const TICKET_STATUSES = ["open", "progress", "waiting", "solved"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

export interface TicketInput {
  name: string;
  email: string;
  company: string;
  service: Service;
  priority: Priority;
  subject: string;
  message: string;
}

export interface TicketMessage {
  id: string;
  from: "customer" | "team";
  body: string;
  createdAt: string;
  /** Team-only note: never shown or emailed to the customer. */
  internal?: boolean;
  /** Whether the notification email went out. */
  emailed?: boolean;
}

export interface Ticket extends Omit<TicketInput, "message"> {
  /** Short reference people can read out, e.g. "NX-00001". */
  id: string;
  /** Long secret in the customer's private link. */
  key: string;
  lang: Locale;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
  messages: TicketMessage[];
}

/** What the customer's page may see: no secret key, email or internal notes. */
export type PublicTicket = Pick<Ticket, "id" | "subject" | "service" | "priority" | "status" | "createdAt"> & {
  messages: Pick<TicketMessage, "id" | "from" | "body" | "createdAt">[];
};

export function toPublicTicket(t: Ticket): PublicTicket {
  return {
    id: t.id, subject: t.subject, service: t.service, priority: t.priority, status: t.status, createdAt: t.createdAt,
    messages: t.messages.filter((m) => !m.internal).map(({ id, from, body, createdAt }) => ({ id, from, body, createdAt })),
  };
}

export const MAX_BODY = 5000;
export type TicketErrors = Partial<Record<keyof TicketInput, true>>;

export function validateTicket(raw: Record<string, unknown>):
  { ok: true; data: TicketInput } | { ok: false; errors: TicketErrors } {
  const line = (k: string, max: number) => String(raw[k] ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const data: TicketInput = {
    name: line("name", 120),
    email: line("email", 200),
    company: line("company", 160),
    service: line("service", 40) as Service,
    priority: (line("priority", 10) || "medium") as Priority,
    subject: line("subject", 160),
    message: String(raw.message ?? "").trim().slice(0, MAX_BODY),
  };
  const errors: TicketErrors = {};
  if (data.name.length < 2) errors.name = true;
  if (!EMAIL_RE.test(data.email)) errors.email = true;
  if (!SERVICES.includes(data.service)) errors.service = true;
  if (!PRIORITIES.includes(data.priority)) errors.priority = true;
  if (data.subject.length < 3) errors.subject = true;
  if (data.message.length < 10) errors.message = true;
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data };
}

/** 1 → "NX-00001". Grows past five digits when needed. */
export const formatTicketId = (n: number) => `NX-${String(n).padStart(5, "0")}`;

/** Accepts "nx-00001", "NX 1", "1" or Arabic digits ("٠٠٠٠١"). Empty when there's no number in it. */
export function normalizeTicketId(raw: unknown) {
  const digits = String(raw ?? "").replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/\D/g, "").slice(0, 12);
  return digits ? formatTicketId(Number(digits)) : "";
}

/** Highest priority first, then the most recently updated. Solved tickets go last. */
export function sortTickets<T extends Pick<Ticket, "status" | "priority" | "updatedAt">>(all: T[]): T[] {
  const rank = (t: T) => (t.status === "solved" ? -1 : PRIORITIES.indexOf(t.priority));
  return [...all].sort((a, b) => rank(b) - rank(a) || b.updatedAt.localeCompare(a.updatedAt));
}
