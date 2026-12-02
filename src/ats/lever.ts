import { placeOf } from "../india.ts";
import { decodeEntities, experienceFrom, htmlToText, iso, money, workplaceOf } from "../text.ts";
import type { Adapter, FormQuestion, Job } from "../types.ts";
import { enc, need, questionType, unique } from "./common.ts";

interface LeverPosting {
  id: string;
  text: string;
  createdAt?: number;
  country?: string | null;
  workplaceType?: string | null;
  hostedUrl: string;
  applyUrl?: string;
  categories?: { location?: string; allLocations?: string[]; commitment?: string; department?: string; team?: string };
  descriptionPlain?: string;
  lists?: { text?: string; content?: string }[];
  additionalPlain?: string;
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string } | null;
}

interface LeverCardField {
  type?: string;
  text?: string;
  description?: string;
  required?: boolean;
  options?: { text?: string }[];
}

export function leverJob(ats: "lever" | "lever-eu", slug: string, x: LeverPosting): Job | null {
  const c = x.categories ?? {};
  const location = unique([c.location, ...(c.allLocations ?? [])]).join("; ");
  const place = placeOf(location, x.country);
  if (!place.india) return null;
  const description = [x.descriptionPlain, ...(x.lists ?? []).map((l) => `${l.text ?? ""}\n${htmlToText(l.content)}`), x.additionalPlain]
    .filter(Boolean)
    .join("\n\n")
    .trim();
  const exp = experienceFrom(description);
  const s = x.salaryRange;
  return {
    id: `${ats}:${slug}:${x.id}`,
    ats,
    slug,
    company: "",
    title: x.text.trim(),
    location,
    cities: place.cities,
    remote: place.remote || x.workplaceType === "remote",
    workplace: workplaceOf(x.workplaceType) ?? workplaceOf(location),
    employment_type: c.commitment ?? null,
    department: c.department || c.team || null,
    seniority: null,
    experience_min: exp?.min ?? null,
    experience_max: exp?.max ?? null,
    salary: s ? money(s.min, s.max, s.currency, s.interval) : null,
    published_at: iso(x.createdAt),
    url: x.hostedUrl,
    apply_url: x.applyUrl ?? `${x.hostedUrl}/apply`,
    description,
  };
}

/**
 * Lever publishes no form API, but its apply page states every question: the standard ones as
 * labelled inputs, the employer's own ("Current CTC", "Notice period") as JSON in a hidden input.
 */
export function leverForm(html: string): FormQuestion[] {
  const out: FormQuestion[] = [];
  for (const seg of html.split('<li class="application-question').slice(1)) {
    const label = seg.match(/<div class="application-label[^"]*">([\s\S]*?)<\/div>/)?.[1];
    const input = seg.match(/<(input|textarea|select)\b([^>]*)>/);
    if (!label || !input) continue;
    const attrs = input[2] ?? "";
    const name = attrs.match(/\bname="([^"]*)"/)?.[1] ?? "";
    if (name.startsWith("cards[")) continue; // read from the cards' JSON below
    const kind = input[1] === "input" ? (attrs.match(/\btype="([^"]*)"/)?.[1] ?? "text") : input[1]!;
    const options = [...seg.matchAll(/<input[^>]*type="(?:radio|checkbox)"[^>]*value="([^"]*)"/g)].map((m) => decodeEntities(m[1]!));
    out.push({
      label: htmlToText(label.replace(/<span class="required">[\s\S]*?<\/span>/g, "")).replace(/\s*✱\s*$/, ""),
      required: /✱|class="required"/.test(label),
      type: questionType(kind),
      ...(options.length ? { options } : {}),
    });
  }
  for (const m of html.matchAll(/<input[^>]*type="hidden"[^>]*value="(\{[^"]*&quot;fields&quot;[^"]*\})"/g)) {
    let card: { fields?: LeverCardField[] };
    try {
      card = JSON.parse(decodeEntities(m[1]!));
    } catch {
      continue;
    }
    for (const f of card.fields ?? []) {
      if (!f.text) continue;
      const options = (f.options ?? []).map((o) => o.text ?? "").filter(Boolean);
      const help = htmlToText(f.description);
      out.push({
        label: f.text.trim(),
        required: !!f.required,
        type: questionType(f.type),
        ...(options.length ? { options } : {}),
        ...(help ? { help } : {}),
      });
    }
  }
  return out;
}

export function lever(ats: "lever" | "lever-eu"): Adapter {
  const api = ats === "lever-eu" ? "https://api.eu.lever.co/v0/postings" : "https://api.lever.co/v0/postings";
  const site = ats === "lever-eu" ? "https://jobs.eu.lever.co" : "https://jobs.lever.co";
  return {
    ats,
    boardUrl: (slug) => `${site}/${enc(slug)}`,

    async list(slug, http) {
      const r = await http.request(`${api}/${enc(slug)}?mode=json`);
      if (r.status === 404) return null;
      const all = need<LeverPosting[]>(r);
      if (!Array.isArray(all)) return null;
      return { company: null, total: all.length, jobs: all.map((p) => leverJob(ats, slug, p)).filter((j): j is Job => j !== null) };
    },

    async get(slug, jobId, http) {
      const r = await http.request(`${api}/${enc(slug)}/${enc(jobId)}?mode=json`);
      if (r.status === 404) return null;
      return leverJob(ats, slug, need<LeverPosting>(r));
    },

    async form(slug, jobId, http) {
      const r = await http.request(`${site}/${enc(slug)}/${enc(jobId)}/apply`, { headers: { accept: "text/html" } });
      if (r.status === 404) return null;
      if (r.status !== 200) throw new Error(`HTTP ${r.status} from ${r.url}`);
      return leverForm(r.text);
    },
  };
}
