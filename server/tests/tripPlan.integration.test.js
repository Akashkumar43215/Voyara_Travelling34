/**
 * The complete-trip workflow, end to end against a throwaway MongoDB.
 * Skips itself when no local `mongod` can be found (see helpers/testDb.js).
 */
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "integration-test-secret-integration-test";
process.env.RATE_LIMIT = "off";
delete process.env.RAZORPAY_KEY_ID;
delete process.env.RAZORPAY_KEY_SECRET;

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const { findMongod, startTestDb } = require("./helpers/testDb");
const { addDays } = require("../services/tripRules");

const binary = findMongod();
const skip = binary ? false : "mongod was not found: set MONGOD_PATH to run the trip plan tests";

test("Complete trip planning", { skip }, async (t) => {
  const db = await startTestDb(binary);
  await mongoose.connect(db.uri);

  const app = require("../app");
  const Room = require("../models/Room");
  const Stay = require("../models/Stay");
  const User = require("../models/User");
  const Booking = require("../models/Booking");
  const TripPlan = require("../models/TripPlan");
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  });
  await TripPlan.init();

  const call = async (method, path, body, token) => {
    const response = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });

    return { status: response.status, json: await response.json().catch(() => null) };
  };

  const signUp = async (name) => {
    await call("POST", "/api/auth/register", { name: `${name} tester`, email: `${name}@example.com`, password: "abcdef12" });

    return (await call("POST", "/api/auth/login", { email: `${name}@example.com`, password: "abcdef12" })).json.token;
  };

  const ann = await signUp("ann");
  const bob = await signUp("bob");

  const stay = await Stay.create({ name: "Test Hotel", address: "a", geoapifyPlaceId: "p1", category: "hotel" });
  const room = await Room.create({ stay: stay._id, name: "Standard", pricePerNight: 2000, maxGuests: 3, totalRooms: 1, availableRooms: 1 });

  const day = (n) => addDays("2031-01-10", n);
  const basics = (length = 10, extra = {}) => ({
    name: "Odisha Exploration", origin: "Patna", region: "Odisha",
    startDate: day(0), endDate: day(length - 1), adults: 2, children: 1, budget: 100000, ...extra,
  });
  const traveler = { name: "Ann", email: "ann@example.com", phone: "9999999999" };
  const hotel = { name: "Test Hotel", placeId: "hotel-1", city: "Puri" };

  await t.test("needs a login", async () => {
    assert.equal((await call("GET", "/api/trip-plans/my")).status, 401);
    assert.equal((await call("POST", "/api/trip-plans", basics())).status, 401);
  });

  await t.test("rejects bad input", async () => {
    for (const bad of [
      basics(10, { startDate: "2020-01-01", endDate: "2020-01-05" }),
      basics(10, { endDate: day(0) }),
      basics(10, { startDate: "2031-02-30" }),
      basics(31),
      basics(10, { adults: 0 }),
      basics(10, { name: "" }),
      basics(10, { budget: -5 }),
    ]) {
      assert.equal((await call("POST", "/api/trip-plans", bad, ann)).status, 400, JSON.stringify(bad));
    }
  });

  await t.test("generates every day for 3, 7, 10, 20 and 30 day trips", async () => {
    for (const length of [3, 7, 10, 20, 30]) {
      const made = await call("POST", "/api/trip-plans", basics(length), ann);
      assert.equal(made.status, 201);

      const { trip } = made.json.data;
      assert.equal(trip.days.length, length);
      assert.equal(trip.days[0].items[0].type, "arrival");
      assert.equal(trip.days.at(-1).items.at(-1).type, "departure");
      await TripPlan.deleteOne({ _id: trip._id });
    }
  });

  let trip;
  let url;

  await t.test("allows only one active trip, even for simultaneous requests", async () => {
    const results = await Promise.all([1, 2, 3].map(() => call("POST", "/api/trip-plans", basics(), ann)));

    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
    trip = results.find((r) => r.status === 201).json.data.trip;
    url = `/api/trip-plans/${trip._id}`;
  });

  await t.test("hides a trip from other users", async () => {
    assert.equal((await call("GET", url, null, bob)).status, 404);
    assert.equal((await call("PUT", url, { name: "x" }, bob)).status, 404);
    assert.equal((await call("PATCH", `${url}/status`, { status: "cancelled" }, bob)).status, 404);
    assert.equal((await call("POST", `${url}/bookings`, { traveler }, bob)).status, 404);
  });

  await t.test("arrival and departure forms write their sections and costs", async () => {
    const r = await call("PUT", url, {
      arrival: { method: "flight", hub: "Bhubaneswar Airport", time: "08:00", fare: 9000, transferCost: 800 },
      departure: { method: "train", hub: "Puri Station", time: "18:00", transferCost: 300 },
    }, ann);

    assert.equal(r.status, 200);
    trip = r.json.data.trip;
    assert.deepEqual(trip.days[0].items.map((i) => i.startTime), ["08:00", "09:00", "11:00"]);
    assert.deepEqual(trip.days.at(-1).items.map((i) => i.startTime), ["15:00", "16:00", "18:00"]);
    assert.equal(r.json.data.summary.categories.arrival, 9800);
    assert.equal(r.json.data.summary.categories.departure, 300);

    // saving again replaces the section instead of repeating it
    const again = await call("PUT", url, { arrival: { time: "10:00", fare: 9000, transferCost: 800 } }, ann);
    assert.equal(again.json.data.trip.days[0].items.length, 3);
  });

  await t.test("destinations are spread over the days in order", async () => {
    const list = [{ name: "Bhubaneswar", days: 3 }, { name: "Puri", days: 4 }, { name: "Konark", days: 1 }];
    const r = await call("PUT", url, { destinations: list }, ann);

    assert.equal(r.status, 200);
    assert.deepEqual(r.json.data.trip.days.map((d) => d.destination), [...Array(3).fill("Bhubaneswar"), ...Array(4).fill("Puri"), ...Array(3).fill("Konark")]);
    assert.equal((await call("PUT", url, { destinations: [{ name: "Puri", days: 11 }] }, ann)).status, 400);
    trip = r.json.data.trip;
  });

  await t.test("a day takes many entries which can be edited, reordered and deleted", async () => {
    const dayUrl = `${url}/days/${trip.days[2]._id}`;
    const items = [
      { type: "sightseeing", title: "Lingaraj Temple", startTime: "09:00", cost: 100 },
      { type: "meal", title: "Lunch", cost: 600 },
      { type: "meal", title: "Hotel breakfast", cost: 500, includedInBooking: true },
      { type: "activity", title: "Dance show", cost: 900 },
      { type: "transport", scope: "intercity", title: "Train to Puri", cost: 400 },
      { type: "transport", title: "Auto", cost: 200 },
    ];
    const saved = await call("PUT", dayUrl, { destination: "Puri", items }, ann);
    assert.equal(saved.status, 200);

    const c = saved.json.data.summary.categories;
    assert.deepEqual([c.sightseeing, c.food, c.activities, c.intercity, c.local], [100, 600, 900, 400, 200], "the entry already inside a booking is not counted");
    assert.equal(saved.json.data.summary.total, 9800 + 300 + 2200);

    const kept = saved.json.data.trip.days[2].items;
    const edited = await call("PUT", dayUrl, { items: [{ ...kept[3], title: "Odissi show" }, kept[0]] }, ann);
    assert.deepEqual(edited.json.data.trip.days[2].items.map((i) => i.title), ["Odissi show", "Lingaraj Temple"]);

    assert.equal((await call("PUT", dayUrl, { items: [{ type: "activity", title: "x", cost: -1 }] }, ann)).status, 400);
    assert.equal((await call("PUT", dayUrl, { items: [{ type: "activity", title: "x", startTime: "10:00", endTime: "09:00" }] }, ann)).status, 400);
    trip = edited.json.data.trip;
  });

  await t.test("a complete-trip ride has its own budget line and counts as transport", async () => {
    const dayUrl = `${url}/days/${trip.days[5]._id}`;
    const saved = await call("PUT", dayUrl, { items: [{ type: "transport", scope: "trip", mode: "Cab", title: "Cab: whole trip", cost: 700 }] }, ann);
    const { categories, transportation } = saved.json.data.summary;

    assert.equal(saved.json.data.trip.days[5].items[0].scope, "trip");
    assert.equal(categories.wholeTrip, 700);
    assert.equal(transportation, categories.arrival + categories.departure + categories.intercity + categories.local + 700);
    assert.equal((await call("PUT", dayUrl, { items: [{ type: "transport", scope: "nonsense", title: "x" }] }, ann)).json.data.trip.days[5].items[0].scope, "local", "unknown scopes fall back to local");
    await call("PUT", dayUrl, { items: [] }, ann);
  });

  await t.test("changing dates keeps plans and refuses to drop a planned day", async () => {
    assert.equal((await call("PUT", url, { endDate: day(1) }, ann)).status, 409);

    const longer = await call("PUT", url, { endDate: day(11) }, ann);
    assert.equal(longer.json.data.trip.days.length, 12);
    assert.equal(longer.json.data.trip.days[2].items.length, 2);
    assert.equal(longer.json.data.trip.days.at(-1).items.at(-1).type, "departure");
    assert.equal(longer.json.data.trip.days[9].items.length, 0);
    trip = (await call("PUT", url, { endDate: day(9) }, ann)).json.data.trip;
  });

  const addStay = (from, to, extra = {}) => call("POST", `${url}/stays`, { hotel, roomId: room._id, checkIn: day(from), checkOut: day(to), rooms: 1, ...extra }, ann);

  await t.test("a new destination clears the old plan, and is refused while hotels are chosen", async () => {
    await TripPlan.updateOne({ _id: trip._id }, { planner: { stateSlug: "odisha", cities: ["Puri"] }, destinations: [{ name: "Puri", days: 10 }] });

    const moved = await call("PUT", url, { region: "Kerala" }, ann);

    assert.equal(moved.status, 200);
    assert.equal(moved.json.data.trip.planner, null);
    assert.deepEqual(moved.json.data.trip.destinations, []);
    assert.equal((await call("PUT", url, { region: "Odisha" }, ann)).status, 200);

    const stayed = await call("POST", `${url}/stays`, { hotel, roomId: room._id, checkIn: day(0), checkOut: day(1), rooms: 1 }, ann);

    assert.equal(stayed.status, 201);
    assert.equal((await call("PUT", url, { region: "Kerala" }, ann)).status, 409);
    await call("DELETE", `${url}/stays/${stayed.json.data.trip.stays[0]._id}`, undefined, ann);
  });

  await t.test("hotel stays must fit the trip, not overlap, and be priced by the server", async () => {
    assert.equal((await addStay(-1, 2)).status, 400);
    assert.equal((await addStay(8, 11)).status, 400);

    const first = await addStay(0, 3, { pricePerNight: 1, meals: { breakfast: true } });
    assert.equal(first.status, 201);
    assert.equal(first.json.data.trip.stays[0].pricePerNight, 2000);
    assert.equal(first.json.data.summary.stays[0].status, "selected");

    assert.equal((await addStay(2, 5)).status, 409);
    assert.equal((await addStay(3, 9)).status, 201);

    const summary = (await call("GET", url, null, ann)).json.data.summary;
    assert.equal(summary.nightsWithoutStay.length, 0);
    assert.equal(summary.confirmed, 0, "a selected stay is not a confirmed one");
    assert.equal((await call("PUT", url, { adults: 3 }, ann)).status, 409);
    assert.equal((await call("PUT", url, { endDate: day(5) }, ann)).status, 409);
  });

  await t.test("a sold-out room cannot be added", async () => {
    const other = await call("POST", "/api/trip-plans", basics(3), bob);
    await Booking.create({
      user: (await User.findOne({ email: "ann@example.com" }))._id, bookingReference: "BLOCK-1",
      destination: { name: "x" }, traveler, accommodation: { name: "x" },
      room: { id: String(room._id), name: "x", guests: 3, pricePerNight: 1 },
      checkIn: new Date(day(20)), checkOut: new Date(day(22)), rooms: 1, adults: 1, nights: 2, pricing: { roomTotal: 1, totalAmount: 1 },
    });
    await call("PUT", `/api/trip-plans/${other.json.data.trip._id}`, { startDate: day(20), endDate: day(22) }, bob);

    const r = await call("POST", `/api/trip-plans/${other.json.data.trip._id}/stays`, { hotel, roomId: room._id, checkIn: day(20), checkOut: day(22) }, bob);
    assert.equal(r.status, 409);
  });

  let bookings;

  await t.test("books every stay once, linked to the trip", async () => {
    assert.equal((await call("POST", `${url}/bookings`, { traveler: { name: "A" } }, ann)).status, 400);

    const results = await Promise.all([1, 2].map(() => call("POST", `${url}/bookings`, { traveler }, ann)));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal((await call("POST", `${url}/bookings`, { traveler }, ann)).status, 400, "nothing left to book");

    const data = (await call("GET", url, null, ann)).json.data;
    bookings = data.bookings;
    assert.equal(bookings.length, 2);
    assert.ok(bookings.every((b) => b.tripId === `trip_${trip._id}`));
    assert.deepEqual(data.summary.stays.map((s) => [s.status, s.paymentStatus]), Array(2).fill(["booking pending", "payment pending"]));
    assert.equal(data.summary.confirmed, 0);
    assert.equal((await call("DELETE", `${url}/stays/${data.trip.stays[0]._id}`, null, ann)).status, 409, "a booked stay is locked");
    assert.equal((await call("POST", `${url}/plan`, { stateSlug: "odisha" }, ann)).status, 409, "the plan cannot be rebuilt around a booked stay");
  });

  await t.test("payment confirms a booking and counts it once", async () => {
    const before = (await call("GET", url, null, ann)).json.data.summary.total;
    assert.equal((await call("PATCH", `/api/bookings/${bookings[0]._id}/payment`, {}, ann)).status, 200);

    const { summary } = (await call("GET", url, null, ann)).json.data;
    assert.equal(summary.stays[0].status, "confirmed");
    assert.equal(summary.stays[0].paymentStatus, "paid");
    assert.equal(summary.confirmed, bookings[0].pricing.totalAmount);
    assert.equal(summary.total, before, "paying does not add the stay a second time");
  });

  await t.test("cannot complete a trip that has not started or has unpaid bookings", async () => {
    assert.equal((await call("PATCH", `${url}/status`, { status: "completed" }, ann)).status, 409);
    await TripPlan.updateOne({ _id: trip._id }, { startDate: "2020-01-01" });
    assert.equal((await call("PATCH", `${url}/status`, { status: "completed" }, ann)).status, 409);
    await TripPlan.updateOne({ _id: trip._id }, { startDate: day(0) });
  });

  await t.test("admin sees trips with revenue from paid bookings only", async () => {
    assert.equal((await call("GET", "/api/admin/trips", null, ann)).status, 403);
    await User.updateOne({ email: "bob@example.com" }, { role: "admin" });
    const admin = (await call("POST", "/api/auth/login", { email: "bob@example.com", password: "abcdef12" })).json.token;

    const r = await call("GET", "/api/admin/trips?status=active", null, admin);
    assert.equal(r.status, 200);
    assert.equal(r.json.total, 2);
    assert.equal(r.json.paidRevenue, bookings[0].pricing.totalAmount);
  });

  await t.test("cancelling previews refunds, cancels the bookings and frees a new trip", async () => {
    const preview = await call("PATCH", `${url}/status`, { status: "cancelled", dryRun: true }, ann);
    assert.equal(preview.status, 200);
    assert.equal(preview.json.data.bookings.length, 2);
    assert.equal(await Booking.countDocuments({ tripId: `trip_${trip._id}`, status: "cancelled" }), 0);

    const done = await call("PATCH", `${url}/status`, { status: "cancelled" }, ann);
    assert.equal(done.status, 200);
    assert.equal(done.json.data.trip.status, "cancelled");
    assert.ok(done.json.data.bookings.every((b) => b.status === "cancelled"));

    const paidOne = done.json.data.bookings.find((b) => b._id === bookings[0]._id);
    assert.equal(paidOne.paymentStatus, preview.json.data.refundTotal > 0 ? "refunded" : "paid");
    assert.equal((await call("PUT", url, { name: "again" }, ann)).status, 409, "history cannot be edited");
  });

  await t.test("completing a trip keeps it in history and allows the next one", async () => {
    const next = await call("POST", "/api/trip-plans", basics(3), ann);
    assert.equal(next.status, 201);
    const id = next.json.data.trip._id;
    await TripPlan.updateOne({ _id: id }, { startDate: "2020-01-01" });
    assert.equal((await call("PATCH", `/api/trip-plans/${id}/status`, { status: "completed" }, ann)).status, 200);
    assert.equal((await call("POST", "/api/trip-plans", basics(7), ann)).status, 201);

    const all = (await call("GET", "/api/trip-plans/my", null, ann)).json.data;
    assert.deepEqual(all.map((x) => x.trip.status).sort(), ["active", "cancelled", "completed"]);
  });
});
