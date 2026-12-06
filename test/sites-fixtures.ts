/**
 * Career-site pages and sitemaps in the shapes sites publish them: JobPosting JSON-LD on its own,
 * in a list, in @graph, with a country as a code, a name or an object; sitemap indexes; robots.txt.
 * Made up for the tests (no site was read), after schema.org's and Google for Jobs' documentation.
 */

export const HOST = "careers.acme.com";
export const BASE = `https://${HOST}`;

const page = (title: string, ...blocks: string[]) =>
  `<!doctype html><html><head><title>${title}</title>${blocks.map((b) => `<script type="application/ld+json">${b}</script>`).join("")}</head><body><h1>${title}</h1></body></html>`;

const ld = (v: unknown) => JSON.stringify(v);

/** @graph with a WebPage and the JobPosting; Bangalore, country "IN"; salary as a range; a canonical link. */
export const graphPage = (id: string, over: Record<string, unknown> = {}) =>
  page(
    "Backend Engineer",
    ld({
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "WebPage", "@id": `${BASE}/jobs/${id}`, name: "Backend Engineer" },
        {
          "@type": "JobPosting",
          title: "Backend Engineer",
          description: "<p>Build payment services in Java &amp; Go.</p><ul><li>3+ years of experience with distributed systems</li></ul>",
          datePosted: "2026-11-20",
          validThrough: "2027-01-31T00:00:00+05:30",
          employmentType: ["FULL_TIME"],
          hiringOrganization: { "@type": "Organization", name: "Acme Technologies Pvt Ltd" },
          jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: "Bangalore", addressRegion: "Karnataka", addressCountry: "IN" } },
          baseSalary: { "@type": "MonetaryAmount", currency: "INR", value: { "@type": "QuantitativeValue", minValue: 2000000, maxValue: 3000000, unitText: "YEAR" } },
          ...over,
        },
      ],
    }),
  ).replace("<head>", `<head><link rel="canonical" href="/jobs/${id}">`);

/** A list at the top: an Organization, then the JobPosting; country as a Country object; experience in months; two offices. */
export const arrayPage = page(
  "Data Analyst",
  ld([
    { "@context": "https://schema.org", "@type": "Organization", name: "Acme" },
    {
      "@context": "https://schema.org",
      "@type": ["JobPosting"],
      title: "Data Analyst",
      description: "Analyse sales data.",
      datePosted: "2026-11-25T10:00:00Z",
      employmentType: "PART_TIME",
      hiringOrganization: "Acme",
      jobLocation: [
        { "@type": "Place", address: { addressLocality: "Gurgaon", addressCountry: { "@type": "Country", name: "India" } } },
        { "@type": "Place", address: { addressLocality: "Singapore", addressCountry: "SG" } },
      ],
      experienceRequirements: { "@type": "OccupationalExperienceRequirements", monthsOfExperience: 36 },
      baseSalary: { "@type": "MonetaryAmount", currency: "INR", value: 50000, unitText: "MONTH" },
    },
  ]),
);

/** Remote, open to applicants in India (country by code), no office. */
export const remotePage = page(
  "Support Engineer",
  ld({
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: "Support Engineer",
    description: "Help customers.",
    datePosted: "2026-11-28",
    hiringOrganization: { name: "Acme" },
    jobLocationType: "TELECOMMUTE",
    applicantLocationRequirements: { "@type": "Country", name: "IN" },
  }),
);

/** London only. */
export const londonPage = page(
  "Sales Lead",
  ld({ "@type": "JobPosting", title: "Sales Lead", datePosted: "2026-11-20", jobLocation: { "@type": "Place", address: { addressLocality: "London", addressCountry: "GB" } } }),
);

/** Delhi, New York: an Indian city's name in another country. */
export const delhiNyPage = page(
  "Cashier",
  ld({ "@type": "JobPosting", title: "Cashier", datePosted: "2026-11-20", jobLocation: { "@type": "Place", address: { addressLocality: "Delhi", addressRegion: "NY", addressCountry: "US" } } }),
);

/** A broken block first (a trailing comma), then one with raw line breaks inside a string, which JSON forbids. */
export const messyPage = `<html><head>
<script type="application/ld+json">{ "@type": "JobPosting", "title": "Broken", }</script>
<script type='application/ld+json'>
{ "@context": "https://schema.org", "@type": "JobPosting", "title": "QA Engineer",
  "description": "Test the app.
Manual and automated.", "datePosted": "2026-11-21",
  "jobLocation": { "@type": "Place", "address": "Pune, Maharashtra" } }
</script></head><body></body></html>`;

/** In India, but past its validThrough. */
export const expiredPage = graphPage("4", { title: "Old Role", validThrough: "2026-11-30" });

/** A careers page with no JobPosting (where a closed job's URL often lands). */
export const plainPage = `<html><head><title>Careers at Acme</title><script src="https://www.google.com/recaptcha/api.js"></script></head><body>Join us</body></html>`;

/** Cloudflare's challenge, in place of the page. */
export const challenge = `<!DOCTYPE html><html><head><title>Just a moment...</title></head><body><div id="cf-chl-widget"></div></body></html>`;

export const urlset = (urls: [path: string, lastmod: string][]) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([p, m]) => `  <url><loc>${BASE}${p}</loc><lastmod>${m}</lastmod></url>`).join("\n")}
</urlset>`;

export const sitemapIndex = (files: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${files.map((f) => `  <sitemap><loc>${f}</loc></sitemap>`).join("\n")}
</sitemapindex>`;

export const robots = `# robots for Acme
User-agent: *
Disallow: /internal/
Allow: /internal/jobs/$

User-agent: openroles-india-mcp
Disallow: /jobs/private
Crawl-delay: 1

Sitemap: ${BASE}/sitemap_index.xml
`;
