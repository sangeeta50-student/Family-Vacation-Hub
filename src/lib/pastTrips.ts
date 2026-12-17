import type { Trip } from "../types/Trip";
import { dateSortValue } from "./dateSort.ts";

export const tripReturnSortValue = (trip: Trip): number => {
  const flights = (trip.flights || []).filter((flight) => !flight.deletedAt);
  if (!flights.length) return Number.POSITIVE_INFINITY;

  let latest = Number.NEGATIVE_INFINITY;
  for (const flight of flights) {
    const arrival = dateSortValue(
      flight.arrivalDate?.trim() || flight.date,
      flight.arrivalTime || flight.departureTime
    );
    // Keep incomplete itineraries visible rather than guessing their return date.
    if (!Number.isFinite(arrival)) return Number.POSITIVE_INFINITY;

    const departure = dateSortValue(flight.date, flight.departureTime);
    latest = Math.max(latest, arrival, Number.isFinite(departure) ? departure : arrival);
  }

  return latest;
};

export const groupTripsByDate = (trips: Trip[], now = new Date()) => {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const indexed = trips.map((trip, index) => ({ trip, index, returnDate: tripReturnSortValue(trip) }));

  return {
    currentTrips: indexed.filter(({ returnDate }) => returnDate >= today),
    pastTrips: indexed
      .filter(({ returnDate }) => returnDate < today)
      .sort((first, second) => second.returnDate - first.returnDate),
  };
};
