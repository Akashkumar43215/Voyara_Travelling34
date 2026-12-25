import React, { useState } from "react";
import { ArrowDown, ArrowUp, Bus, Car, CarTaxiFront, Church, Coffee, Cookie, KeyRound, Landmark, Mountain, Navigation, Pencil, Plane, Plus, ShoppingBag, Smartphone, Soup, Sparkles, Trash2, TrainFront, Utensils } from "lucide-react";

import { useLanguage } from "../../context/LanguageContext";
import { updateTripDay } from "../../services/trips";
import { formatMoney } from "../../utils/trip";
import HubPicker, { useHubs } from "./HubPicker";
import { ITEM_LABELS, MODES } from "./shared";

// a transport entry of this kind starts or ends at a listed airport, station or bus stand
const KIND_ICONS = { Taxi: CarTaxiFront, Cab: Smartphone, "Rental car": KeyRound, Bus, Train: TrainFront, Flight: Plane, Car, Other: Navigation, Breakfast: Coffee, Lunch: Utensils, Dinner: Soup, Snack: Cookie, Adventure: Mountain, Culture: Landmark, "Religious place": Church, Shopping: ShoppingBag, Experience: Sparkles };
const METHOD_OF = { Flight: "flight", Train: "train", Bus: "bus" };

const blank = (type) => ({ type, title: "", startTime: "", endTime: "", location: "", to: "", mode: "", scope: "local", cost: "", reference: "", notes: "", includedInBooking: false });

// morning, afternoon and evening follow from the start time
const PARTS = [
  ["Morning", (t) => t && t < "12:00"],
  ["Afternoon", (t) => t >= "12:00" && t < "17:00"],
  ["Evening", (t) => t >= "17:00"],
  ["Any time", (t) => !t],
];

const duration = (start, end) => {
  if (!start || !end) return "";

  const minutes = (Number(end.slice(0, 2)) - Number(start.slice(0, 2))) * 60 + Number(end.slice(3)) - Number(start.slice(3));

  return minutes > 0 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : "";
};

// a ride the traveller adds has no title field: it is named after its kind and route
const titled = (item) => {
  if (item.type !== "transport" || item.auto) return item;

  const route = item.location && item.to ? `${item.location} → ${item.to}` : "";

  return { ...item, title: [item.mode || "Transport", route].filter(Boolean).join(": ") };
};

const ItemForm = ({ initial, types, hubs, onSave, onCancel, busy }) => {
  const { t: tx } = useLanguage();
  const [item, setItem] = useState(initial);
  const set = (key) => (e) => setItem({ ...item, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const transport = item.type === "transport";
  const fixedCost = item.type === "arrival" || item.type === "departure";

  return (
    <form className="tp-form tp-item-form" onSubmit={(e) => { e.preventDefault(); onSave(titled(item)); }}>
      <label>{tx("Type")}
        <select value={item.type} onChange={(e) => setItem({ ...item, type: e.target.value, mode: "" })}>
          {[...new Set([item.type, ...types])].map((type) => <option key={type} value={type}>{tx(ITEM_LABELS[type])}</option>)}
        </select>
      </label>

      {MODES[item.type] && (
        <div className="wide">
          <p className="tp-muted">{tx("Kind")}</p>
          <div className="tp-picks" role="group" aria-label={tx("Kind")}>
            {MODES[item.type].map((m) => {
              const Icon = KIND_ICONS[m];

              return <button type="button" key={m} className="tp-chip" aria-pressed={item.mode === m} onClick={() => setItem({ ...item, mode: m })}><Icon size={16} aria-hidden="true" /> {tx(m)}</button>;
            })}
          </div>
        </div>
      )}

      {transport && (
        <label>{tx("Local, intercity or complete trip")}
          <select value={item.scope || "local"} onChange={set("scope")}>
            <option value="local">{tx("Local")}</option>
            <option value="intercity">{tx("Intercity")}</option>
            <option value="trip">{tx("Complete trip")}</option>
          </select>
        </label>
      )}

      {(!transport || item.auto) && <label className="wide">{tx("Title")}<input value={item.title} onChange={set("title")} required maxLength={160} /></label>}
      <label>{transport ? tx("Departure time") : tx("Start time")}<input type="time" value={item.startTime} onChange={set("startTime")} /></label>
      <label>{transport ? tx("Arrival time") : tx("End time")}<input type="time" value={item.endTime} onChange={set("endTime")} /></label>
      {transport && METHOD_OF[item.mode] ? (
        <>
          <HubPicker hubs={hubs} method={METHOD_OF[item.mode]} label={tx("From")} value={item.location} onChange={(location) => setItem({ ...item, location })} />
          <HubPicker hubs={hubs} method={METHOD_OF[item.mode]} label={tx("To")} value={item.to} onChange={(to) => setItem({ ...item, to })} />
        </>
      ) : (
        <>
          <label>{transport ? tx("From") : item.type === "meal" ? tx("Restaurant") : tx("Location")}<input value={item.location} onChange={set("location")} maxLength={160} /></label>
          {transport && <label>{tx("To")}<input value={item.to} onChange={set("to")} maxLength={160} /></label>}
        </>
      )}
      {!fixedCost && <label>{tx("Estimated cost (₹)")}<input type="number" min="0" value={item.cost} onChange={set("cost")} /></label>}
      <label>{tx("Booking reference")}<input value={item.reference} onChange={set("reference")} maxLength={80} /></label>
      <label className="wide">{tx("Notes")}<input value={item.notes} onChange={set("notes")} maxLength={500} /></label>

      {!fixedCost && (
        <label className="tp-check wide">
          <input type="checkbox" checked={item.includedInBooking} onChange={set("includedInBooking")} />
          {tx("Already included in a hotel booking (do not count it again)")}
        </label>
      )}

      <div className="tp-actions wide">
        <button type="submit" className="btn btn-primary" disabled={busy}>{tx("Save")}</button>
        <button type="button" className="btn btn-outline" onClick={onCancel}>{tx("Cancel")}</button>
      </div>
    </form>
  );
};

/**
 * One day as a timeline. `types` limits which entries are listed and can be added
 * (the transport and meals steps show only their own); every save sends the whole day.
 */
const DayTimeline = ({ trip, day, types, act, busy }) => {
  const { t: tx } = useLanguage();
  const hubs = useHubs(trip.region);
  const [editing, setEditing] = useState(null); // an item, or a blank one

  const items = day.items;
  const onlyTransport = types?.length === 1 && types[0] === "transport"; // the transport step lists nothing but rides
  const shown = types ? items.filter((i) => types.includes(i.type)) : items;
  const save = (next) => act(() => updateTripDay(trip._id, day._id, { destination: day.destination, title: day.title, notes: day.notes, items: next }));

  const saveItem = async (item) => {
    const done = await save(item._id ? items.map((i) => (i._id === item._id ? item : i)) : [...items, item]);

    if (done) setEditing(null);
  };

  const swap = (a, b) => {
    const next = [...items];
    const i = next.indexOf(a);
    const j = next.indexOf(b);
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
  };

  return (
    <div className="tp-timeline">
      {shown.length === 0 && !editing && <p className="tp-muted">{onlyTransport ? tx("No transport added for this day.") : tx("Nothing planned yet.")}</p>}

      {PARTS.map(([label, match]) => {
        const group = shown.filter((i) => match(i.startTime));

        if (!group.length) return null;

        return (
          <section key={label}>
            <h4>{tx(label)}</h4>
            <ol>
              {group.map((item, index) => (
                <li key={item._id}>
                  <time>{item.startTime || "—"}{item.endTime && ` – ${item.endTime}`}</time>
                  <div>
                    <strong>{tx(item.title)}</strong>
                    <span>
                      {[tx(ITEM_LABELS[item.type]), item.mode && tx(item.mode), item.to ? `${item.location} → ${item.to}` : item.location, duration(item.startTime, item.endTime), item.reference]
                        .filter(Boolean).join(" · ")}
                    </span>
                    {item.notes && <span>{item.notes}</span>}
                  </div>
                  <em>{item.cost ? formatMoney(item.cost) : ""}{item.includedInBooking && <small>{tx("in booking")}</small>}</em>
                  <div className="tp-icons">
                    <button type="button" disabled={busy || index === 0} onClick={() => swap(item, group[index - 1])} aria-label={tx("Move up")}><ArrowUp size={15} /></button>
                    <button type="button" disabled={busy || index === group.length - 1} onClick={() => swap(item, group[index + 1])} aria-label={tx("Move down")}><ArrowDown size={15} /></button>
                    <button type="button" onClick={() => setEditing({ ...item, cost: item.cost || "" })} aria-label={tx("Edit")}><Pencil size={15} /></button>
                    <button type="button" disabled={busy} onClick={() => save(items.filter((i) => i._id !== item._id))} aria-label={tx("Delete")}><Trash2 size={15} /></button>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        );
      })}

      {editing ? (
        <ItemForm key={editing._id || editing.type} initial={editing} hubs={hubs} types={types || Object.keys(ITEM_LABELS)} onSave={saveItem} onCancel={() => setEditing(null)} busy={busy} />
      ) : (
        <div className="tp-add-row">
          {(types || ["sightseeing", "activity", "meal", "transport", "break", "checkin", "checkout", "other"]).map((type) => (
            <button key={type} type="button" className="tp-chip" onClick={() => setEditing(blank(type))}>
              <Plus size={14} /> {onlyTransport ? tx("Add transport") : tx(ITEM_LABELS[type])}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default DayTimeline;
