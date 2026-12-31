import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TicketFinder, TicketForm } from "@/components/SupportForms";
import { getDictionary, isLocale } from "@/lib/i18n";
import { alternates } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/support">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const t = getDictionary(lang);
  return { title: t.nav.support, description: t.support.intro, alternates: alternates(lang, "/support") };
}

export default async function SupportPage({ params }: PageProps<"/[lang]/support">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = getDictionary(lang);
  return (
    <main>
      <section className="wrap page-head">
        <p className="label reveal">{t.nav.support}</p>
        <h1 className="heading-lg reveal">{t.support.title}</h1>
        <p className="body body--muted reveal">{t.support.intro}</p>
      </section>
      <section className="wrap support-grid">
        <div>
          <h2 className="support__title">{t.support.formTitle}</h2>
          <TicketForm lang={lang} t={t.support} f={t.form} />
        </div>
        <aside className="support__find">
          <h2 className="support__title">{t.support.findTitle}</h2>
          <p>{t.support.findText}</p>
          <TicketFinder lang={lang} t={t.support} f={t.form} />
        </aside>
      </section>
    </main>
  );
}
