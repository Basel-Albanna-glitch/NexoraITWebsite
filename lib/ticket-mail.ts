import "server-only";
import { dirOf, href } from "./i18n";
import { escapeHtml, sendMail, type Mail } from "./mail";
import { SITE_URL } from "./site-url";
import type { Ticket, TicketMessage } from "./tickets";
import { markEmailed } from "./tickets-store";

export const ticketUrl = (t: Pick<Ticket, "lang" | "key">) => `${SITE_URL}${href(t.lang, `/support/${t.key}`)}`;

const TEXT = {
  en: {
    created: (id: string) => `We received your ticket ${id}`,
    createdBody: (id: string) => `Thanks for contacting NexoraIT support. Your ticket number is ${id}. Follow it and reply here:`,
    reply: (id: string) => `New reply on your ticket ${id}`,
    solved: (id: string) => `Your ticket ${id} is solved`,
    open: "Open your ticket", foot: "Please reply on the ticket page, not to this email. Keep the link private: anyone who has it can read your ticket.",
  },
  ar: {
    created: (id: string) => `استلمنا تذكرتك ${id}`,
    createdBody: (id: string) => `شكرًا لتواصلك مع دعم NexoraIT. رقم تذكرتك هو ${id}. تابعها وأضف ردودك من هنا:`,
    reply: (id: string) => `رد جديد على تذكرتك ${id}`,
    solved: (id: string) => `تم حل تذكرتك ${id}`,
    open: "افتح تذكرتك", foot: "يرجى الرد من صفحة التذكرة وليس على هذه الرسالة. احتفظ بالرابط لنفسك: من يملكه يستطيع قراءة تذكرتك.",
  },
};

function layout(t: Ticket, body: string): Pick<Mail, "text" | "html"> {
  const s = TEXT[t.lang], url = ticketUrl(t);
  return {
    text: `${body}\n\n${s.open}: ${url}\n\n${s.foot}`,
    html: `<div dir="${dirOf(t.lang)}" style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#00102e">
      <p style="white-space:pre-wrap">${escapeHtml(body)}</p>
      <p><a href="${escapeHtml(url)}" style="display:inline-block;background:#7ab8e6;color:#00102e;padding:12px 20px;border-radius:24px;text-decoration:none;font-weight:bold">${s.open}</a></p>
      <p style="font-size:13px;color:#6b6b6b">${s.foot}</p></div>`,
  };
}

/** Email is best effort: the ticket is already saved, so a failure is only logged. */
async function attempt(what: string, fn: () => Promise<unknown>) {
  try { await fn(); } catch (err) { console.error(`[tickets] ${what} email failed:`, err); }
}

/** Confirms a new ticket. The customer's own text isn't repeated: the address is unverified, so it can't be used to send spam. */
export const mailCreated = (t: Ticket) => attempt("confirmation", () =>
  sendMail({ to: { name: t.name, address: t.email }, subject: TEXT[t.lang].created(t.id), ...layout(t, TEXT[t.lang].createdBody(t.id)) }));

export const mailCustomer = (t: Ticket, m: TicketMessage) => attempt("reply", async () => {
  const s = TEXT[t.lang];
  const sent = await sendMail({ to: { name: t.name, address: t.email }, subject: (t.status === "solved" ? s.solved : s.reply)(t.id), ...layout(t, m.body) });
  if (sent) await markEmailed(t.id, m.id);
});

/** Tells the team about a new ticket or a customer's reply. */
export const mailTeam = (t: Ticket, m: TicketMessage) => attempt("team", async () => {
  const to = process.env.CONTACT_TO;
  if (!to) return;
  const url = `${SITE_URL}/admin/tickets?id=${t.id}`;
  const facts = `${t.name} <${t.email}>${t.company ? ` · ${t.company}` : ""}\n${t.service} · ${t.priority}`;
  const sent = await sendMail({
    to, replyTo: { name: t.name, address: t.email },
    subject: `${t.priority === "urgent" || t.priority === "high" ? `[${t.priority.toUpperCase()}] ` : ""}${t.messages.length === 1 ? "New ticket" : "Reply on"} ${t.id}: ${t.subject}`,
    text: `${facts}\n\n${m.body}\n\n${url}`,
    html: `<p style="white-space:pre-wrap">${escapeHtml(facts)}</p><p style="white-space:pre-wrap" dir="auto">${escapeHtml(m.body)}</p><p><a href="${escapeHtml(url)}">Open in the dashboard</a></p>`,
  });
  if (sent) await markEmailed(t.id, m.id);
});
