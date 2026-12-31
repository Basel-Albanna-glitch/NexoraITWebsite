import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { rateLimiter } from "@/lib/rate-limit";
import { normalizeTicketId, sortTickets, toPublicTicket, validateTicket, type Ticket, type TicketInput } from "@/lib/tickets";

vi.mock("server-only", () => ({}));

const valid: TicketInput = {
  name: "Sara Ahmad", email: "sara@example.com", company: "", service: "POS system",
  priority: "medium", subject: "Printer stopped", message: "The receipt printer stopped working today.",
};

describe("validateTicket", () => {
  it("accepts a complete ticket and defaults the priority to medium", () => {
    const r = validateTicket({ ...valid, priority: undefined, subject: "  Printer\n stopped " });
    expect(r).toEqual({ ok: true, data: valid });
  });

  it.each([
    ["name", "S"], ["email", "nope"], ["service", "Hacking"], ["priority", "mega"], ["subject", "a"], ["message", "short"],
  ])("flags an invalid %s", (field, value) => {
    expect(validateTicket({ ...valid, [field]: value })).toEqual({ ok: false, errors: { [field]: true } });
  });

  it("caps very long messages", () => {
    const r = validateTicket({ ...valid, message: "x".repeat(20_000) });
    expect(r.ok && r.data.message.length).toBe(5000);
  });
});

it.each([
  ["NX-00001", "NX-00001"], ["nx 1", "NX-00001"], ["00001", "NX-00001"], ["٠٠٠١٢", "NX-00012"], ["NX-123456", "NX-123456"], ["hello", ""], [undefined, ""],
])("reads the ticket number %s", (raw, id) => expect(normalizeTicketId(raw)).toBe(id));

it("sorts by priority, then latest, with solved last", () => {
  const t = (priority: Ticket["priority"], status: Ticket["status"], updatedAt: string) => ({ priority, status, updatedAt });
  const solved = t("urgent", "solved", "9"), low = t("low", "open", "8"), old = t("medium", "open", "1"), recent = t("medium", "waiting", "7");
  const high = t("high", "progress", "2"), urgent = t("urgent", "waiting", "1");
  expect(sortTickets([solved, low, old, recent, high, urgent])).toEqual([urgent, high, recent, old, low, solved]);
});

it("rate limits each visitor separately and forgets after the window", () => {
  vi.useFakeTimers();
  const limited = rateLimiter(2, 1000);
  expect([limited("a"), limited("a"), limited("a"), limited("b")]).toEqual([false, false, true, false]);
  vi.advanceTimersByTime(1001);
  expect(limited("a")).toBe(false);
  vi.useRealTimers();
});

describe("ticket storage", () => {
  let dir: string;
  let s: typeof import("@/lib/tickets-store");

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "nexora-tickets-"));
    vi.stubEnv("DATA_DIR", dir);
    vi.resetModules();
    s = await import("@/lib/tickets-store");
  });
  afterAll(async () => { vi.unstubAllEnvs(); await fs.rm(dir, { recursive: true, force: true }); });

  it("follows a ticket from open to solved and back when the customer replies", async () => {
    const t = await s.createTicket(valid, "ar");
    expect(t).toMatchObject({ status: "open", lang: "ar", messages: [{ from: "customer", body: valid.message }] });
    expect(t.id).toMatch(/^NX-\d{5}$/);
    expect(t.key.length).toBeGreaterThanOrEqual(32);

    expect(await s.teamReply(t.id, "Looking")).toMatchObject({ status: "waiting" });
    expect(await s.teamReply(t.id, "Fixed", { solve: true })).toMatchObject({ status: "solved" });
    expect(await s.customerReply(t.key, "Broke again")).toMatchObject({ status: "open" });
    expect(await s.customerSolve(t.key)).toMatchObject({ status: "solved" });
    expect(await s.updateTicket(t.id, { priority: "urgent" })).toMatchObject({ status: "solved", priority: "urgent" });
  });

  it("numbers tickets in order, even when opened together, and never reuses a deleted number", async () => {
    const n = (t: Ticket) => Number(t.id.slice(3));
    const batch = await Promise.all([1, 2, 3].map(() => s.createTicket(valid, "en")));
    const start = Math.min(...batch.map(n));
    expect(batch.map(n).sort((a, b) => a - b)).toEqual([start, start + 1, start + 2]);
    await s.deleteTicket(batch.find((t) => n(t) === start + 2)!.id);
    expect(n(await s.createTicket(valid, "en"))).toBe(start + 3);
  });

  it("continues after the highest ticket if the counter is lost", async () => {
    const before = await s.createTicket(valid, "en");
    await fs.rm(path.join(dir, "ticket-counter.json"));
    expect(Number((await s.createTicket(valid, "en")).id.slice(3))).toBe(Number(before.id.slice(3)) + 1);
  });

  it("never shows customers team notes, the key or the email", async () => {
    const t = await s.createTicket(valid, "en");
    const noted = await s.teamReply(t.id, "SECRET NOTE", { internal: true, solve: true });
    expect(noted).toMatchObject({ status: "open" }); // a note doesn't change the status
    const seen = JSON.stringify(toPublicTicket(noted as Ticket));
    for (const hidden of ["SECRET NOTE", t.key, t.email]) expect(seen).not.toContain(hidden);
    expect(seen).toContain(valid.message);
  });

  it("finds a ticket only when both the number and the email match", async () => {
    const t = await s.createTicket(valid, "en");
    expect((await s.findTicket(t.id.toLowerCase(), " SARA@example.com "))?.id).toBe(t.id);
    expect(await s.findTicket(t.id, "other@example.com")).toBeUndefined();
    expect(await s.findTicket("NX-000000", t.email)).toBeUndefined();
    expect(await s.findTicket(undefined, undefined)).toBeUndefined();
  });

  it("answers null for unknown tickets", async () => {
    expect(await s.getTicketByKey("nope")).toBeUndefined();
    expect(await s.customerReply("nope", "hi")).toBeNull();
    expect(await s.teamReply("nope", "hi")).toBeNull();
    expect(await s.deleteTicket("nope")).toBe(false);
  });

  it("marks one message as emailed, and deletes", async () => {
    const t = await s.createTicket(valid, "en");
    expect(await s.markEmailed(t.id, t.messages[0].id)).toMatchObject({ messages: [{ emailed: true }] });
    expect(await s.deleteTicket(t.id)).toBe(true);
    expect(await s.getTicketByKey(t.key)).toBeUndefined();
  });

  it("stops at the message limit without losing anything", async () => {
    const t = await s.createTicket(valid, "en");
    const file = path.join(dir, "tickets.json");
    const all = JSON.parse(await fs.readFile(file, "utf8")) as Ticket[];
    all.find((x) => x.id === t.id)!.messages = Array.from({ length: 300 }, () => t.messages[0]);
    await fs.writeFile(file, JSON.stringify(all));
    expect(await s.customerReply(t.key, "one more")).toBe("full");
    expect((await s.getTicketByKey(t.key))?.messages).toHaveLength(300);
  });

  it("over the ticket limit, drops the oldest solved tickets and never an unsolved one", async () => {
    const t = await s.createTicket(valid, "en");
    const many = Array.from({ length: 5000 }, (_, i) => ({ ...t, id: `T${i}`, key: `k${i}`, status: i === 4999 || i === 10 ? "open" : "solved" }));
    await fs.writeFile(path.join(dir, "tickets.json"), JSON.stringify(many));
    await s.createTicket(valid, "en");
    const ids = new Set((await s.getTickets()).map((x) => x.id));
    expect(ids.size).toBe(5000);
    expect([ids.has("T4999"), ids.has("T4998"), ids.has("T4997")]).toEqual([true, false, true]);
  });
});
