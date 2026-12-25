/**
 * Example route setup for Odisha, so the trip board has something to plan with.
 * Only creates it when Odisha has none: it never overwrites what an admin saved.
 * Distances and drive times are examples: check them in Admin → Route setup.
 *
 *   node scripts/seedPlannerOdisha.js
 */
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const mongoose = require("mongoose");

const PlannerSetup = require("../models/PlannerSetup");
const { validateSetup } = require("../services/routePlanner");

const city = (name, latitude, longitude, stay, maxNights, zone = "Central") => ({ name, latitude, longitude, stay, minNights: 1, maxNights, zone });
const place = (cityName, name, visitMinutes, entryFee = 0) => ({ city: cityName, name, visitMinutes, entryFee, mustSee: true });
const leg = (from, to, km, minutes) => ({ from, to, km, minutes });

const example = {
  cities: [
    city("Bhubaneswar", 20.2961, 85.8245, "must", 10),
    city("Puri", 19.8135, 85.8312, "optional", 4, "Southern & Coastal"),
    city("Konark", 19.8876, 86.0945, "optional", 2, "Southern & Coastal"),
    city("Chilika", 19.6681, 85.444, "optional", 2, "Southern & Coastal"),
    city("Cuttack", 20.4625, 85.883, "optional", 2),
  ],
  places: [
    place("Bhubaneswar", "Lingaraj Temple", 90),
    place("Bhubaneswar", "Udayagiri & Khandagiri Caves", 120),
    place("Bhubaneswar", "Dhauli Shanti Stupa", 60),
    place("Puri", "Jagannath Temple Puri", 120),
    place("Konark", "Konark Sun Temple", 120, 40),
    place("Chilika", "Chilika Lake & Bird Sanctuary", 180),
  ],
  routes: [
    { name: "Golden Triangle", cities: ["Bhubaneswar", "Puri", "Konark", "Bhubaneswar"] },
    { name: "Central Odisha loop", cities: ["Bhubaneswar", "Puri", "Konark", "Chilika", "Cuttack", "Bhubaneswar"] },
  ],
  hubs: [
    { name: "BBS Airport", type: "airport", city: "Bhubaneswar" },
    { name: "Bhubaneswar Railway Station", type: "railway", city: "Bhubaneswar" },
    { name: "Puri Railway Station", type: "railway", city: "Puri" },
    { name: "Cuttack Railway Station", type: "railway", city: "Cuttack" },
    { name: "Khurda Road Junction", type: "railway", city: "Bhubaneswar" },
    { name: "Balugaon Railway Station", type: "railway", city: "Chilika" },
    { name: "Berhampur Railway Station", type: "railway", city: "" },
    { name: "Sambalpur Railway Station", type: "railway", city: "" },
    { name: "Rourkela Junction", type: "railway", city: "" },
    { name: "Balasore Railway Station", type: "railway", city: "" },
    { name: "Baramunda Bus Stand (Bhubaneswar)", type: "bus", city: "Bhubaneswar" },
    { name: "Badambadi Bus Stand (Cuttack)", type: "bus", city: "Cuttack" },
    { name: "Puri Bus Stand", type: "bus", city: "Puri" },
    { name: "Konark Bus Stand", type: "bus", city: "Konark" },
  ],
  legs: [
    leg("Bhubaneswar", "Puri", 72, 120),
    leg("Puri", "Konark", 35, 50),
    leg("Konark", "Bhubaneswar", 65, 100),
    leg("Konark", "Chilika", 80, 120),
    leg("Chilika", "Cuttack", 128, 195),
    leg("Cuttack", "Bhubaneswar", 20, 30),
  ],
};

const run = async () => {
  const input = validateSetup(example);

  if (!input.ok) throw new Error(input.message);

  await mongoose.connect(process.env.MONGO_URI);

  const result = await PlannerSetup.updateOne({ stateSlug: "odisha" }, { $setOnInsert: { ...input.data, state: "Odisha" } }, { upsert: true });

  // a setup saved before arrival points existed gets the example ones, and nothing else changes
  const hubs = await PlannerSetup.updateOne({ stateSlug: "odisha", "hubs.0": { $exists: false } }, { $set: { hubs: input.data.hubs } });

  console.log(result.upsertedCount ? "Example Odisha route setup created." : hubs.modifiedCount ? "Added example arrival points to the Odisha setup." : "Odisha already has a route setup. Nothing changed.");
};

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
