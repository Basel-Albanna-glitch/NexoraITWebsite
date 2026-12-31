import { after, NextResponse } from "next/server";
import { clientIp, rateLimiter } from "@/lib/rate-limit";
import { mailTeam } from "@/lib/ticket-mail";
import { MAX_BODY } from "@/lib/tickets";
import { customerReply, customerSolve } from "@/lib/tickets-store";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ key: string }> };
const limited = rateLimiter(20);

/** The customer adds a reply { body } or marks the ticket solved { solved: true }. */
export async function POST(req: Request, { params }: Ctx) {
  if (limited(clientIp(req))) return NextResponse.json({ error: "rate" }, { status: 429 });
  const { key } = await params;
  const data = await req.json().catch(() => null);

  const text = typeof data?.body === "string" ? data.body.trim().slice(0, MAX_BODY) : "";
  if (!text && data?.solved !== true) return NextResponse.json({ error: "empty" }, { status: 422 });

  const ticket = text ? await customerReply(key, text) : await customerSolve(key);
  if (!ticket) return NextResponse.json({ error: "notFound" }, { status: 404 });
  if (ticket === "full") return NextResponse.json({ error: "full" }, { status: 409 });
  if (text) after(() => mailTeam(ticket, ticket.messages.at(-1)!));
  return NextResponse.json({ ok: true });
}
