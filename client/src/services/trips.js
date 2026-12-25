// Complete-trip API. The server is the only place a trip is stored.
import api from "./api";

const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem("voyara_token")}` } });
const body = (response) => response.data;
const base = "/trip-plans";

export const getMyTrips = () => api.get(`${base}/my`, auth()).then(body);
export const createTrip = (data) => api.post(base, data, auth()).then(body);
export const updateTrip = (id, data) => api.put(`${base}/${id}`, data, auth()).then(body);
export const updateTripDay = (id, dayId, data) => api.put(`${base}/${id}/days/${dayId}`, data, auth()).then(body);
export const addTripStay = (id, data) => api.post(`${base}/${id}/stays`, data, auth()).then(body);
export const updateTripStay = (id, stayId, data) => api.put(`${base}/${id}/stays/${stayId}`, data, auth()).then(body);
export const removeTripStay = (id, stayId) => api.delete(`${base}/${id}/stays/${stayId}`, auth()).then(body);
export const bookTrip = (id, traveler) => api.post(`${base}/${id}/bookings`, { traveler }, auth()).then(body);
export const setTripStatus = (id, status, dryRun = false) => api.patch(`${base}/${id}/status`, { status, dryRun }, auth()).then(body);
export const saveHotel = (stay) => api.post("/location/stays/save", stay).then(body);
export const getAdminTrips = (params) => api.get("/admin/trips", { params, ...auth() }).then(body);
export const getPlannerStates = () => api.get("/planner").then(body);
export const getSuggestedHubs = (stateSlug) => api.get(`/planner/${stateSlug}/hubs`).then(body);
export const getPlannerSetup = (stateSlug) => api.get(`/planner/${stateSlug}`).then(body);
export const buildTripPlan = (id, data) => api.post(`${base}/${id}/plan`, data, auth()).then(body);
export const getAdminPlanner = (stateSlug) => api.get(`/admin/planner/${stateSlug}`, auth()).then(body);
export const getDriveTime = (from, to) => api.post("/admin/planner/drive", { from, to }, auth()).then(body);
export const saveAdminPlanner = (stateSlug, data) => api.put(`/admin/planner/${stateSlug}`, data, auth()).then(body);
