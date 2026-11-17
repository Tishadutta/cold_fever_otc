import { pool } from "../db";

export interface DeliveryCoverageConfig {
  radiusKm: number | null;
  etaMinMinutes: number | null;
  etaMaxMinutes: number | null;
}

export function readDeliveryCoverageConfig(
  env: NodeJS.ProcessEnv = process.env,
): DeliveryCoverageConfig {
  const radius = Number(env.DELIVERY_SERVICE_RADIUS_KM);
  const etaMin = Number(env.DELIVERY_ETA_MIN_MINUTES);
  const etaMax = Number(env.DELIVERY_ETA_MAX_MINUTES);
  return {
    radiusKm: Number.isFinite(radius) && radius > 0 && radius <= 100 ? radius : null,
    etaMinMinutes: Number.isInteger(etaMin) && etaMin > 0 && etaMin <= 1440 ? etaMin : null,
    etaMaxMinutes: Number.isInteger(etaMax) && etaMax >= etaMin && etaMax <= 1440 ? etaMax : null,
  };
}

export function distanceKm(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number,
) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latDelta = radians(latitudeB - latitudeA);
  const lonDelta = radians(longitudeB - longitudeA);
  const a = Math.sin(latDelta / 2) ** 2
    + Math.cos(radians(latitudeA)) * Math.cos(radians(latitudeB)) * Math.sin(lonDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface StoreLocation {
  id: string;
  name: string;
  address: string;
  latitude: string | number;
  longitude: string | number;
}

export function rankStoresByDistance(
  latitude: number,
  longitude: number,
  stores: StoreLocation[],
) {
  return stores.map((store) => ({
    id: store.id,
    name: store.name,
    address: store.address,
    distanceKm: distanceKm(latitude, longitude, Number(store.latitude), Number(store.longitude)),
  })).sort((a, b) => a.distanceKm - b.distanceKm);
}

export async function getAddressServiceability(latitude: number, longitude: number) {
  const config = readDeliveryCoverageConfig();
  const result = await pool.query<StoreLocation>(
    `SELECT id, name, address, latitude, longitude
       FROM dark_stores
      WHERE active_status = TRUE`,
  );
  const nearest = rankStoresByDistance(latitude, longitude, result.rows)[0] ?? null;
  const configured = config.radiusKm !== null;
  const serviceable = configured && nearest !== null && nearest.distanceKm <= config.radiusKm!;

  return {
    coverageConfigured: configured,
    serviceable,
    message: !configured
      ? "Delivery coverage has not been configured yet. Online ordering is unavailable until the service area is confirmed."
      : serviceable
        ? "Delivery is available at this location."
        : "This address is outside the currently configured delivery area.",
    nearestStore: nearest ? {
      id: nearest.id,
      name: nearest.name,
      address: nearest.address,
      distanceKm: Math.round(nearest.distanceKm * 100) / 100,
    } : null,
    deliveryEstimate: serviceable && config.etaMinMinutes !== null && config.etaMaxMinutes !== null
      ? { minMinutes: config.etaMinMinutes, maxMinutes: config.etaMaxMinutes }
      : null,
  };
}

