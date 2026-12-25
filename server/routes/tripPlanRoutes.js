const express = require("express");

const c = require("../controllers/tripPlanController");
const { protect } = require("../middleware/authMiddleware");
const { bookingLimiter } = require("../middleware/security");

const router = express.Router();

router.use(protect);

router.get("/my", c.getMyTrips);
router.post("/", c.createTrip);
router.get("/:id", c.getTrip);
router.put("/:id", c.updateTrip);
router.patch("/:id/status", c.setStatus);
router.post("/:id/plan", c.buildFromRoute);
router.put("/:id/days/:dayId", c.updateDay);
router.post("/:id/stays", c.addStay);
router.put("/:id/stays/:stayId", c.updateStay);
router.delete("/:id/stays/:stayId", c.removeStay);
router.post("/:id/bookings", bookingLimiter, c.bookTrip);

module.exports = router;
