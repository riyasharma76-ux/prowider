import { Layers, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../lib/client";

function highlight(text, query) {
  if (!query) return text;
  const lower = text.toLowerCase();
  const parts = [];
  let start = 0;
  for (const word of query.toLowerCase().split(/\s+/)) {
    const at = lower.indexOf(word);
    if (at >= 0) parts.push([at, at + word.length]);
  }
  const output = [];
  for (const [from, to] of parts.sort((a, b) => a[0] - b[0])) {
    if (from < start) continue;
    output.push(
      text.slice(start, from),
      <mark key={from}>{text.slice(from, to)}</mark>,
    );
    start = to;
  }
  return [...output, text.slice(start)];
}

export default function Dashboard({ enquiry, onNew }) {
  const [providers, setProviders] = useState([]),
    [q, search] = useState(
      enquiry?.fields.mobile.replace(/\D/g, "").slice(-10) || "",
    ),
    [service, filter] = useState(enquiry ? String(enquiry.service) : ""),
    [page, go] = useState(1),
    [showAll, setShowAll] = useState(false),
    [size, setSize] = useState(2),
    [error, report] = useState("");
  const term = enquiry ? "" : q.trim();
  const filtered = !enquiry && Boolean(term || service);
  const [loaded, setLoaded] = useState("");
  const key = JSON.stringify([q, service, page, size]);
  const ready = key === loaded;
  const matches = providers.filter((p) => p.matches > 0).length;
  const count = providers[0]?.requests || 0;
  useEffect(() => {
    let stopped = false,
      timer;
    async function update() {
      try {
        const rows = await api(
          "dashboard?" + new URLSearchParams({ q, service, page, size }),
        );
        if (!stopped) {
          setLoaded(key);
          setProviders(
            enquiry
              ? rows
                  .map((p) => ({
                    ...p,
                    leads: p.leads.filter((lead) => lead.id === enquiry.id),
                  }))
                  .filter((p) => p.leads.length)
              : rows,
          );
          report("");
        }
      } catch (e) {
        if (!stopped) report(e.message);
      } finally {
        if (!stopped) timer = setTimeout(update, 3000);
      }
    }
    timer = setTimeout(update, 180);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [q, service, page, size, enquiry, key]);
  const pages = Math.max(
    1,
    ...providers.map((p) => Math.ceil(p.matches / size)),
  );
  const first = Math.max(1, Math.min(page - 2, pages - 4));
  return (
    <>
      {enquiry ? (
        <>
          <small>Service {enquiry.service}</small>
          <h1>Enquiry #{enquiry.id}</h1>
          <div className="bar">
            <b>
              {providers.length
                ? "Assigned"
                : enquiry.status === "pending"
                  ? "Pending"
                  : "Assigned"}
            </b>
            <button onClick={onNew}>Make another request</button>
          </div>
          {!providers.length && (
            <section style={{ overflowWrap: "anywhere" }}>
              <h3>{enquiry.fields.customer}</h3>
              <p>
                {enquiry.fields.mobile} · {enquiry.fields.city}
              </p>
              <p>{enquiry.fields.description}</p>
              {enquiry.status === "pending" && (
                <p>Waiting for provider availability.</p>
              )}
            </section>
          )}
        </>
      ) : (
        <>
          <small>Provider workspace</small>
          <h1>Lead dashboard</h1>
          <div className="bar">
            <input
              type="search"
              aria-label="Search leads"
              placeholder="Search name, mobile, city, service or description"
              value={q}
              maxLength={100}
              onChange={(e) => {
                search(e.target.value);
                go(1);
              }}
            />
            <select
              aria-label="Filter leads by service"
              value={service}
              onChange={(e) => {
                filter(e.target.value);
                go(1);
              }}
            >
              <option value="">All services</option>
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  Service {n}
                </option>
              ))}
            </select>
            <b>
              {error
                ? "Offline"
                : providers.length
                  ? "● Updates every 3s"
                  : "Connecting…"}
            </b>
          </div>
          {!filtered && (
            <button
              className="provider-toggle"
              aria-pressed={showAll}
              onClick={() => {
                setShowAll(!showAll);
                go(1);
              }}
            >
              {showAll ? "Hide empty providers" : "Show all providers"}
            </button>
          )}
          {ready && !filtered && !showAll && !matches && !error && (
            <p role="status">No leads received yet</p>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {filtered && (
        <div className="results-line">
          <span role="status">
            {error
              ? "Search unavailable"
              : !ready
                ? "Searching…"
                : count
                  ? count +
                    (count === 1 ? " request" : " requests") +
                    " across " +
                    matches +
                    (matches === 1 ? " provider" : " providers")
                  : "No matching requests"}
          </span>
          <button
            onClick={() => {
              search("");
              filter("");
              go(1);
            }}
          >
            Clear filters
          </button>
        </div>
      )}
      {!enquiry &&
        providers.length > 0 &&
        (count > 0 || (!filtered && showAll)) && (
          <div className="pager" role="navigation" aria-label="Lead pages">
            <div className="page-summary">
              <Layers size={20} aria-hidden="true" />
              <span aria-live="polite">
                Page {page} of {pages}
              </span>
            </div>
            <div className="page-buttons">
              <button
                aria-label="Previous"
                disabled={page === 1}
                onClick={() => go(page - 1)}
              >
                <ChevronLeft size={17} />
                <span>Previous</span>
              </button>
              {Array.from(
                { length: Math.min(pages, 5) },
                (_, i) => first + i,
              ).map((number) => (
                <button
                  key={number}
                  aria-label={"Page " + number}
                  aria-current={number === page ? "page" : undefined}
                  onClick={() => go(number)}
                >
                  {number}
                </button>
              ))}
              <button
                aria-label="Next"
                disabled={page >= pages}
                onClick={() => go(page + 1)}
              >
                <span>Next</span>
                <ChevronRight size={17} />
              </button>
            </div>
            <div
              className="page-size"
              role="group"
              aria-label="Requests per provider"
            >
              Requests per provider
              <div>
                {[1, 2].map((n) => (
                  <button
                    key={n}
                    aria-pressed={size === n}
                    aria-label={
                      n === 1
                        ? "1 request per provider"
                        : "2 requests per provider"
                    }
                    onClick={() => {
                      setSize(n);
                      go(1);
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      <div className="grid">
        {ready &&
          providers
            .filter((p) => (!filtered && showAll) || p.leads.length)
            .map((p) => (
              <section key={p.id}>
                <div className="row">
                  <h3>{p.name}</h3>
                  <b>{p.active ? "Active" : "Inactive"}</b>
                </div>
                <p>{p.services.join(" · ")}</p>
                <div className="stats">
                  <div>
                    {filtered ? "Matching requests" : "Total received"}
                    <strong>{filtered ? p.matches : p.total}</strong>
                  </div>
                  <div>
                    Subscription quota
                    <strong>
                      {p.credits} / {p.quota}
                    </strong>
                  </div>
                  <div>
                    Monthly slots left<strong>{p.quota - p.used}</strong>
                  </div>
                </div>
                <p>
                  Monthly usage · {p.used} of {p.quota} leads
                </p>
                <progress
                  value={p.used}
                  max={p.quota}
                  aria-label="Monthly leads used"
                />
                {p.leads.map((l) => (
                  <article key={l.id}>
                    <div className="row">
                      <strong>{highlight(l.customer, term)}</strong>
                      <b>{highlight(l.type, term)}</b>
                    </div>
                    <p>
                      {highlight(l.mobile, term)} · {highlight(l.city, term)}
                    </p>
                    {highlight(l.description, term)}
                    <time>
                      Enquiry #{l.id} · {new Date(l.received).toLocaleString()}
                    </time>
                  </article>
                ))}
                {!p.leads.length && (
                  <p>
                    {p.matches
                      ? "No leads on this page"
                      : p.total
                        ? "No matching leads"
                        : "No leads received yet"}
                  </p>
                )}
              </section>
            ))}
      </div>
    </>
  );
}
