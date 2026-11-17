import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateEnvironment } from "../config/env";

const validEnvironment: NodeJS.ProcessEnv = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://app:password@db.example.com:5432/cold_fever",
  JWT_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef",
  JWT_EXPIRES_IN: "15m",
  FRONTEND_URL: "https://admin.example.com",
  PORT: "3000",
};

describe("production environment validation", () => {
  it("accepts valid production configuration", () => {
    assert.doesNotThrow(() => validateEnvironment(validEnvironment));
  });

  it("rejects missing database and short or placeholder JWT secrets", () => {
    assert.throws(() => validateEnvironment({ ...validEnvironment, DATABASE_URL: undefined }), /DATABASE_URL is required/);
    assert.throws(() => validateEnvironment({ ...validEnvironment, JWT_SECRET: "short" }), /JWT_SECRET must be/);
    assert.throws(() => validateEnvironment({ ...validEnvironment, JWT_SECRET: "REPLACE_WITH_A_RANDOM_SECRET_AT_LEAST_32_BYTES" }), /JWT_SECRET must be/);
  });

  it("rejects unsafe origins, ports, proxy values, durations, and partial payment credentials", () => {
    assert.throws(() => validateEnvironment({ ...validEnvironment, FRONTEND_URL: undefined }), /FRONTEND_URL is required/);
    assert.throws(() => validateEnvironment({ ...validEnvironment, FRONTEND_URL: "https://admin.example.com/path" }), /FRONTEND_URL entries must be/);
    assert.throws(() => validateEnvironment({ ...validEnvironment, FRONTEND_URL: "http://admin.example.com" }), /Production FRONTEND_URL origins must use HTTPS/);
    assert.throws(() => validateEnvironment({ ...validEnvironment, FRONTEND_URL: " , " }), /at least one origin/);
    assert.throws(() => validateEnvironment({ ...validEnvironment, PORT: "70000" }), /PORT must be/);
    assert.throws(() => validateEnvironment({ ...validEnvironment, TRUST_PROXY: "sometimes" }), /TRUST_PROXY must be/);
    assert.throws(() => validateEnvironment({ ...validEnvironment, JWT_EXPIRES_IN: "soon" }), /JWT_EXPIRES_IN must be/);
    assert.throws(() => validateEnvironment({ ...validEnvironment, JWT_EXPIRES_IN: "0s" }), /JWT_EXPIRES_IN must be/);
    assert.throws(() => validateEnvironment({ ...validEnvironment, JWT_EXPIRES_IN: "365d" }), /JWT_EXPIRES_IN must be/);
    assert.throws(() => validateEnvironment({ ...validEnvironment, RAZORPAY_KEY_ID: "only-one" }), /must be configured together/);
  });

  it("validates optional delivery coverage and estimate configuration", () => {
    assert.doesNotThrow(() => validateEnvironment({ ...validEnvironment, DELIVERY_SERVICE_RADIUS_KM: "4", DELIVERY_ETA_MIN_MINUTES: "20", DELIVERY_ETA_MAX_MINUTES: "40" }));
    assert.throws(() => validateEnvironment({ ...validEnvironment, DELIVERY_SERVICE_RADIUS_KM: "0" }), /DELIVERY_SERVICE_RADIUS_KM/);
    assert.throws(() => validateEnvironment({ ...validEnvironment, DELIVERY_ETA_MIN_MINUTES: "20" }), /must be configured together/);
    assert.throws(() => validateEnvironment({ ...validEnvironment, DELIVERY_ETA_MIN_MINUTES: "40", DELIVERY_ETA_MAX_MINUTES: "20", DELIVERY_SERVICE_RADIUS_KM: "4" }), /estimate minutes/);
  });
});
