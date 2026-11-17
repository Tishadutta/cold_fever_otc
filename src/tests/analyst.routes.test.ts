import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FastifyInstance } from "fastify";
import jwt from "jsonwebtoken";
import { buildServer } from "../server";

describe("analyst portal authorization", () => {
  let app: FastifyInstance;
  const token = (role: string) => jwt.sign({ role }, process.env.JWT_SECRET!, {
    subject: "44444444-4444-4444-8444-444444444444",
    expiresIn: "1h",
    algorithm: "HS256",
  });

  before(async () => {
    process.env.JWT_SECRET ??= "cold-fever-analyst-test-secret";
    app = await buildServer({ logger: false });
  });
  after(async () => { await app.close(); });

  it("requires a session and analyst role for analyst pages", async () => {
    assert.equal((await app.inject({ method: "GET", url: "/analyst/dashboard" })).statusCode, 401);
    assert.equal((await app.inject({ method: "GET", url: "/analyst/dashboard", headers: { authorization: `Bearer ${token("customer")}` } })).statusCode, 403);
    assert.equal((await app.inject({ method: "POST", url: "/analyst/products", headers: { authorization: `Bearer ${token("admin")}` }, payload: { name: "A", price: "10" } })).statusCode, 403);
  });

  it("keeps analyst account administration restricted to admins", async () => {
    assert.equal((await app.inject({ method: "GET", url: "/admin/analysts" })).statusCode, 401);
    for (const role of ["customer", "analyst", "pharmacist"]) {
      assert.equal((await app.inject({ method: "GET", url: "/admin/analysts", headers: { authorization: `Bearer ${token(role)}` } })).statusCode, 403);
    }
  });

  it("allows review routes only to admin or pharmacist roles", async () => {
    assert.equal((await app.inject({ method: "GET", url: "/admin/product-submissions" })).statusCode, 401);
    for (const role of ["customer", "analyst", "delivery_partner"]) {
      assert.equal((await app.inject({ method: "GET", url: "/admin/product-submissions", headers: { authorization: `Bearer ${token(role)}` } })).statusCode, 403);
    }
  });

  it("protects password changes and validates replacement passwords", async () => {
    assert.equal((await app.inject({ method: "PATCH", url: "/auth/password", payload: { currentPassword: "currentpass", newPassword: "longenoughpassword" } })).statusCode, 401);
    assert.equal((await app.inject({ method: "PATCH", url: "/auth/password", headers: { authorization: `Bearer ${token("analyst")}` }, payload: { currentPassword: "currentpass", newPassword: "short" } })).statusCode, 400);
  });
});
