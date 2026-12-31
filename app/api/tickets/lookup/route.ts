import { NextResponse } from "next/server";
import { clientIp, rateLimiter } from "@/lib/rate-limit";
import { findTicket } from "@/lib/tickets-store";

export const runtime = "nodejs";

const limited = rateLimiter(10);
// Ticket numbers are easy to guess, so guesses against one email are also limited, whatever address they come from.
const emailLimited = rateLimiter(10);

/** Finds a ticket again: body { id, email }. The same answer whether the number or the email is wrong. */
export async function POST(req: Request) {
  if (limited(clientIp(req))) return NextResponse.json({ error: "rate" }, { status: 429 });
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase().slice(0, 200);
  if (emailLimited(email)) return NextResponse.json({ error: "rate" }, { status: 429 });
  const ticket = await findTicket(body?.id, email);
  return ticket ? NextResponse.json({ key: ticket.key }) : NextResponse.json({ error: "notFound" }, { status: 404 });
}
