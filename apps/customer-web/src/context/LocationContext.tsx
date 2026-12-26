import { createContext, useContext, type ReactNode } from "react";
import { useConfig } from "../lib/config";
import type { Place } from "../lib/types";

interface LocationState {
  place: Place;
}

const LocationContext = createContext<LocationState | null>(null);

/** Short area label from the admin-configured address, e.g. "Ramnagar, Jammu". */
function areaLabel(address: string): string {
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  return parts.length >= 2 ? parts.slice(-2).join(", ") : parts[0] || "Ramnagar, Jammu";
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const config = useConfig();
  const place: Place = {
    lat: config.serviceCenter.lat,
    lng: config.serviceCenter.lng,
    label: areaLabel(config.serviceArea.address),
    pincode: config.serviceArea.pincode || "182122",
  };

  return <LocationContext.Provider value={{ place }}>{children}</LocationContext.Provider>;
}

export function useLocation(): LocationState {
  const value = useContext(LocationContext);
  if (!value) throw new Error("useLocation must be used inside LocationProvider");
  return value;
}
