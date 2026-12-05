import { decodeEntities } from "../text.ts";
import { HttpError, type HttpResult } from "../http.ts";

export const enc = encodeURIComponent;

export const unique = (xs: (string | null | undefined)[]): string[] => [...new Set(xs.map((x) => x?.trim() ?? "").filter(Boolean))];

/** A 200 answer's JSON. Anything else throws, so a refresh never mistakes an outage for an empty board. */
export function need<T>(r: HttpResult): T {
  if (r.status !== 200) throw new HttpError(`HTTP ${r.status} from ${r.url}`, r.url, String(r.status));
  const j = r.json<T>();
  if (j === null) throw new HttpError(`not JSON from ${r.url}`, r.url, "not-json");
  return j;
}

const SUFFIX =
  /^(pvt|private|ltd|limited|inc|llc|llp|co|corp|corporation|company|technologies|technology|tech|labs|solutions|software|systems|services|india|group|global|hq)$/;

/** Board-name guesses for an employer: "Tata 1mg Technologies" → tata1mgtechnologies, tata-1mg-technologies, tata1mg, tata-1mg. */
export function slugsFor(name: string): string[] {
  const words = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/['’.]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const core = words.filter((w, i) => i === 0 || !SUFFIX.test(w));
  return unique([words.join(""), words.join("-"), core.join(""), core.join("-")]).slice(0, 4);
}

/** Question types in one vocabulary across ATSs. */
export const QUESTION_TYPES: Record<string, string> = {
  // Greenhouse
  input_text: "text",
  textarea: "long_text",
  input_file: "file",
  multi_value_single_select: "single_select",
  multi_value_multi_select: "multi_select",
  // Lever (form inputs and custom cards)
  file: "file",
  text: "text",
  email: "email",
  tel: "phone",
  url: "url",
  select: "single_select",
  radio: "single_select",
  checkbox: "multi_select",
  "multiple-choice": "single_select",
  "multiple-select": "multi_select",
  dropdown: "single_select",
  "file-upload": "file",
  date: "date",
  // Ashby
  String: "text",
  LongText: "long_text",
  Email: "email",
  Phone: "phone",
  File: "file",
  Boolean: "boolean",
  ValueSelect: "single_select",
  MultiValueSelect: "multi_select",
  Date: "date",
  Number: "number",
  Location: "location",
  SocialLink: "url",
  // Recruitee
  string: "text",
  boolean: "boolean",
  single_choice: "single_select",
  multi_choice: "multi_select",
  number: "number",
};

export const questionType = (t: unknown): string => {
  const k = String(t ?? "");
  return QUESTION_TYPES[k] ?? (k.toLowerCase() || "text");
};

/**
 * A small reader for the plain XML feeds some ATSs publish (Personio, Teamtailor): the text of
 * each `<name>` element directly or deeply inside xml, CDATA unwrapped and entities decoded. Not a
 * general parser: these feeds are flat, well-formed and written by machines.
 */
export function xmlAll(xml: string, name: string): string[] {
  const tag = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?(?:/>|>([\\s\\S]*?)</${tag}>)`, "g");
  return [...xml.matchAll(re)].map((m) => m[1] ?? "");
}
/** The first `<name>` element's text, as xmlText reads it; empty when there is none. */
export const xmlOne = (xml: string, name: string): string => xmlText(xmlAll(xml, name)[0] ?? "");
/** An element's content as text: CDATA unwrapped, entities decoded (markup inside CDATA is kept). */
export function xmlText(inner: string): string {
  const cdata = inner.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return (cdata ? cdata[1]! : decodeEntities(inner)).trim();
}
