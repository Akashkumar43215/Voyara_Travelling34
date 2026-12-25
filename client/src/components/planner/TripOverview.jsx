import React from "react";

import { useLanguage } from "../../context/LanguageContext";
import { plural } from "../../i18n/plural";
import { formatMoney } from "../../utils/trip";
import BudgetPanel from "./BudgetPanel";
import StayCard from "./StayCard";
import { ITEM_LABELS, METHODS, formatDay, statusText } from "./shared";

/** The whole journey on one page. With `onEdit`, every section gets an Edit button that opens its step. */
const TripOverview = ({ data, onEdit }) => {
  const { t: tx } = useLanguage();
  const { trip, summary } = data;

  const head = (title, step) => (
    <div className="tp-section-head">
      <h3>{title}</h3>
      {onEdit && <button type="button" className="tp-link" onClick={() => onEdit(step)}>{tx("Edit")}</button>}
    </div>
  );

  const journey = (j, date) => {
    const method = METHODS.find(([value]) => value === j?.method)?.[1];
    const parts = [formatDay(date), j?.time, method && tx(method), j?.reference, j?.hub, j?.transferLocation, j?.transferMode, j?.notes];

    return <p>{parts.filter(Boolean).join(" · ")}</p>;
  };

  const list = (types) => {
    const rows = trip.days.flatMap((d) => d.items.filter((i) => types.includes(i.type)).map((i) => ({ ...i, date: d.date })));

    if (!rows.length) return <p className="tp-muted">{tx("Nothing planned yet.")}</p>;

    return (
      <ul>
        {rows.map((i) => (
          <li key={i._id}>{[formatDay(i.date), i.startTime, tx(i.title), i.to && `${i.location} → ${i.to}`, i.cost > 0 && formatMoney(i.cost)].filter(Boolean).join(" · ")}</li>
        ))}
      </ul>
    );
  };

  return (
    <>
      <div className="tp-card">
        {head(trip.name, 1)}
        <p>
          <span className="tp-status">{statusText(trip.status)}</span> {trip.origin ? `${tx(trip.origin)} → ` : ""}{tx(trip.region)} · {formatDay(trip.startDate)} – {formatDay(trip.endDate)} · {plural(tx, summary.totalDays, "{n} day", "{n} days")} · {plural(tx, trip.adults + trip.children, "{n} traveller", "{n} travellers")}
        </p>
        {trip.preferences && <p className="tp-muted">{trip.preferences}</p>}
        {head(tx("Arrival"), 2)}
        {journey(trip.arrival, trip.startDate)}
        {head(tx("Destinations"), 3)}
        <p>{trip.destinations.map((d) => `${tx(d.name)} (${plural(tx, d.days, "{n} day", "{n} days")})`).join(" → ") || tx("Not chosen")}</p>
        {head(tx("Departure"), 8)}
        {journey(trip.departure, trip.endDate)}
      </div>

      <div className="tp-card">
        {head(tx("Day-by-day itinerary"), 4)}
        {trip.days.map((day, i) => (
          <details key={day._id} open={i === 0}>
            <summary>{[tx("Day {n}", { n: i + 1 }), formatDay(day.date), day.destination && tx(day.destination), day.title].filter(Boolean).join(" · ")}</summary>
            {day.notes && <p className="tp-muted">{day.notes}</p>}
            {day.items.length === 0 ? (
              <p className="tp-muted">{tx("Nothing planned yet.")}</p>
            ) : (
              <ul>
                {day.items.map((item) => (
                  <li key={item._id}>{item.startTime || "—"} · {tx(item.title)} <span className="tp-muted">({[tx(ITEM_LABELS[item.type]), item.location].filter(Boolean).join(", ")})</span></li>
                ))}
              </ul>
            )}
          </details>
        ))}
      </div>

      <div className="tp-card">
        {head(tx("Hotels and rooms"), 5)}
        {trip.stays.length === 0 && <p className="tp-muted">{tx("No hotel added yet.")}</p>}
        {trip.stays.map((stay) => <StayCard key={stay._id} stay={stay} info={summary.stays.find((s) => s.stayId === stay._id)} />)}
        {head(tx("Transportation"), 6)}
        {list(["transport"])}
        {head(tx("Meals and activities"), 7)}
        {list(["meal", "activity", "sightseeing"])}
      </div>

      <BudgetPanel summary={summary} />
    </>
  );
};

export default TripOverview;
