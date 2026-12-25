// @vitest-environment jsdom
import { beforeEach, describe, expect, test } from "vitest";

import { distanceMeters, formatMeters } from "../utils/geo";
import { plural, placeLine } from "../i18n/plural";
import { bookingPayload, formatMoney, hasTripBasics, nightsBetween, quoteRequest, tripFromState } from "../utils/trip";
import { MAX_CITIES, addDays, addLeg, clearCart, getCart, legKey, markBooked, nextStart, overlapWith, removeLeg } from "../utils/tripCart";

const stop = (checkIn, checkOut, hotel = "H1") => ({
  location: { city: "Puri" }, selectedStay: { placeId: hotel, name: hotel }, selectedRoom: { _id: "r1" },
  checkIn, checkOut, rooms: 1, adults: 2, children: 0, nights: nightsBetween(checkIn, checkOut),
});

describe("trip helpers", () => {
  test("nights come from the dates and never go negative", () => {
    expect(nightsBetween("2031-01-10", "2031-01-13")).toBe(3);
    expect(nightsBetween("2031-01-13", "2031-01-10")).toBe(0);
    expect(nightsBetween("", "2031-01-10")).toBe(0);
  });

  test("a page opened directly (no router state) still gets a usable trip", () => {
    const trip = tripFromState(null);

    expect([trip.rooms, trip.adults, trip.children, trip.nights]).toEqual([1, 2, 0, 0]);
    expect(trip.meals).toEqual({ breakfast: false, lunch: false, dinner: false });
    expect(hasTripBasics(trip)).toBe(false);
  });

  test("the price request and the booking carry choices only, never an amount", () => {
    const trip = { ...tripFromState(stop("2031-01-10", "2031-01-12")), transport: { mode: "cab", ac: true, vehicles: 1, days: 2, perDay: 9999 }, activities: [{ id: "a", name: "A", price: 5 }] };
    const quote = quoteRequest(trip);

    expect(JSON.stringify(quote)).not.toMatch(/9999|price/i);
    expect(quote.activities).toEqual([{ id: "a", name: "A" }]);
    expect(bookingPayload(trip, { name: " Ann ", email: " ANN@Example.com ", phone: " 99 " }, "trip_x")).toMatchObject({
      traveler: { name: "Ann", email: "ann@example.com", phone: "99" }, tripId: "trip_x", nights: 2,
    });
    expect(bookingPayload(trip, { name: "a", email: "a@b.c", phone: "1" })).not.toHaveProperty("tripId");
  });

  test("money is shown in Indian rupees", () => {
    expect(formatMoney(1234567)).toBe("₹12,34,567");
    expect(formatMoney(undefined)).toBe("₹0");
  });
});

describe("distance", () => {
  test("straight-line metres, and nothing for bad coordinates", () => {
    expect(distanceMeters(20, 85, 20, 85)).toBe(0);
    expect(Math.abs(distanceMeters(0, 0, 0, 1) - 111195)).toBeLessThan(200);
    expect(distanceMeters("x", 0, 0, 0)).toBeNull();
    expect(formatMeters(450)).toBe("450 m");
    expect(formatMeters(1500)).toBe("1.5 km");
    expect(formatMeters("n/a")).toBe("");
  });
});

describe("plural and place lines", () => {
  const tx = (text, vars = {}) => text.replace("{n}", vars.n).toUpperCase();

  test("one uses the singular text, everything else the plural", () => {
    expect(plural(tx, 1, "{n} room", "{n} rooms")).toBe("1 ROOM");
    expect(plural(tx, "2", "{n} room", "{n} rooms")).toBe("2 ROOMS");
    expect(plural(tx, 0, "{n} room", "{n} rooms")).toBe("0 ROOMS");
    expect(placeLine(tx, "Puri, Odisha, India")).toBe("PURI, ODISHA, INDIA");
    expect(placeLine(tx, null)).toBe("");
  });
});

describe("multi-city trip cart", () => {
  beforeEach(() => clearCart());

  test("stops stay in date order, one trip id, and the same stop is replaced not doubled", () => {
    addLeg(stop("2031-01-15", "2031-01-17", "B"));
    addLeg(stop("2031-01-10", "2031-01-12", "A"));
    addLeg(stop("2031-01-10", "2031-01-12", "A"));

    const cart = getCart();

    expect(cart.legs.map((l) => l.selectedStay.name)).toEqual(["A", "B"]);
    expect(cart.tripId).toMatch(/^trip_[0-9a-f]{24}$/);
    expect(MAX_CITIES).toBeGreaterThan(1);
  });

  test("overlap is refused, touching dates are fine, the next stop starts where the last ends", () => {
    addLeg(stop("2031-01-10", "2031-01-12", "A"));

    const cart = getCart();

    expect(overlapWith(cart, stop("2031-01-11", "2031-01-13", "B"))).not.toBeNull();
    expect(overlapWith(cart, stop("2031-01-12", "2031-01-14", "B"))).toBeNull();
    expect(overlapWith(cart, stop("2031-01-10", "2031-01-12", "A"))).toBeNull();
    expect(nextStart(cart)).toBe("2031-01-12");
    expect(nextStart({ legs: [] })).toBe("");
  });

  test("removing the last stop empties the cart, and a booking is remembered on its stop", () => {
    const first = stop("2031-01-10", "2031-01-12", "A");

    addLeg(first);
    markBooked(legKey(first), { _id: "b1" });
    expect(getCart().legs[0].booking).toEqual({ _id: "b1" });
    expect(removeLeg(legKey(first)).legs).toEqual([]);
    expect(getCart().legs).toEqual([]);
  });

  test("storage holding junk, or a cart that is too old, starts empty", () => {
    sessionStorage.setItem("voyara_trip_cart", "not json");
    expect(getCart().legs).toEqual([]);
    sessionStorage.setItem("voyara_trip_cart", JSON.stringify({ tripId: "t", legs: [{}], savedAt: Date.now() - 4 * 60 * 60 * 1000 }));
    expect(getCart().legs).toEqual([]);
  });

  test("adding days crosses month and year ends", () => {
    expect(addDays("2030-12-30", 3)).toBe("2031-01-02");
    expect(addDays("2031-02-27", 2)).toBe("2031-03-01");
  });
});
