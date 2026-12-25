/**
 * Airports, railway stations and bus stands for the states next to Odisha, plus Telangana,
 * Tamil Nadu, Karnataka, Kerala,
 * Maharashtra, Gujarat,
 * Rajasthan, Madhya Pradesh,
 * Punjab, Haryana,
 * Uttar Pradesh and Bihar, so their
 * arrival and departure dropdowns are filled. Insert-only: a state that already has a
 * setup keeps it, and only gains the points whose names it does not have yet.
 * These are the main ones, not every station: check and edit them in Admin → Route setup.
 *
 *   node scripts/seedPlannerHubs.js
 */
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const mongoose = require("mongoose");

const PlannerSetup = require("../models/PlannerSetup");
const { validateSetup } = require("../services/routePlanner");

const air = (name) => ({ name, type: "airport", city: "" });
const rail = (name) => ({ name, type: "railway", city: "" });
const bus = (name) => ({ name, type: "bus", city: "" });

const STATES = {
  "west-bengal": ["West Bengal", [
    air("Netaji Subhas Chandra Bose International Airport (Kolkata)"), air("Bagdogra Airport (Siliguri)"),
    rail("Howrah Junction"), rail("Sealdah Railway Station"), rail("New Jalpaiguri Junction"), rail("Kharagpur Junction"), rail("Asansol Junction"),
    bus("Esplanade Bus Terminus (Kolkata)"), bus("Tenzing Norgay Bus Terminus (Siliguri)"),
  ]],
  jharkhand: ["Jharkhand", [
    air("Birsa Munda Airport (Ranchi)"), air("Deoghar Airport"),
    rail("Ranchi Junction"), rail("Tatanagar Junction (Jamshedpur)"), rail("Dhanbad Junction"), rail("Bokaro Steel City Railway Station"),
    bus("Khadgarha Bus Stand (Ranchi)"),
  ]],
  chhattisgarh: ["Chhattisgarh", [
    air("Swami Vivekananda Airport (Raipur)"), air("Bilaspur Airport"),
    rail("Raipur Junction"), rail("Bilaspur Junction"), rail("Durg Junction"),
    bus("Bhatagaon New Bus Stand (Raipur)"),
  ]],
  "andhra-pradesh": ["Andhra Pradesh", [
    air("Visakhapatnam Airport"), air("Vijayawada Airport"), air("Tirupati Airport"),
    rail("Visakhapatnam Junction"), rail("Vijayawada Junction"), rail("Tirupati Railway Station"),
    bus("Dwaraka Bus Station (Visakhapatnam)"), bus("Pandit Nehru Bus Station (Vijayawada)"),
  ]],
  telangana: ["Telangana", [
    air("Rajiv Gandhi International Airport (Hyderabad)"),
    rail("Secunderabad Junction"), rail("Hyderabad Deccan (Nampally) Railway Station"), rail("Kacheguda Railway Station"), rail("Warangal Railway Station"),
    bus("Mahatma Gandhi Bus Station (Hyderabad)"), bus("Jubilee Bus Station (Secunderabad)"),
  ]],
  "tamil-nadu": ["Tamil Nadu", [
    air("Chennai International Airport"), air("Coimbatore International Airport"), air("Madurai Airport"), air("Tiruchirappalli International Airport"),
    rail("Chennai Central"), rail("Chennai Egmore"), rail("Coimbatore Junction"), rail("Madurai Junction"), rail("Tiruchirappalli Junction"), rail("Rameswaram Railway Station"),
    bus("Chennai Mofussil Bus Terminus (Koyambedu)"), bus("Madurai Mattuthavani Bus Stand"), bus("Coimbatore Gandhipuram Bus Stand"),
  ]],
  karnataka: ["Karnataka", [
    air("Kempegowda International Airport (Bengaluru)"), air("Mangaluru International Airport"), air("Mysuru Airport"), air("Hubballi Airport"), air("Belagavi Airport"),
    rail("KSR Bengaluru City Junction"), rail("Yesvantpur Junction"), rail("Mysuru Junction"), rail("Mangaluru Central"), rail("Hubballi Junction"), rail("Hampi (Hospet) Railway Station"),
    bus("Kempegowda Bus Station (Majestic, Bengaluru)"), bus("Mysuru Central Bus Stand"), bus("Mangaluru KSRTC Bus Stand"),
  ]],
  kerala: ["Kerala", [
    air("Cochin International Airport (Kochi)"), air("Trivandrum International Airport"), air("Calicut International Airport (Kozhikode)"), air("Kannur International Airport"),
    rail("Ernakulam Junction (Kochi)"), rail("Thiruvananthapuram Central"), rail("Kozhikode Railway Station"), rail("Thrissur Railway Station"), rail("Kollam Junction"), rail("Alappuzha Railway Station"),
    bus("Thiruvananthapuram Central Bus Station"), bus("Ernakulam KSRTC Bus Stand"), bus("Kozhikode KSRTC Bus Stand"),
  ]],
  maharashtra: ["Maharashtra", [
    air("Chhatrapati Shivaji Maharaj International Airport (Mumbai)"), air("Pune Airport"), air("Dr. Babasaheb Ambedkar International Airport (Nagpur)"), air("Chhatrapati Sambhajinagar Airport (Aurangabad)"), air("Nashik Airport"),
    rail("Chhatrapati Shivaji Maharaj Terminus (Mumbai)"), rail("Mumbai Central"), rail("Lokmanya Tilak Terminus (Mumbai)"), rail("Pune Junction"), rail("Nagpur Junction"), rail("Nashik Road"), rail("Chhatrapati Sambhajinagar Railway Station"),
    bus("Mumbai Central ST Bus Depot"), bus("Shivajinagar Bus Stand (Pune)"), bus("Nagpur Ganeshpeth Bus Stand"),
  ]],
  gujarat: ["Gujarat", [
    air("Sardar Vallabhbhai Patel International Airport (Ahmedabad)"), air("Surat Airport"), air("Vadodara Airport"), air("Rajkot International Airport"), air("Bhuj Airport"),
    rail("Ahmedabad Junction"), rail("Surat Railway Station"), rail("Vadodara Junction"), rail("Rajkot Junction"), rail("Bhuj Railway Station"), rail("Somnath (Veraval) Railway Station"),
    bus("Geeta Mandir Bus Stand (Ahmedabad)"), bus("Rajkot Bus Port"), bus("Surat Central Bus Station"),
  ]],
  rajasthan: ["Rajasthan", [
    air("Jaipur International Airport"), air("Jodhpur Airport"), air("Udaipur Airport (Maharana Pratap)"), air("Jaisalmer Airport"), air("Bikaner Airport"),
    rail("Jaipur Junction"), rail("Jodhpur Junction"), rail("Udaipur City Railway Station"), rail("Jaisalmer Railway Station"), rail("Bikaner Junction"), rail("Ajmer Junction"), rail("Sawai Madhopur Junction (Ranthambore)"),
    bus("Sindhi Camp Bus Stand (Jaipur)"), bus("Udaipur Roadways Bus Stand"), bus("Ajmer Roadways Bus Stand"),
  ]],
  "madhya-pradesh": ["Madhya Pradesh", [
    air("Raja Bhoj Airport (Bhopal)"), air("Devi Ahilya Bai Holkar Airport (Indore)"), air("Jabalpur Airport"), air("Gwalior Airport"), air("Khajuraho Airport"),
    rail("Bhopal Junction"), rail("Habibganj (Rani Kamlapati) Railway Station"), rail("Indore Junction"), rail("Jabalpur Junction"), rail("Gwalior Junction"), rail("Ujjain Junction"), rail("Khajuraho Railway Station"),
    bus("ISBT Bhopal (Sant Hirdaram Nagar)"), bus("Sarwate Bus Stand (Indore)"), bus("Ujjain Dewas Gate Bus Stand"),
  ]],
  punjab: ["Punjab", [
    air("Sri Guru Ram Dass Jee International Airport (Amritsar)"), air("Chandigarh International Airport (Mohali)"), air("Ludhiana Airport (Sahnewal)"), air("Adampur Airport (Jalandhar)"),
    rail("Amritsar Junction"), rail("Ludhiana Junction"), rail("Jalandhar City Junction"), rail("Patiala Railway Station"), rail("Bathinda Junction"), rail("Pathankot Junction"),
    bus("Amritsar Bus Stand"), bus("Ludhiana Bus Stand"), bus("Jalandhar Bus Stand"),
  ]],
  haryana: ["Haryana", [
    air("Hisar Airport"), air("Ambala Airport"),
    rail("Ambala Cantt Junction"), rail("Kurukshetra Junction"), rail("Panipat Junction"), rail("Karnal Railway Station"), rail("Gurugram Railway Station"), rail("Faridabad Railway Station"), rail("Rohtak Junction"),
    bus("Gurugram Bus Stand"), bus("Ambala Bus Stand"), bus("Karnal Bus Stand"),
  ]],
  "uttar-pradesh": ["Uttar Pradesh", [
    air("Chaudhary Charan Singh International Airport (Lucknow)"), air("Lal Bahadur Shastri International Airport (Varanasi)"), air("Taj International Airport (Noida)"), air("Prayagraj Airport"), air("Agra Airport"), air("Maharishi Valmiki International Airport (Ayodhya)"),
    rail("Lucknow Charbagh"), rail("Varanasi Junction"), rail("Prayagraj Junction"), rail("Agra Cantt"), rail("Kanpur Central"), rail("Ayodhya Junction"), rail("Mathura Junction"), rail("Gorakhpur Junction"),
    bus("Alambagh Bus Station (Lucknow)"), bus("Varanasi Cantt Bus Station"), bus("Agra ISBT"),
  ]],
  bihar: ["Bihar", [
    air("Jay Prakash Narayan International Airport (Patna)"), air("Gaya International Airport"), air("Darbhanga Airport"),
    rail("Patna Junction"), rail("Rajendra Nagar Terminal (Patna)"), rail("Gaya Junction"), rail("Danapur Railway Station"), rail("Muzaffarpur Junction"), rail("Bhagalpur Junction"), rail("Darbhanga Junction"), rail("Rajgir Railway Station"),
    bus("Mithapur Bus Stand (Patna)"), bus("Gaya Bus Stand"), bus("Muzaffarpur Bus Stand"),
  ]],
};

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);

  for (const [stateSlug, [state, hubs]] of Object.entries(STATES)) {
    const input = validateSetup({ cities: [], places: [], routes: [], legs: [], hubs });

    if (!input.ok) throw new Error(`${state}: ${input.message}`);

    const setup = await PlannerSetup.findOne({ stateSlug });

    if (!setup) {
      await PlannerSetup.create({ ...input.data, stateSlug, state });
      console.log(`${state}: created with ${hubs.length} points.`);
      continue;
    }

    const have = new Set(setup.hubs.map((h) => h.name));
    const add = input.data.hubs.filter((h) => !have.has(h.name));

    if (add.length) await PlannerSetup.updateOne({ stateSlug }, { $push: { hubs: { $each: add } } });
    console.log(`${state}: ${add.length} points added.`);
  }
};

run()
  .catch((error) => {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
