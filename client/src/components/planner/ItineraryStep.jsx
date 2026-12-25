import React, { useEffect, useState } from "react";

import { useLanguage } from "../../context/LanguageContext";
import { updateTripDay } from "../../services/trips";
import { formatMoney } from "../../utils/trip";
import DayTimeline from "./DayTimeline";
import { formatDay } from "./shared";

const DayDetails = ({ trip, day, act, busy }) => {
  const { t: tx } = useLanguage();
  const [form, setForm] = useState(day);

  useEffect(() => setForm(day), [day]);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    act(() => updateTripDay(trip._id, day._id, { destination: form.destination, title: form.title, notes: form.notes, items: day.items }));
  };
  const names = [...new Set([...trip.destinations.map((d) => d.name), form.destination].filter(Boolean))];

  return (
    <form className="tp-form" onSubmit={submit}>
      <label>{tx("Destination")}
        <select value={form.destination} onChange={set("destination")}>
          <option value="">{tx("Not chosen")}</option>
          {names.map((n) => <option key={n} value={n}>{tx(n)}</option>)}
        </select>
      </label>
      <label>{tx("Title of the day")}<input value={form.title} onChange={set("title")} maxLength={160} /></label>
      <label className="wide">{tx("Notes")}<textarea rows="2" value={form.notes} onChange={set("notes")} maxLength={1000} /></label>
      <div className="tp-actions wide"><button type="submit" className="btn btn-outline" disabled={busy}>{tx("Save day details")}</button></div>
    </form>
  );
};

/** All days on the left, the chosen day on the right. */
const ItineraryStep = ({ trip, types, act, busy }) => {
  const { t: tx } = useLanguage();
  const [index, setIndex] = useState(0);
  const day = trip.days[Math.min(index, trip.days.length - 1)];
  const stay = trip.stays.find((s) => s.checkIn <= day.date && day.date < s.checkOut);
  const spend = day.items.reduce((sum, i) => sum + (i.includedInBooking ? 0 : i.cost), 0);

  const label = (i) => (i === 0 ? tx("Arrival day") : i === trip.days.length - 1 ? tx("Departure day") : tx("Day {n}", { n: i + 1 }));

  return (
    <div className="tp-days">
      <ul className="tp-day-list">
        {trip.days.map((d, i) => (
          <li key={d._id}>
            <button type="button" className={d._id === day._id ? "active" : ""} aria-current={d._id === day._id} onClick={() => setIndex(i)}>
              <strong>{label(i)}</strong>
              <span>{formatDay(d.date)}</span>
              <span>{d.destination ? tx(d.destination) : ""}</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="tp-card">
        <h3>{label(trip.days.indexOf(day))}: {day.title || (day.destination && tx(day.destination)) || formatDay(day.date)}</h3>
        <p className="tp-muted">
          {formatDay(day.date)} · {tx("Stay")}: {stay ? stay.hotel.name : tx("Not chosen")} · {tx("Planned spend")}: {formatMoney(spend)}
        </p>
        {!types && <DayDetails key={day._id} trip={trip} day={day} act={act} busy={busy} />}
        <DayTimeline key={`t-${day._id}`} trip={trip} day={day} types={types} act={act} busy={busy} />
      </div>
    </div>
  );
};

export default ItineraryStep;
