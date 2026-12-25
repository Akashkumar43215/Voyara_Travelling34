import { Bike, Bus, Car, CarFront, Coffee, Soup, Sparkles, Utensils } from "lucide-react";
import React, { useEffect, useState } from "react";

import { useLanguage } from "../../context/LanguageContext";
import { getAddonCatalog, getNearbyActivities } from "../../services/api";
import { updateTripStay } from "../../services/trips";
import { formatMoney } from "../../utils/trip";

const VEHICLE_ICONS = { cab: Car, suv: CarFront, bike: Bike, bus: Bus };
const MEALS = [["breakfast", "Breakfast", Coffee], ["lunch", "Lunch", Utensils], ["dinner", "Dinner", Soup]];

/**
 * The bookable extras of one hotel stay: meal package, rental vehicle or activities
 * (`show` picks which). They are priced by the server and paid with the stay.
 */
const StayExtras = ({ trip, stay, info, show, act, busy }) => {
  const { t: tx } = useLanguage();
  const [catalog, setCatalog] = useState(null);
  const [activities, setActivities] = useState([]);
  const [failed, setFailed] = useState(false);
  const locked = info && !["selected", "cancelled"].includes(info.status);
  const destination = trip.destinations.find((d) => d.name === stay.destination);
  const lat = destination?.latitude;
  const lon = destination?.longitude;

  useEffect(() => {
    if (show !== "activities") {
      getAddonCatalog(stay.pricePerNight).then((r) => setCatalog(r.data)).catch(() => setFailed(true));
      return;
    }

    // without coordinates the server still returns its own experiences
    getNearbyActivities({ lat: lat ?? 20.27, lon: lon ?? 85.84 })
      .then((r) => setActivities([...(r.data?.experiences || []), ...(lat != null ? r.data?.nearby || [] : [])]))
      .catch(() => setFailed(true));
  }, [show, stay.pricePerNight, lat, lon]);

  const save = (changes) =>
    act(() => updateTripStay(trip._id, stay._id, { meals: stay.meals, transport: stay.transport, activities: stay.activities, ...changes }));

  const transport = stay.transport?.mode ? stay.transport : null;
  const mode = catalog?.transport.find((m) => m.id === transport?.mode);

  const pickVehicle = (id) => {
    const chosen = catalog.transport.find((m) => m.id === id);

    if (!chosen) return save({ transport: null });

    const nights = Math.round((Date.parse(stay.checkOut) - Date.parse(stay.checkIn)) / 86400000);
    const vehicles = Math.ceil((trip.adults + trip.children) / chosen.seats);

    return save({ transport: { mode: id, ac: Boolean(chosen.prices.ac), vehicles, days: nights } });
  };

  return (
    <fieldset className="tp-extras" disabled={busy || locked}>
      <legend>{stay.hotel.name}</legend>
      {locked && <p className="tp-muted">{tx("This stay is already booked. Cancel the booking first.")}</p>}
      {failed && <p className="tp-muted">{tx("The price list could not be loaded.")}</p>}

      {show === "meals" && catalog && MEALS.map(([key, label, Icon]) => (
        <label className="tp-check" key={key}>
          <input type="checkbox" checked={Boolean(stay.meals?.[key])} onChange={(e) => save({ meals: { ...stay.meals, [key]: e.target.checked } })} />
          <Icon size={16} aria-hidden="true" /> {tx(label)} <span>{formatMoney(catalog.mealPrices[key])} {tx("per person per night")}</span>
        </label>
      ))}

      {show === "transport" && catalog && (
        <div className="tp-form">
          <div className="wide">
            <p className="tp-muted">{tx("Rental vehicle with this stay")}</p>
            <div className="tp-picks" role="group" aria-label={tx("Rental vehicle with this stay")}>
              <button type="button" className="tp-chip" aria-pressed={!transport} onClick={() => pickVehicle("")}>{tx("Not added")}</button>
              {catalog.transport.map((m) => {
                const Icon = VEHICLE_ICONS[m.id] || Car;

                return <button type="button" key={m.id} className="tp-chip" aria-pressed={transport?.mode === m.id} onClick={() => pickVehicle(m.id)}><Icon size={16} aria-hidden="true" /> {tx(m.label)}</button>;
              })}
            </div>
          </div>
          {transport && mode && (
            <>
              <label>{tx("Days")}
                <input type="number" min="1" max="30" key={transport.days} defaultValue={transport.days} onBlur={(e) => Number(e.target.value) !== transport.days && save({ transport: { ...transport, days: Number(e.target.value) } })} />
              </label>
              {mode.prices.ac && mode.prices.nonAc && (
                <label className="tp-check"><input type="checkbox" checked={transport.ac} onChange={(e) => save({ transport: { ...transport, ac: e.target.checked } })} />AC</label>
              )}
              <p className="tp-muted">{formatMoney(transport.ac ? mode.prices.ac : mode.prices.nonAc)} {tx("per vehicle per day")} × {transport.vehicles}</p>
            </>
          )}
        </div>
      )}

      {show === "activities" && (
        <div className="tp-activity-list">
          {activities.map((a) => {
            const chosen = stay.activities.some((x) => x.id === a.id);
            const next = chosen ? stay.activities.filter((x) => x.id !== a.id) : [...stay.activities, { id: a.id, name: a.name }];

            return (
              <label className="tp-check" key={a.id}>
                <input type="checkbox" checked={chosen} onChange={() => save({ activities: next })} />
                <Sparkles size={16} aria-hidden="true" /> {tx(a.name)} <span>{formatMoney(a.price)}</span>
              </label>
            );
          })}
        </div>
      )}
    </fieldset>
  );
};

export default StayExtras;
