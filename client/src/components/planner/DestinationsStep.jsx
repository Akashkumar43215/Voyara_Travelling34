import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";

import DestinationSearch from "../DestinationSearch";
import { useLanguage } from "../../context/LanguageContext";
import { getNearbyActivities } from "../../services/api";
import { updateTrip } from "../../services/trips";
import { plural } from "../../i18n/plural";

const Nearby = ({ place }) => {
  const { t: tx } = useLanguage();
  const [state, setState] = useState({ loading: true, data: [], failed: false });

  useEffect(() => {
    let live = true;

    getNearbyActivities({ lat: place.latitude, lon: place.longitude })
      .then((r) => live && setState({ loading: false, data: r.data?.nearby || [], failed: false }))
      .catch(() => live && setState({ loading: false, data: [], failed: true }));

    return () => { live = false; };
  }, [place.latitude, place.longitude]);

  if (state.loading) return <p className="tp-muted">{tx("Searching...")}</p>;
  if (state.failed) return <p className="tp-muted">{tx("Nearby places could not be loaded.")}</p>;
  if (!state.data.length) return <p className="tp-muted">{tx("No nearby places found.")}</p>;

  return <ul className="tp-nearby">{state.data.slice(0, 8).map((a) => <li key={a.id}>{a.name} <span>{a.kind}</span></li>)}</ul>;
};

/** Step 3: every place of the trip, in visiting order, with how many days each gets. */
const DestinationsStep = ({ trip, act, busy }) => {
  const { t: tx } = useLanguage();
  const [list, setList] = useState(trip.destinations);
  const [open, setOpen] = useState("");

  useEffect(() => setList(trip.destinations), [trip.destinations]);

  const save = (next) => {
    setList(next);
    act(() => updateTrip(trip._id, { destinations: next }));
  };

  const used = list.reduce((s, d) => s + Number(d.days || 0), 0);
  const free = trip.days.length - used;

  const add = (place) => {
    const name = place.name || place.city;

    if (list.some((d) => d.name === name) || free < 1) return;

    save([...list, { name, state: place.state, country: place.country, latitude: place.latitude, longitude: place.longitude, days: 1 }]);
  };

  const move = (i, step) => {
    const next = [...list];
    [next[i], next[i + step]] = [next[i + step], next[i]];
    save(next);
  };

  return (
    <div className="tp-card">
      <p className="tp-muted">
        {tx("{used} of {total} days assigned. Days are filled in the order below.", { used, total: trip.days.length })}
      </p>

      {free > 0 ? <DestinationSearch onSelect={add} /> : <p className="tp-muted">{tx("All days are assigned. Shorten a destination to add another.")}</p>}

      {list.length === 0 && <p className="tp-muted">{tx("Add the first place you want to visit.")}</p>}

      <ol className="tp-destinations">
        {list.map((d, i) => (
          <li key={d._id || d.name}>
            <div className="tp-destination">
              <div>
                <strong>{i + 1}. {tx(d.name)}</strong>
                <span>{d.state && tx(d.state)}</span>
              </div>
              <label>{tx("Days")}
                <input
                  type="number" min="1" max={Number(d.days) + free} defaultValue={d.days} key={d.days}
                  onBlur={(e) => Number(e.target.value) !== d.days && save(list.map((x, j) => (j === i ? { ...x, days: Number(e.target.value) } : x)))}
                />
              </label>
              <div className="tp-icons">
                <button type="button" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={tx("Move up")}><ArrowUp size={15} /></button>
                <button type="button" disabled={busy || i === list.length - 1} onClick={() => move(i, 1)} aria-label={tx("Move down")}><ArrowDown size={15} /></button>
                <button type="button" disabled={busy} onClick={() => save(list.filter((_, j) => j !== i))} aria-label={tx("Delete")}><Trash2 size={15} /></button>
              </div>
            </div>
            {d.latitude != null && (
              <button type="button" className="tp-link" aria-expanded={open === d.name} onClick={() => setOpen(open === d.name ? "" : d.name)}>
                {tx("Nearby attractions")}
              </button>
            )}
            {open === d.name && <Nearby place={d} />}
          </li>
        ))}
      </ol>

      {list.length > 1 && <p className="tp-muted">{tx("Plan the travel between cities in the Transportation step.")} ({plural(tx, list.length - 1, "{n} transfer", "{n} transfers")})</p>}
      <p className="tp-muted"><Link to="/state-region">{tx("Browse destinations for ideas")}</Link></p>
    </div>
  );
};

export default DestinationsStep;
