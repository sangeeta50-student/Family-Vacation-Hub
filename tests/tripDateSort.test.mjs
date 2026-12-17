import assert from "node:assert/strict";
import test from "node:test";
import { dateSortValue, sortTripsByDate, tripStartSortValue } from "../src/lib/dateSort.ts";
import { hasTripOrderChanged, mergeTripListsByTimestamp } from "../src/lib/syncMetadata.ts";

const trip = (name, details = {}) => ({ id: name, name, flights: [], hotels: [], cars: [], activities: [], ...details });
const names = (trips) => trips.map((item) => item.name);

test("trip dates use the earliest non-deleted item across every itinerary section", () => {
  const itinerary = trip("All sections", {
    flights: [{ date: "2026-12-25", departureTime: "09:00" }],
    hotels: [{ checkInDate: "2026-12-24", checkInTime: "3:00 PM" }],
    cars: [{ pickupDate: "Dec 23, 2026", pickupTime: "10:00 am" }],
    activities: [
      { name: "Deleted", date: "2020-01-01", deletedAt: "2026-12-01T00:00:00Z" },
      { name: "First", date: "Tuesday, December 22, 2026", time: "11:00 AM" },
    ],
  });
  assert.equal(tripStartSortValue(itinerary), dateSortValue("2026-12-22", "11:00"));
  for (const section of ["flights", "hotels", "cars", "activities"]) {
    assert.ok(Number.isFinite(tripStartSortValue(trip(section, { [section]: itinerary[section] }))));
  }
});

test("sorts trips in both directions, with missing or invalid dates always last", () => {
  const trips = [
    trip("Empty"),
    trip("Summer", { flights: [{ date: "2027-06-01" }] }),
    trip("Invalid", { hotels: [{ checkInDate: "not a date" }] }),
    trip("Christmas", { cars: [{ pickupDate: "Dec 24, 2026" }] }),
    trip("Spring", { activities: [{ name: "Tour", date: "2027-03-01" }] }),
  ];
  assert.deepEqual(names(sortTripsByDate(trips, "ascending")), ["Christmas", "Spring", "Summer", "Empty", "Invalid"]);
  assert.deepEqual(names(sortTripsByDate(trips, "descending")), ["Summer", "Spring", "Christmas", "Empty", "Invalid"]);
});

test("ties use time and retain the existing order for identical dates and times", () => {
  const trips = [
    trip("No time", { flights: [{ date: "2026-12-24" }] }),
    trip("Evening", { flights: [{ date: "Thu, Dec 24, 2026", departureTime: "7:30 PM" }] }),
    trip("Morning A", { hotels: [{ checkInDate: "2026-12-24", checkInTime: "09:00" }] }),
    trip("Morning B", { cars: [{ pickupDate: "12/24/2026", pickupTime: "9am" }] }),
  ];
  assert.deepEqual(names(sortTripsByDate(trips, "ascending")), ["Morning A", "Morning B", "Evening", "No time"]);
  assert.deepEqual(names(sortTripsByDate(trips, "descending")), ["No time", "Evening", "Morning A", "Morning B"]);
});

test("sorting is immutable and preserves all trip details and object identities", () => {
  const trips = [trip("Later", { flights: [{ date: "2027-01-01" }] }), trip("Earlier", { hotels: [{ checkInDate: "2026-12-01" }] })];
  const snapshot = structuredClone(trips);
  const sorted = sortTripsByDate(trips, "ascending");
  assert.deepEqual(trips, snapshot);
  assert.equal(sorted[0], trips[1]);
  assert.equal(sorted[1], trips[0]);
  assert.deepEqual(sortTripsByDate([], "ascending"), []);
  assert.equal(tripStartSortValue(trip("Empty")), Infinity);
});

test("date sorting uses the existing shared order sync contract", () => {
  const original = [trip("Later", { flights: [{ date: "2027-01-01" }] }), trip("Earlier", { hotels: [{ checkInDate: "2026-12-01" }] })];
  const sorted = sortTripsByDate(original, "ascending").map((item, index) => ({ ...item, sortOrder: index }));
  assert.equal(hasTripOrderChanged(original, sorted), true);
  const pending = mergeTripListsByTimestamp(original, sorted, true);
  assert.deepEqual(names(pending), ["Earlier", "Later"]);
  assert.deepEqual(pending.map((item) => item.sortOrder), [0, 1]);
  assert.deepEqual(names(mergeTripListsByTimestamp(pending, original)), ["Earlier", "Later"]);
});
