import assert from "node:assert/strict";
import { test } from "node:test";
import { canonicalCity, placeOf } from "../src/india.ts";
import { companyName, experienceFrom, htmlToText, iso, junkTitle, money, workplaceOf, yearsBand } from "../src/text.ts";

test("htmlToText unescapes Greenhouse content and keeps list structure", () => {
  const gh = "&lt;div&gt;&lt;strong&gt;About Groww:&lt;/strong&gt;&lt;/div&gt;&lt;ul&gt;&lt;li&gt;Java &amp;amp; Kotlin&lt;/li&gt;&lt;li&gt;Kafka&lt;/li&gt;&lt;/ul&gt;";
  assert.equal(htmlToText(gh), "About Groww:\n- Java & Kotlin\n- Kafka");
  assert.equal(htmlToText("<p>Pay&nbsp;in &#8377; and &#x20B9;</p><script>x()</script>"), "Pay in ₹ and ₹");
  assert.equal(htmlToText(null), "");
});

test("experienceFrom reads ranges and minimums near the word experience", () => {
  assert.deepEqual(experienceFrom("We need 2-4 years of experience with Java."), { min: 2, max: 4 });
  assert.deepEqual(experienceFrom("Experience: 3+ years building APIs"), { min: 3, max: null });
  assert.deepEqual(experienceFrom("Minimum 1 to 3 yrs exp in Node"), { min: 1, max: 3 });
  assert.deepEqual(experienceFrom("5+ years of experience. Also 2-3 years with Kafka experience."), { min: 5, max: null });
  assert.deepEqual(experienceFrom("Graduate with 1.5-3 year of field sales experience"), { min: 1.5, max: 3 });
  assert.deepEqual(experienceFrom("Experience & Education7–10 years of relevant experience"), { min: 7, max: 10 });
  assert.deepEqual(experienceFrom("Work experience required. : 4 to 10 yearsSalary"), { min: 4, max: 10 });
  assert.equal(experienceFrom("Founded 12 years ago, we ship fast."), null);
  assert.equal(experienceFrom("Bosch Group is more than 139 years old"), null);
  assert.equal(experienceFrom("Experience a culture with 2 yearly offsites"), null);
  assert.equal(experienceFrom("With over 25 years of experience as a company"), null);
});

test("iso accepts every date shape the ATSs send", () => {
  assert.equal(iso("2023-12-12T05:19:55-05:00"), "2023-12-12T10:19:55.000Z");
  assert.equal(iso(1700000000000), "2023-11-14T22:13:20.000Z");
  assert.equal(iso("2026-11-20 10:00:00 UTC"), "2026-11-20T10:00:00.000Z");
  assert.equal(iso("2026-11-20"), "2026-11-20T00:00:00.000Z");
  assert.equal(iso("Fri, 24 Jun 2022 12:00:00 IST"), "2022-06-24T06:30:00.000Z", "Zoho's feeds: India time");
  assert.equal(iso(""), null);
  assert.equal(iso("soon"), null);
});

test("yearsBand reads a field that holds only years", () => {
  assert.deepEqual(yearsBand("2-4"), { min: 2, max: 4 });
  assert.deepEqual(yearsBand("13-15 Years"), { min: 13, max: 15 });
  assert.deepEqual(yearsBand("2 - 4"), { min: 2, max: 4 });
  assert.deepEqual(yearsBand("0-1 year"), { min: 0, max: 1 });
  assert.deepEqual(yearsBand("4+ years"), { min: 4, max: null });
  assert.deepEqual(yearsBand("10+"), { min: 10, max: null });
  assert.deepEqual(yearsBand("6 to 10+ years"), { min: 6, max: null });
  assert.equal(yearsBand("Fresher"), null);
  assert.equal(yearsBand("Mid level"), null);
  assert.equal(yearsBand(null), null);
});

test("money groups rupees in lakhs", () => {
  assert.equal(money(2000000, 3000000, "INR", "per-year-salary"), "INR 20,00,000–30,00,000 per year");
  assert.equal(money(90000, null, "eur", "year"), "EUR 90,000 year");
  assert.equal(money(null, null, "INR", "year"), null);
});

test("junkTitle and companyName", () => {
  for (const t of ["test", "Test Job", "Deauth Test", "Anirban jobReq 3 - public", "Engineer (do not apply)"]) assert.ok(junkTitle(t), t);
  for (const t of ["Test Engineer", "QA Testing Lead", "Demo Engineer", "Software Engineer"]) assert.ok(!junkTitle(t), t);
  assert.equal(companyName("Careers at KKR"), "KKR");
  assert.equal(companyName("Rubrik Job Board"), "Rubrik");
  assert.equal(companyName("HackerRank Careers"), "HackerRank");
  assert.equal(companyName("SWIGGY"), "Swiggy");
  assert.equal(companyName("CRED"), "CRED");
  assert.equal(companyName("Cleo (US) "), "Cleo (US)");
});

test("workplaceOf", () => {
  assert.equal(workplaceOf("OnSite"), "onsite");
  assert.equal(workplaceOf("Hybrid - Pune"), "hybrid");
  assert.equal(workplaceOf("Remote, India"), "remote");
  assert.equal(workplaceOf("Bengaluru"), null);
});

test("placeOf finds India, canonical cities and remote", () => {
  assert.deepEqual(placeOf("Bengaluru-VTP, India"), { india: true, cities: ["Bengaluru"], remote: false });
  assert.deepEqual(placeOf("Gurgaon; Bangalore"), { india: true, cities: ["Bengaluru", "Gurugram"], remote: false });
  assert.deepEqual(placeOf("Remote - India"), { india: true, cities: [], remote: true });
  assert.deepEqual(placeOf("Navi Mumbai"), { india: true, cities: ["Navi Mumbai"], remote: false });
  assert.deepEqual(placeOf("Mumbai or Navi Mumbai").cities, ["Mumbai", "Navi Mumbai"]);
  assert.equal(placeOf("hyderabad", "IN").india, true);
  assert.equal(placeOf("Indianapolis, Indiana").india, false);
  assert.equal(placeOf("Hyderabad, Sindh, Pakistan").india, false);
  assert.equal(placeOf("Surat Thani, Thailand").india, false);
  assert.equal(placeOf("Remote").india, false);
  assert.equal(placeOf("Karnataka").india, true);
});

test("canonicalCity maps old names", () => {
  assert.equal(canonicalCity("bangalore"), "Bengaluru");
  assert.equal(canonicalCity("Gurgaon"), "Gurugram");
  assert.equal(canonicalCity("Bombay"), "Mumbai");
  assert.equal(canonicalCity("Navi Mumbai"), "Navi Mumbai");
  assert.equal(canonicalCity("navi mumbai, maharashtra"), "Navi Mumbai");
  assert.equal(canonicalCity("Mumbai"), "Mumbai");
  assert.equal(canonicalCity("Atlantis"), null);
});
