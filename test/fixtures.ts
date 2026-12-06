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

/*
 * The five systems added 2026-12-06, in the shapes their live answers had that day: Keka
 * (jupiter.keka.com, hr.keka.com), Zoho Recruit (careers.zohocorp.com, igssl.zohorecruit.in),
 * SuccessFactors (careers.tatamotors.com, careers.wipro.com, jobs.cargill.com, jobs.mahindracareers.com),
 * Oracle (eeho.fa.us2.oraclecloud.com, jpmc.fa.oraclecloud.com), Eightfold (qualcomm.eightfold.ai).
 */

export const KEKA_PORTAL = "b5279857-cf81-4dde-a215-fc48957ee2b5";
export const kekaPage = `<!DOCTYPE html><html><head><title>Careers at Acme Money</title></head><body><div id="content-container"></div>
<script>fetch('/ats/documents/${KEKA_PORTAL}/careerportal/18096d20247d4ecfa4efcf04875cbda6.html').then((r) => r.text());</script></body></html>`;
export const kekaTenantNotFound = `<!DOCTYPE html><html style="height:100%"><head><meta charset="utf-8" /><title>Invalid Tenant</title></head><body></body></html>`;
export const kekaJobs = [
  {
    id: 148284,
    title: "Risk &amp; Fraud Analyst",
    description: "<div><strong>About the Role</strong></div><ul><li>Monitor transactions with SQL.</li></ul>",
    departmentName: "Risk and Fraud",
    jobLocations: [{ id: 31395, name: "Europa Bangalore", city: "Bengaluru", state: "KA", countryCode: "IN", countryName: "India" }],
    experience: "2-4",
    salaryRange: { minimum: 500000, maximum: 550000, currency: "INR", salaryPeriod: 0 },
    publishedOn: "2026-11-24T11:33:28.057Z",
  },
  {
    id: 148175,
    title: "Senior Customer Success Manager",
    description: "<p>Own accounts in Manila.</p>",
    departmentName: "Customer Experience",
    jobLocations: [{ id: 37837, name: "Manila", city: "Manila", state: "BUL", countryCode: "RP", countryName: "Philippines" }],
    experience: "2-4",
    salaryRange: { currency: "INR", salaryPeriod: 0 },
    publishedOn: "2026-11-24T05:14:19.903Z",
  },
  { id: 148286, title: "Director - Legal", description: "<p>Lead legal.</p>", jobLocations: [], experience: "13-15 Years", publishedOn: "2026-11-24T11:41:25.387Z" },
];

/** A careers-page JSON value as Zoho writes it into the hidden input: quotes as &#34;. */
const zohoInput = (id: string, v: unknown) => `<input type="hidden" value="${JSON.stringify(v).replace(/&/g, "&amp;").replace(/"/g, "&#34;").replace(/'/g, "&#39;")}" id="${id}">`;
export const zohoPage = `<html><head><title>Jobs at Acme</title></head><body>
${zohoInput("meta", { org_info: { company_name: "Acme Bank", website: "acme.example" }, list_url: "https://acme.zohorecruit.in/jobs/Careers" })}
${zohoInput("jobs", [
  {
    id: "137501000018513119",
    Posting_Title: "Executive - Liabilities",
    City: "Vijayawada",
    State: "Bengaluru",
    Country: "India",
    Job_Description: "Grow the bank's sales. Freshers or 1-3 years in liability sales…",
    Work_Experience: "0-1 year",
    Job_Type: "Full time",
    Date_Opened: "2026-09-23",
    Publish: true,
  },
  { id: "137501000018122257", Posting_Title: "Branch Manager", City: "Austin", State: "Texas", Country: "United States", Job_Type: "Full time", Date_Opened: "2026-08-20", Publish: true },
])}
</body></html>`;
export const zohoRss = `<?xml version='1.0' encoding='utf-8'?>
<rss xmlns:atom='http://www.w3.org/2005/Atom' version='2.0'>
<channel>
<title>Acme Bank - Careers</title><link>https://acme.zohorecruit.in/jobs/Careers/rss</link>
<item>
<title><![CDATA[Executive - Liabilities]]></title>
<link>https://acme.zohorecruit.in/jobs/Careers/137501000018513119/Executive---Liabilities?source=RSS</link><description><![CDATA[Category: Sales <br><br>Location: Vijayawada Andhra Pradesh India <br><br><br><span id="spandesc"><ul><li>Grow the bank&#39;s sales.</li><li>Freshers or 1-3 years in liability sales.</li><li>Record every call in the CRM.</li></ul></span>]]></description>
<guid isPermaLink='false'>137501000018513119</guid>
<pubDate>Wed, 23 Sep 2026 12:00:00 IST</pubDate>
</item>
<item>
<title><![CDATA[Content&#x2f;Technical Writer]]></title>
<link>https://acme.zohorecruit.in/jobs/Careers/137501000024445965/Content-Technical-Writer?source=RSS</link><description><![CDATA[Category: Marketing <br><br>Location: Chennai Tamil Nadu India <br><br><br><span id="spandesc"><p>Write product guides. 3+ years of experience.</p></span>]]></description>
<guid isPermaLink='false'>137501000024445965</guid>
<pubDate>Fri, 24 Jun 2022 12:00:00 IST</pubDate>
</item>
</channel>
</rss>`;
export const zohoMissing = `<html><head><title>Page does not exist</title></head><body><div class="cl-error-block"></div></body></html>`;

export const SF_ID = "1165444855";
const sfItem = (id: string, title: string, location: string, extra = "", description = "&lt;p&gt;Run the admin desk. 3-5 years of experience.&lt;/p&gt;") =>
  `<item><title>${title} (${location})</title><description><![CDATA[${description}]]></description><link>https://careers.acme.com/job/X-${id}/${id}/</link><guid isPermaLink="false">${id}</guid><g:id>${id}</g:id><g:expiration_date>2027-01-05</g:expiration_date><g:employer>Acme Limited</g:employer>${extra}<g:location>${location}</g:location></item>`;
export const sfFeed = `<?xml version="1.0" encoding="UTF-8" ?><rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>Acme Careers | Reinvent Your World</title><description>Acme</description><language>en_US</language><ttl>720</ttl>${[
  sfItem(SF_ID, "Administrator - L3", "Bengaluru, IND-29, IN, 560035"),
  sfItem("1377413357", "Trading Risk Lead", "Wayzata, Minnesota, US United States, 55391", "<g:job_function>Data</g:job_function>"),
  sfItem("1438119000", "Deputy Manager &amp; Lead", "Kanhe, Chakan_Mah_Tower, IN", "<g:job_function>Yes</g:job_function><g:salary>1800000.00</g:salary>", "&lt;div&gt;Plan vehicle tests.&lt;/div&gt;"),
].join("")}</channel></rss>`;
export const cloudflareChallenge = `<!DOCTYPE html><html lang="en-US"><head><title>Just a moment...</title></head><body><script src="/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1"></script></body></html>`;

export const ORACLE = "https://eeho.fa.us2.oraclecloud.com/hcmRestApi/resources/latest";
export const ORACLE_SLUG = "eeho.fa.us2.oraclecloud.com/CX_45001";
export const oracleList = (extra: string) => `${ORACLE}/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList&finder=findReqs;siteNumber=CX_45001,${extra}`;
export const oracleReq = (id: string, location = "BENGALURU, KARNATAKA, India", country = "IN") => ({
  Id: id,
  Title: `Principal Technical Account Manager ${id}`,
  PostedDate: "2026-12-05",
  PrimaryLocation: location,
  PrimaryLocationCountry: country,
  WorkplaceType: "",
  JobFamily: null,
  JobFunction: null,
  ShortDescriptionStr: "Technical Account Manager - Fusion Apps",
});
export const oracleSearch = (total: number, reqs: unknown[]) => ({ items: [{ SiteNumber: "CX_45001", TotalJobsCount: total, requisitionList: reqs }], count: 1, hasMore: false });
export const oracleDetail = (id: string) => ({
  items: [
    {
      ...oracleReq(id),
      PostedDate: undefined,
      ExternalPostedStartDate: "2026-12-05T20:00:53+00:00",
      Category: "Services and Support",
      CorporateDescriptionStr: "<p>Acme brings together data and applications.</p>",
      ExternalDescriptionStr: "Serves as the main contact for individual contracts.",
      ExternalResponsibilitiesStr: "<html><head><style>p { margin: 0 }</style></head><body><p>Lead escalations across Fusion Apps.</p></body></html>",
      ExternalQualificationsStr: "",
      JobFunction: "Customer Account Management",
      secondaryLocations: [{ Name: "HYDERABAD, TELANGANA, India", CountryCode: "IN" }, { Name: "Austin, TX, United States", CountryCode: "US" }],
      requisitionFlexFields: [{ Prompt: "Years", Value: "6 to 10+ years" }],
    },
  ],
  count: 1,
});

export const EF = "https://qualcomm.eightfold.ai/api/pcsx";
export const EF_SLUG = "qualcomm.eightfold.ai/qualcomm.com";
export const efPosition = (id: number, standardized = "Hyderabad, TS, IN", written = "Hyderabad, Telangāna, India") => ({
  id,
  displayJobId: String(id).slice(-7),
  name: `Staff Engineer ${id}`,
  locations: [written],
  standardizedLocations: [standardized],
  postedTs: 1795737600,
  department: "Software Engineering",
  creationTs: 1793577600,
  workLocationOption: "onsite",
  atsJobId: String(id).slice(-7),
  positionUrl: `/careers/job/${id}`,
});
export const efSearch = (count: number, positions: unknown[]) => ({ status: 200, error: { message: "", body: "" }, data: { positions, count, sortBy: "timestamp" } });
export const efDetail = (id: number) => ({
  status: 200,
  data: {
    ...efPosition(id),
    locations: ["Hyderabad, Telangāna, India", "Bangalore, India"],
    standardizedLocations: ["Hyderabad, TS, IN", "Bengaluru, KA, IN"],
    jobDescription: "<h2><b>Company:</b></h2>Qualcomm India Private Limited<p>Write Linux kernel drivers. 4+ years of experience with C.</p>",
    publicUrl: `https://careers.qualcomm.com/careers/job/${id}`,
  },
});
