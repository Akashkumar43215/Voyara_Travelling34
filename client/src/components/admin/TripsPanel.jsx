import React, { useEffect, useState } from "react";

import { useLanguage } from "../../context/LanguageContext";
import { getAdminTrips } from "../../services/trips";
import { formatMoney } from "../../utils/trip";
import TripOverview from "../planner/TripOverview";
import { errorText, formatDay, statusText } from "../planner/shared";
import "../planner/planner.css";

/** Admin: every traveller's trip. Revenue counts paid bookings only. */
const TripsPanel = () => {
  const { t: tx } = useLanguage();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState("");

  useEffect(() => {
    let live = true;

    setError("");
    getAdminTrips({ status, page })
      .then((r) => live && setResult(r))
      .catch((e) => live && setError(errorText(e)));

    return () => { live = false; };
  }, [status, page]);

  return (
    <div className="tp-plans container">
      <div className="tp-card">
        <h3>{tx("Trips")}</h3>
        <div className="tp-form">
          <label>{tx("Status")}
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="">{tx("All")}</option>
              <option value="active">{tx("Planned")}</option>
              <option value="completed">{tx("Completed")}</option>
              <option value="cancelled">{tx("Cancelled")}</option>
            </select>
          </label>
        </div>
        {result && <p>{tx("Paid revenue from trips")}: <strong>{formatMoney(result.paidRevenue)}</strong></p>}
        {error && <p className="tp-error" role="alert">{error}</p>}
        {!result && !error && <p className="tp-muted" role="status">{tx("Loading...")}</p>}
        {result?.data.length === 0 && <p className="tp-muted">{tx("No trips yet")}</p>}
      </div>

      {result?.data.map((data) => {
        const { trip, summary, bookings } = data;

        return (
          <article className="tp-card" key={trip._id}>
            <h3>{trip.name} <span className="tp-status">{statusText(trip.status)}</span></h3>
            <p>{trip.user?.name} ({trip.user?.email}) · {formatDay(trip.startDate)} – {formatDay(trip.endDate)}</p>
            <p className="tp-muted">{trip.destinations.map((d) => tx(d.name)).join(" → ") || tx(trip.region)} · {tx("Estimated total")}: {formatMoney(summary.total)} · {tx("Confirmed and paid")}: {formatMoney(summary.confirmed)}</p>
            {bookings.map((b) => (
              <p key={b._id}>
                <code>{b.bookingReference}</code> {b.accommodation?.name} · {statusText(b.status === "pending" ? "booking pending" : b.status)} · {statusText(b.paymentStatus === "pending" ? "payment pending" : b.paymentStatus)} · {formatMoney(b.pricing?.totalAmount)}
              </p>
            ))}
            <button type="button" className="tp-link" aria-expanded={open === trip._id} onClick={() => setOpen(open === trip._id ? "" : trip._id)}>{tx("Trip details")}</button>
            {open === trip._id && <TripOverview data={data} />}
          </article>
        );
      })}

      {result?.pages > 1 && (
        <div className="tp-nav">
          <button type="button" className="btn btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tx("Back")}</button>
          <button type="button" className="btn btn-outline" disabled={page >= result.pages} onClick={() => setPage(page + 1)}>{tx("Next")}</button>
        </div>
      )}
    </div>
  );
};

export default TripsPanel;
