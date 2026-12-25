const mongoose = require("mongoose");

const TripPlan = require("../models/TripPlan");
const Booking = require("../models/Booking");
const Room = require("../models/Room");
const rules = require("../services/tripRules");
const { setupFor } = require("./plannerController");
const { buildPlan } = require("../services/routePlanner");
const { priceBooking } = require("../services/addonCatalog");
const { createBooking, cancelBooking, getCancellationQuote, checkRoomAvailability } = require("./bookingController");

const LOCK_MS = 60 * 1000;
const MAX_STAYS = 15;

const reject = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });

/** Runs another controller in-process, so booking and cancelling keep exactly one implementation. */
const run = (controller, req) =>
  new Promise((resolve) => {
    controller(req, { status: (code) => ({ json: (body) => resolve({ code, body }) }) });
  });

const bookingsOf = (trip) => Booking.find({ user: trip.user, tripId: trip.bookingTripId }).sort({ checkIn: 1 });

const view = async (trip) => {
  const bookings = await bookingsOf(trip);

  return { trip, bookings, summary: rules.summarize(trip, bookings) };
};

const send = async (res, trip, status = 200, message) => res.status(status).json({ success: true, message, data: await view(trip) });

/** Wraps a handler: finds the caller's own trip, and (for edits) insists it is still active. */
const withTrip = (handler, { edit = true } = {}) => async (req, res) => {
  try {
    const { id } = req.params;
    const trip = mongoose.Types.ObjectId.isValid(id) ? await TripPlan.findOne({ _id: id, user: req.user.userId }) : null;

    // someone else's trip looks exactly like one that does not exist
    if (!trip) return reject(res, 404, "Trip not found.");
    if (edit && trip.status !== "active") return reject(res, 409, "This trip is closed and can no longer be changed.");

    if (edit && trip.bookingLockedAt && Date.now() - trip.bookingLockedAt < LOCK_MS) {
      return reject(res, 409, "Your bookings are being made. Please wait a moment.");
    }

    return await handler(req, res, trip);
  } catch (error) {
    return handleError(res, error);
  }
};

const handleError = (res, error) => {
  if (error.name === "VersionError") return reject(res, 409, "This trip was changed somewhere else. Reload and try again.");
  if (error.name === "ValidationError" || error.name === "CastError") return reject(res, 400, "Some trip details are missing or invalid.");

  console.error("Trip Plan Error:", error.message);

  return reject(res, 500, "Something went wrong with your trip. Please try again.");
};

// GET /api/trip-plans/my
const getMyTrips = async (req, res) => {
  try {
    const trips = await TripPlan.find({ user: req.user.userId }).sort({ createdAt: -1 });
    const data = await Promise.all(trips.map(view));

    return res.status(200).json({ success: true, data });
  } catch (error) {
    return handleError(res, error);
  }
};

// POST /api/trip-plans
const createTrip = async (req, res) => {
  const alreadyActive = () => reject(res, 409, "You already have an active trip. Complete or cancel it before starting another.");

  try {
    const input = rules.validateBasics(req.body || {});

    if (!input.ok) return reject(res, 400, input.message);
    if (await TripPlan.exists({ user: req.user.userId, status: "active" })) return alreadyActive();

    const trip = new TripPlan({ ...input.data, user: req.user.userId });

    rules.buildDays(trip);
    await trip.save();

    return send(res, trip, 201, "Your trip is ready to plan.");
  } catch (error) {
    // two requests at once: the unique index lets only one through
    if (error.code === 11000) return alreadyActive();

    return handleError(res, error);
  }
};

// GET /api/trip-plans/:id  (the trip, its bookings and the budget)
const getTrip = withTrip((req, res, trip) => send(res, trip), { edit: false });

// PUT /api/trip-plans/:id  body: any of { basics..., arrival, departure, destinations }
const updateTrip = withTrip(async (req, res, trip) => {
  const body = req.body || {};
  const input = rules.validateBasics(body, trip.toObject());

  if (!input.ok) return reject(res, 400, input.message);

  const datesChanged = input.data.startDate !== trip.startDate || input.data.endDate !== trip.endDate;

  if (datesChanged && trip.stays.some((s) => s.checkIn < input.data.startDate || s.checkOut > input.data.endDate)) {
    return reject(res, 409, "A hotel stay falls outside the new dates. Remove or cancel it first.");
  }

  const travellersChanged = input.data.adults !== trip.adults || input.data.children !== trip.children;

  if (travellersChanged && trip.stays.length) {
    return reject(res, 409, "Remove your hotel stays before changing the number of travellers.");
  }

  // a new state makes the old plan meaningless; hotels chosen for the old one must go first
  const regionChanged = input.data.region !== trip.region;

  if (regionChanged && trip.stays.length) return reject(res, 409, "Remove your hotel stays before changing the destination.");

  trip.set(input.data);

  if (regionChanged) {
    trip.planner = null;
    trip.destinations = [];
    trip.days.forEach((day) => { day.items = day.items.filter((i) => i.auto !== "plan"); });
    rules.assignDestinations(trip.days, []);
  }

  for (const kind of ["arrival", "departure"]) {
    if (body[kind] === undefined) continue;

    const journey = rules.validateJourney(body[kind]);

    if (!journey.ok) return reject(res, 400, journey.message);

    trip[kind] = journey.data;
  }

  if (body.destinations !== undefined) {
    const total = rules.nightsBetween(trip.startDate, trip.endDate) + 1;
    const destinations = rules.validateDestinations(body.destinations, total);

    if (!destinations.ok) return reject(res, 400, destinations.message);

    trip.destinations = destinations.data;
  }

  if (datesChanged) {
    const days = rules.buildDays(trip);

    if (!days.ok) return reject(res, 409, days.message);
  } else {
    if (body.destinations !== undefined) rules.assignDestinations(trip.days, trip.destinations);
    if (body.arrival !== undefined) rules.writeJourneyItems(trip, "arrival");
    if (body.departure !== undefined) rules.writeJourneyItems(trip, "departure");
  }

  await trip.save();

  return send(res, trip, 200, "Trip saved.");
});

// PUT /api/trip-plans/:id/days/:dayId  (replaces one day: add, edit, delete and reorder entries)
const updateDay = withTrip(async (req, res, trip) => {
  const day = trip.days.id(req.params.dayId);

  if (!day) return reject(res, 404, "That day is not part of your trip.");

  const input = rules.validateDay(req.body);

  if (!input.ok) return reject(res, 400, input.message);

  day.set(input.data);
  await trip.save();

  return send(res, trip, 200, "Day saved.");
});

// POST /api/trip-plans/:id/plan  body: { stateSlug, route, cities, places, pace, nights? }
// Builds the day-by-day plan from a ready route. Entries the traveler typed in are kept.
const buildFromRoute = withTrip(async (req, res, trip) => {
  const body = req.body || {};
  const live = await liveBookingIds(trip);

  // a rebuild moves the cities and nights: it cannot leave a booked hotel behind
  if (trip.stays.some((s) => s.booking && live.has(String(s.booking)))) {
    return reject(res, 409, "A hotel in this trip is already booked. Cancel that booking before changing the plan.");
  }

  const setup = await setupFor(String(body.stateSlug || ""));

  if (!setup) return reject(res, 404, "No routes are set up for this state yet.");

  if (setup.draft) {
    // a generated route has no fixed start: it goes through the picked cities only, from the first of them
    const route = setup.routes[0];
    const picked = route.cities.filter((c) => (Array.isArray(body.cities) ? body.cities : []).includes(c));

    if (picked.length) {
      route.cities = picked;
      setup.cities.forEach((c) => { c.stay = c.name === picked[0] ? "must" : "optional"; });
    }
  }

  const known = new Set(setup.places.map((p) => p.name));
  const plan = buildPlan(setup, trip, body);

  if (!plan.ok) return reject(res, 400, plan.message);

  const { destinations, days, stops, unplaced } = plan.data;

  trip.destinations = destinations;

  trip.days.forEach((day, i) => {
    const typed = day.items.filter((item) => item.auto !== "plan").map((item) => item.toObject());

    // the cap on entries per day is the same one the editor enforces
    day.items = [...days[i].items, ...typed].slice(0, 30);
  });

  rules.assignDestinations(trip.days, trip.destinations);
  rules.writeJourneyItems(trip, "arrival");
  rules.writeJourneyItems(trip, "departure");

  trip.planner = {
    stateSlug: setup.stateSlug,
    route: String(body.route),
    pace: String(body.pace),
    cities: body.cities.map(String),
    // only places this state really has, each once, and no more than a trip could visit
    places: [...new Set((Array.isArray(body.places) ? body.places : []).map(String))].filter((p) => known.has(p)).slice(0, 100),
    stops,
    load: days.map(({ travelMinutes, km, busyMinutes }) => ({ travelMinutes, km, busyMinutes })),
    unplaced,
  };

  await trip.save();

  return send(res, trip, 200, "Your day plan is ready.");
});

const liveBookingIds = async (trip) => new Set((await bookingsOf(trip)).filter(rules.isLive).map((b) => String(b._id)));

/** Meals, car and activities for a stay, checked against the real price list. */
const readExtras = (body, stay, trip) => {
  const extras = {
    meals: {
      breakfast: body.meals?.breakfast === true,
      lunch: body.meals?.lunch === true,
      dinner: body.meals?.dinner === true,
    },
    transport: body.transport?.mode
      ? {
          mode: String(body.transport.mode),
          ac: body.transport.ac === true,
          vehicles: Number(body.transport.vehicles) || 1,
          days: Number(body.transport.days) || 1,
        }
      : { mode: "" },
    activities: (Array.isArray(body.activities) ? body.activities : []).map((a) => ({ id: String(a?.id || ""), name: String(a?.name || "").slice(0, 120) })),
  };

  const priced = priceBooking({
    roomPricePerNight: stay.pricePerNight,
    rooms: stay.rooms,
    nights: rules.nightsBetween(stay.checkIn, stay.checkOut),
    adults: trip.adults,
    children: trip.children,
    meals: extras.meals,
    transport: extras.transport.mode ? extras.transport : null,
    activities: extras.activities,
  });

  return priced.ok ? { ok: true, data: extras } : priced;
};

// POST /api/trip-plans/:id/stays
const addStay = withTrip(async (req, res, trip) => {
  const body = req.body || {};
  const { checkIn, checkOut, roomId, hotel } = body;
  const rooms = Number(body.rooms ?? 1);

  if (trip.stays.length >= MAX_STAYS) return reject(res, 400, "A trip can have up to 15 hotel stays.");
  if (!hotel || typeof hotel.name !== "string" || !hotel.name.trim()) return reject(res, 400, "Please choose a hotel.");
  if (!rules.isDate(checkIn) || !rules.isDate(checkOut) || checkOut <= checkIn) return reject(res, 400, "Check-out date must be after check-in date.");
  if (checkIn < trip.startDate || checkOut > trip.endDate) return reject(res, 400, "Hotel dates must be within your trip dates.");
  if (!Number.isInteger(rooms) || rooms < 1 || rooms > 10) return reject(res, 400, "Choose between 1 and 10 rooms.");
  if (trip.adults < rooms) return reject(res, 400, "At least one adult is required per room.");

  const live = await liveBookingIds(trip);
  const bookings = await bookingsOf(trip);
  const cancelled = new Set(bookings.filter((b) => !rules.isLive(b)).map((b) => String(b._id)));
  const clash = trip.stays.find((s) => !cancelled.has(String(s.booking)) && checkIn < s.checkOut && checkOut > s.checkIn);

  // `live` covers bookings whose dates were moved after they were made
  const bookedClash = bookings.find((b) => live.has(String(b._id)) && new Date(checkIn) < b.checkOut && new Date(checkOut) > b.checkIn);

  if (clash || bookedClash) return reject(res, 409, "These dates overlap another hotel stay in your trip.");

  const room = mongoose.Types.ObjectId.isValid(roomId) ? await Room.findOne({ _id: roomId, isActive: true }) : null;

  if (!room) return reject(res, 404, "Selected room was not found.");
  if (trip.adults + trip.children > room.maxGuests * rooms) return reject(res, 400, "Your group does not fit. Choose a bigger room or more rooms.");

  const availability = await checkRoomAvailability({ roomId, checkIn, checkOut, roomsRequired: rooms });

  if (!availability.available) return reject(res, 409, availability.message);

  const stay = {
    destination: String(body.destination || hotel.city || "").slice(0, 120),
    hotel: {
      placeId: String(hotel.placeId || "").slice(0, 300),
      name: hotel.name.trim().slice(0, 200),
      address: String(hotel.address || "").slice(0, 300),
      city: String(hotel.city || "").slice(0, 120),
      state: String(hotel.state || "").slice(0, 120),
      image: String(hotel.image || "").slice(0, 600),
    },
    roomId: room._id,
    roomName: room.name,
    pricePerNight: room.pricePerNight,
    checkIn,
    checkOut,
    rooms,
  };

  const extras = readExtras(body, stay, trip);

  if (!extras.ok) return reject(res, 400, extras.message);

  trip.stays.push({ ...stay, ...extras.data });
  trip.stays.sort((a, b) => a.checkIn.localeCompare(b.checkIn));
  await trip.save();

  return send(res, trip, 201, "Hotel added to your trip.");
});

/** A stay that can still be changed, or the reason it cannot. */
const editableStay = async (req, res, trip) => {
  const stay = trip.stays.id(req.params.stayId);

  if (!stay) {
    reject(res, 404, "That hotel stay is not part of your trip.");
    return null;
  }

  if (stay.booking && (await liveBookingIds(trip)).has(String(stay.booking))) {
    reject(res, 409, "This stay is already booked. Cancel the booking first.");
    return null;
  }

  return stay;
};

// PUT /api/trip-plans/:id/stays/:stayId  (meals, car and activities)
const updateStay = withTrip(async (req, res, trip) => {
  const stay = await editableStay(req, res, trip);

  if (!stay) return undefined;

  const extras = readExtras(req.body || {}, stay, trip);

  if (!extras.ok) return reject(res, 400, extras.message);

  stay.set(extras.data);
  await trip.save();

  return send(res, trip, 200, "Trip saved.");
});

// DELETE /api/trip-plans/:id/stays/:stayId
const removeStay = withTrip(async (req, res, trip) => {
  const stay = await editableStay(req, res, trip);

  if (!stay) return undefined;

  stay.deleteOne();
  await trip.save();

  return send(res, trip, 200, "Hotel removed from your trip.");
});

// POST /api/trip-plans/:id/bookings  body: { traveler }  (books every stay that has no booking yet)
const bookTrip = withTrip(async (req, res, found) => {
  // only one booking run per trip at a time
  const trip = await TripPlan.findOneAndUpdate(
    { _id: found._id, status: "active", $or: [{ bookingLockedAt: null }, { bookingLockedAt: { $lt: new Date(Date.now() - LOCK_MS) } }] },
    { bookingLockedAt: new Date() },
    { new: true }
  );

  if (!trip) return reject(res, 409, "Your bookings are being made. Please wait a moment.");

  try {
    const live = await liveBookingIds(trip);
    const waiting = trip.stays.filter((s) => !s.booking || !live.has(String(s.booking)));

    if (!waiting.length) return reject(res, 400, "There is no hotel stay left to book.");

    const created = [];

    for (const stay of waiting) {
      const { code, body } = await run(createBooking, {
        user: req.user,
        maxTripStops: MAX_STAYS,
        body: {
          tripId: trip.bookingTripId,
          destination: { name: stay.destination || stay.hotel.city || trip.region, city: stay.hotel.city, state: stay.hotel.state },
          selectedPlaces: [],
          traveler: req.body?.traveler,
          accommodation: { placeId: stay.hotel.placeId, name: stay.hotel.name, address: stay.hotel.address, city: stay.hotel.city, state: stay.hotel.state },
          room: { id: String(stay.roomId) },
          checkIn: stay.checkIn,
          checkOut: stay.checkOut,
          rooms: stay.rooms,
          adults: trip.adults,
          children: trip.children,
          meals: stay.meals,
          transport: stay.transport?.mode ? stay.transport : null,
          activities: stay.activities,
        },
      });

      if (code !== 201) {
        // bookings already made are real: report them along with what went wrong
        return reject(res, code, body.message, { failedStay: stay.hotel.name, created: created.length });
      }

      created.push(body.data);
      await TripPlan.updateOne({ _id: trip._id, "stays._id": stay._id }, { $set: { "stays.$.booking": body.data._id }, $inc: { __v: 1 } });
    }

    const fresh = await TripPlan.findById(trip._id);

    return send(res, fresh, 201, "Bookings created. Pay to confirm them.");
  } finally {
    await TripPlan.updateOne({ _id: trip._id }, { bookingLockedAt: null });
  }
});

// PATCH /api/trip-plans/:id/status  body: { status: "completed" | "cancelled", dryRun }
const setStatus = withTrip(async (req, res, trip) => {
  const { status, dryRun } = req.body || {};

  if (!["completed", "cancelled"].includes(status)) return reject(res, 400, "A trip can only be completed or cancelled.");

  const open = (await bookingsOf(trip)).filter(rules.isLive);

  if (status === "completed") {
    if (rules.today() < trip.startDate) return reject(res, 409, "This trip has not started yet, so it cannot be completed. You can cancel it instead.");
    if (open.some((b) => b.paymentStatus !== "paid")) return reject(res, 409, "Pay or cancel your pending bookings before completing the trip.");
  } else {
    const quotes = [];

    for (const booking of open) {
      const { body } = await run(getCancellationQuote, { user: req.user, params: { bookingId: String(booking._id) } });

      if (!body.data?.canCancel) return reject(res, 409, "A stay in this trip has already started, so the trip cannot be cancelled. Complete it instead.");

      quotes.push({ reference: booking.bookingReference, hotel: booking.accommodation.name, refundAmount: body.data.refundAmount });
    }

    if (dryRun) {
      return res.status(200).json({ success: true, data: { bookings: quotes, refundTotal: quotes.reduce((s, q) => s + q.refundAmount, 0) } });
    }

    for (const booking of open) {
      const { code, body } = await run(cancelBooking, { user: req.user, params: { bookingId: String(booking._id) } });

      // the trip stays active, so the traveler can try again
      if (code !== 200) return reject(res, code, body.message);
    }
  }

  trip.status = status;
  await trip.save();

  return send(res, trip, 200, status === "completed" ? "Trip completed. It is now in your travel history." : "Trip cancelled.");
});

module.exports = { getMyTrips, createTrip, getTrip, updateTrip, buildFromRoute, updateDay, addStay, updateStay, removeStay, bookTrip, setStatus };
