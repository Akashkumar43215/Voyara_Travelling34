const express = require("express");

const { listStates, getSetup, suggestHubs } = require("../controllers/plannerController");

const router = express.Router();

router.get("/", listStates);
router.get("/:stateSlug/hubs", suggestHubs);
router.get("/:stateSlug", getSetup);

module.exports = router;
