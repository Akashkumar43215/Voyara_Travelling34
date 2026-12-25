const TripPlan = require("../models/TripPlan");
const Booking = require("../models/Booking");
const { summarize } = require("../services/tripRules");

const STATUSES = ["active", "completed", "cancelled"];

// GET /api/admin/trips?status=&page=
const getAdminTrips = async (req, res) => {
  try {
    const filter = STATUSES.includes(req.query.status) ? { status: req.query.status } : {};
    const limit = 20;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);

    const [trips, total, tripIds] = await Promise.all([
      TripPlan.find(filter).populate("user", "name email").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      TripPlan.countDocuments(filter),
      TripPlan.distinct("_id"),
    ]);

    // revenue is money actually paid, never a trip's estimate
    const [revenue] = await Booking.aggregate([
      { $match: { tripId: { $in: tripIds.map((id) => `trip_${id}`) }, paymentStatus: "paid" } },
      { $group: { _id: null, total: { $sum: "$pricing.totalAmount" } } },
    ]);

    const bookings = await Booking.find({ tripId: { $in: trips.map((t) => t.bookingTripId) } }).select("tripId bookingReference status paymentStatus pricing checkIn checkOut accommodation.name");

    const data = trips.map((trip) => {
      const own = bookings.filter((b) => b.tripId === trip.bookingTripId);

      return { trip, bookings: own, summary: summarize(trip, own) };
    });

    return res.status(200).json({ success: true, data, total, page, pages: Math.max(1, Math.ceil(total / limit)), paidRevenue: revenue?.total || 0 });
  } catch (error) {
    console.error("Admin Trips Error:", error.message);

    return res.status(500).json({ success: false, message: "Failed to load trips." });
  }
};

module.exports = { getAdminTrips };
