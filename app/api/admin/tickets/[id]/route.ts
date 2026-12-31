import { after, NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { mailCustomer } from "@/lib/ticket-mail";
import { MAX_BODY, PRIORITIES, TICKET_STATUSES, type Ticket } from "@/lib/tickets";
import { deleteTicket, teamReply, updateTicket } from "@/lib/tickets-store";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };
const signedOut = () => NextResponse.json({ error: "Not signed in." }, { status: 401 });
const notFound = () => NextResponse.json({ error: "Not found." }, { status: 404 });

/** Reply to the customer, or add a team note: body { body, internal?, solve? }. */
export async function POST(req: Request, { params }: Ctx) {
  if (!(await isAdmin())) return signedOut();
  const data = await req.json().catch(() => null);
  const text = typeof data?.body === "string" ? data.body.trim().slice(0, MAX_BODY) : "";
  if (!text) return NextResponse.json({ error: "Write something first." }, { status: 422 });
  const internal = data.internal === true;

  const ticket = await teamReply((await params).id, text, { internal, solve: data.solve === true });
  if (!ticket) return notFound();
  if (ticket === "full") return NextResponse.json({ error: "This ticket is full." }, { status: 409 });
  if (!internal) after(() => mailCustomer(ticket, ticket.messages.at(-1)!));
  return NextResponse.json({ ok: true });
}

/** Change status and/or priority. */
export async function PATCH(req: Request, { params }: Ctx) {
  if (!(await isAdmin())) return signedOut();
  const data = await req.json().catch(() => null);
  const patch: Partial<Pick<Ticket, "status" | "priority">> = {};
  if (TICKET_STATUSES.includes(data?.status)) patch.status = data.status;
  if (PRIORITIES.includes(data?.priority)) patch.priority = data.priority;
  if (!Object.keys(patch).length) return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
  return (await updateTicket((await params).id, patch)) ? NextResponse.json({ ok: true }) : notFound();
}

export async function DELETE(_req: Request, { params }: Ctx) {
  if (!(await isAdmin())) return signedOut();
  return (await deleteTicket((await params).id)) ? NextResponse.json({ ok: true }) : notFound();
}
