/** The trip board: the plan generator, then the admin setup and build endpoints on a throwaway MongoDB. */
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "integration-test-secret-integration-test";
process.env.RATE_LIMIT = "off";

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const { findMongod, startTestDb } = require("./helpers/testDb");
const { validateSetup, buildPlan } = require("../services/routePlanner");

const city = (name, extra = {}) => ({ name, latitude: 20, longitude: 85, stay: "optional", minNights: 1, maxNights: 4, ...extra });
const place = (name, cityName, extra = {}) => ({ name, city: cityName, mustSee: true, visitMinutes: 90, entryFee: 0, ...extra });

const raw = {
  cities: [city("Bhubaneswar", { stay: "must", maxNights: 10 }), city("Puri"), city("Konark")],
  places: [place("Lingaraj", "Bhubaneswar"), place("Zoo", "Bhubaneswar", { entryFee: 80 }), place("Beach", "Puri"), place("Sun Temple", "Konark")],
  routes: [{ name: "Triangle", cities: ["Bhubaneswar", "Puri", "Konark", "Bhubaneswar"] }],
  legs: [{ from: "Bhubaneswar", to: "Puri", km: 72, minutes: 120 }, { from: "Puri", to: "Konark", km: 35, minutes: 50 }],
};
const setup = { ...validateSetup(raw).data, state: "Odisha" };
const trip = { startDate: "2031-01-10", endDate: "2031-01-17", adults: 2, children: 0, arrival: { time: "10:00" }, departure: { time: "16:00" } };
const input = { route: "Triangle", cities: ["Bhubaneswar", "Puri", "Konark"], places: ["Lingaraj", "Zoo", "Beach", "Sun Temple"], pace: "balanced" };
const items = (plan) => plan.days.flatMap((d) => d.items);

test("builds one entry per day, all nights used, each place visited once", () => {
  const { data } = buildPlan(setup, trip, input);

  assert.equal(data.days.length, 8);
  assert.equal(data.stops.reduce((s, x) => s + x.nights, 0), 7);
  assert.equal(data.destinations.reduce((s, d) => s + d.days, 0), 8);

  const seen = items(data).filter((i) => i.type === "sightseeing").map((i) => i.title);

  assert.deepEqual(seen.sort(), ["Beach", "Lingaraj", "Sun Temple", "Zoo"]);
  assert.equal(items(data).find((i) => i.title === "Zoo").cost, 160);
});

test("today is the date in India, not in UTC", () => {
  const { today } = require("../services/tripRules");

  assert.equal(today(new Date("2031-01-10T20:00:00Z")), "2031-01-11", "01:30 in India is already the next day");
  assert.equal(today(new Date("2031-01-10T12:00:00Z")), "2031-01-10");
});

test("never guesses a drive time it was not given", () => {
  const drives = items(buildPlan(setup, trip, input).data).filter((i) => i.type === "transport");
  const known = drives.find((i) => i.title === "Bhubaneswar → Puri");
  const unknown = drives.find((i) => i.title === "Konark → Bhubaneswar");

  assert.equal(known.notes, "72 km");
  assert.deepEqual([unknown.startTime, unknown.endTime, unknown.notes], ["", "", ""]);
});

test("a short trip turns optional cities into day visits, and respects closed days and arrival time", () => {
  const short = buildPlan(setup, { ...trip, endDate: "2031-01-12" }, input).data;

  assert.ok(short.stops.some((s) => s.nights === 0));
  assert.equal(short.stops.reduce((s, x) => s + x.nights, 0), 2);

  const first = items(buildPlan(setup, trip, input).data).find((i) => i.type === "sightseeing");

  assert.ok(first.startTime >= "13:00", "sightseeing starts after arrival and check-in");

  // Puri alone for the whole trip, closed every weekday it could be visited on
  const closed = { ...setup, places: [place("Shut", "Puri", { closedDay: new Date("2031-01-10").getUTCDay() })], routes: [{ name: "P", cities: ["Puri"] }] };
  const oneNight = buildPlan(closed, { ...trip, endDate: "2031-01-11" }, { route: "P", cities: [], places: ["Shut"], pace: "balanced" }).data;

  assert.ok(!oneNight.days[0].items.length);
});

test("rejects nights that do not fit, unknown routes and broken setups", () => {
  assert.equal(buildPlan(setup, trip, { ...input, nights: [1, 1, 1, 1] }).ok, false);
  assert.equal(buildPlan(setup, trip, { ...input, nights: [3, 2, 1, 1] }).ok, true);
  assert.equal(buildPlan(setup, trip, { ...input, route: "Nope" }).ok, false);
  assert.equal(buildPlan(setup, trip, { ...input, cities: ["Delhi"] }).ok, false);
  assert.equal(validateSetup({ ...raw, routes: [{ name: "x", cities: ["Delhi"] }] }).ok, false);
  assert.equal(validateSetup({ ...raw, hubs: [{ name: "BBI", type: "ship" }] }).ok, false);
  assert.equal(validateSetup({ ...raw, hubs: [{ name: "BBI", type: "airport", city: "Delhi" }] }).ok, false);
  assert.deepEqual(validateSetup({ ...raw, hubs: [{ name: "BBI", type: "airport", city: "Puri" }] }).data.hubs, [{ name: "BBI", type: "airport", city: "Puri" }]);
  assert.equal(validateSetup({ ...raw, legs: [{ from: "Puri", to: "Puri", km: 1, minutes: 1 }] }).ok, false);
});

const binary = findMongod();

test("trip board API", { skip: binary ? false : "mongod was not found" }, async (t) => {
  const db = await startTestDb(binary);
  let server;

  t.after(async () => {
    server?.close();
    await mongoose.disconnect();
    await db.stop();
  });
  await mongoose.connect(db.uri);

  const app = require("../app");
  const User = require("../models/User");
  const State = require("../models/State");

  server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, token) => {
    const response = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });

    return { status: response.status, json: await response.json().catch(() => null) };
  };
  const login = async (email) => (await call("POST", "/api/auth/login", { email, password: "abcdef12" })).json.token;

  await State.create({ name: "Odisha", slug: "odisha", type: "State", region: "East", image: "x", description: "x" });
  await State.create({ name: "Kerala", slug: "kerala", type: "State", region: "South", image: "x", description: "x" });

  const TouristPlace = require("../models/TouristPlace");
  const spot = (name, cityName, latitude) => ({ name, slug: `${name.toLowerCase()}-kerala`, city: cityName, state: "Kerala", stateSlug: "kerala", latitude, longitude: 76, description: "x", image: "x" });

  await TouristPlace.create([spot("Fort", "Kochi", 9.9), spot("Backwaters", "Alappuzha", 9.5), spot("Beach", "Kovalam", 8.4), spot("Harbour", "Kochi", 9.9)]);

  for (const name of ["boss", "ann"]) await call("POST", "/api/auth/register", { name: `${name} tester`, email: `${name}@example.com`, password: "abcdef12" });
  await User.updateOne({ email: "boss@example.com" }, { role: "admin" });

  const admin = await login("boss@example.com");
  const ann = await login("ann@example.com");

  assert.equal((await call("PUT", "/api/admin/planner/odisha", raw, ann)).status, 403);
  assert.equal((await call("PUT", "/api/admin/planner/odisha", raw, admin)).status, 200);
  assert.equal((await call("POST", "/api/admin/planner/drive", { from: { latitude: 20, longitude: 85 }, to: { latitude: "" } }, ann)).status, 403);
  assert.equal((await call("POST", "/api/admin/planner/drive", { from: { latitude: 20, longitude: 85 }, to: { latitude: "", longitude: "" } }, admin)).status, 400, "no coordinates, no lookup");
  const listed = (await call("GET", "/api/planner")).json.data;

  assert.deepEqual(listed.find((x) => x.stateSlug === "odisha"), { stateSlug: "odisha", state: "Odisha", places: 4, curated: true });
  assert.deepEqual(listed.find((x) => x.stateSlug === "kerala"), { stateSlug: "kerala", state: "Kerala", places: 4, curated: false }, "a state with only places is plannable too");
  assert.equal((await call("GET", "/api/planner/nowhere/hubs")).status, 404, "map suggestions need a known state");

  // a room needs an adult; the starting city is optional; infants, rooms and pace are saved
  assert.equal((await call("POST", "/api/trip-plans", { name: "n", region: "Odisha", ...trip, rooms: 3 }, ann)).status, 400);
  assert.equal((await call("POST", "/api/trip-plans", { name: "n", region: "Odisha", ...trip, pace: "fast" }, ann)).status, 400);

  const made = (await call("POST", "/api/trip-plans", { name: "n", region: "Odisha", ...trip, infants: 1, rooms: 2, pace: "explorer" }, ann)).json.data.trip;

  assert.deepEqual([made.origin, made.infants, made.rooms, made.pace], ["", 1, 2, "explorer"]);
  const url = `/api/trip-plans/${made._id}`;
  const typed = { type: "meal", title: "My dinner", startTime: "20:00" };

  await call("PUT", `${url}/days/${made.days[1]._id}`, { items: [typed] }, ann);

  const build = () => call("POST", `${url}/plan`, { stateSlug: "odisha", ...input }, ann);

  await build();
  const again = await build();

  assert.equal(again.status, 200);

  const saved = again.json.data.trip;
  const all = saved.days.flatMap((d) => d.items);

  assert.equal(all.filter((i) => i.title === "My dinner").length, 1, "typed entries survive a rebuild");
  assert.equal(all.filter((i) => i.title === "Lingaraj").length, 1, "rebuilding does not duplicate");
  assert.equal(saved.planner.route, "Triangle");

  // changing the dates keeps the board's entries
  const longer = await call("PUT", url, { endDate: "2031-01-18" }, ann);

  assert.ok(longer.json.data.trip.days.flatMap((d) => d.items).some((i) => i.title === "Lingaraj"));

  // junk and repeated names are not stored as places of the trip
  const junk = await call("POST", `${url}/plan`, { stateSlug: "odisha", ...input, places: ["Lingaraj", "Lingaraj", "<b>nope</b>", "x".repeat(5000)] }, ann);

  assert.deepEqual(junk.json.data.trip.planner.places, ["Lingaraj"]);
  assert.equal((await call("POST", `${url}/plan`, { stateSlug: "odisha", ...input }, admin)).status, 404, "not your trip");

  // a state with no saved routes: a generated one through its real places, only the cities picked
  const draft = (await call("GET", "/api/planner/kerala")).json.data;

  assert.equal(draft.draft, true);
  assert.deepEqual(draft.cities.map((c) => c.name).sort(), ["Alappuzha", "Kochi", "Kovalam"]);
  assert.equal(draft.places.length, 4);

  await call("POST", "/api/auth/register", { name: "dee tester", email: "dee@example.com", password: "abcdef12" });

  const dee = await login("dee@example.com");
  const kerala = (await call("POST", "/api/trip-plans", { name: "k", region: "Kerala", ...trip }, dee)).json.data.trip;
  const alone = await call("POST", `/api/trip-plans/${kerala._id}/plan`, { stateSlug: "kerala", route: "All places", cities: ["Alappuzha"], places: ["Backwaters"], pace: "balanced" }, dee);

  assert.equal(alone.status, 200);
  assert.deepEqual(alone.json.data.trip.planner.stops.map((x) => x.city), ["Alappuzha"], "the busiest city is not added to the trip");
  assert.deepEqual(alone.json.data.trip.destinations.map((x) => x.name), ["Alappuzha"]);
});
