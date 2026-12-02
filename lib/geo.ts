/**
 * Where the index's cities are, for the map lens: latitude and longitude of each canonical city in
 * src/india.ts (city centres, rounded). The map draws these points and a plain field of dots,
 * never a country or state outline.
 *
 * A few satellite cities sit within a few kilometres of a larger one (Noida and Delhi, Thane and
 * Mumbai); NUDGE moves their dots a little apart, by under half a degree, so each can be seen.
 */
export const CITY_COORDS: Record<string, [lat: number, lon: number]> = {
  Bengaluru: [12.97, 77.59],
  Hyderabad: [17.39, 78.49],
  Pune: [18.52, 73.86],
  Mumbai: [19.08, 72.88],
  "Navi Mumbai": [19.03, 73.03],
  Thane: [19.22, 72.98],
  Delhi: [28.61, 77.21],
  Gurugram: [28.46, 77.03],
  Noida: [28.54, 77.39],
  Faridabad: [28.41, 77.32],
  Ghaziabad: [28.67, 77.45],
  Chennai: [13.08, 80.27],
  Kolkata: [22.57, 88.36],
  Ahmedabad: [23.02, 72.57],
  Gandhinagar: [23.22, 72.64],
  Vadodara: [22.31, 73.18],
  Surat: [21.17, 72.83],
  Rajkot: [22.3, 70.8],
  Jaipur: [26.91, 75.79],
  Jodhpur: [26.24, 73.02],
  Udaipur: [24.59, 73.71],
  Kochi: [9.93, 76.27],
  Thiruvananthapuram: [8.52, 76.94],
  Kozhikode: [11.26, 75.78],
  Coimbatore: [11.02, 76.96],
  Madurai: [9.93, 78.12],
  Tiruchirappalli: [10.79, 78.7],
  Mysuru: [12.3, 76.64],
  Mangaluru: [12.91, 74.86],
  Hubballi: [15.36, 75.12],
  Belagavi: [15.85, 74.5],
  Chandigarh: [30.73, 76.78],
  Mohali: [30.7, 76.72],
  Ludhiana: [30.9, 75.86],
  Amritsar: [31.63, 74.87],
  Dehradun: [30.32, 78.03],
  Indore: [22.72, 75.86],
  Bhopal: [23.26, 77.41],
  Nagpur: [21.15, 79.09],
  Nashik: [20.0, 73.79],
  Aurangabad: [19.88, 75.34],
  Lucknow: [26.85, 80.95],
  Kanpur: [26.45, 80.33],
  Varanasi: [25.32, 82.97],
  Agra: [27.18, 78.01],
  Patna: [25.59, 85.14],
  Ranchi: [23.34, 85.31],
  Raipur: [21.25, 81.63],
  Bhubaneswar: [20.3, 85.82],
  Visakhapatnam: [17.69, 83.22],
  Vijayawada: [16.51, 80.65],
  Guwahati: [26.14, 91.74],
  Goa: [15.49, 73.83],
};

const NUDGE: Record<string, [dLat: number, dLon: number]> = {
  Gurugram: [-0.25, -0.3],
  Noida: [-0.1, 0.4],
  Faridabad: [-0.45, 0.1],
  Ghaziabad: [0.25, 0.4],
  "Navi Mumbai": [-0.1, 0.35],
  Thane: [0.35, 0.15],
  Mohali: [-0.3, -0.25],
  Gandhinagar: [0.3, 0.1],
};

/** The plotted area: a little wider than the cities, so dots and labels never touch the edge. */
export const BOUNDS = { latMin: 6.5, latMax: 34.5, lonMin: 67.5, lonMax: 94.5 };
/** Longitude is narrowed by the cosine of the middle latitude, so distances look right. */
const K = Math.cos(((BOUNDS.latMin + BOUNDS.latMax) / 2) * (Math.PI / 180));
export const MAP_W = 600;
export const MAP_H = Math.round((MAP_W * (BOUNDS.latMax - BOUNDS.latMin)) / ((BOUNDS.lonMax - BOUNDS.lonMin) * K));

export function project(lat: number, lon: number): { x: number; y: number } {
  return {
    x: ((lon - BOUNDS.lonMin) / (BOUNDS.lonMax - BOUNDS.lonMin)) * MAP_W,
    y: ((BOUNDS.latMax - lat) / (BOUNDS.latMax - BOUNDS.latMin)) * MAP_H,
  };
}

/** The point to draw a city at, or null for a name the map does not know. */
export function cityPoint(name: string): { x: number; y: number } | null {
  const c = CITY_COORDS[name];
  if (!c) return null;
  const n = NUDGE[name] ?? [0, 0];
  return project(c[0] + n[0], c[1] + n[1]);
}
