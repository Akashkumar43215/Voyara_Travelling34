import { Bus, Car, Plane, TrainFront } from "lucide-react";
import React, { useState } from "react";

import { useLanguage } from "../../context/LanguageContext";
import { plural } from "../../i18n/plural";
import HubPicker, { useHubs } from "./HubPicker";
import OriginSelect from "./OriginSelect";
import { addDaysText, formatDay, todayText } from "./shared";

// [saved method, button label, label of the place]
const KINDS = [["flight", "Airport", "Airport", Plane], ["train", "Railway", "Railway station", TrainFront], ["bus", "Bus stand", "Bus stand", Bus], ["car", "Own vehicle", "", Car]];
const PACES = [["relaxed", "Relaxed", "Less driving, more rest", 6], ["balanced", "Balanced", "Normal sightseeing", 8], ["explorer", "Explorer", "More places, longer days", 10]];

const Stepper = ({ label, hint, value, min, max, onChange }) => {
  const { t: tx } = useLanguage();

  return (
    <div className="tp-stepper">
      <span>{label}<small>{hint}</small></span>
      <button type="button" aria-label={`${label}: ${tx("One less")}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <b aria-live="polite">{value}</b>
      <button type="button" aria-label={`${label}: ${tx("One more")}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
};

/** Where you arrive or leave: how, where, and when. */
const Journey = ({ title, journey, onChange, locked, hubs }) => {
  const { t: tx } = useLanguage();
  const kind = KINDS.find(([method]) => method === journey.method) || KINDS[0];
  return (
    <fieldset className="tp-extras" disabled={locked}>
      <legend>{title}</legend>
      <div className="tp-picks" role="group" aria-label={title}>
        {KINDS.map(([method, label, , Icon]) => (
          <button type="button" key={method} className="tp-chip" aria-pressed={journey.method === method} onClick={() => onChange({ ...journey, method })}><Icon size={16} aria-hidden="true" /> {tx(label)}</button>
        ))}
      </div>
      <div className="tp-form">
        {kind[2] && <HubPicker hubs={hubs} method={journey.method} label={tx(kind[2])} value={journey.hub} onChange={(hub) => onChange({ ...journey, hub })} />}
        <label>{tx("Time")}<input type="time" value={journey.time} onChange={(e) => onChange({ ...journey, time: e.target.value })} /></label>
      </div>
    </fieldset>
  );
};

/**
 * The first page of a new trip below the destination cards: dates, guests, arrival and
 * departure, and pace. Saving sends it all at once.
 */
const TripSetupForm = ({ initial = {}, onSave, busy }) => {
  const { t: tx } = useLanguage();
  const [form, setForm] = useState({ name: "", origin: "", region: "", startDate: "", endDate: "", adults: 2, children: 0, infants: 0, preferences: "", budget: "", pace: "balanced", ...initial });
  const [roomsPicked, setRoomsPicked] = useState(null);
  const [arrival, setArrival] = useState({ method: "flight", hub: "", time: "" });
  const [departure, setDeparture] = useState({ method: "flight", hub: "", time: "" });
  const [same, setSame] = useState(false);
  const hubs = useHubs(form.region);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const days = form.startDate && form.endDate > form.startDate ? Math.round((Date.parse(form.endDate) - Date.parse(form.startDate)) / 86400000) + 1 : 0;
  const suggested = Math.max(1, Math.min(form.adults, Math.ceil((form.adults + form.children) / 3)));
  const rooms = Math.min(roomsPicked ?? suggested, form.adults);
  const guests = form.adults + form.children + form.infants;

  const submit = (e) => {
    e.preventDefault();

    const leaving = same ? { ...arrival, time: departure.time } : departure;
    const filled = (j) => (j.hub || j.time ? j : undefined);
    const { name, origin, region, startDate, endDate, preferences, adults, children, infants, pace } = form;

    onSave({
      name: name.trim() || `${region} trip`, origin, region, startDate, endDate, preferences, adults, children, infants, rooms, pace,
      budget: Number(form.budget) || 0,
      arrival: filled(arrival),
      departure: filled(leaving),
    });
  };

  return (
    <form className="tp-card tp-setup" onSubmit={submit}>
      <h3>
        {tx("Dates & guests")}
        {days > 1 && <small className="tp-muted"> {plural(tx, days - 1, "{n} night", "{n} nights")} · {plural(tx, days, "{n} day", "{n} days")}</small>}
      </h3>

      <div className="tp-form">
        <label>{tx("Check-in")}<input type="date" value={form.startDate} min={todayText()} onChange={set("startDate")} required /></label>
        <label>{tx("Check-out")}<input type="date" value={form.endDate} min={form.startDate ? addDaysText(form.startDate, 1) : todayText()} onChange={set("endDate")} required /></label>
      </div>

      <div className="tp-picks" role="group" aria-label={tx("Trip length")}>
        {[3, 4, 5, 6, 7, 9].map((n) => (
          <button type="button" key={n} className="tp-chip" disabled={!form.startDate} aria-pressed={days === n + 1} onClick={() => setForm({ ...form, endDate: addDaysText(form.startDate, n) })}>{tx("{n} nights", { n })}</button>
        ))}
      </div>

      <div className="tp-steppers">
        <Stepper label={tx("Adults")} hint={tx("12+ years")} value={form.adults} min={1} max={50} onChange={(adults) => setForm({ ...form, adults })} />
        <Stepper label={tx("Children")} hint={tx("3-11 years")} value={form.children} min={0} max={50} onChange={(children) => setForm({ ...form, children })} />
        <Stepper label={tx("Infants")} hint={tx("0-2 years, free")} value={form.infants} min={0} max={20} onChange={(infants) => setForm({ ...form, infants })} />
        <Stepper label={tx("Rooms")} hint={tx("Suggested {n}", { n: suggested })} value={rooms} min={1} max={Math.min(10, form.adults)} onChange={setRoomsPicked} />
      </div>

      <h3>{tx("Arrival & departure")} <small className="tp-muted">{tx("We plan your first and last day around these")}</small></h3>
      <div className="tp-twocol">
        <Journey title={form.startDate ? tx("Arriving on {date}", { date: formatDay(form.startDate) }) : tx("Arrival")} journey={arrival} onChange={setArrival} hubs={hubs} />
        <div>
          <Journey title={form.endDate ? tx("Leaving on {date}", { date: formatDay(form.endDate) }) : tx("Departure")} journey={same ? { ...arrival, time: departure.time } : departure} onChange={setDeparture} hubs={hubs} />
          <label className="tp-check"><input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} />{tx("Leaving from the same place I arrive at")}</label>
        </div>
      </div>

      <h3>{tx("Pace")} <small className="tp-muted">{tx("How many hours of sightseeing per day")}</small></h3>
      <div className="tp-pace" role="radiogroup" aria-label={tx("Pace")}>
        {PACES.map(([id, label, hint, hours]) => (
          <label key={id} className="tp-pace-card" data-on={form.pace === id}>
            <input type="radio" name="pace" checked={form.pace === id} onChange={() => setForm({ ...form, pace: id })} />
            <strong>{tx(label)}</strong>
            <span>{tx(hint)} · {tx("up to {n} hours a day", { n: hours })}</span>
          </label>
        ))}
      </div>

      <details className="tp-more">
        <summary>{tx("More details (optional)")}</summary>
        <div className="tp-form">
          <label className="wide">{tx("Trip name")}<input value={form.name} onChange={set("name")} maxLength={120} /></label>
          <OriginSelect region={form.region} value={form.origin} onChange={(origin) => setForm({ ...form, origin })} />
          <label>{tx("Overall budget (₹)")}<input type="number" min="0" value={form.budget || ""} onChange={set("budget")} /></label>
          <label className="wide">{tx("Travel preferences")}<textarea rows="2" value={form.preferences} onChange={set("preferences")} maxLength={500} /></label>
        </div>
      </details>

      <div className="tp-setup-foot">
        <p className="tp-muted" aria-live="polite">
          {tx(form.region)}{days > 1 && ` · ${days - 1}N / ${days}D`} · {plural(tx, guests, "{n} traveller", "{n} travellers")}
        </p>
        <button type="submit" className="btn btn-primary" disabled={busy}>{tx("Open my trip board")}</button>
      </div>
    </form>
  );
};

export default TripSetupForm;
