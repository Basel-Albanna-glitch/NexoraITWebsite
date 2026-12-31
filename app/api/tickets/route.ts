import { after, NextResponse } from "next/server";
import { isLocale } from "@/lib/i18n";
import { clientIp, rateLimiter } from "@/lib/rate-limit";
import { mailCreated, mailTeam } from "@/lib/ticket-mail";
import { validateTicket } from "@/lib/tickets";
import { createTicket } from "@/lib/tickets-store";

export const runtime = "nodejs";

const limited = rateLimiter(5);

/** Opens a ticket from the support page. Answers with its number and private key. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "server" }, { status: 400 });
  // Honeypot: real visitors never fill the hidden "website" field.
  if (body.website) return NextResponse.json({ ok: true });
  if (limited(clientIp(req))) return NextResponse.json({ error: "rate" }, { status: 429 });

  const result = validateTicket(body);
  if (!result.ok) return NextResponse.json({ errors: result.errors }, { status: 422 });

  try {
    const ticket = await createTicket(result.data, typeof body.lang === "string" && isLocale(body.lang) ? body.lang : "en");
    after(() => Promise.all([mailCreated(ticket), mailTeam(ticket, ticket.messages[0])]));
    return NextResponse.json({ ok: true, id: ticket.id, key: ticket.key }, { status: 201 });
  } catch (err) {
    console.error("[tickets] could not save ticket:", err);
    return NextResponse.json({ error: "server" }, { status: 500 });
  }
}
