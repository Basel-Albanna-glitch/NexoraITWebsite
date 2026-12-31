import { NextResponse } from "next/server";
import { validateContact, type ContactInput } from "@/lib/contact";
import { isLocale } from "@/lib/i18n";
import { escapeHtml, sendMail } from "@/lib/mail";
import { addMessage, updateMessage } from "@/lib/messages-store";
import { clientIp, rateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";

const rateLimited = rateLimiter(5);

/** Emails the message to CONTACT_TO. Returns false when SMTP isn't configured (it's still in the dashboard inbox). */
async function deliver(d: ContactInput) {
  const { CONTACT_TO } = process.env;
  if (!CONTACT_TO) return false;

  const rows: [string, string][] = [
    ["Name", d.name], ["Email", d.email], ["Company", d.company || "—"], ["Service", d.service],
  ];
  return sendMail({
    to: CONTACT_TO,
    replyTo: `${d.name} <${d.email}>`,
    subject: `New ${d.service} enquiry — ${d.name}`,
    text: `${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${d.message}`,
    html: `<table cellpadding="4">${rows
      .map(([k, v]) => `<tr><td><b>${k}</b></td><td>${escapeHtml(v)}</td></tr>`).join("")}</table>
      <p style="white-space:pre-wrap">${escapeHtml(d.message)}</p>`,
  });
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "server" }, { status: 400 });
  }

  // Honeypot: real visitors never fill the hidden "website" field.
  if (body.website) return NextResponse.json({ ok: true });

  if (rateLimited(clientIp(req))) return NextResponse.json({ ok: false, error: "rate" }, { status: 429 });

  const result = validateContact(body);
  if (!result.ok) return NextResponse.json({ ok: false, errors: result.errors }, { status: 422 });

  // 1. Save to the dashboard inbox — this is what counts as "sent".
  const lang = typeof body.lang === "string" && isLocale(body.lang) ? body.lang : "en";
  let saved;
  try {
    saved = await addMessage(result.data, lang);
  } catch (err) {
    console.error("[contact] could not save message:", err);
    return NextResponse.json({ ok: false, error: "server" }, { status: 500 });
  }

  // 2. Email notification (best effort).
  try {
    if (await deliver(result.data)) await updateMessage(saved.id, { emailed: true });
  } catch (err) {
    console.error("[contact] email failed (message is in the dashboard inbox):", err);
  }
  return NextResponse.json({ ok: true });
}
