"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { SERVICES } from "@/lib/contact";
import { href, type Dictionary, type Locale } from "@/lib/i18n";
import { MAX_BODY, PRIORITIES, validateTicket, type TicketErrors } from "@/lib/tickets";

type T = Dictionary["support"];
type F = Dictionary["form"];

/** POSTs JSON. `status` is 0 when the network failed. */
async function post(url: string, data: unknown) {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  } catch {
    return { status: 0, json: {} };
  }
}

const problem = (status: number, t: T, network: string) =>
  status === 0 ? network : status === 429 ? t.errors.rate : status === 409 ? t.errors.full : t.errors.server;

export function TicketForm({ lang, t, f }: { lang: Locale; t: T; f: F }) {
  const router = useRouter();
  const [errors, setErrors] = useState<TicketErrors>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload = { ...Object.fromEntries(new FormData(e.currentTarget)), lang };
    const check = validateTicket(payload);
    setErrors(check.ok ? {} : check.errors);
    if (!check.ok) { setNote(f.errors.check); return; }

    setBusy(true); setNote("");
    const { status, json } = await post("/api/tickets", payload);
    if (json.key) { router.push(href(lang, `/support/${json.key}`)); return; } // stays busy until the ticket opens
    setBusy(false);
    if (json.errors) setErrors(json.errors);
    setNote(json.errors ? f.errors.check : problem(status, t, f.errors.network));
  }

  const cls = (k: keyof TicketErrors, full = false) => `field${full ? " field--full" : ""}${errors[k] ? " is-invalid" : ""}`;

  return (
    <form className="form" onSubmit={onSubmit} noValidate>
      <label className={cls("name")}>
        <span>{f.name}</span>
        <input type="text" name="name" autoComplete="name" maxLength={120} required />
        {errors.name && <em>{f.errors.name}</em>}
      </label>
      <label className={cls("email")}>
        <span>{f.email}</span>
        <input type="email" name="email" autoComplete="email" dir="ltr" maxLength={200} required />
        {errors.email && <em>{f.errors.email}</em>}
      </label>
      <label className={cls("company")}>
        <span>{f.company} <small>{f.optional}</small></span>
        <input type="text" name="company" autoComplete="organization" maxLength={160} />
      </label>
      <label className={cls("service")}>
        <span>{t.system}</span>
        <select name="service" defaultValue="" required>
          <option value="" disabled>{t.choose}</option>
          {SERVICES.map((s) => <option key={s} value={s}>{f.services[s]}</option>)}
        </select>
        {errors.service && <em>{t.errors.system}</em>}
      </label>
      <fieldset className="field field--full urgency">
        <legend>{t.priority}</legend>
        {PRIORITIES.map((p) => (
          <label key={p} className="a-check"><input type="radio" name="priority" value={p} defaultChecked={p === "medium"} />{t.priorities[p]}</label>
        ))}
        {errors.priority && <em>{t.errors.priority}</em>}
      </fieldset>
      <label className={cls("subject", true)}>
        <span>{t.subject}</span>
        <input type="text" name="subject" maxLength={160} required />
        {errors.subject && <em>{t.errors.subject}</em>}
      </label>
      <label className={cls("message", true)}>
        <span>{t.message} <small>{t.messageHint}</small></span>
        <textarea name="message" rows={4} maxLength={MAX_BODY} required />
        {errors.message && <em>{f.errors.message}</em>}
      </label>
      {/* honeypot: hidden from people, tempting for bots */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hp" aria-hidden="true" />
      <div className="form__foot field--full">
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? t.sending : t.send}</button>
        <p className="form__status" role="status">{note}</p>
      </div>
    </form>
  );
}

export function TicketFinder({ lang, t, f }: { lang: Locale; t: T; f: F }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true); setNote("");
    const { status, json } = await post("/api/tickets/lookup", data);
    if (json.key) { router.push(href(lang, `/support/${json.key}`)); return; }
    setBusy(false);
    setNote(status === 404 ? t.notFound : problem(status, t, f.errors.network));
  }

  return (
    <form className="form form--stack" onSubmit={onSubmit}>
      <label className="field"><span>{t.number}</span><input type="text" name="id" placeholder="NX-" dir="ltr" autoComplete="off" required /></label>
      <label className="field"><span>{f.email}</span><input type="email" name="email" autoComplete="email" dir="ltr" required /></label>
      <button type="submit" className="a-btn" disabled={busy}>{busy ? t.finding : t.find}</button>
      <p className="form__status" role="status">{note}</p>
    </form>
  );
}

export function TicketReply({ ticketKey, solved, t, network }: { ticketKey: string; solved: boolean; t: T; network: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function send(data: { body: string } | { solved: true }) {
    setBusy(true); setNote("");
    const { status } = await post(`/api/tickets/${ticketKey}`, data);
    setBusy(false);
    if (status !== 200) { setNote(problem(status, t, network)); return; }
    if ("body" in data) { setText(""); setNote(t.sent); }
    router.refresh();
  }

  return (
    <form className="form form--stack ticket__reply" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void send({ body: text }); }}>
      {solved && <p className="ticket__keep">{t.reopenHint}</p>}
      <label className="field">
        <span>{t.reply}</span>
        <textarea rows={3} maxLength={MAX_BODY} value={text} onChange={(e) => setText(e.target.value)} dir="auto" required />
      </label>
      <div className="form__foot">
        <button type="submit" className="btn btn--primary" disabled={busy || !text.trim()}>{busy ? t.sending : t.replySend}</button>
        {!solved && <button type="button" className="a-btn" disabled={busy} onClick={() => send({ solved: true })}>{t.solve}</button>}
        <p className="form__status" role="status">{note}</p>
      </div>
    </form>
  );
}
