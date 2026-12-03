/**
 * Where the index's cities are, for the map lens: latitude and longitude of each canonical city in
 * src/india.ts (city centres, rounded), and the layout of the map drawn from them. The map draws
 * these points on a plain field of dots, never a country or state outline.
 *
 * Satellite cities sit within a few kilometres of a larger one (Noida and Delhi, Thane and Mumbai),
 * and big dots cover their neighbours. layoutMap moves overlapping dots apart by as little as it
 * can, then gives labels to the biggest cities where a label fits without covering anything; the
 * rest are named when pointed at (or chosen in the list beside the map).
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

/** The plotted area: a little wider than the cities, so dots and labels never touch the edge. */
export const BOUNDS = { latMin: 6.5, latMax: 34.5, lonMin: 67.5, lonMax: 94.5 };
/** Longitude is narrowed by the cosine of the middle latitude, so distances look right. */
const K = Math.cos(((BOUNDS.latMin + BOUNDS.latMax) / 2) * (Math.PI / 180));
export const MAP_W = 600;
export const MAP_H = Math.round((MAP_W * (BOUNDS.latMax - BOUNDS.latMin)) / ((BOUNDS.lonMax - BOUNDS.lonMin) * K));

/** The graticule's labelled lines. */
export const GRID_LATS = [10, 15, 20, 25, 30];
export const GRID_LONS = [70, 75, 80, 85, 90];

export function project(lat: number, lon: number): { x: number; y: number } {
  return {
    x: ((lon - BOUNDS.lonMin) / (BOUNDS.lonMax - BOUNDS.lonMin)) * MAP_W,
    y: ((BOUNDS.latMax - lat) / (BOUNDS.latMax - BOUNDS.latMin)) * MAP_H,
  };
}

/** Dot sizes, in map units (the map is MAP_W wide): area follows openings, with a floor so the smallest stays visible and easy to point at. */
const R_MAX = 34;
const R_MIN = 5;
export const dotRadius = (n: number, max: number) => Math.max(R_MIN, R_MAX * Math.sqrt(Math.max(n, 0) / Math.max(max, 1)));

/** City labels' size in map units; the stylesheet sets the same. */
export const LABEL_SIZE = 15;
/** How many of the biggest cities may have a label at rest. */
export const LABEL_MAX = 12;
/** A small map (a phone's) is drawn at about half size, so it names fewer cities in bigger letters. */
export const SMALL_LABEL_SIZE = 24;
export const SMALL_LABEL_MAX = 5;

export type Box = [x0: number, y0: number, x1: number, y1: number];
export interface LabelSpot {
  /** Where the text goes, and which end of it sits there. */
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
  box: Box;
  /** A short line from the dot to a label set further out, or null for one beside its dot. */
  leader: [x1: number, y1: number, x2: number, y2: number] | null;
}
export interface MapCity {
  name: string;
  n: number;
  /** Where the dot is drawn: the city's place, moved off its neighbours if they overlap. */
  x: number;
  y: number;
  r: number;
  label: LabelSpot | null;
}

/** Rough width of a label in map units; the face's letters average a little over half their size. */
export const labelWidth = (text: string, size = LABEL_SIZE) => text.length * size * 0.56 + 2;

const GAP = 2.5;
const round = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const overlaps = (a: Box, b: Box, pad = 0) => a[0] - pad < b[2] && b[0] - pad < a[2] && a[1] - pad < b[3] && b[1] - pad < a[3];
const coversDot = (b: Box, c: { x: number; y: number; r: number }, pad = 1.5) => {
  const nx = clamp(c.x, b[0], b[2]);
  const ny = clamp(c.y, b[1], b[3]);
  return (nx - c.x) ** 2 + (ny - c.y) ** 2 < (c.r + pad) ** 2;
};

/** The graticule's own labels, which city labels keep clear of. */
const GRID_BOXES: Box[] = [
  ...GRID_LATS.map((lat): Box => {
    const y = project(lat, BOUNDS.lonMin).y;
    return [3, y - 7, 36, y + 7];
  }),
  ...GRID_LONS.map((lon): Box => {
    const x = project(BOUNDS.latMin, lon).x;
    return [x - 18, MAP_H - 20, x + 18, MAP_H];
  }),
];

/**
 * Overlapping dots pushed apart (the smaller moves more), with a weak pull back to where each city
 * really is, so nothing drifts further than it must. Pure arithmetic in a fixed order, so the
 * server and the browser draw the same map.
 */
function spread(dots: { x: number; y: number; r: number; hx: number; hy: number }[]) {
  for (let pass = 0; pass < 220; pass++) {
    if (pass > 0) {
      for (const d of dots) {
        d.x += (d.hx - d.x) * 0.03;
        d.y += (d.hy - d.y) * 0.03;
      }
    }
    let moved = false;
    for (let i = 0; i < dots.length; i++) {
      for (let j = i + 1; j < dots.length; j++) {
        const a = dots[i]!;
        const b = dots[j]!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.sqrt(dx * dx + dy * dy);
        const want = a.r + b.r + GAP;
        if (dist >= want) continue;
        if (dist < 1e-6) {
          dx = 0.6;
          dy = 0.8;
          dist = 1;
        }
        const push = want - dist;
        const wa = (b.r * b.r) / (a.r * a.r + b.r * b.r);
        a.x -= (dx / dist) * push * wa;
        a.y -= (dy / dist) * push * wa;
        b.x += (dx / dist) * push * (1 - wa);
        b.y += (dy / dist) * push * (1 - wa);
        moved = true;
      }
    }
    for (const d of dots) {
      d.x = clamp(d.x, d.r + 2, MAP_W - d.r - 2);
      d.y = clamp(d.y, d.r + 2, MAP_H - d.r - 2);
    }
    if (!moved) break;
  }
}

const DIRECTIONS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0.71, -0.71],
  [0.71, 0.71],
  [-0.71, -0.71],
  [-0.71, 0.71],
  [0, -1],
  [0, 1],
];

/** A label's box and text position, set out from its dot in one direction. */
function spotAt(c: { x: number; y: number; r: number }, ux: number, uy: number, out: number, w: number, size: number): LabelSpot {
  const h = size * 1.02;
  const px = c.x + ux * (c.r + out);
  const py = c.y + uy * (c.r + out);
  const anchor = ux > 0.3 ? "start" : ux < -0.3 ? "end" : "middle";
  const x0 = anchor === "start" ? px : anchor === "end" ? px - w : px - w / 2;
  const y0 = uy < -0.3 ? py - h : uy > 0.3 ? py : py - h / 2;
  const box: Box = [x0, y0, x0 + w, y0 + h];
  return { x: px, y: box[3] - size * 0.24, anchor, box, leader: null };
}

/** How far a box is from a dot's edge. */
const gapTo = (b: Box, c: { x: number; y: number; r: number }) => Math.sqrt((clamp(c.x, b[0], b[2]) - c.x) ** 2 + (clamp(c.y, b[1], b[3]) - c.y) ** 2) - c.r;

/**
 * Beside the dot if there is room, else a little further out on a short leader line; null if
 * neither fits. A label that must be shown (the chosen city's) may go further out still.
 */
function placeLabel(c: MapCity, text: string, dots: MapCity[], taken: Box[], size: number, must = false): LabelSpot | null {
  const w = labelWidth(text, size);
  for (const out of must ? [4, 18, 36, 56] : [4, 18]) {
    for (const [ux, uy] of DIRECTIONS) {
      const s = spotAt(c, ux, uy, out, w, size);
      const b = s.box;
      if (b[0] < 2 || b[1] < 2 || b[2] > MAP_W - 2 || b[3] > MAP_H - 2) continue;
      if (taken.some((t) => overlaps(b, t, 2))) continue;
      if (dots.some((d) => coversDot(b, d))) continue;
      // A name nearer another dot than its own reads as that city's (a leader line settles it).
      const own = gapTo(b, c);
      if (dots.some((d) => d !== c && gapTo(b, d) < (out === 4 ? own + 3 : 5))) continue;
      if (out > 4) {
        // The leader runs from the dot's edge to the nearest point of the label.
        const nx = clamp(c.x, b[0], b[2]);
        const ny = clamp(c.y, b[1], b[3]);
        const len = Math.sqrt((nx - c.x) ** 2 + (ny - c.y) ** 2) || 1;
        const sx = c.x + ((nx - c.x) / len) * (c.r + 1.5);
        const sy = c.y + ((ny - c.y) / len) * (c.r + 1.5);
        const ex = nx - ((nx - c.x) / len) * 2;
        const ey = ny - ((ny - c.y) / len) * 2;
        // A leader that crosses another dot would point at the wrong city.
        const crosses = dots.some((d) => {
          if (d === c) return false;
          const vx = ex - sx;
          const vy = ey - sy;
          const t = clamp(((d.x - sx) * vx + (d.y - sy) * vy) / (vx * vx + vy * vy || 1), 0, 1);
          return (sx + vx * t - d.x) ** 2 + (sy + vy * t - d.y) ** 2 < (d.r + 1) ** 2;
        });
        if (crosses) continue;
        s.leader = [round(sx), round(sy), round(ex), round(ey)];
      }
      return { ...s, x: round(s.x), y: round(s.y) };
    }
  }
  return null;
}

/**
 * The map's dots and labels. `items` come in label priority (the chosen city first, then the
 * biggest); an item's `label` is the text to show at rest, or null for none. Dots are spread in a
 * fixed order (most openings first), so choosing a city does not move anything.
 */
export function layoutMap(items: { name: string; n: number; label: string | null }[], max: number, size = LABEL_SIZE): MapCity[] {
  const dots = items
    .filter((it) => CITY_COORDS[it.name])
    .map((it) => {
      const [lat, lon] = CITY_COORDS[it.name]!;
      const p = project(lat, lon);
      return { name: it.name, n: it.n, x: p.x, y: p.y, hx: p.x, hy: p.y, r: dotRadius(it.n, max) };
    })
    .sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  spread(dots);

  const cities = new Map<string, MapCity>(dots.map((d) => [d.name, { name: d.name, n: d.n, x: round(d.x), y: round(d.y), r: round(d.r), label: null }]));
  const all = [...cities.values()];
  const taken: Box[] = [...GRID_BOXES];
  for (const it of items) {
    const c = cities.get(it.name);
    if (!c || !it.label) continue;
    // The first item is the chosen city when there is one: it is always named, if need be over its neighbours.
    const must = it === items[0];
    c.label = placeLabel(c, it.label, all, taken, size, must) ?? (must ? calloutSpot(c, it.label, size, 0) : null);
    if (c.label) {
      taken.push(c.label.box);
      if (c.label.leader) {
        const [x1, y1, x2, y2] = c.label.leader;
        taken.push([Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]);
      }
    }
  }
  return all;
}

/**
 * Where to name a city that has no room for a label at rest (pointed at, or chosen): beside its
 * dot, inside the map, over whatever is there. `pad` leaves room for the paper tab drawn behind a
 * callout's text.
 */
export function calloutSpot(c: MapCity, text: string, size = LABEL_SIZE, pad = 6): LabelSpot {
  const w = labelWidth(text, size) + pad * 2;
  const east = c.x + c.r + 6 + w <= MAP_W - 2;
  const s = spotAt(c, east ? 1 : -1, 0, 6, w, size);
  const dy = clamp(s.box[1], 2, MAP_H - 2 - (s.box[3] - s.box[1])) - s.box[1];
  return { ...s, x: round(s.x + (east ? pad : -pad)), y: round(s.y + dy), box: [s.box[0], s.box[1] + dy, s.box[2], s.box[3] + dy] };
}
