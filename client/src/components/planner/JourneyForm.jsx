import { Bus, Car, Navigation, Plane, TrainFront } from "lucide-react";
import React, { useState } from "react";

import { useLanguage } from "../../context/LanguageContext";
import { updateTrip } from "../../services/trips";
import HubPicker, { useHubs } from "./HubPicker";
import DayTimeline from "./DayTimeline";
import { METHODS, formatDay } from "./shared";

const ICONS = { flight: Plane, train: TrainFront, bus: Bus, car: Car, other: Navigation };

/** Steps 2 and 8: how the traveller arrives, or leaves. Saving rewrites that section of the first / last day. */
const JourneyForm = ({ kind, trip, act, busy }) => {
  const { t: tx } = useLanguage();
  const arriving = kind === "arrival";
  const day = trip.days[arriving ? 0 : trip.days.length - 1];
  const [form, setForm] = useState({ ...trip[kind], fare: trip[kind]?.fare || "", transferCost: trip[kind]?.transferCost || "" });
  const hubs = useHubs(trip.region);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  return (
    <>
      <form className="tp-form tp-card" onSubmit={(e) => { e.preventDefault(); act(() => updateTrip(trip._id, { [kind]: form })); }}>
        <p className="tp-muted wide">{arriving ? tx("Arrival date") : tx("Departure date")}: <strong>{formatDay(day.date)}</strong></p>
        <div className="wide">
          <p className="tp-muted">{arriving ? tx("Arrival method") : tx("Departure method")}</p>
          <div className="tp-picks" role="group" aria-label={arriving ? tx("Arrival method") : tx("Departure method")}>
            {METHODS.map(([value, label]) => {
              const Icon = ICONS[value];

              return <button type="button" key={value} className="tp-chip" aria-pressed={form.method === value} onClick={() => setForm({ ...form, method: value })}><Icon size={16} aria-hidden="true" /> {tx(label)}</button>;
            })}
          </div>
        </div>
        <label>{tx("Flight, train or bus number")}<input value={form.reference || ""} onChange={set("reference")} maxLength={60} /></label>
        <HubPicker hubs={hubs} method={form.method} label={arriving ? tx("Arrival airport or station") : tx("Departure airport or station")} value={form.hub || ""} onChange={(hub) => setForm({ ...form, hub })} />
        <label>{arriving ? tx("Arrival time") : tx("Departure time")}<input type="time" value={form.time || ""} onChange={set("time")} /></label>
        <label>{tx("Ticket cost (₹)")}<input type="number" min="0" value={form.fare} onChange={set("fare")} /></label>
        <label>{arriving ? tx("Pickup location") : tx("Drop from (hotel or address)")}<input value={form.transferLocation || ""} onChange={set("transferLocation")} maxLength={160} /></label>
        <label>{arriving ? tx("Pickup transport") : tx("Drop transport")}<input value={form.transferMode || ""} onChange={set("transferMode")} maxLength={40} placeholder={tx("Taxi")} /></label>
        <label>{arriving ? tx("Estimated pickup cost (₹)") : tx("Estimated drop cost (₹)")}<input type="number" min="0" value={form.transferCost} onChange={set("transferCost")} /></label>
        <label className="wide">{tx("Special instructions")}<textarea rows="2" value={form.notes || ""} onChange={set("notes")} maxLength={500} /></label>
        <div className="tp-actions wide"><button type="submit" className="btn btn-primary" disabled={busy}>{arriving ? tx("Save arrival") : tx("Save departure")}</button></div>
      </form>

      <div className="tp-card">
        <h3>{arriving ? tx("Arrival day schedule") : tx("Departure day schedule")}</h3>
        <p className="tp-muted">{tx("Edit any entry to match your plans.")}</p>
        <DayTimeline trip={trip} day={day} act={act} busy={busy} />
      </div>
    </>
  );
};

export default JourneyForm;
