import React from "react";

import { useLanguage } from "../../context/LanguageContext";
import { formatMoney } from "../../utils/trip";
import { formatDay, statusText } from "./shared";

/** One hotel stay with where it stands: selected, booking pending, confirmed... */
const StayCard = ({ stay, info, children }) => {
  const { t: tx } = useLanguage();

  return (
    <article className="tp-stay">
      {stay.hotel.image && <img src={stay.hotel.image} alt="" loading="lazy" />}
      <div>
        <h4>{stay.hotel.name}</h4>
        <p>{stay.hotel.address}</p>
        <p>{formatDay(stay.checkIn)} → {formatDay(stay.checkOut)} · {tx(stay.roomName)} × {stay.rooms} · {formatMoney(stay.pricePerNight)} {tx("/ night")}</p>
        {info && (
          <p>
            <span className={`tp-status ${info.status.replace(" ", "-")}`}>{statusText(info.status)}</span>
            {info.paymentStatus && <span className="tp-status">{statusText(info.paymentStatus)}</span>}
            {info.reference && <code>{info.reference}</code>}
            {info.total > 0 && <strong> {formatMoney(info.total)}</strong>}
          </p>
        )}
      </div>
      {children}
    </article>
  );
};

export default StayCard;
