/**
 * Board answers trimmed to the fields the adapters read, in the shapes the live APIs returned on
 * 2026-11-23 (`npm run smoke` checks them against the real thing). Each board has one India job
 * and one elsewhere, so every test also checks the location filter.
 */

export const GH = "https://boards-api.greenhouse.io/v1/boards";
export const greenhouseBoard = {
  jobs: [
    {
      id: 101,
      title: "Software Engineer - Backend ",
      absolute_url: "https://job-boards.greenhouse.io/acme/jobs/101",
      first_published: "2026-11-18T05:00:00-05:00",
      updated_at: "2026-11-22T00:00:00Z",
      company_name: "Acme India",
      location: { name: "Bengaluru" },
      offices: [{ name: "Bengaluru-VTP", location: "Bengaluru-VTP, India" }],
      departments: [{ name: "Engineering" }],
      metadata: [{ name: "Employment Type", value: "Full-time" }],
      content: "&lt;p&gt;Build payments. 2-5 years of experience in Java.&lt;/p&gt;",
    },
    { id: 102, title: "Engineer", absolute_url: "x", company_name: "Acme India", location: { name: "Austin, TX" }, content: "" },
  ],
};
export const greenhouseQuestions = {
  questions: [
    { label: "Resume/CV", required: true, fields: [{ name: "resume", type: "input_file", values: [] }] },
    { label: "Are you currently based in Bengaluru?", required: true, description: "<p>We work from the office.</p>", fields: [{ name: "q1", type: "multi_value_single_select", values: [{ label: "Yes" }, { label: "No" }] }] },
    { label: "hidden", required: false, fields: [{ name: "h", type: "input_hidden" }] },
  ],
  location_questions: [],
};

export const LEVER = "https://api.lever.co/v0/postings";
export const LEVER_ID = "4f6b1c2e-8d3a-4b5c-9e7f-1a2b3c4d5e6f";
export const leverBoard = [
  {
    id: LEVER_ID,
    text: "SDE 2",
    createdAt: Date.parse("2026-11-20T00:53:20Z"),
    country: "IN",
    workplaceType: "hybrid",
    hostedUrl: `https://jobs.lever.co/acme/${LEVER_ID}`,
    applyUrl: `https://jobs.lever.co/acme/${LEVER_ID}/apply`,
    categories: { location: "hyderabad", allLocations: ["hyderabad"], commitment: "full time", team: "Platform" },
    descriptionPlain: "Own our APIs.",
    lists: [{ text: "Requirements", content: "<li>3+ years of experience</li>" }],
    salaryRange: { min: 2000000, max: 3000000, currency: "INR", interval: "per-year-salary" },
  },
  { id: "x", text: "Elsewhere", country: "US", hostedUrl: "h", categories: { location: "New York" } },
];
export const leverApplyHtml = `<form><ul>
<li class="application-question resume"><label><div class="application-label">Resume/CV<span class="required">✱</span></div><div class="application-field"><input type="file" name="resume"></div></label></li>
<li class="application-question"><label><div class="application-label">Full name<span class="required">✱</span></div><div class="application-field"><input type="text" name="name"></div></label></li>
<li class="application-question awli-application-row"><div class="application-label">LinkedIn profile</div><div class="application-field"><button type="button">Apply with LinkedIn</button></div></li>
<li class="application-question"><label><div class="application-label">Current company</div><div class="application-field"><input type="text" name="org"></div></label></li>
<li class="application-question custom-question"><div class="application-label">Expected CTC?</div><div class="application-field"><input type="text" name="cards[abc][field0]"></div></li>
</ul><div data-qa="additional-cards"><h4>About your experience</h4><input type="hidden" value="{&quot;text&quot;:&quot;About your experience&quot;,&quot;fields&quot;:[{&quot;type&quot;:&quot;text&quot;,&quot;text&quot;:&quot;What is your Expected CTC?&quot;,&quot;description&quot;:&quot;&quot;,&quot;required&quot;:true},{&quot;type&quot;:&quot;multiple-choice&quot;,&quot;text&quot;:&quot;How many days of your Notice period?&quot;,&quot;required&quot;:true,&quot;options&quot;:[{&quot;text&quot;:&quot;Immediate Joiner&quot;},{&quot;text&quot;:&quot;15-30 Days&quot;}]}]}" name="cards[abc][baseTemplate]"></div></form>`;

export const ASHBY = "https://api.ashbyhq.com/posting-api/job-board";
export const ASHBY_ID = "c0ffee5a-be7a-4a1d-b0de-deadbeefcafe";
export const ashbyBoard = {
  jobs: [
    {
      id: ASHBY_ID,
      title: "AI Engineer",
      location: "Delhi",
      secondaryLocations: [{ location: "Bengaluru" }],
      address: { postalAddress: { addressLocality: "Delhi", addressRegion: "Delhi", addressCountry: "India" } },
      isRemote: false,
      workplaceType: "OnSite",
      employmentType: "FullTime",
      department: "Research",
      publishedAt: "2026-11-21T11:46:39.214+00:00",
      jobUrl: `https://jobs.ashbyhq.com/acme/${ASHBY_ID}`,
      applyUrl: `https://jobs.ashbyhq.com/acme/${ASHBY_ID}/application`,
      descriptionPlain: "Train models. 1+ years of experience.",
      compensation: { scrapeableCompensationSalarySummary: "₹30L – ₹45L", compensationTierSummary: null },
    },
    { id: "unlisted", title: "Hidden", isListed: false, location: "Delhi", jobUrl: "u" },
    { id: "far", title: "Far", location: "London", address: { postalAddress: { addressCountry: "United Kingdom" } }, jobUrl: "u" },
  ],
};
export const ashbyForm = {
  data: {
    jobPosting: {
      id: ASHBY_ID,
      applicationForm: {
        sections: [
          {
            fieldEntries: [
              { isRequired: true, descriptionHtml: null, field: { title: "Name", type: "String" } },
              { isRequired: true, descriptionHtml: "<p>We sponsor no visas.</p>", field: { title: "Do you need visa sponsorship?", type: "ValueSelect", selectableValues: [{ label: "Yes" }, { label: "No" }] } },
              { isRequired: false, field: { title: "Old question", type: "String", isDeactivated: true } },
            ],
          },
        ],
      },
    },
  },
};

export const SR = "https://api.smartrecruiters.com/v1/companies";
export const srPosting = (id: string, city = "bengaluru", country = "in") => ({
  id,
  name: `Java Developer ${id}`,
  releasedDate: "2026-11-19T08:00:00.000Z",
  company: { identifier: "Acme", name: "Acme Group" },
  location: { city, country, fullLocation: `${city}, , ${country === "in" ? "India" : "Germany"}`, remote: false, hybrid: true },
  department: { label: "IT" },
  typeOfEmployment: { label: "Full-time" },
  experienceLevel: { label: "Associate" },
});
export const srDetail = (id: string) => ({
  ...srPosting(id),
  active: true,
  postingUrl: `https://jobs.smartrecruiters.com/Acme/${id}-java-developer`,
  applyUrl: `https://jobs.smartrecruiters.com/Acme/${id}-java-developer?oga=true`,
  jobAd: { sections: { jobDescription: { title: "Job Description", text: "<p>Spring Boot services. 2+ years of experience.</p>" }, qualifications: { title: "Qualifications", text: "<ul><li>Java</li></ul>" } } },
});

export const WORKABLE = "https://apply.workable.com/api/v1/widget/accounts";
export const workableAccount = {
  name: "Acme Labs",
  jobs: [
    {
      title: "Full Stack Developer",
      shortcode: "AB12CD34EF",
      employment_type: "Full-time",
      telecommuting: true,
      department: "Product",
      url: "https://apply.workable.com/j/AB12CD34EF",
      application_url: "https://apply.workable.com/j/AB12CD34EF/apply",
      published_on: "2026-11-20",
      experience: "Mid-Senior level",
      locations: [{ country: "India", countryCode: "IN", city: "Pune", region: "Maharashtra" }],
      description: "<p>React and Node. Experience of 4-6 years.</p>",
    },
    { title: "Paris role", shortcode: "ZZ", url: "u", locations: [{ country: "France", countryCode: "FR", city: "Paris" }] },
  ],
};

export const recruiteeOffers = {
  offers: [
    {
      id: 777,
      slug: "python-developer",
      title: "Python Developer",
      company_name: "Acme BV",
      location: "Chennai, Tamil Nadu, India",
      country_code: "IN",
      remote: false,
      hybrid: false,
      on_site: true,
      employment_type_code: "fulltime_permanent",
      experience_code: "mid_level",
      salary: { min: "1200000", max: "1800000", currency: "INR", period: "year" },
      published_at: "2026-11-21 09:30:00 UTC",
      careers_url: "https://acme.recruitee.com/o/python-developer",
      careers_apply_url: "https://acme.recruitee.com/o/python-developer/c/new",
      description: "<p>Django APIs.</p>",
      requirements: "<p>At least 2 years of experience.</p>",
      options_cv: "required",
      options_cover_letter: "optional",
      options_phone: "off",
      options_photo: "off",
      open_questions: [
        { body: "What country do you currently live in?", required: true, kind: "string", open_question_options: [] },
        { body: "<p>I confirm the details are true</p>", required: true, kind: "boolean", open_question_options: [] },
        { body: "Tell us about a project", required: false, kind: "text" },
      ],
    },
    { id: 778, slug: "amsterdam", title: "Amsterdam role", country_code: "NL", location: "Amsterdam", careers_url: "u" },
  ],
};

// Workday (2026-12-05): the list is a POST; the first answer carries the site's facets, India is
// one value of a location facet, and later pages state total 0.
export const WD = "https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/External";
export const workdayFacets = [
  { facetParameter: "jobFamilyGroup", descriptor: "Job Category", values: [{ descriptor: "Engineering", id: "eng", count: 5 }] },
  {
    facetParameter: "locationMainGroup",
    values: [
      {
        facetParameter: "locationHierarchy1",
        descriptor: "Locations",
        values: [
          { descriptor: "United States of America", id: "usa", count: 40 },
          { descriptor: "India", id: "ind", count: 21 },
        ],
      },
      { facetParameter: "locations", descriptor: "Sites", values: [{ descriptor: "India, Bengaluru", id: "blr", count: 20 }] },
    ],
  },
];
export const workdayPosting = (n: number, postedOn = "Posted 30+ Days Ago") => ({
  title: `Software Engineer ${n}`,
  externalPath: `/job/India-Bengaluru/Software-Engineer_JR${1000 + n}`,
  locationsText: n === 0 ? "2 Locations" : "India, Bengaluru",
  postedOn,
  bulletFields: [`JR${1000 + n}`],
});
/** The list route: no facet → the whole site (with facets); India facet → 21 jobs over two pages. */
export const workdayList = (init: { body?: string }) => {
  const b = JSON.parse(init.body ?? "{}") as { appliedFacets?: Record<string, string[]>; offset?: number };
  if (!b.appliedFacets?.locationHierarchy1) return { total: 61, jobPostings: [workdayPosting(0, "Posted Today")], facets: workdayFacets };
  if (b.offset === 0) return { total: 21, jobPostings: Array.from({ length: 20 }, (_, i) => workdayPosting(i, i === 0 ? "Posted Yesterday" : "Posted 30+ Days Ago")) };
  return { total: 0, jobPostings: [workdayPosting(20)] };
};
export const workdayDetail = {
  jobPostingInfo: {
    title: "Software Engineer 0",
    jobDescription: "<p>Build agents.</p><p>Requirements: 3+ years of experience in Python.</p>",
    location: "USA, Santa Clara",
    additionalLocations: ["India, Bengaluru", "India, Remote"],
    startDate: "2026-12-04",
    timeType: "Full time",
    jobReqId: "JR1000",
    jobPostingId: "Software-Engineer_JR1000",
    externalUrl: "https://acme.wd5.myworkdayjobs.com/External/job/India-Bengaluru/Software-Engineer_JR1000",
    country: { descriptor: "United States of America", id: "x" },
  },
  hiringOrganization: { name: "IN01 Acme India Pvt Ltd", url: "" },
};

export const personioFeed = `<?xml version="1.0" encoding="UTF-8"?>
<workzag-jobs>
<position>
    <id>501</id>
    <subcompany>Acme GmbH</subcompany>
    <office>Bengaluru</office>
    <additionalOffices><office>Berlin</office></additionalOffices>
    <department>Engineering</department>
    <name>Data Engineer</name>
    <jobDescriptions><jobDescription><name>Your role</name><value><![CDATA[<p>Pipelines.</p>]]></value></jobDescription></jobDescriptions>
    <jobDescriptionCombined><![CDATA[<h1>Your role</h1><p>Build pipelines &amp; dashboards.</p>]]></jobDescriptionCombined>
    <employmentType>permanent</employmentType>
    <seniority>experienced</seniority>
    <schedule>full-time</schedule>
    <yearsOfExperience>2-4</yearsOfExperience>
    <createdAt>2026-11-26T13:59:59+00:00</createdAt>
    <salaryInformation><min>1800000.00</min><max>2400000.00</max><currencyCode>INR</currencyCode><type>yearly</type></salaryInformation>
    <applyUrl>https://acme.jobs.personio.de/job/501</applyUrl>
</position>
<position>
    <id>502</id>
    <subcompany>Acme GmbH</subcompany>
    <office>Munich</office>
    <name>Account Executive</name>
    <jobDescriptionCombined><![CDATA[<p>Sell.</p>]]></jobDescriptionCombined>
    <createdAt>2026-11-20T10:00:00+00:00</createdAt>
</position>
</workzag-jobs>`;

export const teamtailorFeed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:tt="https://teamtailor.com/locations">
  <channel>
    <title>Acme</title>
    <link>https://acme.teamtailor.com/jobs</link>
    <item>
      <title>Customer Success Manager</title>
      <description>&lt;p&gt;Help customers. 3-5 years of experience.&lt;/p&gt;</description>
      <pubDate>Fri, 04 Dec 2026 22:43:09 +0100</pubDate>
      <link>https://acme.teamtailor.com/jobs/8845258-customer-success-manager</link>
      <remoteStatus>hybrid</remoteStatus>
      <tt:locations><tt:location><tt:name>Pune office</tt:name><tt:city>Pune</tt:city><tt:country>India</tt:country></tt:location></tt:locations>
      <tt:department>Customer Success</tt:department>
    </item>
    <item>
      <title>Sales Representative</title>
      <description>&lt;p&gt;Sell.&lt;/p&gt;</description>
      <pubDate>Thu, 03 Dec 2026 10:00:00 +0100</pubDate>
      <link>https://acme.teamtailor.com/jobs/8845259-sales-representative</link>
      <remoteStatus>none</remoteStatus>
      <tt:locations><tt:location><tt:city>Stockholm</tt:city><tt:country>Sweden</tt:country></tt:location></tt:locations>
    </item>
  </channel>
</rss>`;
