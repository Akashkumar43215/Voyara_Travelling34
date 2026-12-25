import React from "react";

import { useLanguage } from "../../context/LanguageContext";
import { formatMoney } from "../../utils/trip";
import { CATEGORY_LABELS } from "./shared";

const BudgetPanel = ({ summary }) => {
  const { t: tx } = useLanguage();
  const c = summary.categories;
  const largest = Math.max(1, ...Object.values(c));

  return (
    <div className="tp-card">
      <h3>{tx("Trip budget")}</h3>
      <div className="tp-totals">
        <div><span>{tx("Estimated total")}</span><strong>{formatMoney(summary.total)}</strong></div>
        <div><span>{tx("Confirmed and paid")}</span><strong>{formatMoney(summary.confirmed)}</strong></div>
        {summary.remaining !== null && (
          <div className={summary.remaining < 0 ? "over" : ""}>
            <span>{summary.remaining < 0 ? tx("Over budget by") : tx("Left in your budget")}</span>
            <strong>{formatMoney(Math.abs(summary.remaining))}</strong>
          </div>
        )}
      </div>
      <p className="tp-muted">
        {tx("Accommodation")} {formatMoney(c.accommodation)} · {tx("Transport")} {formatMoney(summary.transportation)} · {tx("Food")} {formatMoney(c.food)} · {tx("Activities")} {formatMoney(c.activities + c.sightseeing)} · {tx("Other expenses")} {formatMoney(c.other)}
      </p>
      <ul className="tp-bars">
        {Object.entries(c).map(([key, value]) => (
          <li key={key}>
            <span>{tx(CATEGORY_LABELS[key])}</span>
            <i><b style={{ width: `${(value / largest) * 100}%` }} /></i>
            <em>{formatMoney(value)}</em>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default BudgetPanel;
