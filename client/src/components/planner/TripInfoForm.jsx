import React, { useEffect, useState } from "react";

import { useLanguage } from "../../context/LanguageContext";
import { plural } from "../../i18n/plural";
import { getStates } from "../../services/api";
import OriginSelect from "./OriginSelect";
import { todayText } from "./shared";

const days = (a, b) => (a && b && b > a ? Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1 : 0);

/** Step 1: used both to create a trip and to change it. */
const TripInfoForm = ({ initial = {}, onSave, busy, submitLabel }) => {
  const { t: tx } = useLanguage();
  const [form, setForm] = useState({
    name: "", origin: "", region: "", startDate: "", endDate: "", adults: 2, children: 0, preferences: "", budget: "",
    ...initial,
  });
  const [states, setStates] = useState([]);

  useEffect(() => { getStates().then((r) => setStates(r.data || [])).catch(() => {}); }, []); // without the list the state is typed in

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const nights = (n) => setForm({ ...form, endDate: new Date(Date.parse(form.startDate) + n * 86400000).toISOString().slice(0, 10) });
  const total = days(form.startDate, form.endDate);

  const submit = (e) => {
    e.preventDefault();
    const { name, origin, region, startDate, endDate, preferences } = form;
    onSave({ name, origin, region, startDate, endDate, preferences, adults: Number(form.adults), children: Number(form.children), budget: Number(form.budget) || 0 });
  };

  return (
    <form className="tp-form tp-card" onSubmit={submit}>
      <label className="wide">{tx("Trip name")}<input value={form.name} onChange={set("name")} required maxLength={120} placeholder={tx("Odisha Exploration")} /></label>
      <OriginSelect region={form.region} value={form.origin} onChange={(origin) => setForm({ ...form, origin })} />
      <label>{tx("Main destination or region")}
        {states.length ? (
          <select value={form.region} onChange={set("region")} required>
            <option value="">{tx("Choose")}</option>
            {/* shortcut: a destination saved earlier that is not a listed state stays selectable */}
            {form.region && !states.some((x) => x.name === form.region) && <option value={form.region}>{form.region}</option>}
            {states.map((x) => <option key={x.slug} value={x.name}>{tx(x.name)}</option>)}
          </select>
        ) : <input value={form.region} onChange={set("region")} required maxLength={120} />}
      </label>
      <label>{tx("Arrival date")}<input type="date" value={form.startDate} min={initial.startDate && initial.startDate < todayText() ? initial.startDate : todayText()} onChange={set("startDate")} required /></label>
      <label>{tx("Departure date")}<input type="date" value={form.endDate} min={form.startDate || todayText()} onChange={set("endDate")} required /></label>
      <div className="tp-picks wide" role="group" aria-label={tx("Trip length")}>
        {[3, 4, 5, 6, 7, 9].map((n) => (
          <button type="button" key={n} className="tp-chip" disabled={!form.startDate} aria-pressed={total === n + 1} onClick={() => nights(n)}>{tx("{n} nights", { n })}</button>
        ))}
      </div>
      <label>{tx("Adults")}<input type="number" min="1" max="50" value={form.adults} onChange={set("adults")} required /></label>
      <label>{tx("Children")}<input type="number" min="0" max="50" value={form.children} onChange={set("children")} required /></label>
      <label>{tx("Overall budget (₹)")}<input type="number" min="0" value={form.budget || ""} onChange={set("budget")} /></label>
      <label className="wide">{tx("Travel preferences")}<textarea rows="2" value={form.preferences} onChange={set("preferences")} maxLength={500} placeholder={tx("Vegetarian food, relaxed pace, temples and beaches")} /></label>

      <p className="tp-muted wide" aria-live="polite">
        {total > 0 && `${plural(tx, total, "{n} day", "{n} days")} · ${plural(tx, Number(form.adults) + Number(form.children), "{n} traveller", "{n} travellers")}`}
      </p>
      <div className="tp-actions wide"><button type="submit" className="btn btn-primary" disabled={busy}>{submitLabel}</button></div>
    </form>
  );
};

export default TripInfoForm;
