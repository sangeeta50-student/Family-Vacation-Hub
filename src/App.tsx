import {
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import type { PointerEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import TripCard from "./components/TripCard";

import FlightCard from "./components/FlightCard";

import HotelCard from "./components/HotelCard";

import CarCard from "./components/CarCard";

import ActivityCard from "./components/ActivityCard";

import AuthScreen from "./components/AuthScreen";

import PasswordSetupGate from "./components/PasswordSetupGate";

import MfaGate from "./components/MfaGate";

import Modal from "./components/Modal";

import SupabaseSetupMissing from "./components/SupabaseSetupMissing";

import { parseFlights } from "./parsers/flightParser";

import { parseHotels } from "./parsers/hotelParser";

import { parseCars } from "./parsers/carParser";

import { parseActivities } from "./parsers/activityParser";

import { useCloudTrips } from "./hooks/useCloudTrips";

import { isSupabaseConfigured, supabase } from "./lib/supabase";
import { getSessionVerificationKey } from "./lib/authSession";
import { dateSortValue, sortTripsByDate } from "./lib/dateSort";
import { groupTripsByDate } from "./lib/pastTrips";
import {
  isDeletedItem,
  markItemDeleted,
  touchItem,
  visibleItemCount,
  visibleItems,
} from "./lib/syncMetadata";

import type { Flight } from "./types/Flight";

import type { Activity } from "./types/Activity";

import type {
  CarRental,
  Hotel,
  Trip,
} from "./types/Trip";

type SectionKind =
  | "flights"
  | "hotels"
  | "cars"
  | "activities";

type DeleteTarget =
  | {
      kind: "trip";
      tripIndex: number;
    }
  | {
      kind: "flight";
      tripIndex: number;
      itemIndex: number;
    }
  | {
      kind: "hotel";
      tripIndex: number;
      itemIndex: number;
    }
  | {
      kind: "car";
      tripIndex: number;
      itemIndex: number;
    }
  | {
      kind: "activity";
      tripIndex: number;
      itemIndex: number;
    };

function App() {
  const [session, setSession] =
  useState<Session | null>(null);

  const [isAuthReady, setIsAuthReady] =
  useState(!supabase);

  const [isMfaVerified, setIsMfaVerified] =
  useState(false);

  const authSessionKey = useRef<string | null>(null);
  const applyAuthSession = useCallback((nextSession: Session | null) => {
    const nextKey = getSessionVerificationKey(nextSession);
    if (!nextKey || nextKey !== authSessionKey.current) {
      setIsMfaVerified(false);
    }
    authSessionKey.current = nextKey;
    setSession(nextSession);
    setIsAuthReady(true);
  }, []);
  const mfaSessionKey = getSessionVerificationKey(session) ?? "unverified";

  const [defaultItemsExpanded] =
  useState(() => {
    if (typeof window === "undefined") {
      return true;
    }

    return !window.matchMedia(
      "(max-width: 640px)"
    ).matches;
  });

  const [openSections, setOpenSections] =
  useState<Record<string, boolean>>({});

  const [openItems, setOpenItems] =
  useState<Record<string, boolean>>({});

  const hasConfiguredPassword = Boolean(
    session?.user.user_metadata
      ?.passwordConfigured
  );

  const {
    trips,
    setTrips,
    status: cloudStatus,
    errorMessage: cloudErrorMessage,
    isLoading: isTripsLoading,
    isSyncingNow,
    syncTripsNow,
    deleteTripAtIndex,
  } = useCloudTrips(
    isMfaVerified &&
      hasConfiguredPassword
      ? session
      : null
  );

  const handleMfaVerified =
  useCallback(() => {
    if (authSessionKey.current === mfaSessionKey) {
      setIsMfaVerified(true);
    }
  }, [mfaSessionKey]);

  const [pastTripsLimit, setPastTripsLimit] = useState(2);
  const [tripDateNow, setTripDateNow] = useState(() => new Date());
  useEffect(() => {
    const refreshDate = () => setTripDateNow(new Date());
    const timer = window.setInterval(refreshDate, 60000);
    window.addEventListener("focus", refreshDate);
    document.addEventListener("visibilitychange", refreshDate);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshDate);
      document.removeEventListener("visibilitychange", refreshDate);
    };
  }, []);

  const { currentTrips, pastTrips } = groupTripsByDate(trips, tripDateNow);

  const handlePasswordSet =
  useCallback(async () => {
    if (!supabase) {
      return;
    }

    const { data } =
      await supabase.auth.getSession();

    applyAuthSession(data.session);
    setIsMfaVerified(true);
  }, [applyAuthSession]);

  const getTripKey = (
    trip: Trip,
    tripIndex: number
  ) => trip.id || `trip-${tripIndex}`;

  const getSectionKey = (
    trip: Trip,
    tripIndex: number,
    section: SectionKind
  ) =>
    `${getTripKey(
      trip,
      tripIndex
    )}-${section}`;

  const getItemKey = (
    trip: Trip,
    tripIndex: number,
    section: SectionKind,
    itemIndex: number
  ) =>
    `${getSectionKey(
      trip,
      tripIndex,
      section
    )}-${itemIndex}`;

  const isSectionOpen = (key: string) =>
    openSections[key] ?? false;

  const isItemOpen = (key: string) =>
    openItems[key] ?? defaultItemsExpanded;

  const toggleSection = (key: string) => {
    setOpenSections((current) => ({
      ...current,
      [key]: !isSectionOpen(key),
    }));
  };

  const toggleItem = (key: string) => {
    setOpenItems((current) => ({
      ...current,
      [key]: !isItemOpen(key),
    }));
  };

  const flightSummary = (
    flight: Flight
  ) =>
    [
      flight.flightNumber || "Flight",
      flight.from && flight.to
        ? `${flight.from} → ${flight.to}`
        : "",
      flight.date,
      flight.departureTime,
    ]
      .filter(Boolean)
      .join(" • ");

  const hotelSummary = (hotel: Hotel) =>
    [
      hotel.name || "Hotel",
      hotel.checkInDate,
      hotel.address,
    ]
      .filter(Boolean)
      .join(" • ");

  const carSummary = (car: CarRental) =>
    [
      car.company ||
        car.vehicle ||
        car.vehicleType ||
        "Car Rental",
      car.pickupDate,
      car.pickupLocation,
    ]
      .filter(Boolean)
      .join(" • ");

  const activitySummary = (
    activity: Activity
  ) =>
    [
      activity.name || "Activity",
      activity.date,
      activity.time,
      activity.location,
    ]
      .filter(Boolean)
      .join(" • ");

  const sortByDate = <
    T extends { deletedAt?: string },
  >(
    items: T[],
    getValue: (item: T) => number
  ) => {
    const visible = items.filter(
      (item) => !isDeletedItem(item)
    );
    const deleted = items.filter(
      isDeletedItem
    );

    return [
      ...visible.sort(
      (first, second) =>
        getValue(first) - getValue(second)
      ),
      ...deleted,
    ];
  };

  const sortTripSection = (
    tripIndex: number,
    section: SectionKind
  ) => {
    setTrips((currentTrips) => {
      const updatedTrips = [...currentTrips];
      const trip = updatedTrips[tripIndex];

      if (!trip) {
        return currentTrips;
      }

      if (section === "flights") {
        updatedTrips[tripIndex] = {
          ...trip,
          flights: sortByDate(
            trip.flights || [],
            (flight) =>
              dateSortValue(
                flight.date,
                flight.departureTime
              )
          ),
        };
      }

      if (section === "hotels") {
        updatedTrips[tripIndex] = {
          ...trip,
          hotels: sortByDate(
            trip.hotels || [],
            (hotel) =>
              dateSortValue(
                hotel.checkInDate,
                hotel.checkInTime
              )
          ),
        };
      }

      if (section === "cars") {
        updatedTrips[tripIndex] = {
          ...trip,
          cars: sortByDate(
            trip.cars || [],
            (car) =>
              dateSortValue(
                car.pickupDate,
                car.pickupTime
              )
          ),
        };
      }

      if (section === "activities") {
        updatedTrips[tripIndex] = {
          ...trip,
          localActivityOrderUpdatedAt: new Date().toISOString(),
          activities: sortByDate(
            trip.activities || [],
            (activity) =>
              dateSortValue(
                activity.date,
                activity.time
              )
          ),
        };
      }

      return updatedTrips;
    });
  };

  const [showTripModal,
  setShowTripModal] =
  useState(false);

  const [newTripName,
  setNewTripName] =
  useState("");

  const [newTripDestination,
  setNewTripDestination] =
  useState("");

  const [renameTripIndex,
  setRenameTripIndex] =
  useState<number | null>(null);

  const [renameTripName,
  setRenameTripName] =
  useState("");

  const [selectedTripIndex, setSelectedTripIndex] =
  useState<number | null>(null);

  const [draggedTripIndex, setDraggedTripIndex] =
  useState<number | null>(null);

  const [dragOverTripIndex, setDragOverTripIndex] =
  useState<number | null>(null);

  const didDragTrip = useRef(false);
  const pointerDragTripIndex =
    useRef<number | null>(null);

  const [deleteTarget,
  setDeleteTarget] =
  useState<DeleteTarget | null>(
    null
  );

  const withTripSortOrder = (
    nextTrips: Trip[]
  ) =>
    nextTrips.map((trip, index) => ({
      ...trip,
      sortOrder: index,
    }));

  const updateTripAtIndex = (
    tripIndex: number,
    updateTrip: (trip: Trip) => Trip
  ) => {
    setTrips((currentTrips) => {
      const selectedTrip =
        currentTrips[tripIndex];

      if (!selectedTrip) {
        return currentTrips;
      }

      const updatedTrips = [
        ...currentTrips,
      ];

      updatedTrips[tripIndex] =
        updateTrip(selectedTrip);

      return updatedTrips;
    });
  };

  const moveActivity = (
    tripIndex: number,
    activityIndex: number,
    direction: -1 | 1
  ) => {
    updateTripAtIndex(tripIndex, (trip) => {
      const activities = trip.activities || [];
      const visible = visibleItems(activities);
      const position = visible.findIndex(({ index }) => index === activityIndex);
      if (position < 0) return trip;

      const neighbor = visible[position + direction];
      if (!neighbor) return trip;

      const nextActivities = [...activities];
      [nextActivities[activityIndex], nextActivities[neighbor.index]] =
        [nextActivities[neighbor.index], nextActivities[activityIndex]];

      return {
        ...trip,
        activities: nextActivities,
        localActivityOrderUpdatedAt: new Date().toISOString(),
      };
    });
  };

  const sortTrips = (direction: "ascending" | "descending") => {
    setTrips((currentTrips) => {
      const selectedTrip = selectedTripIndex !== null ? currentTrips[selectedTripIndex] : null;
      const sortedTrips = sortTripsByDate(currentTrips, direction);

      if (selectedTrip) {
        setSelectedTripIndex(sortedTrips.indexOf(selectedTrip));
      }

      return withTripSortOrder(sortedTrips);
    });
  };

  const moveTrip = (
    fromIndex: number,
    toIndex: number
  ) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0
    ) {
      return;
    }

    setTrips((currentTrips) => {
      if (
        fromIndex >=
          currentTrips.length ||
        toIndex >= currentTrips.length
      ) {
        return currentTrips;
      }

      const selectedTrip =
        selectedTripIndex !== null
          ? currentTrips[
              selectedTripIndex
            ]
          : null;
      const reorderedTrips = [
        ...currentTrips,
      ];
      const [movedTrip] =
        reorderedTrips.splice(
          fromIndex,
          1
        );

      reorderedTrips.splice(
        toIndex,
        0,
        movedTrip
      );

      const orderedTrips =
        withTripSortOrder(
          reorderedTrips
        );

      if (selectedTrip) {
        const nextSelectedIndex =
          orderedTrips.findIndex(
            (trip) =>
              selectedTrip.id
                ? trip.id ===
                  selectedTrip.id
                : trip ===
                  selectedTrip
          );

        setSelectedTripIndex(
          nextSelectedIndex >= 0
            ? nextSelectedIndex
            : null
        );
      }

      return orderedTrips;
    });
  };

  const getTripIndexFromPoint = (
    clientX: number,
    clientY: number
  ) => {
    const element =
      document.elementFromPoint(
        clientX,
        clientY
      );
    const tripElement =
      element?.closest(
        "[data-trip-index][data-trip-reorderable]"
      ) as HTMLElement | null;
    const tripIndex = Number(
      tripElement?.dataset.tripIndex
    );

    return Number.isInteger(tripIndex)
      ? tripIndex
      : null;
  };

  const clearTripPointerDrag = () => {
    pointerDragTripIndex.current = null;
    setDraggedTripIndex(null);
    setDragOverTripIndex(null);
  };

  const handleTripPointerDown = (
    tripIndex: number,
    event: PointerEvent<HTMLButtonElement>
  ) => {
    event.preventDefault();
    event.stopPropagation();
    didDragTrip.current = false;
    pointerDragTripIndex.current =
      tripIndex;
    setDraggedTripIndex(tripIndex);
    setDragOverTripIndex(tripIndex);
    event.currentTarget.setPointerCapture(
      event.pointerId
    );
  };

  const handleTripPointerMove = (
    event: PointerEvent<HTMLButtonElement>
  ) => {
    if (
      pointerDragTripIndex.current === null
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    didDragTrip.current = true;

    const nextTripIndex =
      getTripIndexFromPoint(
        event.clientX,
        event.clientY
      );

    if (nextTripIndex !== null) {
      setDragOverTripIndex(
        nextTripIndex
      );
    }
  };

  const handleTripPointerUp = (
    event: PointerEvent<HTMLButtonElement>
  ) => {
    const fromIndex =
      pointerDragTripIndex.current;

    if (fromIndex === null) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const toIndex =
      getTripIndexFromPoint(
        event.clientX,
        event.clientY
      ) ?? dragOverTripIndex;

    if (toIndex !== null) {
      didDragTrip.current = true;
      moveTrip(fromIndex, toIndex);
    }

    if (
      event.currentTarget.hasPointerCapture(
        event.pointerId
      )
    ) {
      event.currentTarget.releasePointerCapture(
        event.pointerId
      );
    }

    clearTripPointerDrag();
  };

  
  

  const [showActivityForm, setShowActivityForm] =
  useState(false);

  const [editingActivityIndex,
  setEditingActivityIndex] =
  useState<number | null>(null);

  const [activityName, setActivityName] =
  useState("");

  const [activityDate, setActivityDate] =
  useState("");

  const [activityTime, setActivityTime] =
  useState("");

  const [activityLocation, setActivityLocation] =
  useState("");

  const [activityPaid, setActivityPaid] =
  useState(false);

  const [activityNotes, setActivityNotes] =
  useState("");

  const [showActivityImportModal,
  setShowActivityImportModal] =
  useState(false);

  const [activityImportText,
  setActivityImportText] =
  useState("");

  const [showFlightForm,
  setShowFlightForm] =
  useState(false);

  const [editingFlightIndex,
  setEditingFlightIndex] =
  useState<number | null>(null);

  const [flightNumber,
  setFlightNumber] =
  useState("");

  const [flightFrom,
  setFlightFrom] =
  useState("");

  const [flightTo,
  setFlightTo] =
  useState("");

  const [flightDate,
  setFlightDate] =
  useState("");

  const [flightArrivalDate,
  setFlightArrivalDate] =
  useState("");

  const [flightDeparture,
  setFlightDeparture] =
  useState("");

  const [flightArrival,
  setFlightArrival] =
  useState("");

  const [flightDuration,
  setFlightDuration] =
  useState("");

  const [flightAircraft,
  setFlightAircraft] =
  useState("");

  const [flightCabin,
  setFlightCabin] =
  useState("");

  const [flightNotes,
  setFlightNotes] =
  useState("");

  const [showFlightImportModal,
  setShowFlightImportModal] =
  useState(false);

  const [flightImportText,
  setFlightImportText] =
  useState("");

  const [showHotelForm,
  setShowHotelForm] =
  useState(false);

  const [editingHotelIndex,
  setEditingHotelIndex] =
  useState<number | null>(null);

  const [hotelName,
  setHotelName] =
  useState("");

  const [hotelAddress,
  setHotelAddress] =
  useState("");

  const [hotelPhone,
  setHotelPhone] =
  useState("");

  const [hotelCheckIn,
  setHotelCheckIn] =
  useState("");

  const [hotelCheckInTime,
  setHotelCheckInTime] =
  useState("");

  const [hotelCheckOut,
  setHotelCheckOut] =
  useState("");

  const [hotelCheckOutTime,
  setHotelCheckOutTime] =
  useState("");

  const [hotelNotes,
  setHotelNotes] =
  useState("");

  const [showHotelImportModal,
  setShowHotelImportModal] =
  useState(false);

  const [hotelImportText,
  setHotelImportText] =
  useState("");

  const [showCarForm,
  setShowCarForm] =
  useState(false);

  const [editingCarIndex,
  setEditingCarIndex] =
  useState<number | null>(null);

  const [carCompany,
  setCarCompany] =
  useState("");

  const [carVehicleType,
  setCarVehicleType] =
  useState("");

  const [carVehicle,
  setCarVehicle] =
  useState("");

  const [carPickupLocation,
  setCarPickupLocation] =
  useState("");

  const [carPickupDate,
  setCarPickupDate] =
  useState("");

  const [carPickupTime,
  setCarPickupTime] =
  useState("");

  const [carReturnLocation,
  setCarReturnLocation] =
  useState("");

  const [carReturnDate,
  setCarReturnDate] =
  useState("");

  const [carReturnTime,
  setCarReturnTime] =
  useState("");

  const [carNotes,
  setCarNotes] =
  useState("");

  const [showCarImportModal,
  setShowCarImportModal] =
  useState(false);

  const [carImportText,
  setCarImportText] =
  useState("");

  const renameTrip = (
  tripIndex: number
) => {
  setRenameTripIndex(tripIndex);
  setRenameTripName(
    trips[tripIndex].name
  );
};
const deleteTrip = (
  tripIndex: number
) => {
  setDeleteTarget({
    kind: "trip",
    tripIndex,
  });
};
useEffect(() => {
  if (!supabase) {
    return;
  }

  supabase.auth
    .getSession()
    .then(({ data }) => {
      applyAuthSession(data.session);
    });

  const { data } =
    supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        applyAuthSession(nextSession);
      }
    );

  return () => {
    data.subscription.unsubscribe();
  };
}, [applyAuthSession]);

const signOut = () => {
  applyAuthSession(null);
  void supabase?.auth.signOut();
};

const saveActivity = () => {
  if (
    selectedTripIndex === null
  )
    return;

  if (!activityName.trim())
    return;

  const activityData = {
  name: activityName,
  date: activityDate,
  time: activityTime,
  location: activityLocation,
  paid: activityPaid,
  notes: activityNotes,
  source: "Manual",
};

  updateTripAtIndex(
    selectedTripIndex,
    (selectedTrip) => {
      const currentActivities =
        selectedTrip.activities || [];
      const nextActivities =
        editingActivityIndex !== null
          ? currentActivities.map(
              (activity, index) =>
                index ===
                editingActivityIndex
                  ? touchItem(
                      "activities",
                      activityData,
                      activity
                    )
                  : activity
            )
          : [
              ...currentActivities,
              touchItem(
                "activities",
                activityData
              ),
            ];

      return {
        ...selectedTrip,
        activities: nextActivities,
      };
    }
  );

  setActivityName("");
  setActivityDate("");
  setActivityTime("");
  setActivityLocation("");
  setActivityPaid(false);
  setActivityNotes("");
  setEditingActivityIndex(null);
  setShowActivityForm(false);
  
};
const importActivityDetails = () => {
  if (
    selectedTripIndex === null
  )
    return;

  const parsedActivities =
    parseActivities(
      activityImportText
    );

  if (
    parsedActivities.length === 0
  )
    return;

  updateTripAtIndex(
    selectedTripIndex,
    (selectedTrip) => ({
      ...selectedTrip,
      activities: [
        ...(selectedTrip.activities || []),
        ...parsedActivities.map(
          (activity) =>
            touchItem(
              "activities",
              activity
            )
        ),
      ],
    })
  );
  setActivityImportText("");
  setShowActivityImportModal(
    false
  );
};
const saveFlight = () => {
  if (
    selectedTripIndex === null
  )
    return;

  if (!flightNumber.trim())
    return;

  const flightData = {
  flightNumber,
  from: flightFrom,
  to: flightTo,
  date: flightDate,
  arrivalDate: flightArrivalDate,
  departureTime:
    flightDeparture,
  arrivalTime:
    flightArrival,
  duration:
    flightDuration,
  aircraft:
    flightAircraft,
  cabin:
    flightCabin,
  notes:
    flightNotes,
};

  updateTripAtIndex(
    selectedTripIndex,
    (selectedTrip) => {
      const currentFlights =
        selectedTrip.flights || [];
      const nextFlights =
        editingFlightIndex !== null
          ? currentFlights.map(
              (flight, index) =>
                index ===
                editingFlightIndex
                  ? touchItem(
                      "flights",
                      flightData,
                      flight
                    )
                  : flight
            )
          : [
              ...currentFlights,
              touchItem(
                "flights",
                flightData
              ),
            ];

      return {
        ...selectedTrip,
        flights: nextFlights,
      };
    }
  );

  setFlightNumber("");
  setFlightFrom("");
  setFlightTo("");
  setFlightDate("");
  setFlightArrivalDate("");
  setFlightDeparture("");
  setFlightArrival("");
  setFlightDuration("");
  setFlightAircraft("");
  setFlightCabin("");
  setFlightNotes("");

  setEditingFlightIndex(
    null
  );
  setShowFlightForm(false);
};
const importFlightDetails = () => {
  if (
    selectedTripIndex === null
  )
    return;

  const parsedFlights =
    parseFlights(
      flightImportText
    );

  if (
    parsedFlights.length === 0
  )
    return;

  updateTripAtIndex(
    selectedTripIndex,
    (selectedTrip) => ({
      ...selectedTrip,
      flights: [
        ...(selectedTrip.flights || []),
        ...parsedFlights.map(
          (flight) =>
            touchItem(
              "flights",
              flight
            )
        ),
      ],
    })
  );

  setFlightImportText("");

  setShowFlightImportModal(
    false
  );
};
const clearHotelForm = () => {
  setHotelName("");
  setHotelAddress("");
  setHotelPhone("");
  setHotelCheckIn("");
  setHotelCheckInTime("");
  setHotelCheckOut("");
  setHotelCheckOutTime("");
  setHotelNotes("");
  setEditingHotelIndex(null);
};

const saveHotel = () => {
  if (
    selectedTripIndex === null
  )
    return;

  if (!hotelName.trim())
    return;

  const hotelData = {
    name: hotelName,
    address: hotelAddress,
    phone: hotelPhone,
    checkInDate: hotelCheckIn,
    checkInTime: hotelCheckInTime,
    checkOutDate: hotelCheckOut,
    checkOutTime: hotelCheckOutTime,
    notes: hotelNotes,
  };

  updateTripAtIndex(
    selectedTripIndex,
    (selectedTrip) => {
      const currentHotels =
        selectedTrip.hotels || [];
      const nextHotels =
        editingHotelIndex !== null
          ? currentHotels.map(
              (hotel, index) =>
                index ===
                editingHotelIndex
                  ? touchItem(
                      "hotels",
                      hotelData,
                      hotel
                    )
                  : hotel
            )
          : [
              ...currentHotels,
              touchItem(
                "hotels",
                hotelData
              ),
            ];

      return {
        ...selectedTrip,
        hotels: nextHotels,
      };
    }
  );
  clearHotelForm();
  setShowHotelForm(false);
};

const importHotelDetails = () => {
  if (
    selectedTripIndex === null
  )
    return;

  const parsedHotels =
    parseHotels(hotelImportText);

  if (
    parsedHotels.length === 0
  )
    return;

  updateTripAtIndex(
    selectedTripIndex,
    (selectedTrip) => ({
      ...selectedTrip,
      hotels: [
        ...(selectedTrip.hotels || []),
        ...parsedHotels.map(
          (hotel) =>
            touchItem(
              "hotels",
              hotel
            )
        ),
      ],
    })
  );
  setHotelImportText("");
  setShowHotelImportModal(
    false
  );
};

const clearCarForm = () => {
  setCarCompany("");
  setCarVehicleType("");
  setCarVehicle("");
  setCarPickupLocation("");
  setCarPickupDate("");
  setCarPickupTime("");
  setCarReturnLocation("");
  setCarReturnDate("");
  setCarReturnTime("");
  setCarNotes("");
  setEditingCarIndex(null);
};

const saveCar = () => {
  if (
    selectedTripIndex === null
  )
    return;

  if (
    !carCompany.trim() &&
    !carVehicle.trim() &&
    !carPickupLocation.trim()
  )
    return;

  const carData = {
    company: carCompany,
    vehicleType: carVehicleType,
    vehicle: carVehicle,
    pickupLocation:
      carPickupLocation,
    pickupDate: carPickupDate,
    pickupTime: carPickupTime,
    returnLocation:
      carReturnLocation,
    returnDate: carReturnDate,
    returnTime: carReturnTime,
    notes: carNotes,
  };

  updateTripAtIndex(
    selectedTripIndex,
    (selectedTrip) => {
      const currentCars =
        selectedTrip.cars || [];
      const nextCars =
        editingCarIndex !== null
          ? currentCars.map(
              (car, index) =>
                index ===
                editingCarIndex
                  ? touchItem(
                      "cars",
                      carData,
                      car
                    )
                  : car
            )
          : [
              ...currentCars,
              touchItem(
                "cars",
                carData
              ),
            ];

      return {
        ...selectedTrip,
        cars: nextCars,
      };
    }
  );
  clearCarForm();
  setShowCarForm(false);
};

const importCarDetails = () => {
  if (
    selectedTripIndex === null
  )
    return;

  const parsedCars =
    parseCars(carImportText);

  if (parsedCars.length === 0)
    return;

  updateTripAtIndex(
    selectedTripIndex,
    (selectedTrip) => ({
      ...selectedTrip,
      cars: [
        ...(selectedTrip.cars || []),
        ...parsedCars.map((car) =>
          touchItem("cars", car)
        ),
      ],
    })
  );
  setCarImportText("");
  setShowCarImportModal(false);
};

const editCar = (
  carIndex: number
) => {
  if (
    selectedTripIndex === null
  )
    return;

  const car =
    trips[selectedTripIndex]
      .cars[carIndex];

  setCarCompany(
    car.company || ""
  );
  setCarVehicleType(
    car.vehicleType || ""
  );
  setCarVehicle(
    car.vehicle || ""
  );
  setCarPickupLocation(
    car.pickupLocation || ""
  );
  setCarPickupDate(
    car.pickupDate || ""
  );
  setCarPickupTime(
    car.pickupTime || ""
  );
  setCarReturnLocation(
    car.returnLocation || ""
  );
  setCarReturnDate(
    car.returnDate || ""
  );
  setCarReturnTime(
    car.returnTime || ""
  );
  setCarNotes(
    car.notes || ""
  );
  setEditingCarIndex(carIndex);
  setShowCarForm(true);
};

const deleteCar = (
  carIndex: number
) => {
  if (
    selectedTripIndex === null
  )
    return;

  setDeleteTarget({
    kind: "car",
    tripIndex: selectedTripIndex,
    itemIndex: carIndex,
  });
};

const editHotel = (
  hotelIndex: number
) => {
  if (
    selectedTripIndex === null
  )
    return;

  const hotel =
    trips[selectedTripIndex]
      .hotels[hotelIndex];

  setHotelName(
    hotel.name || ""
  );
  setHotelAddress(
    hotel.address || ""
  );
  setHotelPhone(
    hotel.phone || ""
  );
  setHotelCheckIn(
    hotel.checkInDate || ""
  );
  setHotelCheckInTime(
    hotel.checkInTime || ""
  );
  setHotelCheckOut(
    hotel.checkOutDate || ""
  );
  setHotelCheckOutTime(
    hotel.checkOutTime || ""
  );
  setHotelNotes(
    hotel.notes || ""
  );
  setEditingHotelIndex(
    hotelIndex
  );
  setShowHotelForm(true);
};

const deleteHotel = (
  hotelIndex: number
) => {
  if (
    selectedTripIndex === null
  )
    return;

  setDeleteTarget({
    kind: "hotel",
    tripIndex: selectedTripIndex,
    itemIndex: hotelIndex,
  });
};

const deleteActivity = (
  activityIndex: number
) => {
  if (
    selectedTripIndex === null
  )
    return;

  setDeleteTarget({
    kind: "activity",
    tripIndex: selectedTripIndex,
    itemIndex: activityIndex,
  });
};
const editFlight = (
  flightIndex: number
) => {
  if (
    selectedTripIndex === null
  )
    return;

  const flight =
    trips[selectedTripIndex]
      .flights[flightIndex];

  setFlightNumber(
    flight.flightNumber || ""
  );

  setFlightFrom(
    flight.from || ""
  );

  setFlightTo(
    flight.to || ""
  );

  setFlightDate(
    flight.date || ""
  );

  setFlightArrivalDate(
    flight.arrivalDate || ""
  );

  setFlightDeparture(
    flight.departureTime || ""
  );

  setFlightArrival(
    flight.arrivalTime || ""
  );

  setFlightDuration(
    flight.duration || ""
  );

  setFlightAircraft(
    flight.aircraft || ""
  );

  setFlightCabin(
    flight.cabin || ""
  );

  setFlightNotes(
    flight.notes || ""
  );

  setEditingFlightIndex(
    flightIndex
  );



setShowFlightForm(true);};
const deleteFlight = (
  flightIndex: number
) => {
  if (
    selectedTripIndex === null
  )
    return;

  setDeleteTarget({
    kind: "flight",
    tripIndex: selectedTripIndex,
    itemIndex: flightIndex,
  });
};
const editActivity = (
  activityIndex: number
) => {
  if (
    selectedTripIndex === null
  )
    return;

  const activity =
    trips[selectedTripIndex]
      .activities[activityIndex];

  setActivityName(
    activity.name || ""
  );

  setActivityDate(
    activity.date || ""
  );

  setActivityTime(
    activity.time || ""
  );

  setActivityLocation(
    activity.location || ""
  );

  setActivityPaid(
    activity.paid || false
  );

  setActivityNotes(
    activity.notes || ""
  );

  setEditingActivityIndex(
    activityIndex
  );

  

setShowActivityForm(true);
};

const confirmDelete = () => {
  if (!deleteTarget) return;

  if (deleteTarget.kind === "trip") {
    deleteTripAtIndex(
      deleteTarget.tripIndex
    );

    setSelectedTripIndex(null);
    setDeleteTarget(null);
    return;
  }

  setTrips((currentTrips) =>
    currentTrips.map((trip, tripIndex) => {
      if (
        tripIndex !==
        deleteTarget.tripIndex
      ) {
        return trip;
      }

      if (
        deleteTarget.kind === "flight"
      ) {
        return {
          ...trip,
          flights: trip.flights.map(
            (flight, itemIndex) =>
              itemIndex !==
              deleteTarget.itemIndex
                ? flight
                : markItemDeleted(
                    "flights",
                    flight
                  )
          ),
        };
      }

      if (
        deleteTarget.kind === "hotel"
      ) {
        return {
          ...trip,
          hotels: trip.hotels.map(
            (hotel, itemIndex) =>
              itemIndex !==
              deleteTarget.itemIndex
                ? hotel
                : markItemDeleted(
                    "hotels",
                    hotel
                  )
          ),
        };
      }

      if (
        deleteTarget.kind === "car"
      ) {
        return {
          ...trip,
          cars: trip.cars.map(
            (car, itemIndex) =>
              itemIndex !==
              deleteTarget.itemIndex
                ? car
                : markItemDeleted(
                    "cars",
                    car
                  )
          ),
        };
      }

      if (
        deleteTarget.kind === "activity"
      ) {
        return {
          ...trip,
          activities:
            trip.activities.map(
              (activity, itemIndex) =>
                itemIndex !==
                deleteTarget.itemIndex
                  ? activity
                  : markItemDeleted(
                      "activities",
                      activity
                    )
            ),
        };
      }

      return trip;
    })
  );
  setDeleteTarget(null);
};

const getDeleteMessage = () => {
  if (!deleteTarget)
    return "";

  if (deleteTarget.kind === "trip") {
    return `Delete "${
      trips[deleteTarget.tripIndex]
        ?.name || "this trip"
    }"?`;
  }

  if (deleteTarget.kind === "flight") {
    return `Delete flight "${
      trips[deleteTarget.tripIndex]
        ?.flights[
          deleteTarget.itemIndex
        ]?.flightNumber ||
      "this flight"
    }"?`;
  }

  if (deleteTarget.kind === "hotel") {
    return `Delete hotel "${
      trips[deleteTarget.tripIndex]
        ?.hotels[
          deleteTarget.itemIndex
        ]?.name || "this hotel"
    }"?`;
  }

  if (deleteTarget.kind === "car") {
    return `Delete car rental "${
      trips[deleteTarget.tripIndex]
        ?.cars[
          deleteTarget.itemIndex
        ]?.vehicle ||
      trips[deleteTarget.tripIndex]
        ?.cars[
          deleteTarget.itemIndex
        ]?.company ||
      "this car rental"
    }"?`;
  }

  return `Delete activity "${
    trips[deleteTarget.tripIndex]
      ?.activities[
        deleteTarget.itemIndex
      ]?.name || "this activity"
  }"?`;
};

const renderToggleButton = (
  label: string,
  isOpen: boolean,
  onToggle: () => void,
  className: string
) => (
  <button
    aria-expanded={isOpen}
    className={className}
    onClick={(event) => {
      event.stopPropagation();
      onToggle();
    }}
    type="button"
  >
    <span aria-hidden="true">
      {isOpen ? "▼" : "▶"}
    </span>
    <span>{label}</span>
  </button>
);

  if (!isSupabaseConfigured) {
    return <SupabaseSetupMissing />;
  }

  if (!isAuthReady) {
    return (
      <div
        style={{
          alignItems: "center",
          background: "#f4f7fb",
          display: "flex",
          justifyContent: "center",
          minHeight: "100vh",
        }}
      >
        Loading sign-in...
      </div>
    );
  }

  if (!session) {
    return <AuthScreen />;
  }

  if (!hasConfiguredPassword) {
    return (
      <MfaGate
        key={mfaSessionKey}
        onVerified={handleMfaVerified}
      >
        <PasswordSetupGate
          onBackToSignIn={signOut}
          onPasswordSet={handlePasswordSet}
        />
      </MfaGate>
    );
  }

  return (
    <MfaGate
      key={mfaSessionKey}
      onVerified={handleMfaVerified}
    >
    <div
      className="app-shell"
      style={{
        padding: "20px",
        background: "#f4f7fb",
        minHeight: "100vh",
         lineHeight: "1.2",
      }}
    >
      <div
        className="app-header"
        style={{
          alignItems: "center",
          display: "flex",
          gap: "12px",
          justifyContent:
            "space-between",
          marginBottom: "16px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1
            style={{
              marginBottom: "6px",
            }}
          >
            🌎 Family Travel Hub
          </h1>
          <div
            style={{
              color:
                cloudStatus === "error"
                  ? "#b91c1c"
                  : cloudStatus === "cached"
                    ? "#b45309"
                  : "#475569",
              fontSize: "14px",
            }}
          >
            {cloudStatus === "loading" ||
            isTripsLoading
              ? "Loading shared trips..."
              : cloudStatus === "saving"
                ? "Saving shared trips..."
                : cloudStatus === "synced"
                  ? "Shared trips synced"
                  : cloudStatus === "cached"
                    ? "Showing saved trips; sync will retry"
                  : cloudStatus === "error"
                    ? cloudErrorMessage ||
                      "Sync error"
                    : "Offline"}
          </div>
        </div>

        <div
          className="account-actions"
          style={{
            alignItems: "center",
            display: "flex",
            gap: "10px",
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              color: "#475569",
              fontSize: "14px",
            }}
          >
            {session.user.email}
          </span>

          <button
            aria-busy={isSyncingNow}
            disabled={
              isSyncingNow ||
              isTripsLoading
            }
            onClick={() => {
              void syncTripsNow();
            }}
            style={{ minWidth: "100px" }}
            type="button"
          >
            {isSyncingNow ? "Syncing..." : "Sync Now"}
          </button>

          <button
            onClick={signOut}
          >
            Sign Out
          </button>
        </div>
      </div>
      <div className="trip-list-toolbar">
      <button
        className="primary-action"
        onClick={() =>
          setShowTripModal(true)
        }
        style={{
          padding: "10px 16px",
          borderRadius: "8px",
          border: "none",
          background: "#2563eb",
          color: "white",
          cursor: "pointer",
       }}
      >
  ➕ New Trip
</button>

      <label className="trip-sort-control">
        Sort trips
        <select
          disabled={currentTrips.length < 2 || isTripsLoading}
          onChange={(event) => {
            const direction = event.target.value;
            if (direction === "ascending" || direction === "descending") {
              sortTrips(direction);
            }
          }}
          value=""
        >
          <option disabled value="">Choose date order</option>
          <option value="ascending">Date: earliest first</option>
          <option value="descending">Date: latest first</option>
        </select>
      </label>
      </div>

{[
  { past: false, entries: currentTrips },
  { past: true, entries: pastTrips.slice(0, pastTripsLimit) },
].map(({ past, entries }) => (
  <section
    aria-labelledby={past ? "past-trips-heading" : "current-trips-heading"}
    className="trip-group"
    key={past ? "past" : "current"}
  >
    <h2 id={past ? "past-trips-heading" : "current-trips-heading"}>
      {past ? "Past trips" : "Current & upcoming trips"}
    </h2>
    {!entries.length && (
      <p className="trip-group-empty">
        {past ? "No past trips yet." : "No current or upcoming trips."}
      </p>
    )}
    <div id={past ? "past-trip-list" : "current-trip-list"}>
{entries.map(({ trip, index }, position) => (
  <div
    className={[
      "trip-list-item",
      draggedTripIndex === index
        ? "is-dragging"
        : "",
      dragOverTripIndex === index &&
      draggedTripIndex !== index
        ? "is-drag-over"
        : "",
    ]
      .filter(Boolean)
      .join(" ")}
    data-trip-index={index}
    data-trip-reorderable={past ? undefined : "true"}
    key={trip.id || index}
    onClick={() => {
      if (didDragTrip.current) {
        didDragTrip.current = false;
        return;
      }

      if (
        selectedTripIndex === index
      ) {
        setSelectedTripIndex(null);
      } else {
        setSelectedTripIndex(index);
      }
    }}
    style={{
      cursor: "pointer",
    }}
  >
    <div className={past ? "trip-card-row past-trip-card-row" : "trip-card-row"}>
      {!past && (
      <div
        className="trip-order-controls"
        onClick={(event) =>
          event.stopPropagation()
        }
      >
        <button
          aria-label={`Drag ${trip.name} to reorder`}
          className="trip-drag-handle"
          onPointerCancel={
            clearTripPointerDrag
          }
          onPointerDown={(event) =>
            handleTripPointerDown(
              index,
              event
            )
          }
          onPointerMove={
            handleTripPointerMove
          }
          onPointerUp={
            handleTripPointerUp
          }
          title="Drag to reorder"
          type="button"
        >
          ↕
        </button>

        <button
          aria-label={`Move ${trip.name} up`}
          className="trip-order-button"
          disabled={position === 0}
          onClick={() =>
            moveTrip(index, entries[position - 1].index)
          }
          title="Move up"
          type="button"
        >
          ↑
        </button>

        <button
          aria-label={`Move ${trip.name} down`}
          className="trip-order-button"
          disabled={
            position === entries.length - 1
          }
          onClick={() =>
            moveTrip(index, entries[position + 1].index)
          }
          title="Move down"
          type="button"
        >
          ↓
        </button>
      </div>
      )}

      <TripCard
        title={
          selectedTripIndex === index
            ? `▼ ${trip.name}`
            : `▶ ${trip.name}`
        }
        flights={visibleItemCount(
          trip.flights
        )}
        hotels={
          visibleItemCount(trip.hotels)
        }
        cars={visibleItemCount(trip.cars)}
        activities={
          visibleItemCount(
            trip.activities
          )
        }
      />
    </div>

    {selectedTripIndex === index && (
      <div
        className="trip-detail-panel"
        onClick={(event) =>
          event.stopPropagation()
        }
        style={{
          background: "white",
          padding: "16px",
          borderRadius: "16px",
          marginTop: "10px",
          marginBottom: "20px",
          marginLeft: "20px",
          boxShadow:
            "0 2px 8px rgba(0,0,0,0.1)",
        }}
      >
        

        <div
  className="trip-action-bar"
  style={{
    display: "flex",
    gap: "16px",
    marginBottom: "16px",
    flexWrap: "wrap",
  }}
>
          <button
  onClick={(e) => {
  e.stopPropagation();

  renameTrip(index);
}}
>
  ✏ Rename Trip
</button>

<button
  onClick={(e) => {
  e.stopPropagation();

    deleteTrip(index);
  }}
>
  🗑 Delete Trip
</button>
<button
  onClick={(e) => {
  e.stopPropagation();

  setEditingFlightIndex(null);

  setFlightNumber("");
  setFlightFrom("");
  setFlightTo("");
  setFlightDate("");
  setFlightArrivalDate("");
  setFlightDeparture("");
  setFlightArrival("");
  setFlightDuration("");
  setFlightAircraft("");
  setFlightCabin("");
  setFlightNotes("");

  setShowFlightForm(true);
}}
>
  ✈ Add Flight
</button>
<button
  onClick={(e) => {
    e.stopPropagation();

    setFlightImportText("");

    setShowFlightImportModal(
      true
    );
  }}
  style={{
    marginLeft: "10px",
  }}
>
  📋 Import Flight Details
</button>
<button
  onClick={(e) => {
    e.stopPropagation();

    clearHotelForm();

    setShowHotelForm(true);
  }}
  style={{
    marginLeft: "10px",
  }}
>
  🏨 Add Hotel
</button>
<button
  onClick={(e) => {
    e.stopPropagation();

    setHotelImportText("");

    setShowHotelImportModal(
      true
    );
  }}
  style={{
    marginLeft: "10px",
  }}
>
  📋 Import Hotel Details
</button>
<button
  onClick={(e) => {
    e.stopPropagation();

    clearCarForm();

    setShowCarForm(true);
  }}
  style={{
    marginLeft: "10px",
  }}
>
  🚗 Add Car
</button>
<button
  onClick={(e) => {
    e.stopPropagation();

    setCarImportText("");

    setShowCarImportModal(
      true
    );
  }}
  style={{
    marginLeft: "10px",
  }}
>
  📋 Import Car Details
</button>
<button
  onClick={(e) => {
    e.stopPropagation();

    setEditingActivityIndex(
      null
    );

    setActivityName("");
    setActivityDate("");
    setActivityTime("");
    setActivityLocation("");
    setActivityPaid(false);
    setActivityNotes("");

    setShowActivityForm(true);
  }}
  style={{
    marginLeft: "10px",
  }}
>
  🎟 Add Activity
</button>
<button
  onClick={(e) => {
    e.stopPropagation();

    setActivityImportText("");

    setShowActivityImportModal(
      true
    );
  }}
  style={{
    marginLeft: "10px",
  }}
>
  📋 Import Activity Details
</button>




</div>
        {showActivityForm && (
  <Modal
    title={
  editingActivityIndex !== null
    ? "Edit Activity"
    : "Add Activity"
}
    onClose={() =>
      setShowActivityForm(false)
    }
  >
    
    

    <div
  className="stack-form activity-form"
  style={{
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    maxWidth: "500px",
  }}
>
  <input
    placeholder="Activity Name"
    value={activityName}
    onChange={(e) =>
      setActivityName(
        e.target.value
      )
    }
  />

  <div
    className="field-row"
    style={{
      display: "flex",
      gap: "12px",
    }}
  >
    <input
      placeholder="Date"
      value={activityDate}
      onChange={(e) =>
        setActivityDate(
          e.target.value
        )
      }
      style={{
        width: "150px",
      }}
    />

    <input
      placeholder="Time"
      value={activityTime}
      onChange={(e) =>
        setActivityTime(
          e.target.value
        )
      }
      style={{
        width: "150px",
      }}
    />
  </div>

  <input
    placeholder="Location"
    value={activityLocation}
    onChange={(e) =>
      setActivityLocation(
        e.target.value
      )
    }
  />

  <textarea
    rows={3}
    placeholder="Notes"
    value={activityNotes}
    onChange={(e) =>
      setActivityNotes(
        e.target.value
      )
    }
  />
</div>

<div
  className="checkbox-row"
  style={{
    marginTop: "10px",
  }}
>
  <label>
    <input
      type="checkbox"
      checked={activityPaid}
      onChange={(e) =>
        setActivityPaid(
          e.target.checked
        )
      }
    />
    {" "}
    Paid Activity
  </label>
</div>
<div
  className="form-actions"
  style={{
    display: "flex",
    gap: "10px",
    marginTop: "10px",
  }}
>
  <button
    onClick={(e) => {
      e.stopPropagation();
      saveActivity();
    }}
  >
    Save Activity
  </button>

  <button
        onClick={(e) => {
      e.stopPropagation();
      setShowActivityForm(false);
    }}
  >
    Cancel
  </button>
</div>

        

    
  </Modal>
)}
{showFlightForm && (
  <Modal
    title={
      editingFlightIndex !== null
        ? "Edit Flight"
        : "Add Flight"
    }
    onClose={() =>
      setShowFlightForm(false)
    }
  >
    

   <div
  style={{
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    maxWidth: "600px",
  }}
>
  <input
    placeholder="Flight Number"
    value={flightNumber}
    onChange={(e) =>
      setFlightNumber(
        e.target.value
      )
    }
  />

  <div
    style={{
      display: "flex",
      gap: "12px",
    }}
  >
    <input
      placeholder="From"
      value={flightFrom}
      onChange={(e) =>
        setFlightFrom(
          e.target.value
        )
      }
      style={{
        width: "120px",
      }}
    />

    <input
      placeholder="To"
      value={flightTo}
      onChange={(e) =>
        setFlightTo(
          e.target.value
        )
      }
      style={{
        width: "120px",
      }}
    />
  </div>

  <div className="flight-date-time-row">
    <label>
      Departure date
      <input
        placeholder="Departure date"
        value={flightDate}
        onChange={(e) =>
          setFlightDate(e.target.value)
        }
      />
    </label>

    <label>
      Departure time
      <input
        placeholder="Departure time"
        value={flightDeparture}
        onChange={(e) =>
          setFlightDeparture(e.target.value)
        }
      />
    </label>
  </div>

  <div className="flight-date-time-row">
    <label>
      Arrival date
      <input
        placeholder="Arrival date"
        value={flightArrivalDate}
        onChange={(e) =>
          setFlightArrivalDate(e.target.value)
        }
      />
    </label>

    <label>
      Arrival time
      <input
        placeholder="Arrival time"
        value={flightArrival}
        onChange={(e) =>
          setFlightArrival(e.target.value)
        }
      />
    </label>
  </div>

  <input
    placeholder="Duration"
    value={flightDuration}
    onChange={(e) =>
      setFlightDuration(
        e.target.value
      )
    }
    style={{
      width: "160px",
    }}
  />

  <input
    placeholder="Aircraft"
    value={flightAircraft}
    onChange={(e) =>
      setFlightAircraft(
        e.target.value
      )
    }
  />

  <input
    placeholder="Cabin"
    value={flightCabin}
    onChange={(e) =>
      setFlightCabin(
        e.target.value
      )
    }
  />

  <textarea
    placeholder="Notes"
    value={flightNotes}
    onChange={(e) =>
      setFlightNotes(
        e.target.value
      )
    }
    rows={4}
    style={{
      resize: "vertical",
    }}
  />
</div>
<br />
<br />
    <button
  onClick={(e) => {
    e.stopPropagation();
    saveFlight();
  }}
>
  Save Flight
</button>

    <button
      onClick={(e) => {
        e.stopPropagation();
        setEditingFlightIndex(
          null
        );
        setShowFlightForm(false);
      }}
      style={{
        marginLeft: "10px",
      }}
    >
      Cancel
    </button>
    
  </Modal>
)}
{showHotelForm && (
  <Modal
    title={
      editingHotelIndex !== null
        ? "Edit Hotel"
        : "Add Hotel"
    }
    onClose={() =>
      setShowHotelForm(false)
    }
  >
    <div
      className="stack-form narrow-form"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        maxWidth: "600px",
      }}
    >
      <input
        placeholder="Hotel Name"
        value={hotelName}
        onChange={(e) =>
          setHotelName(
            e.target.value
          )
        }
      />

      <input
        placeholder="Address"
        value={hotelAddress}
        onChange={(e) =>
          setHotelAddress(
            e.target.value
          )
        }
      />

      <input
        placeholder="Phone"
        value={hotelPhone}
        onChange={(e) =>
          setHotelPhone(
            e.target.value
          )
        }
      />

	      <div
	        style={{
	          display: "flex",
	          flexDirection: "column",
	          gap: "12px",
	        }}
	      >
	        <div
	          style={{
	            display: "grid",
	            gap: "12px",
	            gridTemplateColumns:
	              "minmax(0, 1fr) 150px",
	          }}
	        >
	          <input
	            placeholder="Check-in"
	            value={hotelCheckIn}
	            onChange={(e) =>
	              setHotelCheckIn(
	                e.target.value
	              )
	            }
	            style={{
	              minWidth: 0,
	            }}
	          />

	          <input
	            placeholder="Check-in Time"
	            value={hotelCheckInTime}
	            onChange={(e) =>
	              setHotelCheckInTime(
	                e.target.value
	              )
	            }
	            style={{
	              minWidth: 0,
	            }}
	          />
	        </div>

	        <div
	          style={{
	            display: "grid",
	            gap: "12px",
	            gridTemplateColumns:
	              "minmax(0, 1fr) 150px",
	          }}
	        >
	          <input
	            placeholder="Check-out"
	            value={hotelCheckOut}
	            onChange={(e) =>
	              setHotelCheckOut(
	                e.target.value
	              )
	            }
	            style={{
	              minWidth: 0,
	            }}
	          />

	          <input
	            placeholder="Check-out Time"
	            value={hotelCheckOutTime}
	            onChange={(e) =>
	              setHotelCheckOutTime(
	                e.target.value
	              )
	            }
	            style={{
	              minWidth: 0,
	            }}
	          />
	        </div>
	      </div>

      <textarea
        rows={3}
        placeholder="Hotel Notes"
        value={hotelNotes}
        onChange={(e) =>
          setHotelNotes(
            e.target.value
          )
        }
      />
    </div>

    <br />

    <button
      onClick={(e) => {
        e.stopPropagation();
        saveHotel();
      }}
    >
      Save Hotel
    </button>

    <button
      onClick={(e) => {
        e.stopPropagation();
        setEditingHotelIndex(null);
        setShowHotelForm(false);
      }}
      style={{
        marginLeft: "10px",
      }}
    >
      Cancel
    </button>
  </Modal>
)}
{showCarForm && (
  <Modal
    title={
      editingCarIndex !== null
        ? "Edit Car Rental"
        : "Add Car Rental"
    }
    onClose={() =>
      setShowCarForm(false)
    }
  >
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        maxWidth: "650px",
      }}
    >
      <input
        placeholder="Rental Company"
        value={carCompany}
        onChange={(e) =>
          setCarCompany(
            e.target.value
          )
        }
      />

      <div
        className="form-actions"
        style={{
          display: "grid",
          gap: "12px",
          gridTemplateColumns:
            "minmax(0, 1fr) minmax(0, 1fr)",
        }}
      >
        <input
          placeholder="Vehicle Type"
          value={carVehicleType}
          onChange={(e) =>
            setCarVehicleType(
              e.target.value
            )
          }
          style={{
            minWidth: 0,
          }}
        />

        <input
          placeholder="Vehicle"
          value={carVehicle}
          onChange={(e) =>
            setCarVehicle(
              e.target.value
            )
          }
          style={{
            minWidth: 0,
          }}
        />
      </div>

      <input
        placeholder="Pick-up Location"
        value={carPickupLocation}
        onChange={(e) =>
          setCarPickupLocation(
            e.target.value
          )
        }
      />

      <div
        style={{
          display: "grid",
          gap: "12px",
          gridTemplateColumns:
            "minmax(0, 1fr) 150px",
        }}
      >
        <input
          placeholder="Pick-up Date"
          value={carPickupDate}
          onChange={(e) =>
            setCarPickupDate(
              e.target.value
            )
          }
          style={{
            minWidth: 0,
          }}
        />

        <input
          placeholder="Pick-up Time"
          value={carPickupTime}
          onChange={(e) =>
            setCarPickupTime(
              e.target.value
            )
          }
          style={{
            minWidth: 0,
          }}
        />
      </div>

      <input
        placeholder="Drop-off Location"
        value={carReturnLocation}
        onChange={(e) =>
          setCarReturnLocation(
            e.target.value
          )
        }
      />

      <div
        style={{
          display: "grid",
          gap: "12px",
          gridTemplateColumns:
            "minmax(0, 1fr) 150px",
        }}
      >
        <input
          placeholder="Drop-off Date"
          value={carReturnDate}
          onChange={(e) =>
            setCarReturnDate(
              e.target.value
            )
          }
          style={{
            minWidth: 0,
          }}
        />

        <input
          placeholder="Drop-off Time"
          value={carReturnTime}
          onChange={(e) =>
            setCarReturnTime(
              e.target.value
            )
          }
          style={{
            minWidth: 0,
          }}
        />
      </div>

      <textarea
        rows={3}
        placeholder="Car Notes"
        value={carNotes}
        onChange={(e) =>
          setCarNotes(
            e.target.value
          )
        }
      />
    </div>

    <br />

    <button
      onClick={(e) => {
        e.stopPropagation();
        saveCar();
      }}
    >
      Save Car
    </button>

    <button
      onClick={(e) => {
        e.stopPropagation();
        setEditingCarIndex(null);
        setShowCarForm(false);
      }}
      style={{
        marginLeft: "10px",
      }}
    >
      Cancel
    </button>
  </Modal>
)}
{(() => {
  const flightSectionKey =
    getSectionKey(
      trip,
      index,
      "flights"
    );
  const hotelSectionKey =
    getSectionKey(
      trip,
      index,
      "hotels"
    );
  const carSectionKey =
    getSectionKey(
      trip,
      index,
      "cars"
    );
  const activitySectionKey =
    getSectionKey(
      trip,
      index,
      "activities"
    );

  const flightsOpen =
    isSectionOpen(
      flightSectionKey
    );
  const hotelsOpen =
    isSectionOpen(
      hotelSectionKey
    );
  const carsOpen =
    isSectionOpen(carSectionKey);
  const activitiesOpen =
    isSectionOpen(
      activitySectionKey
    );
  const visibleFlights =
    visibleItems(trip.flights);
  const visibleHotels =
    visibleItems(trip.hotels);
  const visibleCars =
    visibleItems(trip.cars);
  const visibleActivities =
    visibleItems(
      trip.activities
    );

  return (
    <div className="collapsible-sections">
      <section className="collapsible-section">
        {renderToggleButton(
          `Flights (${visibleFlights.length})`,
          flightsOpen,
          () =>
            toggleSection(
              flightSectionKey
            ),
          "section-toggle"
        )}

        {flightsOpen && (
          <div className="section-body">
            <button
              className="sort-section-button"
              disabled={
                !visibleFlights.length
              }
              onClick={(event) => {
                event.stopPropagation();
                sortTripSection(
                  index,
                  "flights"
                );
              }}
              type="button"
            >
              Sort Flights by Date
            </button>

            {visibleFlights.length ? (
              visibleFlights.map(
                (
                  {
                    item: flight,
                    index: flightIndex,
                  }
                ) => {
                  const itemKey =
                    getItemKey(
                      trip,
                      index,
                      "flights",
                      flightIndex
                    );
                  const itemOpen =
                    isItemOpen(itemKey);

                  return (
                    <div
                      className="collapsible-item"
                      key={itemKey}
                    >
                      {renderToggleButton(
                        flightSummary(
                          flight
                        ),
                        itemOpen,
                        () =>
                          toggleItem(
                            itemKey
                          ),
                        "item-toggle"
                      )}

                      {itemOpen && (
                        <FlightCard
                          flight={flight}
                          onDelete={() =>
                            deleteFlight(
                              flightIndex
                            )
                          }
                          onEdit={() =>
                            editFlight(
                              flightIndex
                            )
                          }
                        />
                      )}
                    </div>
                  );
                }
              )
            ) : (
              <p>No flights added yet.</p>
            )}
          </div>
        )}
      </section>

      <section className="collapsible-section">
        {renderToggleButton(
          `Hotels (${visibleHotels.length})`,
          hotelsOpen,
          () =>
            toggleSection(
              hotelSectionKey
            ),
          "section-toggle"
        )}

        {hotelsOpen && (
          <div className="section-body">
            <button
              className="sort-section-button"
              disabled={
                !visibleHotels.length
              }
              onClick={(event) => {
                event.stopPropagation();
                sortTripSection(
                  index,
                  "hotels"
                );
              }}
              type="button"
            >
              Sort Hotels by Date
            </button>

            {visibleHotels.length ? (
              visibleHotels.map(
                (
                  {
                    item: hotel,
                    index: hotelIndex,
                  }
                ) => {
                  const itemKey =
                    getItemKey(
                      trip,
                      index,
                      "hotels",
                      hotelIndex
                    );
                  const itemOpen =
                    isItemOpen(itemKey);

                  return (
                    <div
                      className="collapsible-item"
                      key={itemKey}
                    >
                      {renderToggleButton(
                        hotelSummary(
                          hotel
                        ),
                        itemOpen,
                        () =>
                          toggleItem(
                            itemKey
                          ),
                        "item-toggle"
                      )}

                      {itemOpen && (
                        <HotelCard
                          hotel={hotel}
                          onDelete={() =>
                            deleteHotel(
                              hotelIndex
                            )
                          }
                          onEdit={() =>
                            editHotel(
                              hotelIndex
                            )
                          }
                        />
                      )}
                    </div>
                  );
                }
              )
            ) : (
              <p>No hotels added yet.</p>
            )}
          </div>
        )}
      </section>

      <section className="collapsible-section">
        {renderToggleButton(
          `Cars (${visibleCars.length})`,
          carsOpen,
          () =>
            toggleSection(carSectionKey),
          "section-toggle"
        )}

        {carsOpen && (
          <div className="section-body">
            <button
              className="sort-section-button"
              disabled={
                !visibleCars.length
              }
              onClick={(event) => {
                event.stopPropagation();
                sortTripSection(
                  index,
                  "cars"
                );
              }}
              type="button"
            >
              Sort Cars by Date
            </button>

            {visibleCars.length ? (
              visibleCars.map(
                ({
                  item: car,
                  index: carIndex,
                }) => {
                  const itemKey =
                    getItemKey(
                      trip,
                      index,
                      "cars",
                      carIndex
                    );
                  const itemOpen =
                    isItemOpen(itemKey);

                  return (
                    <div
                      className="collapsible-item"
                      key={itemKey}
                    >
                      {renderToggleButton(
                        carSummary(car),
                        itemOpen,
                        () =>
                          toggleItem(
                            itemKey
                          ),
                        "item-toggle"
                      )}

                      {itemOpen && (
                        <CarCard
                          car={car}
                          onDelete={() =>
                            deleteCar(
                              carIndex
                            )
                          }
                          onEdit={() =>
                            editCar(
                              carIndex
                            )
                          }
                        />
                      )}
                    </div>
                  );
                }
              )
            ) : (
              <p>No cars added yet.</p>
            )}
          </div>
        )}
      </section>

      <section className="collapsible-section">
        {renderToggleButton(
          `Activities (${
            visibleActivities.length
          })`,
          activitiesOpen,
          () =>
            toggleSection(
              activitySectionKey
            ),
          "section-toggle"
        )}

        {activitiesOpen && (
          <div className="section-body">
            <button
              className="sort-section-button"
              disabled={
                !visibleActivities.length
              }
              onClick={(event) => {
                event.stopPropagation();
                sortTripSection(
                  index,
                  "activities"
                );
              }}
              type="button"
            >
              Sort Activities by Date &amp; Time
            </button>

            {visibleActivities.length ? (
              visibleActivities.map(
                (
                  {
                    item: activity,
                    index: activityIndex,
                  },
                  activityPosition
                ) => {
                  const itemKey =
                    activity.id
                      ? `${activitySectionKey}-${activity.id}`
                      : getItemKey(
                      trip,
                      index,
                      "activities",
                      activityIndex
                    );
                  const itemOpen =
                    isItemOpen(itemKey);

                  return (
                    <div
                      className="collapsible-item"
                      key={itemKey}
                    >
                      <div className="activity-item-header">
                        {renderToggleButton(
                          activitySummary(activity),
                          itemOpen,
                          () => toggleItem(itemKey),
                          "item-toggle"
                        )}

                        <div
                          className="activity-order-controls"
                          role="group"
                          aria-label={`Order ${activity.name}`}
                        >
                          <button
                            className="trip-order-button"
                            aria-label={`Move ${activity.name} up`}
                            title="Move activity up"
                            disabled={activityPosition === 0}
                            onClick={(event) => {
                              event.stopPropagation();
                              moveActivity(index, activityIndex, -1);
                            }}
                            type="button"
                          >
                            ↑
                          </button>
                          <button
                            className="trip-order-button"
                            aria-label={`Move ${activity.name} down`}
                            title="Move activity down"
                            disabled={activityPosition === visibleActivities.length - 1}
                            onClick={(event) => {
                              event.stopPropagation();
                              moveActivity(index, activityIndex, 1);
                            }}
                            type="button"
                          >
                            ↓
                          </button>
                        </div>
                      </div>

                      {itemOpen && (
                        <ActivityCard
                          activity={activity}
                          onDelete={() =>
                            deleteActivity(
                              activityIndex
                            )
                          }
                          onEdit={() =>
                            editActivity(
                              activityIndex
                            )
                          }
                        />
                      )}
                    </div>
                  );
                }
              )
            ) : (
              <p>
                No activities added yet.
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
})()}
      </div>
    )}
  </div>
))}
    </div>
    {past && pastTrips.length > pastTripsLimit && (
      <button
        aria-controls="past-trip-list"
        aria-label={`Show ${Math.min(2, pastTrips.length - pastTripsLimit)} more past trips`}
        className="past-trips-more"
        onClick={() => setPastTripsLimit((limit) => limit + 2)}
        type="button"
      >
        More
      </button>
    )}
  </section>
))}
{showTripModal && (
  <Modal
    title="Create Trip"
    onClose={() =>
      setShowTripModal(false)
    }
  >
    <div
      className="stack-form narrow-form"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        minWidth: "400px",
      }}
    >
      <input
        placeholder="Trip Name"
        value={newTripName}
        onChange={(e) =>
          setNewTripName(
            e.target.value
          )
        }
      />

      <input
        placeholder="Destination (optional)"
        value={
          newTripDestination
        }
        onChange={(e) =>
          setNewTripDestination(
            e.target.value
          )
        }
      />

      <div
        className="form-actions"
        style={{
          display: "flex",
          gap: "10px",
        }}
      >
        <button
          onClick={() => {
            if (
              !newTripName.trim()
            )
              return;

            setTrips(
              (currentTrips) => [
                ...currentTrips,
                {
                  id: crypto.randomUUID(),

                  localCreatedAt:
                    new Date().toISOString(),

                  sortOrder:
                    currentTrips.length,

                  name: newTripName,

                  destinationCity:
                    newTripDestination,

                  flights: [],

                  hotels: [],

                  cars: [],

                  activities: [],
                },
              ]
            );

            setNewTripName("");
            setNewTripDestination(
              ""
            );

            setShowTripModal(
              false
            );
          }}
        >
          Create Trip
        </button>

        <button
          onClick={() =>
            setShowTripModal(false)
          }
        >
          Cancel
        </button>
      </div>
    </div>
  </Modal>
)}
{renameTripIndex !== null && (
  <Modal
    title="Rename Trip"
    onClose={() => {
      setRenameTripIndex(null);
      setRenameTripName("");
    }}
  >
    <div
      className="form-actions"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        minWidth: "400px",
      }}
    >
      <input
        placeholder="Trip Name"
        value={renameTripName}
        onChange={(e) =>
          setRenameTripName(
            e.target.value
          )
        }
      />

      <div
        style={{
          display: "flex",
          gap: "10px",
        }}
      >
        <button
          onClick={() => {
            if (
              !renameTripName.trim()
            )
              return;

            updateTripAtIndex(
              renameTripIndex,
              (trip) => ({
                ...trip,
                name: renameTripName,
                localNameUpdatedAt: new Date().toISOString(),
              })
            );
            setRenameTripIndex(null);
            setRenameTripName("");
          }}
        >
          Save Name
        </button>

        <button
          onClick={() => {
            setRenameTripIndex(null);
            setRenameTripName("");
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  </Modal>
)}
{deleteTarget && (
  <Modal
    title="Confirm Delete"
    onClose={() =>
      setDeleteTarget(null)
    }
  >
    <p>{getDeleteMessage()}</p>

    <div
      style={{
        display: "flex",
        gap: "10px",
        marginTop: "16px",
      }}
    >
      <button
        onClick={confirmDelete}
        style={{
          background: "#dc2626",
          color: "white",
        }}
      >
        Delete
      </button>

      <button
        onClick={() =>
          setDeleteTarget(null)
        }
      >
        Cancel
      </button>
    </div>
  </Modal>
)}
{showFlightImportModal && (
  <Modal
    title="Import Flight Details"
    onClose={() =>
      setShowFlightImportModal(
        false
      )
    }
  >
    <p>
      Copy and paste your
      reservation or itinerary
      details below.
    </p>

    <textarea
      rows={12}
      value={flightImportText}
      onChange={(e) =>
        setFlightImportText(
          e.target.value
        )
      }
      style={{
        width: "100%",
      }}
    />

    <div
      style={{
        marginTop: "16px",
      }}
    >
      <button
         onClick={() =>
           importFlightDetails()
         }
         >
        Parse Flight
      </button>

      <button
        onClick={() =>
          setShowFlightImportModal(
            false
          )
        }
        style={{
          marginLeft: "10px",
        }}
      >
        Cancel
      </button>
    </div>
  </Modal>
)}
{showHotelImportModal && (
  <Modal
    title="Import Hotel Details"
    onClose={() =>
      setShowHotelImportModal(
        false
      )
    }
  >
    <p>
      Copy and paste your hotel
      reservation details below.
    </p>

    <textarea
      rows={12}
      value={hotelImportText}
      onChange={(e) =>
        setHotelImportText(
          e.target.value
        )
      }
      style={{
        width: "100%",
      }}
    />

    <div
      style={{
        marginTop: "16px",
      }}
    >
      <button
        onClick={() =>
          importHotelDetails()
        }
      >
        Parse Hotel
      </button>

      <button
        onClick={() =>
          setShowHotelImportModal(
            false
          )
        }
        style={{
          marginLeft: "10px",
        }}
      >
        Cancel
      </button>
    </div>
  </Modal>
)}
{showCarImportModal && (
  <Modal
    title="Import Car Details"
    onClose={() =>
      setShowCarImportModal(
        false
      )
    }
  >
    <p>
      Copy and paste your car rental
      reservation details below.
    </p>

    <textarea
      rows={12}
      value={carImportText}
      onChange={(e) =>
        setCarImportText(
          e.target.value
        )
      }
      style={{
        width: "100%",
      }}
    />

    <div
      style={{
        marginTop: "16px",
      }}
    >
      <button
        onClick={() =>
          importCarDetails()
        }
      >
        Parse Car
      </button>

      <button
        onClick={() =>
          setShowCarImportModal(
            false
          )
        }
        style={{
          marginLeft: "10px",
        }}
      >
        Cancel
      </button>
    </div>
  </Modal>
)}
{showActivityImportModal && (
  <Modal
    title="Import Activity Details"
    onClose={() =>
      setShowActivityImportModal(
        false
      )
    }
  >
    <p>
      Copy and paste your activity
      reservation or voucher details
      below.
    </p>

    <textarea
      rows={12}
      value={activityImportText}
      onChange={(e) =>
        setActivityImportText(
          e.target.value
        )
      }
      style={{
        width: "100%",
      }}
    />

    <div
      style={{
        marginTop: "16px",
      }}
    >
      <button
        onClick={() =>
          importActivityDetails()
        }
      >
        Parse Activity
      </button>

      <button
        onClick={() =>
          setShowActivityImportModal(
            false
          )
        }
        style={{
          marginLeft: "10px",
        }}
      >
        Cancel
      </button>
    </div>
  </Modal>
)}
    </div>
    </MfaGate>
  );
  
}
export default App;
