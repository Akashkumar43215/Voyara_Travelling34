import React, { useEffect, useState } from "react";

import { useLanguage } from "../../context/LanguageContext";
import { getStates } from "../../services/api";
import { getAdminPlanner, getDriveTime, getSuggestedHubs, saveAdminPlanner } from "../../services/trips";
import { errorText } from "../planner/shared";
import "../planner/planner.css";

const STAY = [["must", "Must stay"], ["optional", "Optional"], ["no", "Day visit only"]];
const DAYS = [[-1, "Never"], [0, "Sunday"], [1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"]];
const ARROW = " > ";
const HUBS = [["airport", "Airport"], ["railway", "Railway station"], ["bus", "Bus stand"]];

// [key, column title, kind]; "city" is a dropdown of the cities above
const SECTIONS = [
  ["cities", "Cities", [["name", "City", "text"], ["zone", "Zone", "text"], ["stay", "Overnight", STAY], ["minNights", "Min nights", "number"], ["maxNights", "Max nights", "number"], ["latitude", "Latitude", "number"], ["longitude", "Longitude", "number"]],
    { name: "", zone: "", stay: "optional", minNights: 1, maxNights: 5, latitude: "", longitude: "" }],
  ["places", "Places to see", [["city", "City", "city"], ["name", "Place", "text"], ["mustSee", "Must see", "checkbox"], ["visitMinutes", "Visit minutes", "number"], ["opens", "Opens", "time"], ["closes", "Closes", "time"], ["closedDay", "Closed on", DAYS], ["entryFee", "Entry fee per person", "number"]],
    { city: "", name: "", mustSee: false, visitMinutes: 90, opens: "", closes: "", closedDay: -1, entryFee: 0 }],
  ["hubs", "Arrival & departure points", [["name", "Name", "text"], ["type", "Type", HUBS], ["city", "City", "city"]],
    { name: "", type: "airport", city: "" }],
  ["legs", "Drives between cities", [["from", "From", "city"], ["to", "To", "city"], ["km", "Distance (km)", "number"], ["minutes", "Drive minutes", "number"]],
    { from: "", to: "", km: "", minutes: "" }],
  ["routes", "Routes", [["name", "Route name", "text"], ["cities", "Cities in order, separated by >", "text"]],
    { name: "", cities: "" }],
];

/** Admin: the cities, places, drive times and routes the trip board plans from, one state at a time. */
const PlannerSetupPanel = () => {
  const { t: tx } = useLanguage();
  const [states, setStates] = useState([]);
  const [slug, setSlug] = useState("odisha");
  const [setup, setSetup] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getStates({ limit: 50 }).then((r) => setStates(r.data || [])).catch((e) => setError(errorText(e)));
  }, []);

  // routes are edited as one line of text
  const show = (data) => setSetup({ ...data, hubs: data.hubs || [], routes: data.routes.map((r) => ({ name: r.name, cities: r.cities.join(ARROW) })) });

  useEffect(() => {
    let live = true;

    setSetup(null);
    setError("");
    setMessage("");
    getAdminPlanner(slug)
      .then((r) => {
        if (!live) return;
        show(r.data);
        if (!r.saved) setMessage(tx("Not saved yet. These cities and places come from your tourist places: check them, add routes and save."));
      })
      .catch((e) => live && setError(errorText(e)));

    return () => { live = false; };
  }, [slug]);

  const change = (list, index, key, value) =>
    setSetup((s) => ({ ...s, [list]: s[list].map((row, i) => (i === index ? { ...row, [key]: value } : row)) }));

  const save = async () => {
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const response = await saveAdminPlanner(slug, { ...setup, routes: setup.routes.map((r) => ({ name: r.name, cities: r.cities.split(">").map((c) => c.trim()).filter(Boolean) })) });

      show(response.data);
      setMessage(response.message);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  // drives left blank are looked up on the map; what the admin typed is never overwritten
  const fillDrives = async () => {
    setBusy(true);
    setError("");
    setMessage("");

    const legs = [...setup.legs];
    let filled = 0;
    let skipped = 0;

    for (let i = 0; i < legs.length; i += 1) {
      const leg = legs[i];

      if (leg.km !== "" && leg.km != null && leg.minutes !== "" && leg.minutes != null) continue;

      const a = setup.cities.find((c) => c.name === leg.from);
      const b = setup.cities.find((c) => c.name === leg.to);

      try {
        const r = await getDriveTime(a, b);

        legs[i] = { ...leg, km: r.data.km, minutes: r.data.minutes };
        filled += 1;
      } catch {
        skipped += 1;
      }
    }

    setSetup((s) => ({ ...s, legs }));
    setMessage(`${tx("Filled from the map")}: ${filled}.${skipped ? ` ${tx("Could not fill")}: ${skipped}.` : ""} ${tx("Check them, then save.")}`);
    setBusy(false);
  };

  // map suggestions are added to the list for the admin to check; names already there are kept as they are
  const suggestHubs = async () => {
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const have = new Set(setup.hubs.map((h) => h.name.toLowerCase()));
      const add = (await getSuggestedHubs(slug)).data.filter((h) => !have.has(h.name.toLowerCase()));

      setSetup((s) => ({ ...s, hubs: [...s.hubs, ...add] }));
      setMessage(`${tx("Added from the map")}: ${add.length}. ${tx("Check them, then save.")}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const field = (list, row, i, [key, title, kind]) => {
    const common = { "aria-label": `${tx(title)} ${i + 1}`, onChange: (e) => change(list, i, key, e.target.value) };

    if (kind === "checkbox") return <input type="checkbox" aria-label={common["aria-label"]} checked={Boolean(row[key])} onChange={(e) => change(list, i, key, e.target.checked)} />;
    if (kind === "city") {
      return (
        <select {...common} value={row[key]}>
          <option value="">{tx("Choose")}</option>
          {setup.cities.map((c, n) => <option key={n} value={c.name}>{c.name}</option>)}
        </select>
      );
    }
    if (Array.isArray(kind)) {
      return <select {...common} value={row[key]}>{kind.map(([value, label]) => <option key={value} value={value}>{tx(label)}</option>)}</select>;
    }

    return <input {...common} type={kind} step="any" value={row[key] ?? ""} />;
  };

  return (
    <div className="tp-plans container">
      <div className="tp-card">
        <h3>{tx("Route setup")}</h3>
        <div className="tp-form">
          <label>{tx("State")}
            <select value={slug} onChange={(e) => setSlug(e.target.value)}>
              {states.map((s) => <option key={s.slug} value={s.slug}>{tx(s.name)}</option>)}
            </select>
          </label>
          {setup && <label className="tp-check"><input type="checkbox" checked={setup.active !== false} onChange={(e) => setSetup({ ...setup, active: e.target.checked })} />{tx("Show to travellers")}</label>}
        </div>
        {message && <p className="tp-success" role="status">{message}</p>}
        {error && <p className="tp-error" role="alert">{error}</p>}
        {!setup && !error && <p className="tp-muted" role="status">{tx("Loading...")}</p>}
      </div>

      {setup && SECTIONS.map(([list, heading, columns, blank]) => (
        <div className="tp-card" key={list}>
          <h3>{tx(heading)} ({setup[list].length})</h3>
          <div className="tp-table">
            <table>
              <thead><tr>{columns.map(([key, title]) => <th key={key}>{tx(title)}</th>)}<th /></tr></thead>
              <tbody>
                {setup[list].map((row, i) => (
                  <tr key={i}>
                    {columns.map((column) => <td key={column[0]}>{field(list, row, i, column)}</td>)}
                    <td><button type="button" className="tp-link" onClick={() => setSetup({ ...setup, [list]: setup[list].filter((_, n) => n !== i) })}>{tx("Remove")}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="tp-chip" onClick={() => setSetup({ ...setup, [list]: [...setup[list], { ...blank }] })}>+ {tx("Add a row")}</button>
          {list === "hubs" && <button type="button" className="tp-chip" disabled={busy} onClick={suggestHubs}>{tx("Suggest from the map")}</button>}
          {list === "legs" && <button type="button" className="tp-chip" disabled={busy} onClick={fillDrives}>{tx("Fill blank drives from the map")}</button>}
        </div>
      ))}

      {setup && (
        <>
          {error && <p className="tp-error" role="alert">{error}</p>}
          <div className="tp-actions"><button type="button" className="btn btn-primary" disabled={busy} onClick={save}>{tx("Save route setup")}</button></div>
        </>
      )}
    </div>
  );
};

export default PlannerSetupPanel;
