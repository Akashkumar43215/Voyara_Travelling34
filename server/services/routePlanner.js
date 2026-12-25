/**
 * Turns an admin's route setup plus the traveller's choices into a day-by-day plan.
 * Pure logic (no database). Drive times and distances come only from the setup: an unknown
 * one stays blank instead of being guessed.
 */
const { addDays, nightsBetween } = require("./tripRules");

const PACES = { relaxed: 6, balanced: 8, explorer: 10 }; // hours of travel + sightseeing a day
const STAY_RULES = ["must", "optional", "no"];
const HUB_TYPES = ["airport", "railway", "bus"];
const MAX_STOPS = 20;

const fail = (message) => ({ ok: false, message });
const ok = (data) => ({ ok: true, data });
const clean = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const isTime = (value) => value === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

// "" / missing become the fallback; anything out of range is null
const number = (value, min, max, fallback = null) => {
  if (value === "" || value === undefined || value === null) return fallback;

  const n = Number(value);

  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

const unique = (list) => new Set(list.map((x) => x.toLowerCase())).size === list.length;

/** The admin form. Every route, place and drive time must point at a city that exists. */
const validateSetup = (body) => {
  const lists = ["cities", "places", "routes", "legs"].map((key) => body?.[key]);

  if (!lists.every(Array.isArray)) return fail("Invalid route setup.");

  const [rawCities, rawPlaces, rawRoutes, rawLegs] = lists;

  if (rawCities.length > 60 || rawPlaces.length > 300 || rawRoutes.length > 30 || rawLegs.length > 300) return fail("The route setup is too large.");

  const cities = rawCities.map((c) => ({
    name: clean(c?.name, 80),
    zone: clean(c?.zone, 60),
    latitude: number(c?.latitude, -90, 90),
    longitude: number(c?.longitude, -180, 180),
    stay: STAY_RULES.includes(c?.stay) ? c.stay : "optional",
    minNights: number(c?.minNights, 0, 29, 1),
    maxNights: number(c?.maxNights, 1, 29, 7),
  }));
  const names = new Set(cities.map((c) => c.name));

  if (cities.some((c) => !c.name) || !unique(cities.map((c) => c.name))) return fail("Every city needs its own name.");
  if (cities.some((c) => c.latitude === null || c.longitude === null)) return fail("Every city needs a latitude and longitude, so hotels can be found there.");
  if (cities.some((c) => c.minNights === null || c.maxNights === null || c.minNights > c.maxNights)) return fail("Check the minimum and maximum nights of each city.");

  const places = rawPlaces.map((p) => ({
    city: clean(p?.city, 80),
    name: clean(p?.name, 120),
    mustSee: p?.mustSee === true,
    visitMinutes: number(p?.visitMinutes, 15, 720, 90),
    opens: clean(p?.opens, 5),
    closes: clean(p?.closes, 5),
    closedDay: number(p?.closedDay, -1, 6, -1),
    entryFee: number(p?.entryFee, 0, 100000, 0),
  }));

  if (places.some((p) => !p.name) || !unique(places.map((p) => p.name))) return fail("Every place needs its own name.");
  if (places.some((p) => !names.has(p.city))) return fail("Every place must belong to a city in the list.");
  if (places.some((p) => !isTime(p.opens) || !isTime(p.closes) || p.visitMinutes === null || p.closedDay === null || p.entryFee === null)) {
    return fail("Check the visit time, opening hours and entry fee of each place.");
  }

  const routes = rawRoutes.map((r) => ({ name: clean(r?.name, 80), cities: (Array.isArray(r?.cities) ? r.cities : []).map((c) => clean(c, 80)).filter(Boolean) }));

  if (routes.some((r) => !r.name) || !unique(routes.map((r) => r.name))) return fail("Every route needs its own name.");
  if (routes.some((r) => !r.cities.length || r.cities.length > MAX_STOPS || r.cities.some((c) => !names.has(c)))) {
    return fail("Each route needs 1 to 20 cities from your city list.");
  }

  const legs = rawLegs.map((l) => ({ from: clean(l?.from, 80), to: clean(l?.to, 80), km: number(l?.km, 0, 5000), minutes: number(l?.minutes, 1, 1440) }));

  if (legs.some((l) => !names.has(l.from) || !names.has(l.to) || l.from === l.to || l.km === null || l.minutes === null)) {
    return fail("Each drive needs two different cities, the distance and the minutes.");
  }

  const rawHubs = body.hubs === undefined ? [] : body.hubs;

  if (!Array.isArray(rawHubs) || rawHubs.length > 100) return fail("Invalid route setup.");

  const hubs = rawHubs.map((h) => ({ name: clean(h?.name, 120), type: clean(h?.type, 10), city: clean(h?.city, 80) }));

  if (hubs.some((h) => !h.name || !HUB_TYPES.includes(h.type) || (h.city && !names.has(h.city))) || !unique(hubs.map((h) => h.name))) {
    return fail("Each arrival point needs its own name, a type and, if given, a city from your list.");
  }

  return ok({ active: body.active !== false, cities, places, routes, hubs, legs });
};

/** The route's own order, keeping only the cities the traveller picked (the start always stays). */
const stopsOf = (route, picked) => {
  const keep = new Set([route.cities[0], ...picked]);

  return route.cities.filter((c) => keep.has(c)).filter((c, i, all) => c !== all[i - 1]);
};

/** Nights at each stop. 0 means a day visit on the way. */
const allocateNights = (stops, cityOf, total, wanted) => {
  const rule = (i) => cityOf.get(stops[i]);
  const least = (i) => (rule(i).stay === "no" ? 0 : Math.max(1, rule(i).minNights));

  if (rule(0).stay === "no") return fail("This route starts in a city where nobody can stay the night.");

  if (wanted !== undefined) {
    const valid =
      Array.isArray(wanted) &&
      wanted.length === stops.length &&
      wanted.every((n, i) => {
        if (!Number.isInteger(n) || n < 0) return false;
        if (rule(i).stay === "no") return n === 0;
        if (n === 0) return i > 0 && rule(i).stay === "optional";
        // the first city takes any spare nights, so it has no upper limit
        return n >= least(i) && (i === 0 || n <= rule(i).maxNights);
      });

    if (!valid || wanted.reduce((s, n) => s + n, 0) !== total) return fail("Those nights do not fit this route. Each city has a minimum and maximum.");

    return ok(wanted);
  }

  const nights = stops.map((_, i) => least(i));
  const sum = () => nights.reduce((s, n) => s + n, 0);

  // too short: optional cities become day visits, from the end of the route
  for (let i = stops.length - 1; i > 0 && sum() > total; i -= 1) {
    if (rule(i).stay === "optional") nights[i] = 0;
  }

  if (sum() > total) return fail("These cities need more nights than your trip has. Pick fewer cities or extend the trip.");

  let spare = total - sum();

  while (spare > 0) {
    const room = nights.map((n, i) => i).filter((i) => rule(i).stay !== "no" && Math.max(nights[i] + 1, least(i)) <= rule(i).maxNights && (nights[i] > 0 || least(i) <= spare));

    if (!room.length) break;

    for (const i of room) {
      const add = nights[i] > 0 ? 1 : least(i);

      if (add > spare) continue;
      nights[i] += add;
      spare -= add;
    }
  }

  nights[0] += spare;

  return ok(nights);
};

const toMinutes = (time) => (time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : null);
const toTime = (minutes) => {
  const m = Math.min(23 * 60 + 59, Math.max(0, minutes));

  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/**
 * @param trip  startDate, endDate, adults, children, arrival, departure
 * @param input { route, cities, places, pace, nights? }
 * @returns { stops, destinations, days: [{ items, travelMinutes, km, busyMinutes }], unplaced }
 */
const buildPlan = (setup, trip, input = {}) => {
  const route = setup.routes.find((r) => r.name === input.route);

  if (!route) return fail("Choose a route.");
  if (!PACES[input.pace]) return fail("Choose a pace.");

  const picked = Array.isArray(input.cities) ? input.cities.map(String) : [];

  if (picked.some((c) => !route.cities.includes(c))) return fail("This route does not visit all your cities.");

  const cityOf = new Map(setup.cities.map((c) => [c.name, c]));
  const stops = stopsOf(route, picked);
  const total = nightsBetween(trip.startDate, trip.endDate);
  const allocated = allocateNights(stops, cityOf, total, input.nights);

  if (!allocated.ok) return allocated;

  const nights = allocated.data;
  const segments = [];
  let via = [];

  stops.forEach((city, i) => {
    if (!nights[i]) return via.push(city);

    segments.push({ city, nights: nights[i], via });
    via = [];
    return undefined;
  });

  // the cities passed through on each day, ending where the traveller sleeps
  const paths = segments.flatMap((s, k) =>
    Array.from({ length: s.nights }, (_, n) => (n === 0 && k > 0 ? [segments[k - 1].city, ...s.via, s.city] : [s.city]))
  );
  paths.push([segments[segments.length - 1].city, ...via]); // departure day

  const chosen = new Set(Array.isArray(input.places) ? input.places.map(String) : []);
  const waiting = setup.places.filter((p) => chosen.has(p.name) && stops.includes(p.city)).sort((a, b) => Number(b.mustSee) - Number(a.mustSee));
  const done = new Set();
  const people = trip.adults + (trip.children || 0);
  const limit = PACES[input.pace] * 60;

  const days = paths.map((path, d) => {
    const weekday = new Date(addDays(trip.startDate, d)).getUTCDay();
    const arrival = toMinutes(trip.arrival?.time);
    const departure = toMinutes(trip.departure?.time);
    let cursor = d === 0 && arrival !== null ? Math.max(9 * 60, arrival + 180) : 9 * 60;
    // on the last day everything has to finish three hours before leaving
    const end = d === total ? (departure !== null ? departure - 180 : 13 * 60) : 21 * 60;
    const items = [];
    let busy = 0;
    let travel = 0;
    let km = 0;

    path.forEach((city, k) => {
      if (k > 0) {
        const from = path[k - 1];
        const leg = setup.legs.find((l) => (l.from === from && l.to === city) || (l.from === city && l.to === from));

        items.push({
          type: "transport", scope: "intercity", mode: "Car", auto: "plan",
          title: `${from} → ${city}`, location: from, to: city,
          startTime: leg ? toTime(cursor) : "", endTime: leg ? toTime(cursor + leg.minutes) : "",
          notes: leg ? `${leg.km} km` : "",
        });

        if (leg) {
          cursor += leg.minutes;
          busy += leg.minutes;
          travel += leg.minutes;
          km += leg.km;
        }
      }

      // on a travel day, sightseeing happens where you are going, not where you leave
      if (k === 0 && path.length > 1) return;

      for (const p of waiting) {
        if (p.city !== city || done.has(p.name) || p.closedDay === weekday) continue;

        const start = Math.max(cursor, toMinutes(p.opens) ?? 0);
        const finish = start + p.visitMinutes;

        if (finish > end || (p.closes && finish > toMinutes(p.closes)) || busy + p.visitMinutes > limit) continue;

        items.push({
          type: "sightseeing", auto: "plan", title: p.name, location: city,
          startTime: toTime(start), endTime: toTime(finish), cost: (p.entryFee || 0) * people,
        });
        done.add(p.name);
        cursor = finish + 30;
        busy += p.visitMinutes;
      }
    });

    return { items, travelMinutes: travel, km, busyMinutes: busy };
  });

  const destinations = segments.map((s, k) => {
    const city = cityOf.get(s.city);

    return {
      name: s.city, state: setup.state, country: "India", latitude: city.latitude, longitude: city.longitude,
      // the departure day belongs to the last city
      days: s.nights + (k === segments.length - 1 ? 1 : 0),
    };
  });

  return ok({
    stops: stops.map((city, i) => ({ city, nights: nights[i] })),
    destinations,
    days,
    unplaced: waiting.filter((p) => !done.has(p.name)).map((p) => p.name),
  });
};

module.exports = { PACES, validateSetup, stopsOf, buildPlan };
