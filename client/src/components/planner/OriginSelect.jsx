import React, { useEffect, useState } from "react";

import { useLanguage } from "../../context/LanguageContext";
import { getPlannerSetup } from "../../services/trips";

// shortcut: without a chosen state, a fixed list of the main departure cities; one saved earlier that is not listed stays selectable
const CITIES = [
  "Agartala", "Agra", "Ahmedabad", "Amritsar", "Aurangabad", "Bengaluru", "Bhopal", "Bhubaneswar", "Chandigarh", "Chennai",
  "Coimbatore", "Cuttack", "Dehradun", "Delhi", "Goa", "Guwahati", "Gwalior", "Hyderabad", "Imphal", "Indore",
  "Jaipur", "Jammu", "Jodhpur", "Kanpur", "Kochi", "Kolkata", "Kozhikode", "Lucknow", "Ludhiana", "Madurai",
  "Mangaluru", "Mumbai", "Mysuru", "Nagpur", "Nashik", "Patna", "Pune", "Raipur", "Rajkot", "Ranchi",
  "Shillong", "Siliguri", "Srinagar", "Surat", "Thiruvananthapuram", "Tiruchirappalli", "Udaipur", "Vadodara", "Varanasi", "Vijayawada", "Visakhapatnam",
];

/** The city the traveller starts from: the chosen state's own cities (from its places) once there is one. */
const OriginSelect = ({ region, value, onChange }) => {
  const { t: tx } = useLanguage();
  const [own, setOwn] = useState([]);
  const cities = own.length ? own : CITIES;

  useEffect(() => {
    let live = true;

    setOwn([]);
    if (!region) return undefined;

    getPlannerSetup(region.toLowerCase().trim().replace(/\s+/g, "-"))
      .then((r) => live && setOwn((r.data.cities || []).map((c) => c.name)))
      .catch(() => {}); // the general list stays

    return () => { live = false; };
  }, [region]);

  return (
    <label>{tx("Starting city")}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{tx("Choose")}</option>
        {value && !cities.includes(value) && <option value={value}>{value}</option>}
        {cities.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    </label>
  );
};

export default OriginSelect;
