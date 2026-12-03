/**
 * Is a job in India, and in which cities? ATSs give free-text locations ("Bengaluru-VTP, India",
 * "Gurgaon", "Remote - India") and sometimes a country code; this turns them into one answer
 * and canonical city names, so a search for Bangalore finds Bengaluru.
 */

/** Canonical name first; the pattern takes the old and alternative spellings. */
const CITIES: [string, RegExp][] = [
  ["Bengaluru", /\b(bengaluru|bangalore|banglore)\b/i],
  ["Hyderabad", /\b(hyderabad|secunderabad)\b/i],
  ["Pune", /\bpune\b/i],
  ["Mumbai", /\b(mumbai|bombay)\b/i],
  ["Navi Mumbai", /\bnavi mumbai\b/i],
  ["Thane", /\bthane\b/i],
  ["Delhi", /\b(new delhi|delhi)\b/i],
  ["Gurugram", /\b(gurugram|gurgaon)\b/i],
  ["Noida", /\b(greater noida|noida)\b/i],
  ["Faridabad", /\bfaridabad\b/i],
  ["Ghaziabad", /\bghaziabad\b/i],
  ["Chennai", /\b(chennai|madras)\b/i],
  ["Kolkata", /\b(kolkata|calcutta)\b/i],
  ["Ahmedabad", /\bahmedabad\b/i],
  ["Gandhinagar", /\bgandhinagar\b/i],
  ["Vadodara", /\b(vadodara|baroda)\b/i],
  ["Surat", /\bsurat\b(?!\s*thani)/i],
  ["Rajkot", /\brajkot\b/i],
  ["Jaipur", /\bjaipur\b/i],
  ["Jodhpur", /\bjodhpur\b/i],
  ["Udaipur", /\budaipur\b/i],
  ["Kochi", /\b(kochi|cochin)\b/i],
  ["Thiruvananthapuram", /\b(thiruvananthapuram|trivandrum)\b/i],
  ["Kozhikode", /\b(kozhikode|calicut)\b/i],
  ["Coimbatore", /\bcoimbatore\b/i],
  ["Madurai", /\bmadurai\b/i],
  ["Tiruchirappalli", /\b(tiruchirappalli|trichy)\b/i],
  ["Mysuru", /\b(mysuru|mysore)\b/i],
  ["Mangaluru", /\b(mangaluru|mangalore)\b/i],
  ["Hubballi", /\b(hubballi|hubli)\b/i],
  ["Belagavi", /\b(belagavi|belgaum)\b/i],
  ["Chandigarh", /\bchandigarh\b/i],
  ["Mohali", /\bmohali\b/i],
  ["Ludhiana", /\bludhiana\b/i],
  ["Amritsar", /\bamritsar\b/i],
  ["Dehradun", /\bdehradun\b/i],
  ["Indore", /\bindore\b/i],
  ["Bhopal", /\bbhopal\b/i],
  ["Nagpur", /\bnagpur\b/i],
  ["Nashik", /\bnashik\b/i],
  ["Aurangabad", /\b(aurangabad|chhatrapati sambhajinagar)\b/i],
  ["Lucknow", /\blucknow\b/i],
  ["Kanpur", /\bkanpur\b/i],
  ["Varanasi", /\bvaranasi\b/i],
  ["Agra", /\bagra\b/i],
  ["Patna", /\bpatna\b/i],
  ["Ranchi", /\branchi\b/i],
  ["Raipur", /\braipur\b/i],
  ["Bhubaneswar", /\bbhubaneswar\b/i],
  ["Visakhapatnam", /\b(visakhapatnam|vizag)\b/i],
  ["Vijayawada", /\bvijayawada\b/i],
  ["Guwahati", /\bguwahati\b/i],
  ["Goa", /\b(goa|panaji|panjim)\b/i],
];

const STATES =
  /\b(karnataka|maharashtra|telangana|tamil nadu|haryana|uttar pradesh|kerala|gujarat|rajasthan|west bengal|andhra pradesh|odisha|madhya pradesh|bihar|jharkhand|chhattisgarh|uttarakhand|assam|delhi ncr)\b/i;
const COUNTRY = /\b(india|bharat)\b/i;
const REMOTE = /\bremote\b|work from home|\bwfh\b/i;
const ELSEWHERE_HYDERABAD = /pakistan|sindh/i;

export interface Place {
  india: boolean;
  cities: string[];
  remote: boolean;
}

export function placeOf(location: string, countryCode?: string | null): Place {
  const text = location ?? "";
  // "Navi Mumbai" is its own city: Mumbai counts only where it is named apart from it.
  const withoutNavi = text.replace(/navi mumbai/gi, " ");
  const cities = CITIES.filter(([name, re]) => {
    if (name === "Mumbai") return re.test(withoutNavi);
    if (name === "Hyderabad") return re.test(text) && !ELSEWHERE_HYDERABAD.test(text);
    return re.test(text);
  }).map(([name]) => name);
  const code = String(countryCode ?? "").trim().toUpperCase();
  const india = code === "IN" || code === "IND" || COUNTRY.test(text) || cities.length > 0 || STATES.test(text);
  return { india, cities: india ? cities : [], remote: REMOTE.test(text) };
}

/** "bangalore" → "Bengaluru"; an unknown name comes back null. A canonical name wins over a pattern, so "Navi Mumbai" is not Mumbai. */
export function canonicalCity(name: string): string | null {
  const exact = CITIES.find(([canon]) => canon.toLowerCase() === name.trim().toLowerCase());
  const hit = exact ?? CITIES.find(([canon, re]) => re.test(canon === "Mumbai" ? name.replace(/navi mumbai/gi, " ") : name));
  return hit ? hit[0] : null;
}

export const CITY_NAMES = CITIES.map(([name]) => name);
