import assert from "node:assert/strict";
import { test } from "node:test";
import { datesIn, walkIn } from "../src/walkin.ts";

const DEC = "2026-12-01T00:00:00.000Z";

test("walk-in drives: from the title, or from the text when it says so", () => {
  assert.deepEqual(walkIn("Walk In Drive - Executive Back Office Support - 21st October", "", "2026-10-10T00:00:00Z"), {
    walk_in: true,
    walk_in_dates: ["2026-10-21"],
  });
  assert.deepEqual(walkIn("Process Associate", "We are hiring.\nWalk-in interview on 12th & 13th December 2026 at our Pune office. Venue: Magarpatta.", DEC), {
    walk_in: true,
    walk_in_dates: ["2026-12-12", "2026-12-13"],
  });
  assert.deepEqual(walkIn("Data Scientist | Walk-in Drive | Pune", "Interview mode: Walk-in. Date: 06/12/2026, 10 AM to 2 PM.", DEC).walk_in_dates, ["2026-12-06"]);
  assert.equal(walkIn("Customer Support", "Interview Mode - Walk in\nTimings: 10 AM", DEC).walk_in, true);
});

test("walk-in as a thing, not a drive, is no label", () => {
  assert.equal(walkIn("Store Manager", "Manage the walk-in freezer and serve walk-in customers.", DEC).walk_in, false);
  assert.equal(walkIn("Product Designer", "You will walk in the shoes of our users.", DEC).walk_in, false);
  assert.equal(walkIn("Backend Engineer", "Apply online. 3-5 years of experience.", DEC).walk_in, false);
  assert.equal(walkIn("Walk-in Cooler Technician", "", DEC).walk_in, false);
  assert.equal(walkIn("Talent Acquisition Intern", "Assist with walk-in drives and other hiring campaigns as needed.", DEC).walk_in, false, "a recruiter's duty");
  assert.equal(walkIn("People Partner", "Lead campus engagement, internships, job fairs, walk-in drives and creative sourcing.", DEC).walk_in, false);
});

test("drive dates: year from the posting, next year across new year, implausible ones left out", () => {
  assert.deepEqual(datesIn("on 5th January", DEC), ["2027-01-05"]);
  assert.deepEqual(datesIn("on December 9, 2026 and 2026-12-10", DEC), ["2026-12-09", "2026-12-10"]);
  assert.deepEqual(datesIn("since 12 March 2019", DEC), [], "years before the posting are not the drive");
  assert.deepEqual(datesIn("on 31 November", DEC), [], "no such day");
  assert.deepEqual(datesIn("on 21st October", null), [], "no year and no posting date: unknown");
  assert.deepEqual(datesIn("Walk-In Drive: candidates who can join before 1st January 2027. Date: 9th December", DEC), ["2026-12-09"], "a joining date is not the drive's");
});
