const mongoose = require("mongoose");

/**
 * One complete trip: arrival to departure. Destinations, days (with their timeline) and hotel
 * stays live inside it. Reservations are ordinary Booking documents that carry `bookingTripId`
 * in Booking.tripId, so payment, cancellation and refunds work exactly as for any booking.
 * Dates are plain "YYYY-MM-DD" text: a travel day has no time zone.
 */

const text = (max) => ({ type: String, default: "", trim: true, maxlength: max });
const money = { type: Number, default: 0, min: 0 };

// arrival and departure share a shape
const journeySchema = new mongoose.Schema(
  {
    method: text(20), // flight | train | bus | car | other
    reference: text(60),
    hub: text(160), // airport or station
    time: text(5),
    transferLocation: text(160), // pickup from / drop from
    transferMode: text(40),
    transferCost: money,
    fare: money,
    notes: text(500),
  },
  { _id: false }
);

const destinationSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  state: text(120),
  country: text(80),
  latitude: { type: Number, default: null },
  longitude: { type: Number, default: null },
  days: { type: Number, default: 1, min: 1, max: 30 },
});

const itemSchema = new mongoose.Schema({
  type: { type: String, required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  startTime: text(5),
  endTime: text(5),
  location: text(160),
  to: text(160),
  mode: text(40),
  scope: text(20), // transport only: local | intercity | trip
  cost: money,
  reference: text(80),
  notes: text(500),
  includedInBooking: { type: Boolean, default: false }, // already paid for inside a hotel booking
  auto: text(20), // "arrival" | "departure": written from the arrival / departure form
});

const daySchema = new mongoose.Schema({
  date: { type: String, required: true },
  destination: text(120),
  title: text(160),
  notes: text(1000),
  items: [itemSchema],
});

const staySchema = new mongoose.Schema({
  destination: text(120),
  hotel: {
    placeId: text(300),
    name: { type: String, required: true, maxlength: 200 },
    address: text(300),
    city: text(120),
    state: text(120),
    image: text(600),
  },
  roomId: { type: mongoose.Schema.Types.ObjectId, ref: "Room", required: true },
  roomName: text(120),
  pricePerNight: money, // copied from the Room by the server, never from the page
  checkIn: { type: String, required: true },
  checkOut: { type: String, required: true },
  rooms: { type: Number, default: 1, min: 1, max: 10 },
  meals: {
    breakfast: { type: Boolean, default: false },
    lunch: { type: Boolean, default: false },
    dinner: { type: Boolean, default: false },
  },
  transport: {
    mode: text(20),
    ac: { type: Boolean, default: false },
    vehicles: { type: Number, default: 1 },
    days: { type: Number, default: 1 },
  },
  activities: [{ _id: false, id: { type: String, maxlength: 300 }, name: { type: String, maxlength: 120 } }],
  booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", default: null },
});

const tripPlanSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ["active", "completed", "cancelled"], default: "active", index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    origin: text(120), // where the traveller starts from; optional
    region: { type: String, required: true, trim: true, maxlength: 120 },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    adults: { type: Number, required: true, min: 1, max: 50 },
    children: { type: Number, default: 0, min: 0, max: 50 },
    infants: { type: Number, default: 0, min: 0, max: 20 }, // 0-2 years: free, so they never change a price
    rooms: { type: Number, default: 1, min: 1, max: 10 }, // the traveller's starting point when choosing hotels
    pace: { type: String, enum: ["relaxed", "balanced", "explorer"], default: "balanced" },
    preferences: text(500),
    budget: money,
    arrival: { type: journeySchema, default: () => ({}) },
    departure: { type: journeySchema, default: () => ({}) },
    destinations: [destinationSchema],
    days: [daySchema],
    stays: [staySchema],
    // what the trip board was built from: { stateSlug, route, pace, cities, places, stops, load, unplaced }
    planner: { type: mongoose.Schema.Types.Mixed, default: null },
    // set while bookings are being made, so a double click cannot book twice
    bookingLockedAt: { type: Date, default: null },
  },
  { timestamps: true, optimisticConcurrency: true }
);

// The database itself refuses a second active trip, even for two requests at the same instant
tripPlanSchema.index({ user: 1 }, { unique: true, partialFilterExpression: { status: "active" } });
tripPlanSchema.index({ user: 1, createdAt: -1 });

tripPlanSchema.virtual("bookingTripId").get(function bookingTripId() {
  return `trip_${this._id}`;
});
tripPlanSchema.set("toJSON", { virtuals: true });

module.exports = mongoose.model("TripPlan", tripPlanSchema);
