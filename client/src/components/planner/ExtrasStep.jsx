import React from "react";

import { useLanguage } from "../../context/LanguageContext";
import ItineraryStep from "./ItineraryStep";
import StayExtras from "./StayExtras";

/** Steps 6 and 7: bookable extras of each stay, then the entries of those kinds day by day. */
const ExtrasStep = ({ kind, trip, summary, act, busy }) => {
  const { t: tx } = useLanguage();
  const transport = kind === "transport";

  return (
    <>
      {/* the hotel vehicles are gone from the transport step: the traveller adds their own below */}
      {!transport && (
        <div className="tp-card">
          <h3>{tx("Experiences you can book with a hotel")}</h3>
          {trip.stays.length === 0 && <p className="tp-muted">{tx("Add a hotel to book these. You can still plan your own below.")}</p>}
          {trip.stays.map((stay) => (
            <StayExtras key={stay._id} trip={trip} stay={stay} info={summary.stays.find((s) => s.stayId === stay._id)} show="activities" act={act} busy={busy} />
          ))}
        </div>
      )}
      <p className="tp-muted">
        {transport
          ? `${tx("Add pickups, local rides and travel between cities. These are your own plans: VOYARA does not book tickets.")} ${tx("Optional: only add the rides you want to remember.")}`
          : tx("Add meals, sightseeing and experiences to each day.")}
      </p>
      <ItineraryStep trip={trip} types={transport ? ["transport"] : ["meal", "sightseeing", "activity"]} act={act} busy={busy} />
    </>
  );
};

export default ExtrasStep;
