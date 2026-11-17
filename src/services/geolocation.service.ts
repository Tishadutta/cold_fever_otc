import { pool } from "../db";
import { readDeliveryCoverageConfig } from "./deliveryAvailability.service";

export async function updateDarkStoreLocation(
  storeId: string,
  latitude: number,
  longitude: number,
) {
  const result = await pool.query(
    `UPDATE dark_stores
     SET latitude = $2,
         longitude = $3,
         location = ST_SetSRID(
       ST_MakePoint($1, $2), 4326
     )::geography
     WHERE id = $3
     RETURNING id, name, address, active_status`,
    [longitude, latitude, storeId],
  );

  if (result.rowCount === 0) {
    throw new Error("Dark store not found");
  }

  return result.rows[0];
}

export async function findNearestDarkStore(
  latitude: number,
  longitude: number,
) {
  const radiusKm = readDeliveryCoverageConfig().radiusKm;
  if (radiusKm === null) return null;
  const result = await pool.query(
    `SELECT
       id,
       name,
       address,
       active_status,
       ST_Distance(
         location,
         ST_SetSRID(
           ST_MakePoint($1, $2), 4326
         )::geography
       ) AS distance_meters
     FROM dark_stores
     WHERE active_status = TRUE
       AND location IS NOT NULL
       AND ST_DWithin(
         location,
         ST_SetSRID(
           ST_MakePoint($1, $2), 4326
         )::geography,
         $3
       )
     ORDER BY distance_meters ASC
     LIMIT 1`,
    [longitude, latitude, radiusKm * 1000],
  );

  if (result.rowCount === 0) {
    return null;
  }

  const store = result.rows[0];

  return {
    ...store,
    distance_km: Math.round(Number(store.distance_meters) / 10) / 100,
  };
}
