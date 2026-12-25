const mongoose = require("mongoose");

/** What the admin knows about a state: the cities, places, routes and drive times the trip board plans from. */
const text = (max) => ({ type: String, default: "", trim: true, maxlength: max });
const sub = (fields) => [new mongoose.Schema(fields, { _id: false })];

const plannerSetupSchema = new mongoose.Schema(
  {
    stateSlug: { type: String, required: true, unique: true },
    state: { type: String, required: true },
    active: { type: Boolean, default: true },
    cities: sub({ name: text(80), zone: text(60), latitude: Number, longitude: Number, stay: text(10), minNights: Number, maxNights: Number }),
    places: sub({ city: text(80), name: text(120), mustSee: Boolean, visitMinutes: Number, opens: text(5), closes: text(5), closedDay: Number, entryFee: Number }),
    routes: sub({ name: text(80), cities: [String] }),
    hubs: sub({ name: text(120), type: text(10), city: text(80) }), // where travellers arrive and leave: airport | railway | bus
    legs: sub({ from: text(80), to: text(80), km: Number, minutes: Number }),
  },
  { timestamps: true }
);

module.exports = mongoose.model("PlannerSetup", plannerSetupSchema);
