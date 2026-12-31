import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import type { Locale } from "./i18n";
import { jsonFile } from "./json-file";
import { formatTicketId, normalizeTicketId, type Ticket, type TicketInput, type TicketMessage } from "./tickets";

const MAX_KEPT = 5000;
const MAX_MESSAGES = 300;
const store = jsonFile<Ticket[]>("tickets.json", () => []);

// The last number given out is kept separately, so deleting a ticket never frees its number for someone else.
const counter = jsonFile<{ last: number }>("ticket-counter.json", () => ({ last: 0 }));

async function nextNumber() {
  // Also look at the saved tickets, in case the counter was lost or restored from an older backup.
  const highest = (await store.read()).reduce((max, t) => Math.max(max, Number(t.id.match(/^NX-(\d+)$/)?.[1] ?? 0)), 0);
  return counter.mutate((c) => {
    const last = Math.max(c.last, highest) + 1;
    return { next: { last }, result: last };
  });
}

const digest = (s: string) => createHash("sha256").update(s).digest();
const sameSecret = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

function newMessage(from: TicketMessage["from"], body: string, internal = false): TicketMessage {
  return { id: randomBytes(6).toString("hex"), from, body, createdAt: new Date().toISOString(), ...(internal && { internal }) };
}

/** Over the limit, only the oldest solved tickets are dropped; unsolved ones are always kept. */
function prune(all: Ticket[]) {
  let extra = all.length - MAX_KEPT;
  if (extra <= 0) return all;
  const kept: Ticket[] = [];
  for (let i = all.length - 1; i >= 0; i--) {
    if (extra > 0 && all[i].status === "solved") extra--;
    else kept.unshift(all[i]);
  }
  return kept;
}

export const getTickets = () => store.read();

export async function getTicketByKey(key: string) {
  return (await store.read()).find((t) => sameSecret(t.key, key));
}

/** For customers who lost their link: the reference and the email must both match. */
export async function findTicket(ref: unknown, email: unknown) {
  const id = normalizeTicketId(ref), mail = String(email ?? "").trim().toLowerCase();
  return (await store.read()).find((t) => t.id === id && t.email.toLowerCase() === mail);
}

export async function createTicket({ message, ...input }: TicketInput, lang: Locale) {
  const id = formatTicketId(await nextNumber());
  return store.mutate((all) => {
    const first = newMessage("customer", message);
    const ticket: Ticket = {
      ...input, id, key: randomBytes(24).toString("base64url"), lang, status: "open",
      createdAt: first.createdAt, updatedAt: first.createdAt, messages: [first],
    };
    return { next: prune([ticket, ...all]), result: ticket };
  });
}

function change(match: (t: Ticket) => boolean, fn: (t: Ticket) => Ticket | "full") {
  return store.mutate<Ticket | "full" | null>((all) => {
    const i = all.findIndex(match);
    if (i < 0) return { next: all, result: null };
    const result = fn(all[i]);
    if (result === "full") return { next: all, result };
    const next = [...all];
    next[i] = result;
    return { next, result };
  });
}

function append(t: Ticket, msg: TicketMessage, status: Ticket["status"]): Ticket | "full" {
  if (t.messages.length >= MAX_MESSAGES) return "full";
  return { ...t, status, updatedAt: msg.createdAt, messages: [...t.messages, msg] };
}

/** A customer reply always puts the ticket back in our queue, even if it was solved. */
export function customerReply(key: string, body: string) {
  return change((t) => sameSecret(t.key, key), (t) => append(t, newMessage("customer", body), "open"));
}

export function teamReply(id: string, body: string, opts: { internal?: boolean; solve?: boolean } = {}) {
  return change((t) => t.id === id, (t) =>
    append(t, newMessage("team", body, opts.internal), opts.internal ? t.status : opts.solve ? "solved" : "waiting"));
}

export function customerSolve(key: string) {
  return change((t) => sameSecret(t.key, key), (t) => ({ ...t, status: "solved", updatedAt: new Date().toISOString() }));
}

export function updateTicket(id: string, patch: Partial<Pick<Ticket, "status" | "priority">>) {
  return change((t) => t.id === id, (t) => ({ ...t, ...patch, updatedAt: new Date().toISOString() }));
}

export function markEmailed(id: string, messageId: string) {
  return change((t) => t.id === id, (t) => ({
    ...t, messages: t.messages.map((m) => (m.id === messageId ? { ...m, emailed: true } : m)),
  }));
}

export function deleteTicket(id: string) {
  return store.mutate((all) => ({ next: all.filter((t) => t.id !== id), result: all.some((t) => t.id === id) }));
}
