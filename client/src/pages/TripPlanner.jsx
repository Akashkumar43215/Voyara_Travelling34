import React, { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Map as MapIcon } from "lucide-react";

import PageHero from "../components/PageHero";
import { ErrorState } from "../components/StateMessage";
import Skeleton from "../components/Skeleton";
import { useLanguage } from "../context/LanguageContext";
import { addTripStay, createTrip, getMyTrips, updateTrip } from "../services/trips";
import TripInfoForm from "../components/planner/TripInfoForm";
import TripSetupForm from "../components/planner/TripSetupForm";
import JourneyForm from "../components/planner/JourneyForm";
import DestinationsStep from "../components/planner/DestinationsStep";
import ItineraryStep from "../components/planner/ItineraryStep";
import StaysStep from "../components/planner/StaysStep";
import ExtrasStep from "../components/planner/ExtrasStep";
import TripOverview from "../components/planner/TripOverview";
import BookStep from "../components/planner/BookStep";
import TripBoard from "../components/planner/TripBoard";
import DestinationPicker from "../components/planner/DestinationPicker";
import { errorText, formatDay } from "../components/planner/shared";
import "../components/planner/planner.css";

const STEPS = ["Trip information", "Arrival", "Destinations", "Daily itinerary", "Accommodation", "Transportation", "Meals and activities", "Departure", "Budget and review", "Booking and confirmation"];

/** The one place a trip is planned. Everything is saved on the server, so steps can be visited in any order. */
const TripPlanner = () => {
  const { t: tx } = useLanguage();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [params, setParams] = useSearchParams();
  // no ?step= means the trip board
  const step = params.has("step") ? Math.min(10, Math.max(1, Number(params.get("step")) || 1)) : 0;

  const [data, setData] = useState(undefined); // undefined: loading, null: no active trip
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loadFailed, setLoadFailed] = useState("");
  const [destination, setDestination] = useState(""); // chosen before the trip exists

  const load = useCallback(() => {
    setLoadFailed("");
    getMyTrips()
      .then((r) => setData(r.data.find((t) => t.trip.status === "active") || null))
      .catch((e) => setLoadFailed(errorText(e)));
  }, []);

  useEffect(load, [load]);

  const go = (n) => {
    setError("");
    setNotice("");
    setParams(n ? { step: String(n) } : {});
    window.scrollTo(0, 0);
  };

  /** Runs a change on the server and shows the trip it sends back. Resolves true when it worked. */
  const act = async (work) => {
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const response = await work();

      setData(response.data);
      setNotice(response.message || "");

      return true;
    } catch (err) {
      setError(errorText(err));
      // show what is really saved: some bookings may have been made before the one that failed
      load();

      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = async ({ arrival, departure, ...basics }) => {
    let made;
    const ok = await act(async () => (made = await createTrip(basics)));

    if (!ok) return;

    // how and when the traveller arrives and leaves
    if (arrival || departure) await act(() => updateTrip(made.data.trip._id, { ...(arrival && { arrival }), ...(departure && { departure }) }));

    // a hotel chosen on the Stays pages before the trip existed
    if (state?.pendingStay) {
      await act(() => addTripStay(made.data.trip._id, state.pendingStay));
      navigate("/plan?step=5", { replace: true, state: null });
    } else go(0);
  };

  const body = () => {
    const { trip, summary } = data;
    const common = { trip, summary, act, busy };

    switch (step) {
      case 1: return <TripInfoForm key={trip._id} initial={trip} busy={busy} submitLabel={tx("Save trip")} onSave={(form) => act(() => updateTrip(trip._id, form))} />;
      case 2: return <JourneyForm key="arrival" kind="arrival" {...common} />;
      case 3: return <DestinationsStep {...common} />;
      case 4: return <ItineraryStep {...common} />;
      case 5: return <StaysStep {...common} />;
      case 6: return <ExtrasStep key="transport" kind="transport" {...common} />;
      case 7: return <ExtrasStep key="meals" kind="meals" {...common} />;
      case 8: return <JourneyForm key="departure" kind="departure" {...common} />;
      case 9: return <TripOverview data={data} onEdit={go} />;
      default: return <BookStep data={data} act={act} busy={busy} />;
    }
  };

  return (
    <div className="tp-page">
      <PageHero
        compact
        eyebrow={tx("Complete trip planner")}
        icon={<MapIcon />}
        title={data?.trip.name || tx("Plan a trip")}
        subtitle={data ? `${tx(data.trip.region)} · ${formatDay(data.trip.startDate)} – ${formatDay(data.trip.endDate)}` : tx("One trip, from arrival to departure.")}
      />
      <div className="container">
        {loadFailed ? (
          <ErrorState title={tx("Unable to load your trips.")} text={loadFailed} onRetry={load} retryLabel={tx("Try again")} />
        ) : data === undefined ? (
          <Skeleton height="14rem" plate />
        ) : (
          <>
            {data && step > 0 && (
              <div className="tp-actions tp-views">
                <button type="button" className="btn btn-outline" onClick={() => go(0)}><ArrowLeft size={16} /> {tx("Back to trip board")}</button>
              </div>
            )}

            {data && step > 0 && (
              <nav aria-label={tx("Planning steps")}>
                <ol className="tp-steps">
                  {STEPS.map((label, i) => (
                    <li key={label}>
                      <button type="button" aria-current={step === i + 1 ? "step" : undefined} onClick={() => go(i + 1)}><b>{i + 1}</b>{tx(label)}</button>
                    </li>
                  ))}
                </ol>
              </nav>
            )}

            {error && <p className="tp-error" role="alert">{error}</p>}
            {notice && <p className="tp-success" role="status">{notice}</p>}

            {data && !step ? (
              <TripBoard key={data.trip._id} trip={data.trip} summary={data.summary} act={act} busy={busy} onStep={go} />
            ) : data ? (
              <>
                {body()}
                <div className="tp-nav">
                  {step > 1 ? <button type="button" className="btn btn-outline" onClick={() => go(step - 1)}><ArrowLeft size={16} /> {tx("Back")}</button> : <span />}
                  {step < 10 && <button type="button" className="btn btn-primary" onClick={() => go(step + 1)}>{tx("Next")}: {tx(STEPS[step])} <ArrowRight size={16} /></button>}
                </div>
              </>
            ) : (
              <>
                {!state?.prefill?.region && <DestinationPicker selected={destination} onPick={setDestination} />}
                {destination || state?.prefill?.region ? (
                  <>
                    <TripSetupForm key={destination} initial={{ ...state?.prefill, ...(destination ? { region: destination } : {}) }} busy={busy} onSave={create} />
                  </>
                ) : (
                  <p className="tp-muted">{tx("Choose a destination to continue.")}</p>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default TripPlanner;
