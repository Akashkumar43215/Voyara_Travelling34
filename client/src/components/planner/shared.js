import { tg, dateLocale } from "../../i18n/runtime";

export const formatDay = (date) =>
  new Date(`${String(date).slice(0, 10)}T00:00:00`).toLocaleDateString(dateLocale(), { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export const todayText = () => new Date().toISOString().slice(0, 10);

export const addDaysText = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);

export const METHODS = [["flight", "Flight"], ["train", "Train"], ["bus", "Bus"], ["car", "Car"], ["other", "Other"]];

// label of each kind of timeline entry
export const ITEM_LABELS = {
  arrival: "Arrival",
  departure: "Departure",
  sightseeing: "Sightseeing",
  activity: "Activity",
  meal: "Meal",
  transport: "Transport",
  break: "Travel break",
  checkin: "Hotel check-in",
  checkout: "Hotel check-out",
  other: "Other",
};

// the choices offered for the "kind" of an entry
export const MODES = {
  activity: ["Adventure", "Culture", "Religious place", "Shopping", "Experience", "Other"],
  meal: ["Breakfast", "Lunch", "Dinner", "Snack"],
  transport: ["Taxi", "Cab", "Rental car", "Bus", "Train", "Flight", "Car", "Other"],
};

export const CATEGORY_LABELS = {
  arrival: "Arrival transport",
  departure: "Departure transport",
  intercity: "Intercity transport",
  wholeTrip: "Complete trip transport",
  local: "Local transport",
  accommodation: "Accommodation (with taxes)",
  food: "Food and meals",
  activities: "Activities",
  sightseeing: "Sightseeing",
  other: "Other expenses",
};

export const STATUS_LABELS = {
  planned: "Planned",
  selected: "Selected",
  "booking pending": "Booking pending",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  "payment pending": "Payment pending",
  paid: "Paid",
  refunded: "Refunded",
  active: "Active",
  completed: "Completed",
};

export const statusText = (status) => tg(STATUS_LABELS[status] || status);

export const errorText = (error) => error.response?.data?.message || tg("Something went wrong. Please try again.");
