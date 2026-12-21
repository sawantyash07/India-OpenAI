export interface Coordinates {
  lat: number;
  lng: number;
}

export const CITY_COORDS: Record<string, Coordinates> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export const CITY_DEFAULT_ADDRESS: Record<string, string> = {
  Bengaluru: 'MG Road, Indiranagar, Bengaluru 560038',
  Mumbai: 'Linking Road, Bandra West, Mumbai 400050',
  Delhi: 'Connaught Place, Central Delhi 110001',
  Hyderabad: 'Road No. 36, Jubilee Hills, Hyderabad 500033',
  Chennai: 'Cathedral Road, Teynampet, Chennai 600086',
  Pune: 'FC Road, Shivajinagar, Pune 411004',
};

export function normalizeCity(city?: string | null): string {
  if (!city) return 'Bengaluru';
  const trimmed = city.trim().toLowerCase();
  const aliases: Record<string, string> = {
    bangalore: 'Bengaluru',
    bengaluru: 'Bengaluru',
    blr: 'Bengaluru',
    mumbai: 'Mumbai',
    bombay: 'Mumbai',
    bom: 'Mumbai',
    delhi: 'Delhi',
    'new delhi': 'Delhi',
    ncr: 'Delhi',
    hyderabad: 'Hyderabad',
    hyd: 'Hyderabad',
    chennai: 'Chennai',
    madras: 'Chennai',
    pune: 'Pune',
    poona: 'Pune',
  };
  return aliases[trimmed] || city.trim();
}

export function getCityCoords(city?: string | null): Coordinates {
  const normalized = normalizeCity(city);
  return CITY_COORDS[normalized] || CITY_COORDS.Bengaluru;
}

export function getDefaultAddressForCity(city?: string | null): string {
  const normalized = normalizeCity(city);
  return CITY_DEFAULT_ADDRESS[normalized] || `${normalized} City Center`;
}

/**
 * Great-circle distance in kilometers using the Haversine formula.
 */
export function haversineKm(a: Coordinates, b: Coordinates): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Realistic Indian city delivery travel time (avg ~18-20 km/h urban speed + 3 min pickup/handoff).
 */
export function calculateTravelMinutes(distanceKm: number): number {
  const rounded = Math.max(0.2, distanceKm);
  return Math.max(5, Math.round(3 + rounded * 2.8));
}

export function calculateEta(
  prepMinutes: number,
  from: Coordinates,
  to: Coordinates
): { distance_km: number; travel_minutes: number; eta_minutes: number } {
  const distance_km = Math.round(haversineKm(from, to) * 10) / 10;
  const travel_minutes = calculateTravelMinutes(distance_km);
  const eta_minutes = prepMinutes + travel_minutes;
  return { distance_km, travel_minutes, eta_minutes };
}
