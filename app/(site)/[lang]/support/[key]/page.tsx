import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TicketReply } from "@/components/SupportForms";
import { getDictionary, href, isLocale } from "@/lib/i18n";
import { toPublicTicket } from "@/lib/tickets";
import { getTicketByKey } from "@/lib/tickets-store";

// A private page: always read fresh, never cached, indexed, or leaked to other sites through the referrer.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]/support/[key]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return { title: getDictionary(lang).support.ticket, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function TicketPage({ params }: PageProps<"/[lang]/support/[key]">) {
  const { lang, key } = await params;
  if (!isLocale(lang)) notFound();
  const found = await getTicketByKey(key);
  if (!found) notFound();
  const ticket = toPublicTicket(found);
  const dict = getDictionary(lang), t = dict.support;
  const dtf = new Intl.DateTimeFormat(lang === "ar" ? "ar-JO" : "en-GB", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Amman",
  });

  return (
    <main>
      <section className="wrap ticket">
        <p className="label">{t.ticket} <span dir="ltr">{ticket.id}</span></p>
        <h1 className="heading" dir="auto">{ticket.subject}</h1>
        <dl className="ticket__facts">
          <div><dt>{t.status}</dt><dd className={`ticket__status is-${ticket.status}`}>{t.statuses[ticket.status]}</dd></div>
          <div><dt>{t.priority}</dt><dd className={`tk-prio is-${ticket.priority}`}>{t.priorities[ticket.priority]}</dd></div>
          <div><dt>{t.opened}</dt><dd>{dtf.format(new Date(ticket.createdAt))}</dd></div>
          <div><dt>{t.systemShort}</dt><dd>{dict.form.services[ticket.service]}</dd></div>
        </dl>
        <p className="ticket__keep">{t.keepLink}</p>
        <ol className="thread">
          {ticket.messages.map((m) => (
            <li key={m.id} className={`thread__msg is-${m.from}`}>
              <p className="thread__who"><strong>{m.from === "team" ? t.team : t.you}</strong> <time dateTime={m.createdAt}>{dtf.format(new Date(m.createdAt))}</time></p>
              <p className="thread__body" dir="auto">{m.body}</p>
            </li>
          ))}
        </ol>
        <TicketReply ticketKey={key} solved={ticket.status === "solved"} t={t} network={dict.form.errors.network} />
        <p><Link className="ghost" href={href(lang, "/support")}>{t.another}</Link></p>
      </section>
    </main>
  );
}
