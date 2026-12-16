import { describe, expect, test } from "bun:test";
import { isUniqueViolation } from "./errors";

describe("isUniqueViolation", () => {
  test("detects Bun SQL PostgresError unique violations via errno", () => {
    expect(isUniqueViolation({ code: "ERR_POSTGRES_SERVER_ERROR", errno: "23505" })).toBe(true);
  });

  test("detects pg-style unique violations via code", () => {
    expect(isUniqueViolation({ code: "23505" })).toBe(true);
  });

  test("returns false for other errors and non-objects", () => {
    expect(isUniqueViolation({ code: "ERR_POSTGRES_SERVER_ERROR", errno: "23503" })).toBe(false);
    expect(isUniqueViolation(new Error("boom"))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation("23505")).toBe(false);
  });
});
