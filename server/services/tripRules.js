/**
 * Rules of a complete trip: validation, the day-by-day structure and the budget.
 * Pure logic (no database, no `req`), so it is easy to test.
 */
const { priceBooking } = require("./addonCatalog");

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 30;
const MAX_DESTINATIONS = 20;
const MAX_ITEMS_PER_DAY = 30;
const MAX_COST = 10000000;

const ITEM_TYPES = ["arrival", "departure", "activity", "sightseeing", "meal", "transport", "break", "checkin", "checkout", "other"];
const TRAVEL_METHODS = ["flight", "train", "bus", "car", "other"];

const fail = (message) => ({ ok: false, message });
const ok = (data) => ({ ok: true, data });

const clean = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const isDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
const isTime = (value) => value === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
// the date in India, where travellers are: the UTC date is a day behind before 05:30 IST
const today = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
const addDays = (date, n) => new Date(Date.parse(date) + n * DAY_MS).toISOString().slice(0, 10);
const nightsBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);

// undefined / "" count as 0; anything else must be a sensible amount
const amount = (value) => {
  const n = value === undefined || value === null || value === "" ? 0 : Number(value);

  return Number.isFinite(n) && n >= 0 && n <= MAX_COST ? Math.round(n) : null;
};

const whole = (value, min, max) => {
  const n = Number(value);

  return value !== "" && value !== null && Number.isInteger(n) && n >= min && n <= max ? n : null;
};

/** Trip name, places, dates, travellers, preferences and budget. `current` is the saved trip when editing. */
const validateBasics = (body, current = null, now = new Date()) => {
  const input = { ...(current || {}), ...body };
  const name = clean(input.name, 120);
  const origin = clean(input.origin, 120);
  const region = clean(input.region, 120);

  if (!name || !region) return fail("Please give your trip a name and a destination.");

  const { startDate, endDate } = input;

  if (!isDate(startDate) || !isDate(endDate)) return fail("Please choose valid arrival and departure dates.");
  if (endDate <= startDate) return fail("The departure date must be after the arrival date.");
  if ((!current || startDate !== current.startDate) && startDate < today(now)) return fail("The arrival date cannot be in the past.");
  if (nightsBetween(startDate, endDate) + 1 > MAX_DAYS) return fail("A trip can be up to 30 days long.");

  const adults = whole(input.adults, 1, 50);
  const children = whole(input.children ?? 0, 0, 50);

  if (adults === null) return fail("At least one adult is required.");
  if (children === null) return fail("Invalid number of children.");

  const infants = whole(input.infants ?? 0, 0, 20);
  const rooms = whole(input.rooms ?? 1, 1, 10);
  const pace = input.pace ?? "balanced";

  if (infants === null) return fail("Invalid number of infants.");
  if (rooms === null || rooms > adults) return fail("At least one adult is required per room.");
  if (!["relaxed", "balanced", "explorer"].includes(pace)) return fail("Choose a pace.");

  const budget = amount(input.budget);

  if (budget === null) return fail("Please enter a valid budget.");

  return ok({ name, origin, region, startDate, endDate, adults, children, infants, rooms, pace, budget, preferences: clean(input.preferences, 500) });
};

/** The arrival or departure form. */
const validateJourney = (body) => {
  if (!body || typeof body !== "object") return fail("Invalid travel details.");

  const method = clean(body.method, 20);
  const time = clean(body.time, 5);
  const fare = amount(body.fare);
  const transferCost = amount(body.transferCost);

  if (method && !TRAVEL_METHODS.includes(method)) return fail("Choose flight, train, bus, car or other.");
  if (!isTime(time)) return fail("Please enter a valid time.");
  if (fare === null || transferCost === null) return fail("Please enter a valid cost.");

  return ok({
    method,
    time,
    fare,
    transferCost,
    reference: clean(body.reference, 60),
    hub: clean(body.hub, 160),
    transferLocation: clean(body.transferLocation, 160),
    transferMode: clean(body.transferMode, 40),
    notes: clean(body.notes, 500),
  });
};

const validateDestinations = (list, totalDays) => {
  if (!Array.isArray(list) || list.length > MAX_DESTINATIONS) return fail("A trip can have up to 20 destinations.");

  const data = [];
  let used = 0;

  for (const d of list) {
    const name = clean(d?.name, 120);
    const days = whole(d?.days ?? 1, 1, MAX_DAYS);

    if (!name) return fail("Every destination needs a name.");
    if (days === null) return fail("Each destination needs at least one day.");

    used += days;
    data.push({
      ...(d._id ? { _id: d._id } : {}),
      name,
      days,
      state: clean(d.state, 120),
      country: clean(d.country, 80),
      latitude: Number.isFinite(d.latitude) ? d.latitude : null,
      longitude: Number.isFinite(d.longitude) ? d.longitude : null,
    });
  }

  if (used > totalDays) return fail("The destinations need more days than your trip has. Shorten a stay or extend the trip.");

  return ok(data);
};

/** Gives each day a destination, in order, for as many days as each one asks. Spare days stay with the last. */
const assignDestinations = (days, destinations) => {
  const order = destinations.flatMap((d) => Array(d.days).fill(d.name));

  days.forEach((day, i) => {
    day.destination = order[i] || order[order.length - 1] || "";
  });
};

const shiftTime = (time, hours) => {
  if (!time) return "";

  const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + hours * 60;
  const clamped = Math.min(23 * 60 + 59, Math.max(0, minutes));

  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
};

// The suggested schedule around landing / leaving. Costs stay on the form, so they are counted once.
const autoItems = (kind, j = {}) => {
  const rows =
    kind === "arrival"
      ? [
          ["arrival", "Arrival", 0, j.hub],
          ["arrival", "Pickup and hotel transfer", 1, j.transferLocation],
          ["checkin", "Hotel check-in", 3, ""],
        ]
      : [
          ["checkout", "Hotel check-out", -3, ""],
          ["departure", "Drop to departure point", -2, j.transferLocation],
          ["departure", "Departure", 0, j.hub],
        ];

  return rows.map(([type, title, offset, location]) => ({ type, title, startTime: shiftTime(j.time || "", offset), location: location || "", auto: kind }));
};

/** Rewrites the arrival section of the first day, or the departure section of the last day. */
const writeJourneyItems = (trip, kind) => {
  const day = trip.days[kind === "arrival" ? 0 : trip.days.length - 1];
  const own = day.items.filter((item) => item.auto !== kind).map((item) => (item.toObject ? item.toObject() : item));
  const fresh = autoItems(kind, trip[kind]);

  day.items = kind === "arrival" ? [...fresh, ...own] : [...own, ...fresh];
};

/**
 * One day for every date of the trip. Days that already exist are kept with their plans.
 * Refuses to drop a day that has something the traveler added.
 */
const buildDays = (trip) => {
  const total = nightsBetween(trip.startDate, trip.endDate) + 1;
  const dates = Array.from({ length: total }, (_, i) => addDays(trip.startDate, i));
  const existing = new Map((trip.days || []).map((d) => [d.date, d.toObject ? d.toObject() : d]));

  const lost = [...existing.values()].find((d) => !dates.includes(d.date) && (d.items.some((i) => !i.auto) || d.notes || d.title));

  if (lost) return fail("Some days you would remove still have plans. Delete those plans first.");

  const days = dates.map((date) => {
    const day = existing.get(date) || { date, destination: "", title: "", notes: "", items: [] };

    // arrival and departure entries are rewritten below; the trip board's entries are kept
    return { ...day, items: day.items.filter((i) => !["arrival", "departure"].includes(i.auto)) };
  });

  trip.days = days;
  assignDestinations(trip.days, trip.destinations || []);
  writeJourneyItems(trip, "arrival");
  writeJourneyItems(trip, "departure");

  return ok(trip.days);
};

const validateDay = (body) => {
  if (!body || !Array.isArray(body.items)) return fail("Invalid day plan.");
  if (body.items.length > MAX_ITEMS_PER_DAY) return fail("A day can have up to 30 entries.");

  const items = [];

  for (const raw of body.items) {
    const type = clean(raw?.type, 20);
    const title = clean(raw?.title, 160);
    const startTime = clean(raw?.startTime, 5);
    const endTime = clean(raw?.endTime, 5);
    const cost = amount(raw?.cost);

    if (!ITEM_TYPES.includes(type)) return fail("Unknown kind of plan entry.");
    if (!title) return fail("Every entry needs a title.");
    if (!isTime(startTime) || !isTime(endTime)) return fail("Please enter a valid time.");
    if (startTime && endTime && endTime < startTime) return fail("An entry cannot end before it starts.");
    if (cost === null) return fail("Please enter a valid cost.");

    items.push({
      ...(raw._id ? { _id: raw._id } : {}),
      type,
      title,
      startTime,
      endTime,
      // arrival and departure costs are entered on their own forms
      cost: type === "arrival" || type === "departure" ? 0 : cost,
      location: clean(raw.location, 160),
      to: clean(raw.to, 160),
      mode: clean(raw.mode, 40),
      scope: type === "transport" ? (["intercity", "trip"].includes(raw.scope) ? raw.scope : "local") : "",
      reference: clean(raw.reference, 80),
      notes: clean(raw.notes, 500),
      includedInBooking: raw.includedInBooking === true,
      auto: ["arrival", "departure", "plan"].includes(raw.auto) ? raw.auto : "",
    });
  }

  return ok({ destination: clean(body.destination, 120), title: clean(body.title, 160), notes: clean(body.notes, 1000), items });
};

const isLive = (booking) => Boolean(booking) && booking.status !== "cancelled";

/** Where a stay stands: nothing is "confirmed" until its booking says so. */
const stayStatus = (booking) => {
  if (!booking) return { booking: "selected", payment: "" };

  const payment = booking.paymentStatus === "paid" ? "paid" : booking.paymentStatus === "refunded" ? "refunded" : "payment pending";

  if (booking.status === "cancelled") return { booking: "cancelled", payment: booking.paymentStatus === "refunded" ? "refunded" : "" };

  return { booking: booking.status === "confirmed" ? "confirmed" : "booking pending", payment };
};

/** The price of a stay: the booking's own figures once booked, otherwise an estimate from the same price list. */
const stayPricing = (trip, stay, booking) => {
  if (isLive(booking)) return booking.pricing;

  const priced = priceBooking({
    roomPricePerNight: stay.pricePerNight,
    rooms: stay.rooms,
    nights: nightsBetween(stay.checkIn, stay.checkOut),
    adults: trip.adults,
    children: trip.children,
    meals: stay.meals,
    transport: stay.transport?.mode ? stay.transport : null,
    activities: stay.activities,
  });

  return priced.ok ? priced : null;
};

/**
 * Every cost is counted from exactly one place: arrival/departure from their forms, hotel stays
 * (with their meals, car and activities) from the stay or its booking, everything else from the
 * timeline, minus entries marked as already included in a booking.
 * @param bookings all Booking documents of this trip
 */
const summarize = (trip, bookings = []) => {
  const categories = { arrival: 0, departure: 0, intercity: 0, wholeTrip: 0, local: 0, accommodation: 0, food: 0, activities: 0, sightseeing: 0, other: 0 };
  const byId = new Map(bookings.map((b) => [String(b._id), b]));
  const covered = new Set();

  categories.arrival = (trip.arrival?.fare || 0) + (trip.arrival?.transferCost || 0);
  categories.departure = (trip.departure?.fare || 0) + (trip.departure?.transferCost || 0);

  for (const day of trip.days) {
    for (const item of day.items) {
      if (item.includedInBooking || !item.cost) continue;

      const key =
        item.type === "transport" ? (item.scope === "intercity" ? "intercity" : item.scope === "trip" ? "wholeTrip" : "local")
        : item.type === "meal" ? "food"
        : item.type === "activity" ? "activities"
        : item.type === "sightseeing" ? "sightseeing"
        : "other";

      categories[key] += item.cost;
    }
  }

  const stays = trip.stays.map((stay) => {
    const booking = stay.booking ? byId.get(String(stay.booking)) || null : null;
    const status = stayStatus(booking);
    const pricing = status.booking === "cancelled" ? null : stayPricing(trip, stay, booking);

    if (pricing) {
      categories.accommodation += (pricing.roomTotal || 0) + (pricing.taxes || 0);
      categories.food += pricing.mealsTotal || 0;
      categories.local += pricing.transportTotal || 0;
      categories.activities += pricing.activitiesTotal || 0;

      // a booking whose dates were changed in My Trips is the truth about those dates
      const from = booking ? new Date(booking.checkIn).toISOString().slice(0, 10) : stay.checkIn;
      const to = booking ? new Date(booking.checkOut).toISOString().slice(0, 10) : stay.checkOut;

      for (let d = from; d < to; d = addDays(d, 1)) covered.add(d);
    }

    return {
      stayId: String(stay._id),
      total: pricing ? pricing.totalAmount : 0,
      status: status.booking,
      paymentStatus: status.payment,
      bookingId: booking ? String(booking._id) : "",
      reference: booking?.bookingReference || "",
    };
  });

  const total = Object.values(categories).reduce((sum, v) => sum + v, 0);
  const confirmed = bookings.filter((b) => b.status === "confirmed" && b.paymentStatus === "paid").reduce((sum, b) => sum + (b.pricing?.totalAmount || 0), 0);

  return {
    totalDays: trip.days.length,
    categories,
    transportation: categories.arrival + categories.departure + categories.intercity + categories.wholeTrip + categories.local,
    total,
    confirmed,
    budget: trip.budget,
    remaining: trip.budget ? trip.budget - total : null,
    stays,
    nightsWithoutStay: trip.days.slice(0, -1).map((d) => d.date).filter((d) => !covered.has(d)),
  };
};

module.exports = {
  ITEM_TYPES,
  TRAVEL_METHODS,
  addDays,
  nightsBetween,
  isDate,
  today,
  validateBasics,
  validateJourney,
  validateDestinations,
  assignDestinations,
  writeJourneyItems,
  buildDays,
  validateDay,
  isLive,
  summarize,
};
