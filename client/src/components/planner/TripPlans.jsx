import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { useLanguage } from "../../context/LanguageContext";
import { getMyTrips, setTripStatus } from "../../services/trips";
import { formatMoney } from "../../utils/trip";
import { ErrorState } from "../StateMessage";
import TripOverview from "./TripOverview";
import { errorText, formatDay } from "./shared";
import "./planner.css";

/** My Trips: the one active trip, then completed and cancelled ones. `onChanged` reloads the bookings list. */
const TripPlans = ({ onChanged }) => {
  const { t: tx } = useLanguage();
  const [trips, setTrips] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState("");
  const [cancel, setCancel] = useState(null); // the refund preview waiting for a yes
  const [busy, setBusy] = useState(false);

  const load = () => getMyTrips().then((r) => setTrips(r.data)).catch((e) => setError(errorText(e)));

  useEffect(() => { load(); }, []);

  const run = async (work) => {
    setBusy(true);
    setError("");

    try {
      await work();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const finish = (id, status) =>
    run(async () => {
      await setTripStatus(id, status);
      setCancel(null);
      await load();
      onChanged?.();
    });

  const askCancel = (id) => run(async () => setCancel((await setTripStatus(id, "cancelled", true)).data));

  if (!trips) {
    return error ? (
      <ErrorState title={tx("Unable to load your trips.")} text={error} onRetry={() => { setError(""); load(); }} retryLabel={tx("Try again")} />
    ) : (
      <p className="tp-muted" role="status">{tx("Loading your trips...")}</p>
    );
  }

  const active = trips.find((t) => t.trip.status === "active");

  const card = (data) => {
    const { trip, summary } = data;
    const booked = summary.stays.filter((s) => s.status === "confirmed").length;
    const isActive = trip.status === "active";
    const allBooked = trip.stays.length > 0 && booked === trip.stays.length; // nothing left to plan or pay

    return (
      <article className="tp-card" key={trip._id}>
        <h3>{trip.name}</h3>
        <p>{formatDay(trip.startDate)} – {formatDay(trip.endDate)} · {trip.destinations.map((d) => tx(d.name)).join(" → ") || tx(trip.region)}</p>
        <p className="tp-muted">
          {tx("{done} of {total} stays confirmed", { done: booked, total: trip.stays.length })} · {tx("Estimated total")}: {formatMoney(summary.total)} · {tx("Confirmed and paid")}: {formatMoney(summary.confirmed)}
        </p>
        <div className="tp-actions">
          {isActive && <Link to={allBooked ? "/plan" : "/plan?step=4"} className="btn btn-primary">{allBooked ? tx("View my trip") : tx("Continue planning")}</Link>}
          {isActive && <Link to="/plan?step=10" className="btn btn-outline">{tx("Bookings and payment")}</Link>}
          <button type="button" className="btn btn-outline" aria-expanded={open === trip._id} onClick={() => setOpen(open === trip._id ? "" : trip._id)}>{tx("Trip details")}</button>
          {isActive && <button type="button" className="btn btn-outline" disabled={busy} onClick={() => finish(trip._id, "completed")}>{tx("Mark completed")}</button>}
          {isActive && <button type="button" className="btn btn-outline" disabled={busy} onClick={() => askCancel(trip._id)}>{tx("Cancel trip")}</button>}
        </div>

        {isActive && cancel && (
          <div className="tp-confirm" role="alertdialog" aria-label={tx("Cancel trip")}>
            <p><strong>{tx("Cancel this trip and all its bookings?")}</strong></p>
            {cancel.bookings.map((b) => <p key={b.reference}>{b.hotel} ({b.reference}) · {tx("Refund")}: {formatMoney(b.refundAmount)}</p>)}
            <p>{tx("Total refund")}: <strong>{formatMoney(cancel.refundTotal)}</strong></p>
            <div className="tp-actions">
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => finish(trip._id, "cancelled")}>{tx("Yes, cancel trip")}</button>
              <button type="button" className="btn btn-outline" onClick={() => setCancel(null)}>{tx("Keep trip")}</button>
            </div>
          </div>
        )}

        {open === trip._id && <TripOverview data={data} />}
      </article>
    );
  };

  const history = (status, title) => {
    const list = trips.filter((t) => t.trip.status === status);

    return list.length > 0 && <section><h2>{title}</h2>{list.map(card)}</section>;
  };

  return (
    <div className="tp-plans">
      {error && <p className="tp-error" role="alert">{error}</p>}
      <section>
        <h2>{tx("Active trip")}</h2>
        {active ? card(active) : (
          <div className="tp-card">
            <p>{tx("You have no active trip.")}</p>
            <Link to="/plan" className="btn btn-primary">{tx("Plan a trip")}</Link>
          </div>
        )}
      </section>
      {history("completed", tx("Completed trips"))}
      {history("cancelled", tx("Cancelled trips"))}
    </div>
  );
};

export default TripPlans;
