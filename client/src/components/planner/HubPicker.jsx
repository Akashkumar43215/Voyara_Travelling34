import React, { useEffect, useState } from "react";

import { useLanguage } from "../../context/LanguageContext";
import { getPlannerSetup, getSuggestedHubs } from "../../services/trips";

const HUB_TYPE = { flight: "airport", train: "railway", bus: "bus" };

/** The airports and stations an admin listed for a state; empty until loaded or if none were set up. */
export const useHubs = (region) => {
  const [hubs, setHubs] = useState([]);

  useEffect(() => {
    let live = true;

    setHubs([]);
    if (!region) return undefined;

    // the state's slug is its name in lower case with dashes
    const slug = region.toLowerCase().trim().replace(/\s+/g, "-");

    // the admin's own list first; a state without one gets the map's suggestions
    getPlannerSetup(slug)
      .then((r) => r.data.hubs || [])
      .catch(() => [])
      .then((own) => (own.length ? own : getSuggestedHubs(slug).then((r) => r.data)))
      .then((list) => live && setHubs(list))
      .catch(() => {}); // without any list the place is simply typed in

    return () => { live = false; };
  }, [region]);

  return hubs;
};

/** A dropdown of the listed places for the travel method; with no list the place is typed in. */
const HubPicker = ({ hubs, method, label, value, onChange }) => {
  const { t: tx } = useLanguage();
  const known = hubs.filter((h) => h.type === HUB_TYPE[method]);

  if (!known.length) return <label>{label}<input value={value} maxLength={160} onChange={(e) => onChange(e.target.value)} /></label>;

  return (
    <label>{label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{tx("Choose")}</option>
        {/* shortcut: a place saved earlier that is not on the list stays selectable */}
        {value && !known.some((h) => h.name === value) && <option value={value}>{value}</option>}
        {known.map((h) => <option key={h.name} value={h.name}>{h.name}</option>)}
      </select>
    </label>
  );
};

export default HubPicker;
