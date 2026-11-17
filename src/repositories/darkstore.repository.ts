import { eq } from "drizzle-orm";
import { db } from "../db";
import { darkStores } from "../db/schema";

interface CreateDarkStoreInput {
  name: string;
  address: string;
  latitude: string;
  longitude: string;
}

export async function createDarkStore(data: CreateDarkStoreInput) {
  const result = await db
    .insert(darkStores)
    .values({
      name: data.name,
      address: data.address,
      latitude: data.latitude,
      longitude: data.longitude,
      activeStatus: true,
    })
    .returning();

  return result[0];
}

export async function getAllDarkStores() {
  return db.select().from(darkStores);
}

export async function getDarkStoreById(id: string) {
  const result = await db
    .select()
    .from(darkStores)
    .where(eq(darkStores.id, id))
    .limit(1);

  return result[0] ?? null;
}

export async function updateDarkStoreStatus(
  id: string,
  activeStatus: boolean,
) {
  const result = await db
    .update(darkStores)
    .set({ activeStatus })
    .where(eq(darkStores.id, id))
    .returning();

  return result[0] ?? null;
}