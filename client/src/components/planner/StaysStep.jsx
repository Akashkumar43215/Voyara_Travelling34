import React, { useState } from "react";

import { useLanguage } from "../../context/LanguageContext";
import { checkRoomAvailability, getRoomsByStay, searchRealStays } from "../../services/api";
import { addTripStay, removeTripStay, saveHotel } from "../../services/trips";
import { formatMoney } from "../../utils/trip";
import StayExtras from "./StayExtras";
import StayCard from "./StayCard";
import { addDaysText, errorText, formatDay } from "./shared";

/**
 * Step 5: hotels and rooms for the nights of the trip, using the same search and inventory as the Stays page.
 */
const StaysStep = ({ trip, summary, act, busy }) => {
  const { t: tx } = useLanguage();
  const firstFree = summary.nightsWithoutStay[0] || trip.startDate;

  const [destination, setDestination] = useState(trip.days.find((d) => d.date === firstFree)?.destination || trip.destinations[0]?.name || "");
  const [checkIn, setCheckIn] = useState(firstFree);
  const [checkOut, setCheckOut] = useState(addDaysText(firstFree, 1));
  const [rooms, setRooms] = useState(trip.rooms || 1);
  const [hotels, setHotels] = useState(null);
  const [selected, setSelected] = useState(null); // { hotel, rooms: [...] }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [more, setMore] = useState(false);
  const place = trip.destinations.find((d) => d.name === destination);
  const infoOf = (stay) => summary.stays.find((s) => s.stayId === stay._id);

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

  const search = (e) => {
    e.preventDefault();
    setSelected(null);
    load(async () => setHotels((await searchRealStays({ lat: place.latitude, lon: place.longitude })).data || []));
  };

  const viewRooms = (hotel) =>
    load(async () => {
      const saved = (await saveHotel(hotel)).data;
      const list = (await getRoomsByStay(saved._id)).rooms || [];
      const checked = await Promise.all(
        list.map(async (room) => ({ ...room, availability: await checkRoomAvailability({ roomId: room._id, checkIn, checkOut, rooms }) }))
      );

      setSelected({ hotel: { ...hotel, image: saved.image || hotel.image || "" }, rooms: checked });
    });

  const add = async (room) => {
    const h = selected.hotel;
    const done = await act(() =>
      addTripStay(trip._id, {
        destination, checkIn, checkOut, rooms, roomId: room._id,
        hotel: { placeId: h.placeId, name: h.name, address: h.address, city: h.city, state: h.state, image: h.image },
      })
    );

    if (done) {
      setSelected(null);
      setHotels(null);
      if (checkOut < trip.endDate) {
        setCheckIn(checkOut);
        setCheckOut(addDaysText(checkOut, 1));
      }
    }
  };

  // every night already has a hotel: the search form waits until another is asked for
  const covered = trip.stays.length > 0 && summary.nightsWithoutStay.length === 0;

  return (
    <>
      <div className="tp-card">
        <h3>{tx("Your hotels")}</h3>
        {trip.stays.length === 0 && <p className="tp-muted">{tx("No hotel added yet.")}</p>}
        {trip.stays.map((stay) => (
          <StayCard key={stay._id} stay={stay} info={infoOf(stay)}>
            {["selected", "cancelled"].includes(infoOf(stay)?.status) && (
              <button type="button" className="btn btn-outline" disabled={busy} onClick={() => act(() => removeTripStay(trip._id, stay._id))}>{tx("Remove")}</button>
            )}
          </StayCard>
        ))}
        {summary.nightsWithoutStay.length > 0 && (
          <p className="tp-warning">{tx("Nights without a hotel:")} {summary.nightsWithoutStay.map(formatDay).join(", ")}</p>
        )}
        {covered && !more && <button type="button" className="btn btn-outline" onClick={() => setMore(true)}>{tx("Add another hotel")}</button>}
      </div>

      {trip.stays.length > 0 && (
        <div className="tp-card">
          <h3>{tx("Meal packages")}</h3>
          {trip.stays.map((stay) => (
            <StayExtras key={stay._id} trip={trip} stay={stay} info={infoOf(stay)} show="meals" act={act} busy={busy} />
          ))}
        </div>
      )}

      {(!covered || more) && (
      <div className="tp-card">
        <h3>{tx("Add a hotel")}</h3>
        <form className="tp-form" onSubmit={search}>
          <label>{tx("Destination")}
            <select value={destination} onChange={(e) => { setDestination(e.target.value); setHotels(null); setSelected(null); }} required>
              <option value="">{tx("Choose")}</option>
              {trip.destinations.map((d) => <option key={d._id} value={d.name}>{tx(d.name)}</option>)}
            </select>
          </label>
          <label>{tx("Check-in")}<input type="date" value={checkIn} min={trip.startDate} max={trip.endDate} onChange={(e) => { setCheckIn(e.target.value); setSelected(null); }} required /></label>
          <label>{tx("Check-out")}<input type="date" value={checkOut} min={checkIn} max={trip.endDate} onChange={(e) => { setCheckOut(e.target.value); setSelected(null); }} required /></label>
          <label>{tx("Rooms")}<input type="number" min="1" max="10" value={rooms} onChange={(e) => { setRooms(Number(e.target.value)); setSelected(null); }} required /></label>
          <div className="tp-actions wide">
            <button type="submit" className="btn btn-primary" disabled={loading || place?.latitude == null}>{tx("Search hotels")}</button>
          </div>
        </form>

        {trip.destinations.length === 0 && <p className="tp-muted">{tx("Add destinations first, then search for hotels there.")}</p>}
        {error && <p className="tp-error" role="alert">{error}</p>}
        {loading && <p className="tp-muted" role="status">{tx("Searching...")}</p>}
        {hotels?.length === 0 && <p className="tp-muted">{tx("No hotels were found here.")}</p>}

        {selected ? (
          <div>
            <button type="button" className="tp-link" onClick={() => setSelected(null)}>{tx("Back to the hotel list")}</button>
            <h4>{selected.hotel.name}</h4>
            {selected.rooms.map((room) => (
              <div className="tp-room" key={room._id}>
                <div>
                  <strong>{tx(room.name)}</strong>
                  <span>{tx(room.description)}</span>
                  <span>{tx("Up to {n} guests", { n: room.maxGuests })} · {room.availability.message}</span>
                </div>
                <em>{formatMoney(room.pricePerNight)} {tx("/ night")}</em>
                <button type="button" className="btn btn-primary" disabled={busy || !room.availability.available} onClick={() => add(room)}>{tx("Add to trip")}</button>
              </div>
            ))}
          </div>
        ) : (
          <div className="tp-hotels">
            {(hotels || []).slice(0, 12).map((hotel) => (
              <article key={hotel.placeId}>
                {hotel.image && <img src={hotel.image} alt="" loading="lazy" />}
                <h4>{hotel.name}</h4>
                <p>{hotel.address}</p>
                {hotel.price > 0 && <p><strong>{formatMoney(hotel.price)}</strong> {tx("/ night")}</p>}
                <button type="button" className="btn btn-outline" disabled={loading} onClick={() => viewRooms(hotel)}>{tx("View rooms")}</button>
              </article>
            ))}
          </div>
        )}
      </div>
      )}
    </>
  );
};

export default StaysStep;
