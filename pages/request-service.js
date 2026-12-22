import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  MapPin,
  UserRound,
  Phone,
} from "lucide-react";
import { api } from "../lib/client";
import Dashboard from "./dashboard";

export default function Request() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [viewing, setViewing] = useState(false),
    [result, setResult] = useState();
  async function send(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const fields = Object.fromEntries(new FormData(e.currentTarget));
      const saved = await api("enquiries", fields);
      setResult({ ...saved, fields });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  function reset() {
    setViewing(false);
    setResult(null);
    window.scrollTo(0, 0);
  }
  if (viewing && result) {
    return <Dashboard enquiry={result} onNew={reset} />;
  }
  return (
    <div className="request">
      <aside>
        <small>Service enquiry</small>
        <h1>
          One request.
          <br />
          <em>Three providers.</em>
        </h1>
        <p>
          Tell us what you need. We’ll share your enquiry with three matching
          service providers as soon as they’re available.
        </p>
        <img src="/city.svg" alt="" />
      </aside>
      <section className="form">
        {result ? (
          <div role="status">
            <CheckCircle2 size={46} />
            <h2>Request received</h2>
            <p>
              Enquiry #{result.id} · Service {result.service}
            </p>
            <p>
              {result.status === "assigned"
                ? "Your request was shared with three providers."
                : "Your request is saved and waiting for provider availability."}
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <button
                onClick={() => {
                  setViewing(true);
                  window.scrollTo(0, 0);
                }}
              >
                View request
              </button>
              <button onClick={reset}>Make another request</button>
            </div>
          </div>
        ) : (
          <form onSubmit={send}>
            <h2>Request a service</h2>
            <p>Demo dashboard is public. Use fictional details only.</p>
            <label>
              Customer name
              <span>
                <UserRound />
                <input
                  name="customer"
                  autoComplete="off"
                  required
                  maxLength={80}
                  placeholder="Enter your full name"
                />
              </span>
            </label>
            <div className="pair">
              <label>
                Mobile number
                <span>
                  <Phone />
                  <input
                    name="mobile"
                    required
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]{10}"
                    maxLength={10}
                    placeholder="10-digit number"
                  />
                </span>
              </label>
              <label>
                City
                <span>
                  <MapPin />
                  <input
                    name="city"
                    required
                    maxLength={80}
                    placeholder="Your city"
                  />
                </span>
              </label>
            </div>
            <fieldset>
              <legend>Service type</legend>
              <div className="choices">
                {[1, 2, 3].map((n) => (
                  <label key={n}>
                    <input
                      type="radio"
                      name="service"
                      value={n}
                      defaultChecked={n === 1}
                    />
                    Service {n}
                  </label>
                ))}
              </div>
            </fieldset>
            <label>
              Description of requirement
              <textarea
                name="description"
                required
                maxLength={1000}
                placeholder="Describe what you need help with…"
                rows={4}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <button disabled={busy}>
              {busy ? "Submitting…" : "Submit enquiry"} <ArrowRight size={19} />
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
