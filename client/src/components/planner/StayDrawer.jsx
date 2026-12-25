import React, { useEffect, useRef, useState } from "react";

import { useLanguage } from "../../context/LanguageContext";
import { checkRoomAvailability, getAddonCatalog, getRoomsByStay, getTripQuote, searchRealStays } from "../../services/api";
import { addTripStay, saveHotel } from "../../services/trips";
import { formatMoney, nightsBetween } from "../../utils/trip";
import { errorText, formatDay } from "./shared";

const FILTERS = [["home", "Homestays & BnBs", ["homestay", "villa", "apartment", "hostel"]], ["hotel", "Hotels & resorts", ["hotel", "resort"]], ["all", "All properties", null]];
const PLANS = [["Room only", []], ["Breakfast", ["breakfast"]], ["Breakfast + Dinner", ["breakfast", "dinner"]], ["All meals", ["breakfast", "lunch", "dinner"]]];

/** The hotels for one block of nights, in a side panel: pick a room and a meal plan, then use the stay. */
const StayDrawer = ({ trip, block, act, busy, onClose }) => {
  const { t: tx } = useLanguage();
  const dialog = useRef(null);
  const [hotels, setHotels] = useState(null);
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(null); // { hotel, rooms }
  const [roomId, setRoomId] = useState("");
  const [plan, setPlan] = useState(0);
  const [prices, setPrices] = useState(null);
  const [quote, setQuote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const place = trip.destinations.find((d) => d.name === block.city);
  const asked = trip.rooms || 1;
  const people = trip.adults + trip.children;
  const nights = nightsBetween(block.checkIn, block.checkOut);
  // as many rooms as the group needs for this room type, never fewer than the trip asked for
  const roomsFor = (r) => Math.max(asked, Math.ceil(people / r.maxGuests));

  const load = async (work) => {
    setLoading(true);
    setError("");

    try {
      await work();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    dialog.current.showModal?.();
    // shortcut: the 12 nearest only; each hotel's photo is looked up, so a longer list opens slowly
    load(async () => setHotels((await searchRealStays({ lat: place.latitude, lon: place.longitude, limit: 12 })).data || []));
  }, []);

  const view = (hotel) =>
    load(async () => {
      const saved = (await saveHotel(hotel)).data;
      const list = (await getRoomsByStay(saved._id)).rooms || [];
      const checked = await Promise.all(
        list.map(async (room) => ({ ...room, availability: await checkRoomAvailability({ roomId: room._id, checkIn: block.checkIn, checkOut: block.checkOut, rooms: roomsFor(room) }) }))
      );

      setOpen({ hotel: { ...hotel, image: saved.image || hotel.image || "" }, rooms: checked });
      setRoomId("");
      setPlan(0);
      setPrices(null);
    });

  const choose = (room) => {
    setRoomId(room._id);
    getAddonCatalog(room.pricePerNight).then((r) => setPrices(r.data.mealPrices)).catch(() => setPrices(null));
  };

  // the same price the booking will charge: the server works it out (children eat for half)
  useEffect(() => {
    const picked = open?.rooms.find((x) => x._id === roomId);

    setQuote(null);
    if (!picked) return undefined;

    let live = true;
    const meals = Object.fromEntries(PLANS[plan][1].map((m) => [m, true]));

    getTripQuote({ roomId, rooms: roomsFor(picked), nights, adults: trip.adults, children: trip.children, meals })
      .then((r) => live && setQuote(r.data))
      .catch(() => {});

    return () => { live = false; };
  }, [roomId, plan]);

  const use = async () => {
    const h = open.hotel;
    const done = await act(async () => {
      try {
        return await addTripStay(trip._id, {
          destination: block.city, checkIn: block.checkIn, checkOut: block.checkOut, rooms: roomsFor(room), roomId,
          meals: Object.fromEntries(PLANS[plan][1].map((m) => [m, true])),
          hotel: { placeId: h.placeId, name: h.name, address: h.address, city: h.city, state: h.state, image: h.image },
        });
      } catch (err) {
        setError(errorText(err)); // the page behind this panel is covered, so say why here
        throw err;
      }
    });

    if (done) onClose();
  };

  const mealsPerNight = (keys) => keys.reduce((sum, key) => sum + (prices?.[key] || 0), 0);
  const room = open?.rooms.find((r) => r._id === roomId);
  const wanted = FILTERS.find(([id]) => id === filter)[2];
  const shown = (hotels || []).filter((h) => !wanted || wanted.includes(h.stayType)).slice(0, 12);

  return (
    <dialog ref={dialog} className="tp-drawer" onClose={onClose} aria-label={tx("Stay in {city}", { city: tx(block.city) })}>
      <header>
        <div>
          <h3>{tx("Stay in {city}", { city: tx(block.city) })}</h3>
          <p className="tp-muted">{formatDay(block.checkIn)} → {formatDay(block.checkOut)}</p>
        </div>
        <button type="button" className="tp-chip" onClick={onClose}>{tx("Close")}</button>
      </header>

      <div className="tp-picks">
        {FILTERS.map(([id, label]) => <button type="button" key={id} className="tp-chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>{tx(label)}</button>)}
      </div>

      {error && <p className="tp-error" role="alert">{error}</p>}
      {loading && <p className="tp-muted" role="status">{tx("Searching...")}</p>}
      {hotels && !shown.length && <p className="tp-muted">{tx("No hotels were found here.")}</p>}

      {shown.map((hotel) => (
        <article className="tp-hotel" key={hotel.placeId}>
          {hotel.image && <img src={hotel.image} alt="" loading="lazy" />}
          <h4>{hotel.name}</h4>
          <p className="tp-muted">{hotel.address}</p>
          {hotel.price > 0 && <p><strong>{formatMoney(hotel.price)}</strong> {tx("/ night")}</p>}

          {open?.hotel.placeId !== hotel.placeId ? (
            <button type="button" className="btn btn-outline" disabled={loading} onClick={() => view(hotel)}>{tx("Choose room")}</button>
          ) : (
            <>
              <h4>1. {tx("Room")}</h4>
              {open.rooms.map((r) => (
                <button type="button" key={r._id} className="tp-room-pick" aria-pressed={roomId === r._id} disabled={!r.availability.available} onClick={() => choose(r)}>
                  <span><strong>{tx(r.name)}</strong><small>{tx("Up to {n} guests", { n: r.maxGuests })}{roomsFor(r) > asked && ` · ${tx("{n} rooms for your group", { n: roomsFor(r) })}`} · {r.availability.message}</small></span>
                  <em>{formatMoney(r.pricePerNight)}</em>
                </button>
              ))}

              {room && (
                <>
                  <h4>2. {tx("Meal plan, per person per night")}</h4>
                  <div className="tp-picks">
                    {PLANS.map(([label, keys], i) => (
                      <button type="button" key={label} className="tp-chip" aria-pressed={plan === i} disabled={keys.length > 0 && !prices} onClick={() => setPlan(i)}>
                        {tx(label)}{keys.length > 0 && prices && ` · ${formatMoney(mealsPerNight(keys))}`}
                      </button>
                    ))}
                  </div>
                  <dl className="tp-quote" aria-busy={!quote}>
                    <div><dt>{tx("Room")}<small>{formatMoney(room.pricePerNight)} × {roomsFor(room)} × {nights}</small></dt><dd>{quote ? formatMoney(quote.roomTotal) : "..."}</dd></div>
                    {quote?.mealsTotal > 0 && <div><dt>{tx("Meals")}<small>{tx(PLANS[plan][0])} · {formatMoney(mealsPerNight(PLANS[plan][1]))} × {trip.adults + trip.children / 2} × {nights}</small></dt><dd>{formatMoney(quote.mealsTotal)}</dd></div>}
                    {quote?.taxes > 0 && <div><dt>{tx("Taxes & fees")}<small>5%</small></dt><dd>{formatMoney(quote.taxes)}</dd></div>}
                    <div className="tp-quote-total"><dt>{tx("Total")}</dt><dd>{quote ? formatMoney(quote.totalAmount) : "..."}</dd></div>
                  </dl>
                  <button type="button" className="btn btn-primary" disabled={busy || !quote} onClick={use}>{tx("Use this stay")}{quote && ` · ${formatMoney(quote.totalAmount)}`}</button>
                </>
              )}
            </>
          )}
        </article>
      ))}
    </dialog>
  );
};

export default StayDrawer;
