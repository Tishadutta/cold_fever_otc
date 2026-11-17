import test from "node:test";
import assert from "node:assert/strict";
import { convertRupeesToPaise } from "../repositories/payment.repository";

test("Payment Amount Conversion", async (t) => {
  await t.test("should convert whole rupees to paise", () => {
    assert.equal(convertRupeesToPaise("100"), 10000);
  });

  await t.test("should convert rupees with two decimal places", () => {
    assert.equal(convertRupeesToPaise("99.50"), 9950);
  });

  await t.test("should convert rupees with one decimal place", () => {
    assert.equal(convertRupeesToPaise("12.5"), 1250);
  });

  await t.test("should convert small decimal amounts correctly", () => {
    assert.equal(convertRupeesToPaise("0.01"), 1);
  });

  await t.test("should reject zero amounts", () => {
    assert.throws(() => convertRupeesToPaise("0"));
  });

  await t.test("should reject negative amounts", () => {
    assert.throws(() => convertRupeesToPaise("-10"));
  });

  await t.test(
    "should reject amounts with more than two decimal places",
    () => {
      assert.throws(() => convertRupeesToPaise("10.999"));
    },
  );

  await t.test("should reject invalid numeric strings", () => {
    assert.throws(() => convertRupeesToPaise("abc"));
  });
});
