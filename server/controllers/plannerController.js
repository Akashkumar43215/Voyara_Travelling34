const PlannerSetup = require("../models/PlannerSetup");
const State = require("../models/State");
const TouristPlace = require("../models/TouristPlace");
const { getDriveRoute, searchHubs } = require("../services/geoapifyService");
const { validateSetup } = require("../services/routePlanner");

const reject = (res, status, message) => res.status(status).json({ success: false, message });

const safe = (handler) => async (req, res) => {
  try {
    return await handler(req, res);
  } catch (error) {
    console.error("Planner Setup Error:", error.message);

    return reject(res, 500, "The route setup could not be loaded. Please try again.");
  }
};

const km = (a, b) => {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;

  return 12742 * Math.asin(Math.sqrt(h));
};

/**
 * What a traveller plans with: the admin's saved setup when it has routes, otherwise the state's real
 * tourist places as cities and places, with one route through them from the busiest city by nearest next stop.
 * Drive times stay blank: only an admin sets those.
 * shortcut: the start city is always on the trip and the order is by straight-line distance, until an admin saves routes.
 */
const setupFor = async (stateSlug) => {
  const saved = await PlannerSetup.findOne({ stateSlug, active: true });

  if (saved?.routes?.length) return saved;

  const state = await State.findOne({ slug: stateSlug });

  if (!state) return null;

  const draft = await draftFor(state);

  if (!draft.cities.length) return null;

  const count = (c) => draft.places.filter((p) => p.city === c.name).length;
  const left = [...draft.cities].sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name));
  const order = [left.shift()];

  while (left.length) {
    const last = order[order.length - 1];
    const next = left.reduce((best, c) => (km(last, c) < km(last, best) ? c : best));

    order.push(left.splice(left.indexOf(next), 1)[0]);
  }

  draft.cities.find((c) => c.name === order[0].name).stay = "must";

  // group the cities by where they sit around the state's middle
  const mid = (key) => draft.cities.reduce((s, c) => s + c[key], 0) / draft.cities.length;
  const [lat, lon] = [mid("latitude"), mid("longitude")];

  for (const c of draft.cities) {
    const north = c.latitude - lat;
    const east = c.longitude - lon;

    c.zone = Math.hypot(north, east) < 0.7 ? "Central" : Math.abs(north) >= Math.abs(east) ? (north > 0 ? "North" : "South") : east > 0 ? "East" : "West";
  }

  return { ...draft, hubs: saved?.hubs || [], draft: true, routes: [{ name: "All places", cities: order.map((c) => c.name) }] };
};

// GET /api/planner  (every state a traveller can plan: curated ones have routes an admin set, the rest use the state's real places)
const listStates = safe(async (req, res) => {
  const [curated, found] = await Promise.all([
    PlannerSetup.aggregate([
      { $match: { active: true, "routes.0": { $exists: true } } },
      { $project: { _id: 0, stateSlug: 1, state: 1, places: { $size: "$places" } } },
    ]),
    TouristPlace.aggregate([{ $group: { _id: "$stateSlug", places: { $sum: 1 } } }]),
  ]);
  const done = new Set(curated.map((s) => s.stateSlug));
  const states = await State.find({ slug: { $in: found.map((f) => f._id).filter((slug) => !done.has(slug)) } }).select("slug name");
  const counts = new Map(found.map((f) => [f._id, f.places]));
  const data = [
    ...curated.map((s) => ({ ...s, curated: true })),
    ...states.map((s) => ({ stateSlug: s.slug, state: s.name, places: counts.get(s.slug), curated: false })),
  ].sort((a, b) => a.state.localeCompare(b.state));

  return res.json({ success: true, data });
});

// GET /api/planner/:stateSlug
const getSetup = safe(async (req, res) => {
  const data = await setupFor(String(req.params.stateSlug));

  return data ? res.json({ success: true, data }) : reject(res, 404, "No routes are set up for this state yet.");
});

/** A starting point for a state with no setup yet, from the places already in the database. */
const draftFor = async (state) => {
  const found = await TouristPlace.find({ stateSlug: state.slug }).sort({ city: 1, name: 1 });
  const cities = new Map();

  for (const p of found) {
    if (!cities.has(p.city)) cities.set(p.city, { name: p.city, zone: "", latitude: p.latitude, longitude: p.longitude, stay: "optional", minNights: 1, maxNights: 5 });
  }

  const places = [...new Map(found.map((p) => [p.name.toLowerCase(), p])).values()].map((p) => ({
    city: p.city, name: p.name, mustSee: false, visitMinutes: 90, opens: "", closes: "", closedDay: -1, entryFee: 0,
  }));

  return { stateSlug: state.slug, state: state.name, active: true, cities: [...cities.values()], places, routes: [], legs: [] };
};

// GET /api/admin/planner/:stateSlug
const getAdminSetup = safe(async (req, res) => {
  const state = await State.findOne({ slug: String(req.params.stateSlug) });

  if (!state) return reject(res, 404, "State not found.");

  const saved = await PlannerSetup.findOne({ stateSlug: state.slug });

  return res.json({ success: true, saved: Boolean(saved), data: saved || (await draftFor(state)) });
});

// PUT /api/admin/planner/:stateSlug
const saveSetup = safe(async (req, res) => {
  const state = await State.findOne({ slug: String(req.params.stateSlug) });

  if (!state) return reject(res, 404, "State not found.");

  const input = validateSetup(req.body);

  if (!input.ok) return reject(res, 400, input.message);

  const data = await PlannerSetup.findOneAndUpdate(
    { stateSlug: state.slug },
    { ...input.data, state: state.name },
    { new: true, upsert: true, runValidators: true }
  );

  return res.json({ success: true, message: "Route setup saved.", data });
});

// GET /api/planner/:stateSlug/hubs  (suggestions from the map, for a state whose list nobody has filled in)
const suggestHubs = async (req, res) => {
  const state = await State.findOne({ slug: String(req.params.stateSlug) });

  if (!state) return reject(res, 404, "State not found.");

  try {
    return res.json({ success: true, data: await searchHubs(state.name) });
  } catch (error) {
    console.error("Hub Search Error:", error.message);

    return reject(res, 502, "The map service could not list airports and stations right now.");
  }
};

// POST /api/admin/planner/drive  { from: {latitude, longitude}, to: {...} }: the real road distance, never a guess
const driveBetween = async (req, res) => {
  const point = (p) => (p && p.latitude !== "" && p.longitude !== "" && p.latitude != null && p.longitude != null && Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude)) ? { latitude: Number(p.latitude), longitude: Number(p.longitude) } : null);
  const from = point(req.body?.from);
  const to = point(req.body?.to);

  if (!from || !to) return reject(res, 400, "Both cities need a latitude and a longitude.");

  try {
    const route = await getDriveRoute(from, to);

    return route ? res.json({ success: true, data: route }) : reject(res, 502, "The map service found no road between these cities. Please enter the drive by hand.");
  } catch (error) {
    console.error("Drive Lookup Error:", error.message);

    return reject(res, 502, "The map service could not work out this drive. Please enter it by hand.");
  }
};

module.exports = { listStates, getSetup, getAdminSetup, saveSetup, driveBetween, suggestHubs, setupFor };
