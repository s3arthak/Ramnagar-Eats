import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { useAuth } from "./AuthContext";
import { useConfig } from "../lib/config";
import type { Address, Place } from "../lib/types";

interface LocationState {
  place: Place;
  hasSavedAddress: boolean;
}

const LocationContext = createContext<LocationState | null>(null);

function basePlace(config: ReturnType<typeof useConfig>): Place {
  return {
    lat: config.serviceCenter.lat,
    lng: config.serviceCenter.lng,
    label: areaLabel(config.serviceArea.address),
    pincode: config.serviceArea.pincode || "182122",
  };
}

/** Short area label from the admin-configured address, e.g. "Ramnagar, Jammu". */
function areaLabel(address: string): string {
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  return parts.length >= 2 ? parts.slice(-2).join(", ") : parts[0] || "Ramnagar, Jammu";
}

/** Keep only the useful part of a saved address for the header. */
function shortAddress(address: Address): string {
  const area = address.locality?.trim() || address.formattedAddress.split(",").map((part) => part.trim()).filter(Boolean)[0] || address.label;
  const trimmed = area.length > 28 ? `${area.slice(0, 27)}…` : area;
  if (address.label && address.label.toLowerCase() !== trimmed.toLowerCase()) return `${address.label} · ${trimmed}`;
  return trimmed;
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const config = useConfig();
  const { user } = useAuth();
  const [saved, setSaved] = useState<Address | null>(null);

  useEffect(() => {
    if (!user?.id) {
      setSaved(null);
      return;
    }
    let active = true;
    async function load() {
      try {
        const data = await api.get<{ addresses: Address[] }>("/users/addresses");
        if (!active) return;
        setSaved(data.addresses.find((address) => address.isDefault) ?? data.addresses[0] ?? null);
      } catch {
        if (active) setSaved(null);
      }
    }
    void load();
    const refresh = () => void load();
    window.addEventListener("focus", refresh);
    window.addEventListener("addresses-changed", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("addresses-changed", refresh);
    };
  }, [user?.id]);

  const place: Place = saved
    ? { lat: saved.latitude, lng: saved.longitude, label: shortAddress(saved), pincode: saved.pincode }
    : basePlace(config);

  return (
    <LocationContext.Provider value={{ place, hasSavedAddress: Boolean(saved) }}>{children}</LocationContext.Provider>
  );
}

export function useLocation(): LocationState {
  const value = useContext(LocationContext);
  if (!value) throw new Error("useLocation must be used inside LocationProvider");
  return value;
}
