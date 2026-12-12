import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { durationToMin, extractEmbeddedJson, fare, parseFlights, parseIsInternational, seats } from "../src/frontier/parse.js";

const sample = JSON.parse(
  readFileSync(new URL("../../data/fixtures/low-fare-availability.PHL-ATL.sample.json", import.meta.url), "utf8"),
);

describe("helpers", () => {
  it("treats -1 and 0 fares as unavailable", () => {
    expect(fare(-1)).toBeNull();
    expect(fare(0)).toBeNull();
    expect(fare(15.41)).toBe(15.41);
  });
  it("parses seats left and durations", () => {
    expect(seats("1 Seat Left!")).toBe(1);
    expect(seats("3 Seats Left!")).toBe(3);
    expect(seats(null)).toBeNull();
    expect(durationToMin("02:50:00")).toBe(170);
    expect(durationToMin("1.02:15:00")).toBe(1575);
  });
});

describe("parseFlights on the PHL-ATL sample", () => {
  const flights = parseFlights(sample);

  it("finds every flight, sorted by departure", () => {
    expect(flights.length).toBeGreaterThan(10);
    const departs = flights.map((f) => f.depart);
    expect(departs).toEqual([...departs].sort());
    expect(flights.every((f) => f.origin === "PHL" && f.destination === "ATL")).toBe(true);
  });

  it("reads GoWild! fares and seats left", () => {
    const gw = flights.filter((f) => f.fares.goWild !== null);
    expect(gw.length).toBe(5);
    const nonstop2551 = flights.find((f) => f.legs[0].flightNumber === "F9 2551")!;
    expect(nonstop2551.fares.goWild).toBe(15.41);
    expect(nonstop2551.fares.discountDen).toBe(195.98);
    expect(nonstop2551.stops).toBe(0);
    expect(nonstop2551.durationMin).toBe(170);
    expect(flights.some((f) => f.seatsLeft.goWild === 1)).toBe(true);
  });

  it("flags overnight connections", () => {
    const viaMco = flights.filter((f) => f.via.includes("MCO") && f.fares.goWild !== null);
    expect(viaMco.length).toBe(2);
    expect(viaMco.every((f) => f.overnight && f.nextDayArrival)).toBe(true);
    expect(viaMco.every((f) => f.longestLayoverMin > 6 * 60)).toBe(true);
  });

  it("reads the international flag", () => {
    expect(parseIsInternational(sample)).toBe(false);
  });
});

describe("extractEmbeddedJson", () => {
  it("decodes HTML-escaped FlightData", () => {
    const html = `<script>FlightData = '{&quot;journeys&quot;:[{&quot;flights&quot;:[]}]}';</script>`;
    expect(extractEmbeddedJson(html)).toEqual({ journeys: [{ flights: [] }] });
  });
});

import { spansNight } from "../src/frontier/parse.js";
describe("spansNight", () => {
  it("detects waits across 3 AM only", () => {
    expect(spansNight("2026-12-14T00:43:00", "2026-12-14T09:10:00")).toBe(true);
    expect(spansNight("2026-12-13T22:00:00", "2026-12-14T06:00:00")).toBe(true);
    expect(spansNight("2026-12-13T10:00:00", "2026-12-13T15:00:00")).toBe(false);
  });
});

import { fliesOn, parseSchedule, usDateToIso } from "../src/frontier/schedule.js";
describe("schedule", () => {
  it("parses Frontier's route calendar", () => {
    expect(usDateToIso("1/5/2027")).toBe("2027-01-05");
    const s = parseSchedule({
      calendarSelectableDays: { disabledDates: ["12/13/2026", "1/5/2027"], lastAvailableDate: "2027-08-16 00:00:00" },
    })!;
    expect(fliesOn(s, "2026-12-13")).toBe(false);
    expect(fliesOn(s, "2026-12-14")).toBe(true);
    expect(fliesOn(s, "2027-08-17")).toBe(false);
    expect(parseSchedule({})).toBeNull();
  });
});
