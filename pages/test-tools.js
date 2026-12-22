import { useState } from "react";
import { api } from "../lib/client";
export default function Tools() {
  const [key, setKey] = useState(""),
    [data, setData] = useState(),
    [busy, setBusy] = useState(false),
    [message, say] = useState(""),
    [service, choose] = useState(1),
    [fail, setFail] = useState(false),
    [provider, pick] = useState(1),
    [payment, select] = useState(""),
    [offset, setOffset] = useState(0);
  const pending = (data?.payments ?? []).filter((p) => p.provider === provider);
  const start = Math.min(
    offset,
    Math.max(0, Math.floor((pending.length - 1) / 10) * 10),
  );
  const call = (path, body) => api(path, body, key);
  async function run(action, eventPage = 1) {
    setBusy(true);
    say("Working…");
    try {
      say(await action());
    } catch (e) {
      say(e.message);
    }
    try {
      setData(await call("tools?eventPage=" + eventPage));
    } catch (e) {
      say(e.message);
      setData(null);
    }
    setBusy(false);
  }
  function generate(n) {
    run(async () => {
      const results = await Promise.allSettled(
        Array.from({ length: n }, () => call("tools/lead", { service, fail })),
      );
      const rows = results
        .filter((r) => r.status === "fulfilled")
        .map((r) => r.value);
      const assigned = rows.filter((r) => r.status === "assigned").length;
      const error = results.find((r) => r.reason)?.reason.message;
      return (
        assigned +
        " assigned · " +
        (rows.length - assigned) +
        " pending · " +
        (n - rows.length) +
        " errors · " +
        rows.filter((r) => r.notifications === "failed").length +
        " with failed notifications. " +
        (error || rows[0]?.reason || "")
      );
    });
  }
  function subscribe() {
    return run(async () => {
      const p = await call("subscribe", { provider });
      setOffset(0);
      select(p.id);
      return "Payment " + p.id.slice(0, 8) + " is pending. Quota unchanged.";
    });
  }
  function pay(mode) {
    run(async () => {
      const r = await call("tools/payment", { paymentId: payment, mode });
      select("");
      if (r.first?.duplicate) return "Payment already processed.";
      if (r.first)
        return (
          "First callback: " +
          r.first.status +
          ". Duplicate rejected. Only one reset."
        );
      if (r.duplicate) return "Payment already processed.";
      return r.status === "success"
        ? "Payment confirmed. Subscription quota reset to 10. Monthly usage unchanged."
        : "Payment failed. Quota unchanged.";
    });
  }
  if (!data)
    return (
      <section className="login">
        <small>Restricted access</small>
        <h2>Test tools</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => "Test tools unlocked.");
          }}
        >
          <label>
            Test tools key
            <input
              type="password"
              value={key}
              required
              onChange={(e) => setKey(e.target.value)}
            />
          </label>
          <button disabled={busy}>Unlock tools</button>
          <p role="status">{message}</p>
        </form>
      </section>
    );
  return (
    <>
      <div className="row">
        <h1>Test tools</h1>
        <button
          disabled={busy}
          onClick={() => {
            setKey("");
            setData(null);
            say("");
          }}
        >
          Lock
        </button>
      </div>
      <div className="row notice" role="status">
        {message}
        <button
          disabled={busy}
          onClick={() => run(async () => "Data refreshed.")}
        >
          Refresh
        </button>
      </div>
      <fieldset disabled={busy} className="grid">
        <section>
          <h3>Generate enquiries</h3>
          <p>These requests use real provider quotas.</p>
          <select
            aria-label="Service"
            value={service}
            onChange={(e) => choose(+e.target.value)}
          >
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                Service {n}
              </option>
            ))}
          </select>
          <label>
            <input
              type="checkbox"
              checked={fail}
              onChange={(e) => setFail(e.target.checked)}
            />{" "}
            Simulate notification failure
          </label>
          <div className="bar">
            {[1, 10, 20].map((n) => (
              <button key={n} onClick={() => generate(n)}>
                {n === 1 ? "Generate 1 lead" : n + " at once"}
              </button>
            ))}
          </div>
        </section>
        <section>
          <h3>Subscription simulator</h3>
          <p>
            Payment restores 10 credits. Each provider can receive up to 10
            leads per UTC month, even after renewal.
          </p>
          <div className="bar">
            <select
              aria-label="Provider"
              value={provider}
              onChange={(e) => {
                pick(+e.target.value);
                select("");
                setOffset(0);
              }}
            >
              {data.providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button onClick={subscribe}>Create payment</button>
          </div>
          <select
            aria-label="Pending payment"
            value={payment}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">Select a pending payment</option>
            {pending.slice(start, start + 10).map((p) => (
              <option key={p.id} value={p.id}>
                Provider {p.provider} · {p.id.slice(0, 8)}
              </option>
            ))}
          </select>
          <div className="bar">
            {pending.length > 10 && (
              <div className="bar">
                <button
                  disabled={!start}
                  onClick={() => {
                    setOffset(start - 10);
                    select("");
                  }}
                >
                  Newer payments
                </button>
                {start + 1}–{Math.min(start + 10, pending.length)} of{" "}
                {pending.length}
                <button
                  disabled={start + 10 >= pending.length}
                  onClick={() => {
                    setOffset(start + 10);
                    select("");
                  }}
                >
                  Older payments
                </button>
              </div>
            )}
            {["success", "failed", "duplicate", "invalid"].map((m, i) => (
              <button disabled={!payment} key={m} onClick={() => pay(m)}>
                {["Success", "Failure", "Duplicate", "Invalid signature"][i]}
              </button>
            ))}
          </div>
        </section>
        <section>
          <h3>Provider quotas</h3>
          {data.providers.map((p) => (
            <article className="row" key={p.id}>
              {p.name} · Subscription quota {p.credits}/{p.quota} ·{" "}
              {p.quota - p.used} monthly slots left
              <button
                onClick={() =>
                  run(async () => {
                    await call("tools/active", {
                      provider: p.id,
                      active: !p.active,
                    });
                    return (
                      p.name + (p.active ? " deactivated." : " activated.")
                    );
                  })
                }
              >
                {p.active ? "Deactivate" : "Activate"}
              </button>
            </article>
          ))}
        </section>
        <section>
          <h3>Pending allocations ({data.pending.length})</h3>
          {data.pending.map((l) => (
            <article className="row" key={l.id}>
              #{l.id} · Service {l.service} · {l.reason}
              <button
                onClick={() =>
                  run(async () => {
                    const r = await call("tools/retry", { id: l.id });
                    return (
                      r.reason ||
                      "Assigned lead #" +
                        l.id +
                        " · Notifications " +
                        r.notifications
                    );
                  })
                }
              >
                Retry
              </button>
            </article>
          ))}
          <h3>Unsent notifications ({data.notifications.length})</h3>
          {data.notifications.map((l) => (
            <article className="row" key={l.lead}>
              #{l.lead} · {l.error || "Queued"} ({l.unsent})
              <button
                onClick={() =>
                  run(
                    async () =>
                      (await call("tools/notify", { id: l.lead })).sent +
                      " notifications sent.",
                  )
                }
              >
                Resend
              </button>
            </article>
          ))}
          <h3>Payment event history</h3>
          {(data.hasMoreEvents || data.eventPage > 1) && (
            <div className="bar">
              <button
                disabled={data.eventPage === 1}
                onClick={() =>
                  run(async () => "History updated.", data.eventPage - 1)
                }
              >
                Newer events
              </button>
              Page {data.eventPage}
              <button
                disabled={!data.hasMoreEvents}
                onClick={() =>
                  run(async () => "History updated.", data.eventPage + 1)
                }
              >
                Older events
              </button>
            </div>
          )}
          {!data.events.length && <p>No events yet.</p>}
          {data.events.map((e) => (
            <article key={e.id}>
              Provider {e.provider} · {e.payment.slice(0, 8)} · {e.outcome}{" "}
              {e.applied ? "" : "(ignored)"}
              <time>{new Date(e.created).toLocaleString()}</time>
            </article>
          ))}
        </section>
      </fieldset>
    </>
  );
}
