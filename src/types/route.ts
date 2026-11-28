export type GpsApp = "waze" | "google_maps";

export type ThemeMode = "light" | "dark";

export type AppStep = 1 | 2 | 3;

export interface Coordinates {
  lat: number;
  lon: number;
}

export interface OriginPoint extends Coordinates {
  label: string;
}

export interface AddressSuggestion extends Coordinates {
  id: string;
  label: string;
  street: string;
  housenumber: string;
  suburb: string;
  city: string;
}

export interface RouteStop extends Coordinates {
  id: string;
  rawInput: string;
  formatted: string;
  note?: string;
  completed?: boolean;
  completedAt?: number;
  sequenceNumber?: number;
  skippedCount?: number;
  approximatePosition?: boolean;
  legDistanceKm?: number;
  legDurationMin?: number;
}

export interface RouteSummary {
  totalDistanceKm: number;
  totalTimeMin: number;
  usedFallback: boolean;
  returnLegDistanceKm?: number;
  returnLegDurationMin?: number;
  optimizationSource?: "geoapify" | "local" | "manual";
}

export type OrderMode = "auto" | "manual";

export interface PersistedRouteState {
  currentStep: AppStep;
  gpsPreference: GpsApp;
  theme: ThemeMode;
  orderMode?: OrderMode;
  savedOrigin: OriginPoint | null;
  origin: OriginPoint | null;
  stops: RouteStop[];
  returnToOrigin: boolean;
  routeSummary: RouteSummary | null;
  needsReoptimization?: boolean;
}

export interface AutocompleteResponse {
  suggestions: AddressSuggestion[];
  error?: string;
}

export interface ReverseGeocodeResponse {
  label: string;
  lat: number;
  lon: number;
  error?: string;
}

export interface GeocodeBatchFoundItem extends Coordinates {
  id: string;
  rawInput: string;
  formatted: string;
  note?: string;
  approximatePosition?: boolean;
}

export interface GeocodeBatchFarItem extends GeocodeBatchFoundItem {
  distanceKm: number;
}

export interface GeocodeBatchResponse {
  found: GeocodeBatchFoundItem[];
  farAway?: GeocodeBatchFarItem[];
  notFound: string[];
  error?: string;
}

export interface OptimizeRouteRequest {
  origin: OriginPoint;
  returnToOrigin: boolean;
  returnDestination?: OriginPoint;
  preserveOrder?: boolean;
  stops: RouteStop[];
}

export interface OptimizeRouteResponse extends RouteSummary {
  orderedStops: RouteStop[];
  error?: string;
}
