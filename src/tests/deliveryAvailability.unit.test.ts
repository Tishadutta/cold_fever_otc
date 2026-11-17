import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { distanceKm, rankStoresByDistance, readDeliveryCoverageConfig } from "../services/deliveryAvailability.service";

describe("delivery coverage configuration and distance", () => {
  it("does not claim coverage when operations have not configured a radius", () => {
    const config = readDeliveryCoverageConfig({});
    assert.equal(config.radiusKm, null);
    assert.equal(config.etaMinMinutes, null);
    assert.equal(config.etaMaxMinutes, null);
  });

  it("accepts an explicit radius and an ordered estimate range", () => {
    const config = readDeliveryCoverageConfig({
      DELIVERY_SERVICE_RADIUS_KM: "4.5",
      DELIVERY_ETA_MIN_MINUTES: "25",
      DELIVERY_ETA_MAX_MINUTES: "45",
    });
    assert.deepEqual(config, { radiusKm: 4.5, etaMinMinutes: 25, etaMaxMinutes: 45 });
  });

  it("rejects invalid coverage and estimate configuration instead of silently defaulting", () => {
    const config = readDeliveryCoverageConfig({
      DELIVERY_SERVICE_RADIUS_KM: "-3",
      DELIVERY_ETA_MIN_MINUTES: "50",
      DELIVERY_ETA_MAX_MINUTES: "20",
    });
    assert.equal(config.radiusKm, null);
    assert.equal(config.etaMinMinutes, 50);
    assert.equal(config.etaMaxMinutes, null);
  });

  it("calculates distances and ranks the nearest store first", () => {
    const stores = [
      { id: "far", name: "Far", address: "Far address", latitude: "0", longitude: "1" },
      { id: "near", name: "Near", address: "Near address", latitude: "0", longitude: "0.1" },
    ];
    assert.ok(distanceKm(0, 0, 0, 1) > 111 && distanceKm(0, 0, 0, 1) < 112);
    assert.equal(rankStoresByDistance(0, 0, stores)[0].id, "near");
  });
});
