"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { getAdminDict } from "@/lib/admin-i18n";
import { getDictionary, href, type Locale } from "@/lib/i18n";
import { MAX_BODY, PRIORITIES, TICKET_STATUSES, type Priority, type Ticket, type TicketStatus } from "@/lib/tickets";

type Filter = "all" | TicketStatus;
const REFRESH_MS = 60_000;

export function Tickets({ lang, tickets, openId }: { lang: Locale; tickets: Ticket[]; openId?: string }) {
  const t = getAdminDict(lang), k = t.tickets;
  const systems = getDictionary(lang).form.services;
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(openId);
  const [error, setError] = useState("");

  // Picks up new tickets and replies while the page stays open.
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) router.refresh(); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);

  const dtf = useMemo(() => new Intl.DateTimeFormat(lang === "ar" ? "ar-JO" : "en-GB", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Amman",
  }), [lang]);
  const when = (iso: string) => dtf.format(new Date(iso));

  const q = query.trim().toLowerCase();
  const shown = tickets.filter((x) => (filter === "all" || x.status === filter)
    && (!q || `${x.id} ${x.name} ${x.email} ${x.company} ${x.subject} ${x.messages.map((m) => m.body).join(" ")}`.toLowerCase().includes(q)));
  const current = tickets.find((x) => x.id === selected);

  async function call(id: string, method: "POST" | "PATCH" | "DELETE", body?: unknown) {
    setError("");
    const res = await fetch(`/api/admin/tickets/${id}`, {
      method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
    }).catch(() => null);
    if (!res?.ok) { setError(res?.status === 401 ? t.common.signedOut : t.common.error); return false; }
    router.refresh();
    return true;
  }

  async function remove(id: string) {
    if (confirm(k.confirmDelete(id)) && await call(id, "DELETE")) setSelected(undefined);
  }

  return (
    <div className="inbox-page">
      <div className="page-title"><h1 className="heading">{k.title}</h1></div>
      <div className="inbox-tools">
        <div className="seg" role="group">
          {(["all", ...TICKET_STATUSES] as Filter[]).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === "all" ? k.all : k.statuses[f]} <span className="seg__count">{f === "all" ? tickets.length : tickets.filter((x) => x.status === f).length}</span>
            </button>
          ))}
        </div>
        <input className="a-search" type="search" placeholder={k.search} aria-label={k.search} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {error && <p className="a-error" role="alert">{error}</p>}

      <div className={`inbox${current ? " has-open" : ""}`}>
        <ul className="inbox__list">
          {shown.length === 0 && <li className="inbox__empty">{k.empty}</li>}
          {shown.map((x) => (
            <li key={x.id}>
              <button type="button" className={`inbox__item${x.id === selected ? " is-active" : ""}${x.status === "open" ? " is-new" : ""}`} onClick={() => setSelected(x.id)}>
                <span className="inbox__row">
                  {x.status === "open" && <span className="dot" aria-hidden="true" />}
                  <strong dir="auto">{x.subject}</strong>
                </span>
                <span className="inbox__meta"><bdi>{x.id}</bdi> · <bdi>{x.name}</bdi></span>
                <span className="inbox__row inbox__meta">
                  <span className={`tk-prio is-${x.priority}`}>{k.priorities[x.priority]}</span>
                  <span>{k.statuses[x.status]}</span><time>{when(x.updatedAt)}</time>
                </span>
              </button>
            </li>
          ))}
        </ul>

        <article className="inbox__read">
          {current ? (
            <>
              <button type="button" className="a-btn a-btn--sm inbox__back" onClick={() => setSelected(undefined)}>← {t.common.back}</button>
              <header className="inbox__head">
                <h2 dir="auto">{current.subject}</h2>
                <span className="inbox__meta"><bdi>{current.id}</bdi> · <bdi>{current.name}{current.company && `, ${current.company}`}</bdi> · </span>
                <a href={`mailto:${current.email}`} dir="ltr">{current.email}</a>
              </header>
              <dl className="inbox__facts">
                <div><dt><label htmlFor="tk-status">{k.status}</label></dt><dd>
                  <select id="tk-status" className="tk-select" value={current.status} onChange={(e) => call(current.id, "PATCH", { status: e.target.value as TicketStatus })}>
                    {TICKET_STATUSES.map((s) => <option key={s} value={s}>{k.statuses[s]}</option>)}
                  </select></dd></div>
                <div><dt><label htmlFor="tk-priority">{k.priority}</label></dt><dd>
                  <select id="tk-priority" className="tk-select" value={current.priority} onChange={(e) => call(current.id, "PATCH", { priority: e.target.value as Priority })}>
                    {PRIORITIES.map((p) => <option key={p} value={p}>{k.priorities[p]}</option>)}
                  </select></dd></div>
                <div><dt>{k.system}</dt><dd>{systems[current.service]}</dd></div>
                <div><dt>{k.opened}</dt><dd>{when(current.createdAt)}</dd></div>
              </dl>
              <ol className="thread">
                {current.messages.map((m) => (
                  <li key={m.id} className={`thread__msg is-${m.internal ? "note" : m.from}`}>
                    <p className="thread__who"><strong>{m.internal ? k.note : m.from === "team" ? k.team : k.customer}</strong> <time>{when(m.createdAt)}</time></p>
                    <p className="thread__body" dir="auto">{m.body}</p>
                    {m.from === "team" && !m.internal && !m.emailed && <p className="caption">{k.notEmailed}</p>}
                  </li>
                ))}
              </ol>
              {/* keyed by ticket, so a half-written reply can't end up on another customer's ticket */}
              <Composer key={current.id} k={k} send={(body) => call(current.id, "POST", body)} />
              <div className="a-inline tk-foot">
                <CopyLink key={current.id} k={k} path={href(current.lang, `/support/${current.key}`)} />
                <button type="button" className="a-btn is-danger" onClick={() => remove(current.id)}>{k.delete}</button>
              </div>
            </>
          ) : <p className="inbox__placeholder">{k.select}</p>}
        </article>
      </div>
    </div>
  );
}

type K = ReturnType<typeof getAdminDict>["tickets"];

function Composer({ k, send }: { k: K; send: (body: { body: string; internal: boolean; solve: boolean }) => Promise<boolean> }) {
  const [internal, setInternal] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(solve: boolean) {
    setBusy(true);
    if (await send({ body: text, internal, solve })) setText("");
    setBusy(false);
  }
  const off = busy || !text.trim();

  return (
    <form className={`tk-composer${internal ? " is-note" : ""}`} onSubmit={(e) => { e.preventDefault(); if (!off) void submit(false); }}>
      <div className="seg" role="group">
        <button type="button" aria-pressed={!internal} onClick={() => setInternal(false)}>{k.reply}</button>
        <button type="button" aria-pressed={internal} onClick={() => setInternal(true)}>{k.noteTab}</button>
      </div>
      <textarea rows={4} maxLength={MAX_BODY} dir="auto" value={text} onChange={(e) => setText(e.target.value)}
                placeholder={internal ? k.notePh : k.replyPh} aria-label={internal ? k.noteTab : k.reply} />
      <div className="a-inline">
        <button type="submit" className="btn btn--primary" disabled={off}>{busy ? k.sending : internal ? k.saveNote : k.send}</button>
        {!internal && <button type="button" className="a-btn" disabled={off} onClick={() => submit(true)}>{k.sendSolve}</button>}
      </div>
    </form>
  );
}

function CopyLink({ k, path }: { k: K; path: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    const url = window.location.origin + path;
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { prompt(k.copyLink, url); }
  }
  return <button type="button" className="a-btn" onClick={copy}>{copied ? k.copied : k.copyLink}</button>;
}
