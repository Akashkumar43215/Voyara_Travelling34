import React, { useEffect, useState } from "react";

import { Check } from "lucide-react";

import { useLanguage } from "../../context/LanguageContext";
import { plural } from "../../i18n/plural";
import { getStates } from "../../services/api";
import { getPlannerStates } from "../../services/trips";
import { errorText } from "./shared";

const READY = "Ready routes"; // shown first: states an admin has set up routes for
const REGIONS = ["All Regions", "North", "South", "East", "West", "Central", "Northeast", "Union Territory"];

/** First step of a new trip: choose a region, then the state to travel in. */
const DestinationPicker = ({ onPick, selected = "", compact = false }) => {
  const { t: tx } = useLanguage();
  const [states, setStates] = useState(null);
  const [ready, setReady] = useState(new Map()); // states the trip board can plan: slug -> { places, curated (routes set by an admin) }
  const [picked, setRegion] = useState(""); // "" until the traveller chooses: then the ready states, or all of them
  const [error, setError] = useState("");

  useEffect(() => {
    getStates().then((r) => setStates(r.data || [])).catch((e) => setError(errorText(e)));
    // only a hint on the cards, so a failure here is not worth showing
    getPlannerStates().then((r) => setReady(new Map(r.data.map((s) => [s.stateSlug, s])))).catch(() => {});
  }, []);

  const curated = (slug) => Boolean(ready.get(slug)?.curated);
  const tabs = [...ready.values()].some((s) => s.curated) ? [READY, ...REGIONS] : REGIONS;
  const region = picked || tabs[0];
  // destinations with ready routes come first
  const shown = (states || [])
    .filter((s) => (region === READY ? curated(s.slug) : region === "All Regions" || s.region === region))
    .sort((a, b) => curated(b.slug) - curated(a.slug));

  return (
    <section className={compact ? "tp-dest-compact" : "tp-card"} aria-label={tx("Where do you want to go?")}>
      {compact ? <h4>{tx("Where do you want to go?")}</h4> : (
        <>
          <h3>{tx("Where to?")} <small className="tp-muted">{plural(tx, shown.length, "{n} destination", "{n} destinations")}</small></h3>
        </>
      )}

      <div className="region-pills">
        {tabs.map((name) => (
          <button type="button" key={name} className={`region-pill ${region === name ? "active" : ""}`} aria-pressed={region === name} onClick={() => setRegion(name)}>{tx(name)}</button>
        ))}
      </div>

      {error && <p className="tp-error" role="alert">{error}</p>}
      {!states && !error && <p className="tp-muted" role="status">{tx("Loading...")}</p>}
      {states && !shown.length && <p className="tp-muted">{tx("No destinations here yet.")}</p>}

      <div className="tp-dest-grid">
        {shown.map((s) => (
          <button type="button" key={s.slug} className="tp-dest-card" aria-pressed={selected === s.name} onClick={() => onPick(s.name)}>
            {!compact && s.image && <img src={s.image} alt="" loading="lazy" />}
            {selected === s.name && <b className="tp-dest-check"><Check size={14} /></b>}
            <strong>{tx(s.name)}</strong>
            <span>{ready.has(s.slug) ? plural(tx, ready.get(s.slug).places, "{n} place", "{n} places") : tx(s.region)}</span>
            {curated(s.slug) && <em>{tx("Ready routes")}</em>}
          </button>
        ))}
      </div>
    </section>
  );
};

export default DestinationPicker;
