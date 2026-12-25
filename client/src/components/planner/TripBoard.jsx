import React, { useEffect, useState } from "react";

import { useLanguage } from "../../context/LanguageContext";
import { plural } from "../../i18n/plural";
import { buildTripPlan, getPlannerSetup, getPlannerStates, removeTripStay } from "../../services/trips";
import { formatMoney } from "../../utils/trip";
import CityMap from "./CityMap";
import StayCard from "./StayCard";
import StayExtras from "./StayExtras";
import StayDrawer from "./StayDrawer";
import { CATEGORY_LABELS, errorText, formatDay } from "./shared";

const PACES = [["relaxed", "Relaxed", 6], ["balanced", "Balanced", 8], ["explorer", "Explorer", 10]];

const toggle = (list, value) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
const hours = (minutes) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`;

/** Hotel nights: consecutive days in one city. The last day is departure, so it has no night. */
const hotelBlocks = (days) =>
  days.slice(0, -1).reduce((blocks, day, i) => {
    const last = blocks[blocks.length - 1];

    if (last && last.city === day.destination) last.checkOut = days[i + 1].date;
    else blocks.push({ city: day.destination, index: i, checkIn: day.date, checkOut: days[i + 1].date });

    return blocks;
  }, []);

/** The whole trip on one screen: choose on the left, read the days in the middle, watch the price on the right. */
const TripBoard = ({ trip, summary, act, busy, onStep }) => {
  const { t: tx } = useLanguage();
  const saved = trip.planner;
  const [states, setStates] = useState(null);
  const [stateSlug, setStateSlug] = useState(saved?.stateSlug || "");
  const [setup, setSetup] = useState(null);
  const [cities, setCities] = useState(saved?.cities || []);
  const [places, setPlaces] = useState(saved?.places || []);
  const [routeName, setRouteName] = useState(saved?.route || "");
  const [pace, setPace] = useState(saved?.pace || trip.pace || "balanced");
  const [choosing, setChoosing] = useState(null); // the block of nights whose hotel is being picked
  const [error, setError] = useState("");
  const [freed, setFreed] = useState(null); // nights per stop while some are taken off and not yet given a city
  useEffect(() => setFreed(null), [trip.planner]);

  useEffect(() => {
    getPlannerStates()
      .then((r) => {
        setStates(r.data);
        const match = r.data.find((s) => s.state.toLowerCase() === trip.region.toLowerCase());
        setStateSlug((current) => current || match?.stateSlug || "");
      })
      .catch((e) => setError(errorText(e)));
  }, [trip.region]);

  useEffect(() => {
    if (!stateSlug) return undefined;

    let live = true;

    setSetup(null);
    getPlannerSetup(stateSlug)
      .then((r) => live && setSetup(r.data))
      .catch((e) => live && setError(errorText(e)));

    return () => { live = false; };
  }, [stateSlug]);

  const pickCity = (name) => {
    const adding = !cities.includes(name);
    const own = (setup.places || []).filter((p) => p.city === name);

    setCities(toggle(cities, name));
    // must-see places come along with their city
    setPlaces(adding ? [...new Set([...places, ...own.filter((p) => p.mustSee).map((p) => p.name)])] : places.filter((p) => !own.some((o) => o.name === p)));
  };

  const stopsOf = (r) => r.cities.filter((c, i) => (i === 0 && !setup.draft) || cities.includes(c)).filter((c, i, all) => c !== all[i - 1]);
  // an admin's route is taken whole; the generated one through every place only keeps what was picked
  const visitOf = (r) => (setup.draft ? stopsOf(r) : r.cities);
  const citiesOf = (r) => [...new Set([...cities, ...(r ? visitOf(r) : [])])];
  const covering = (setup?.routes || []).filter((r) => cities.every((c) => r.cities.includes(c)));
  // routes that give the same trip are offered once: the chosen one, else the first listed
  const routes = [...new Map([...covering].reverse().sort((a, b) => (a.name === routeName) - (b.name === routeName)).map((r) => [visitOf(r).join(), r])).values()].reverse();
  const route = routes.find((r) => r.name === routeName) || routes[0];

  const preview = (r) => {
    const stops = visitOf(r);
    const legs = stops.slice(1).map((to, i) => setup.legs.find((l) => (l.from === stops[i] && l.to === to) || (l.to === stops[i] && l.from === to)));
    const sum = (key) => (legs.length && legs.every(Boolean) ? legs.reduce((s, l) => s + l[key], 0) : null);

    return { stops, km: sum("km"), minutes: sum("minutes"), also: [...new Set(stops)].filter((c) => !cities.includes(c)) };
  };

  const chooseRoute = (r) => {
    const added = visitOf(r).filter((c) => !cities.includes(c));

    setRouteName(r.name);
    setPlaces([...new Set([...places, ...setup.places.filter((p) => p.mustSee && added.includes(p.city)).map((p) => p.name)])]);
  };

  const build = (nights) => act(() => buildTripPlan(trip._id, { stateSlug, route: route.name, pace, cities: citiesOf(route), places, nights }));

  const nightsNow = freed || saved?.stops.map((s) => s.nights) || [];
  const spare = freed ? saved.stops.reduce((sum, s) => sum + s.nights, 0) - freed.reduce((sum, n) => sum + n, 0) : 0;

  // − sets a night aside; the plan is rebuilt once every night has somewhere to go
  const giveNights = (nights, left) => {
    if (left) return setFreed(nights);

    setFreed(null);
    return build(nights);
  };

  // moving a night: + uses a spare one first, else takes it from the city with the most
  const moveNight = (i, delta) => {
    const nights = [...nightsNow];

    nights[i] += delta;
    if (delta < 0) return giveNights(nights, spare + 1);
    if (spare) return giveNights(nights, spare - 1);

    const other = nights.map((n, j) => j).filter((j) => j !== i).sort((a, b) => nights[b] - nights[a])[0];

    nights[other] -= 1;
    return build(nights);
  };

  // spare nights kept free go to the first city, where the trip starts
  const keepFree = () => giveNights(nightsNow.map((n, i) => (i ? n : n + spare)), 0);

  // "Day out" gives a city's nights to the first one; "Stay here" takes one back from the longest stay
  const stayOrDayOut = (i, stay) => {
    const nights = saved.stops.map((s) => s.nights);

    if (stay) {
      const from = nights.indexOf(Math.max(...nights));

      nights[from] -= 1;
      nights[i] += 1;
    } else {
      nights[0] += nights[i];
      nights[i] = 0;
    }
    build(nights);
  };

  const blocks = hotelBlocks(trip.days);
  const infoOf = (stay) => summary.stays.find((s) => s.stayId === stay._id);

  const hotelFor = (block) => {
    const stays = trip.stays.filter((s) => s.checkIn < block.checkOut && s.checkOut > block.checkIn && infoOf(s)?.status !== "cancelled");
    // a hotel needs coordinates to search around, which only listed destinations have
    const searchable = trip.destinations.some((d) => d.name === block.city && d.latitude != null);

    return (
      <div>
        {stays.map((stay) => (
          <div key={stay._id}>
            <StayCard stay={stay} info={infoOf(stay)}>
              {infoOf(stay)?.status === "selected" && (
                <button type="button" className="btn btn-outline" disabled={busy} onClick={() => act(() => removeTripStay(trip._id, stay._id))}>{tx("Remove")}</button>
              )}
            </StayCard>
            {stay.destination !== block.city && <p className="tp-warning">{tx("This hotel was chosen for another city. Check it still suits your plan.")}</p>}
            {infoOf(stay)?.status === "selected" && <StayExtras trip={trip} stay={stay} show="meals" info={infoOf(stay)} act={act} busy={busy} />}
          </div>
        ))}
        {!stays.length && searchable && (
          <button type="button" className="tp-need" onClick={() => setChoosing(block)}>
            <span>+ {tx("Choose a stay in {city}", { city: tx(block.city) })}<small>{formatDay(block.checkIn)} → {formatDay(block.checkOut)}</small></span>
            <em>{tx("Required")}</em>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="tp-board">
      <aside>
        <div className="tp-card">
          <h3>{tx("Plan my route")}</h3>
          {error && <p className="tp-error" role="alert">{error}</p>}
          {states === null && !error && <p className="tp-muted" role="status">{tx("Loading...")}</p>}

          {states && !stateSlug && <p className="tp-warning">{tx("No ready routes for {state} yet. You can plan it step by step.", { state: tx(trip.region) })}</p>}

          {setup && (
            <>
              <h4>1. {tx("Pick cities")}</h4>
              <CityMap cities={setup.cities} picked={cities} onPick={pickCity} />
              {[...new Set(setup.cities.map((c) => c.zone))].map((zone) => (
                <div key={zone}>
                  {zone && <p className="tp-muted">{tx(zone)}</p>}
                  <div className="tp-picks">
                    {setup.cities.filter((c) => c.zone === zone).map((c) => (
                      <button type="button" key={c.name} className="tp-chip" aria-pressed={cities.includes(c.name)} onClick={() => pickCity(c.name)}>{tx(c.name)}</button>
                    ))}
                  </div>
                </div>
              ))}

              {cities.length > 0 && (
                <>
                  <h4>2. {tx("Places to see")}</h4>
                  {citiesOf(route).filter((name) => setup.places.some((p) => p.city === name)).map((name) => (
                    <fieldset className="tp-extras" key={name}>
                      <legend>{tx(name)}</legend>
                      {setup.places.filter((p) => p.city === name).map((p) => (
                        <label className="tp-check" key={p.name}>
                          <input type="checkbox" checked={places.includes(p.name)} onChange={() => setPlaces(toggle(places, p.name))} />
                          {tx(p.name)} {p.mustSee && "★"} {p.entryFee > 0 && <span>{formatMoney(p.entryFee)}</span>}
                        </label>
                      ))}
                    </fieldset>
                  ))}

                  <h4>3. {tx("Choose your route")}</h4>
                  {!routes.length && <p className="tp-warning">{tx("No route visits all these cities. Remove one.")}</p>}
                  {routes.map((r) => {
                    const { stops, km, minutes, also } = preview(r);
                    const chosen = route?.name === r.name;

                    return (
                      <button type="button" className="tp-route-card" key={r.name} aria-pressed={chosen} onClick={() => chooseRoute(r)}>
                        <strong>{tx(r.name)}</strong>
                        {stops.length > 1 && stops[0] === stops[stops.length - 1] && <small>{tx("Round trip")}</small>}
                        {chosen && <b>✓ {tx("Chosen")}</b>}
                        {also.length > 0 && <small>{tx("Also visits {cities}", { cities: also.map((c) => tx(c)).join(", ") })}</small>}
                        {km != null && <small>{km} km · {tx("{time} driving between cities", { time: hours(minutes) })}</small>}
                        <span>{stops.map((c, i) => <i key={i}>{i + 1} {tx(c)}</i>)}</span>
                      </button>
                    );
                  })}

                  <div className="tp-form">
                    <label className="wide">{tx("Pace")}
                      <select value={pace} onChange={(e) => setPace(e.target.value)}>
                        {PACES.map(([id, label, h]) => <option key={id} value={id}>{tx(label)} ({tx("up to {n} hours a day", { n: h })})</option>)}
                      </select>
                    </label>
                  </div>
                  <button type="button" className="btn btn-primary tp-build" disabled={busy || !route} onClick={() => build()}>
                    {tx("Next plan")}
                  </button>
                  {saved && <p className="tp-muted">{tx("Entries you typed in yourself are kept.")}</p>}
                </>
              )}
            </>
          )}
        </div>

        {saved && (
          <div className="tp-card">
            <h3>{tx("Nights in each city")}</h3>
            {saved.stops.map((stop, i) => (
              <div className="tp-nights" key={`${stop.city}-${i}`}>
                <span>{tx(stop.city)}{!nightsNow[i] && <small>{tx("Day visit")}</small>}</span>
                <button type="button" aria-label={`${tx("One night less")}: ${tx(stop.city)}`} disabled={busy || !route || nightsNow[i] <= (i ? 0 : 1)} onClick={() => moveNight(i, -1)}>−</button>
                <b>{nightsNow[i]}</b>
                <button type="button" aria-label={`${tx("One night more")}: ${tx(stop.city)}`} disabled={busy || !route || (!spare && saved.stops.length < 2)} onClick={() => moveNight(i, 1)}>+</button>
                {i > 0 && setup?.cities.find((c) => c.name === stop.city)?.stay === "optional" && (
                  <div className="tp-picks" role="group" aria-label={tx(stop.city)}>
                    <button type="button" className="tp-chip" aria-pressed={stop.nights > 0} disabled={busy || !route || !!spare || stop.nights > 0} onClick={() => stayOrDayOut(i, true)}>{tx("Stay here")}</button>
                    <button type="button" className="tp-chip" aria-pressed={!stop.nights} disabled={busy || !route || !!spare || !stop.nights} onClick={() => stayOrDayOut(i, false)}>{tx("Day out")}</button>
                  </div>
                )}
              </div>
            ))}
            {spare > 0 && (
              <div role="status">
                <p><strong>{plural(tx, spare, "{n} more night to plan", "{n} more nights to plan")}</strong> {tx("What would you like?")}</p>
                <div className="tp-picks">
                  {saved.stops.map((stop, i) => (
                    // a route that returns to its start lists that city twice: offer it once
                    saved.stops.findIndex((s) => s.city === stop.city) === i && setup?.cities.find((c) => c.name === stop.city)?.stay !== "no" && (
                      <button type="button" key={stop.city} className="tp-chip" disabled={busy || !route} onClick={() => moveNight(i, 1)}>{tx("+1 night in {city}", { city: tx(stop.city) })}</button>
                    )
                  ))}
                  <button type="button" className="tp-chip" disabled={busy || !route} onClick={keepFree}>{tx("Keep as free time")}</button>
                </div>
              </div>
            )}
          </div>
        )}
      </aside>

      <section aria-label={tx("Your day plan")}>
        {!saved && <p className="tp-warning">{tx("Pick your cities and a route, and your days fill in here.")}</p>}
        {saved?.unplaced.length > 0 && (
          <p className="tp-warning">{tx("These places did not fit your days:")} {saved.unplaced.map((p) => tx(p)).join(", ")}</p>
        )}
        {trip.days.map((day, i) => {
          const load = saved?.load[i];
          const block = blocks.find((b) => b.index === i);

          const moves = day.items.filter((item) => item.auto === "plan" && item.type === "transport");
          const city = tx(day.destination || trip.region);
          const title = moves.length ? `${tx(moves[0].location)} → ${tx(moves[moves.length - 1].to)}` : city;
          const limit = (PACES.find(([id]) => id === (saved?.pace || pace))?.[2] || 8) * 60;

          return (
            <React.Fragment key={day._id}>
              {i === 0 && (trip.arrival?.hub || trip.arrival?.time) && (
                <p className="tp-card tp-arrive">
                  <strong>{tx("Arrive")} · {formatDay(day.date)}{trip.arrival.hub && ` · ${trip.arrival.hub}`}{trip.arrival.time && ` · ${trip.arrival.time}`}</strong>
                </p>
              )}
              <article className="tp-card">
                <h3>
                  <span className="tp-day-no">{tx("Day {n}", { n: i + 1 })}</span> {title}
                  {i === 0 && ` · ${tx("Check-in")}`}{i === trip.days.length - 1 && ` · ${tx("Check-out")}`}
                </h3>
                <p className="tp-muted">{formatDay(day.date)}</p>
                {load?.busyMinutes > 0 && (
                  <>
                    <p className="tp-muted">{hours(load.busyMinutes)} / {limit / 60}h{load.km > 0 && ` · ${tx("{n} km by road", { n: load.km })}`}</p>
                    <meter className="tp-load" min="0" max={limit} value={load.busyMinutes} aria-label={tx("Time used this day")} />
                  </>
                )}
                <ul className="tp-board-items">
                  {day.items.map((item) => (
                    <li key={item._id}>
                      <span>{tx(item.title)}</span>
                      {item.cost > 0 && <em>{formatMoney(item.cost)}</em>}
                    </li>
                  ))}
                  {!day.items.length && <li><span>{tx("Free time")}</span></li>}
                </ul>
                {block && hotelFor(block)}
              </article>
            </React.Fragment>
          );
        })}
        <button type="button" className="tp-link" onClick={() => onStep(4)}>{tx("Edit the days by hand")}</button>
      </section>

      <aside className="tp-board-wallet">
        <div className="tp-card">
          <h3>{tx("Trip total")}</h3>
          <p className="tp-total">{formatMoney(summary.total)}</p>
          {Object.entries(summary.categories).filter(([, v]) => v > 0).map(([key, v]) => (
            <p className="tp-line" key={key}><span>{tx(CATEGORY_LABELS[key])}</span><b>{formatMoney(v)}</b></p>
          ))}
          {summary.budget > 0 && (
            <p className="tp-line"><span>{summary.remaining < 0 ? tx("Over budget by") : tx("Left in your budget")}</span><b>{formatMoney(Math.abs(summary.remaining))}</b></p>
          )}
          {summary.nightsWithoutStay.length > 0 && <p className="tp-warning">{tx("Nights without a hotel:")} {summary.nightsWithoutStay.length}</p>}
          <div className="tp-actions">
            <button type="button" className="btn btn-outline" onClick={() => onStep(1)}>{tx("Edit trip details")}</button>
            <button type="button" className="btn btn-outline" onClick={() => onStep(2)}>{tx("Arrival")}</button>
            <button type="button" className="btn btn-outline" onClick={() => onStep(8)}>{tx("Departure")}</button>
            <button type="button" className="btn btn-outline" onClick={() => onStep(6)}>{tx("Transportation")}</button>
            <button type="button" className="btn btn-outline" onClick={() => onStep(9)}>{tx("Budget and review")}</button>
            <button type="button" className="btn btn-primary" disabled={!trip.stays.length} onClick={() => onStep(10)}>{tx("Book and pay")}</button>
          </div>
        </div>
      </aside>

      {choosing && <StayDrawer trip={trip} block={choosing} act={act} busy={busy} onClose={() => setChoosing(null)} />}
    </div>
  );
};

export default TripBoard;
