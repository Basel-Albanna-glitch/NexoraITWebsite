import type { Dictionary } from "@/lib/i18n";

/** "202" stands still while the last digit rolls from 6 to 7, like a counter. */
export function NewYear({ t }: { t: Dictionary["newYear"] }) {
  return (
    <section className="ny wrap" aria-label={t.title}>
      <div className="ny__card">
        <p className="ny__year" dir="ltr" role="img" aria-label="2027">
          <span aria-hidden="true">202</span>
          <span className="ny__reel" aria-hidden="true"><span className="ny__roll"><span>6</span><span>7</span></span></span>
        </p>
        <div>
          <h2 className="ny__title">{t.title}</h2>
          <p className="ny__text">{t.text}</p>
        </div>
      </div>
    </section>
  );
}
