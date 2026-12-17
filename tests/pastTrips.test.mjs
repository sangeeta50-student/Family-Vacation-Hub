import assert from "node:assert/strict";
import test from "node:test";
import { groupTripsByDate, tripReturnSortValue } from "../src/lib/pastTrips.ts";
import { dateSortValue } from "../src/lib/dateSort.ts";

const today = new Date(2026, 11, 17, 12);
const trip = (name, flights = []) => ({ id: name, name, flights, hotels: [], cars: [], activities: [] });
const names = (trips) => trips.map(({ trip }) => trip.name);

test("past trips use the final arrival date, regardless of flight entry order", () => {
  const itinerary = trip("Return", [
    { date: "2026-12-14", arrivalDate: "2026-12-16", arrivalTime: "9:00 PM" },
    { date: "2026-12-10", departureTime: "08:00" },
  ]);
  assert.equal(tripReturnSortValue(itinerary), dateSortValue("2026-12-16", "21:00"));
  assert.deepEqual(names(groupTripsByDate([itinerary], today).pastTrips), ["Return"]);
});

test("returning today stays current, and overnight arrivals remain current until the next day", () => {
  const itinerary = trip("Overnight", [{ date: "2026-12-16", arrivalDate: "2026-12-18", arrivalTime: "01:00" }]);
  const todayTrip = trip("Today", [{ date: "2026-12-17", arrivalTime: "01:00" }]);
  assert.deepEqual(names(groupTripsByDate([itinerary, todayTrip], today).currentTrips), ["Overnight", "Today"]);
  assert.equal(groupTripsByDate([itinerary], new Date(2026, 11, 18, 23, 59)).pastTrips.length, 0);
  assert.equal(groupTripsByDate([itinerary], new Date(2026, 11, 19, 0, 0)).pastTrips.length, 1);
});

test("trips without flights or with incomplete flight dates are not automatically archived", () => {
  const trips = [
    trip("No flights"),
    trip("Unknown return", [{ date: "2026-12-01" }, {}]),
    trip("Invalid", [{ date: "not a date" }]),
    trip("Invalid arrival", [{ date: "2026-12-01", arrivalDate: "invalid" }]),
    trip("Deleted only", [{ date: "2026-12-01", deletedAt: "2026-12-02T00:00:00Z" }]),
  ];
  assert.equal(groupTripsByDate(trips, today).pastTrips.length, 0);
  assert.equal(groupTripsByDate(trips, today).currentTrips.length, trips.length);
});

test("deleted flights do not keep trips current, and a future saved flight does", () => {
  const completed = trip("Completed", [
    { date: "2026-12-15" },
    { date: "2027-01-01", deletedAt: "2026-12-16T00:00:00Z" },
  ]);
  const upcoming = trip("Upcoming", [{ date: "2026-12-01" }, { date: "2027-01-01" }]);
  const grouped = groupTripsByDate([completed, upcoming], today);
  assert.deepEqual(names(grouped.pastTrips), ["Completed"]);
  assert.deepEqual(names(grouped.currentTrips), ["Upcoming"]);
});

test("past trips are newest first and retain original raw indices without modifying saved order", () => {
  const trips = [
    trip("Oldest", [{ date: "Dec 1, 2026" }]),
    trip("Upcoming", [{ date: "2027-01-01" }]),
    trip("Newest", [{ date: "Wed, Dec 16, 2026", arrivalTime: "5pm" }]),
    trip("Middle", [{ date: "2026-12-10" }]),
    trip("Same day earlier", [{ date: "2026-12-16", arrivalTime: "09:00" }]),
  ];
  const snapshot = structuredClone(trips);
  const grouped = groupTripsByDate(trips, today);
  assert.deepEqual(names(grouped.pastTrips), ["Newest", "Same day earlier", "Middle", "Oldest"]);
  assert.deepEqual(grouped.pastTrips.map(({ index }) => index), [2, 4, 3, 0]);
  assert.equal(grouped.currentTrips[0].index, 1);
  assert.equal(grouped.pastTrips[0].trip, trips[2]);
  assert.deepEqual(trips, snapshot);
});

test("classification uses the device's local calendar day rather than UTC midnight", () => {
  const localDate = new Date(2026, 11, 17, 0, 1);
  const flights = [trip("Yesterday", [{ date: "2026-12-16" }]), trip("Today", [{ date: "2026-12-17" }])];
  assert.deepEqual(names(groupTripsByDate(flights, localDate).pastTrips), ["Yesterday"]);
  assert.deepEqual(names(groupTripsByDate(flights, localDate).currentTrips), ["Today"]);
});

test("a future departure cannot be archived due to an accidentally earlier arrival date", () => {
  const itinerary = trip("Inconsistent dates", [{ date: "2027-01-01", arrivalDate: "2026-12-01" }]);
  assert.equal(groupTripsByDate([itinerary], today).pastTrips.length, 0);
});
