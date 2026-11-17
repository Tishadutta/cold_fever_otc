import {
  createDarkStore,
  getAllDarkStores,
  getDarkStoreById,
  updateDarkStoreStatus,
} from "../repositories/darkstore.repository";

interface CreateDarkStoreInput {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
}

export async function addDarkStore(data: CreateDarkStoreInput) {
  if (!data.name?.trim() || !data.address?.trim()) {
    throw new Error("Store name and address are required");
  }

  if (
    !Number.isFinite(data.latitude) ||
    data.latitude < -90 ||
    data.latitude > 90
  ) {
    throw new Error("Latitude must be between -90 and 90");
  }

  if (
    !Number.isFinite(data.longitude) ||
    data.longitude < -180 ||
    data.longitude > 180
  ) {
    throw new Error("Longitude must be between -180 and 180");
  }

  return createDarkStore({
    name: data.name.trim(),
    address: data.address.trim(),
    latitude: data.latitude.toFixed(7),
    longitude: data.longitude.toFixed(7),
  });
}

export async function listDarkStores() {
  return getAllDarkStores();
}

export async function findDarkStore(id: string) {
  if (!id) {
    throw new Error("Dark store ID is required");
  }

  const store = await getDarkStoreById(id);

  if (!store) {
    throw new Error("Dark store not found");
  }

  return store;
}

export async function changeDarkStoreStatus(
  id: string,
  activeStatus: boolean,
) {
  if (!id || typeof activeStatus !== "boolean") {
    throw new Error("Valid store ID and status are required");
  }

  const updatedStore = await updateDarkStoreStatus(id, activeStatus);

  if (!updatedStore) {
    throw new Error("Dark store not found");
  }

  return updatedStore;
}