/** schema.org objects for the pages (JobPosting comes from src/site.ts). Server only. */
import { REPO_URL } from "../src/config.ts";
import { abs, SITE_NAME, SITE_URL, SOURCES } from "./env.ts";

const ORG_ID = `${SITE_URL}/#organization`;

export const organizationLd = () => ({
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": ORG_ID,
  name: SITE_NAME,
  url: `${SITE_URL}/`,
  logo: `${SITE_URL}/apple-icon`,
  description: `An open index of jobs located in India, read from employers' own careers boards on ${SOURCES.join(", ")}.`,
  sameAs: [REPO_URL],
});

export const websiteLd = () => ({
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${SITE_URL}/#website`,
  name: SITE_NAME,
  url: `${SITE_URL}/`,
  inLanguage: "en-IN",
  description: "Search jobs in India read straight from employers' own careers pages, refreshed every 2 hours.",
  publisher: { "@id": ORG_ID },
  potentialAction: {
    "@type": "SearchAction",
    target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/?q={search_term_string}` },
    "query-input": "required name=search_term_string",
  },
});

export const breadcrumbLd = (items: { name: string; path: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: abs(it.path) })),
});

/**
 * The jobs a page lists, as an ItemList of links to each employer's own posting. List pages carry
 * this rather than JobPosting, which Google wants only on a job's own page.
 */
export const itemListLd = (name: string, jobs: { title: string; company: string; url: string }[]) =>
  jobs.length
    ? {
        "@context": "https://schema.org",
        "@type": "ItemList",
        name,
        numberOfItems: jobs.length,
        itemListElement: jobs.map((j, i) => ({ "@type": "ListItem", position: i + 1, name: `${j.title}, ${j.company}`, url: j.url })),
      }
    : null;

export const faqLd =(qa: { q: string; a: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: qa.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })),
});
