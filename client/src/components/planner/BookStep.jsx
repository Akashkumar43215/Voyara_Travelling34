import React, { useState } from "react";
import { useNavigate } from "react-router-dom";

import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { bookTrip } from "../../services/trips";
import { formatMoney } from "../../utils/trip";
import StayCard from "./StayCard";

/** Step 10: turn the selected stays into bookings, then pay them one after another. */
const BookStep = ({ data, act, busy }) => {
  const { t: tx } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { trip, summary, bookings } = data;
  const [traveler, setTraveler] = useState({ name: user?.name || "", email: user?.email || "", phone: "" });
  const set = (key) => (e) => setTraveler({ ...traveler, [key]: e.target.value });

  const waiting = summary.stays.filter((s) => ["selected", "cancelled"].includes(s.status));
  const unpaid = bookings.filter((b) => b.status !== "cancelled" && b.paymentStatus !== "paid");
  const estimate = waiting.reduce((sum, s) => sum + s.total, 0);
  const allDone = trip.stays.length > 0 && !waiting.length && !unpaid.length;

  return (
    <>
      <div className="tp-card">
        <h3>{tx("Your reservations")}</h3>
        {trip.stays.length === 0 && <p className="tp-muted">{tx("Add a hotel in the Accommodation step to make a booking.")}</p>}
        {trip.stays.map((stay) => <StayCard key={stay._id} stay={stay} info={summary.stays.find((s) => s.stayId === stay._id)} />)}
        <p className="tp-muted">{tx("Only hotel stays and their meals, vehicle and experiences are booked here. Everything else in your plan is yours to arrange.")}</p>
        {allDone && <p className="tp-success" role="status">{tx("Your trip is confirmed. All stays are booked and paid.")}</p>}
      </div>

      {waiting.length > 0 && (
        <form className="tp-form tp-card" onSubmit={(e) => { e.preventDefault(); act(() => bookTrip(trip._id, traveler)); }}>
          <h3 className="wide">{tx("Lead traveller")}</h3>
          <label>{tx("Full name")}<input value={traveler.name} onChange={set("name")} required minLength={2} maxLength={100} /></label>
          <label>{tx("Email")}<input type="email" value={traveler.email} onChange={set("email")} required /></label>
          <label>{tx("Phone")}<input type="tel" value={traveler.phone} onChange={set("phone")} required minLength={10} maxLength={30} /></label>
          <div className="tp-actions wide">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {tx("Book my stays")}{estimate > 0 && ` · ${formatMoney(estimate)}`}
            </button>
          </div>
        </form>
      )}

      {unpaid.length > 0 && (
        <div className="tp-card">
          <h3>{tx("Payment pending")}</h3>
          <p>{tx("Amount to pay:")} <strong>{formatMoney(unpaid.reduce((sum, b) => sum + b.pricing.totalAmount, 0))}</strong></p>
          <button type="button" className="btn btn-primary" onClick={() => navigate("/payment", { state: { booking: unpaid[0], trip: { pending: unpaid.slice(1), paid: [] } } })}>
            {tx("Pay now")}
          </button>
        </div>
      )}
    </>
  );
};

export default BookStep;
