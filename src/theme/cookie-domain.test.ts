import { expect, test } from "bun:test";
import { isValidCookieDomain } from "./ThemeProvider";

test("accepts valid multi-label domain names for cookie Domain attribute", () => {
  expect(isValidCookieDomain("jadren.moe")).toBe(true);
  expect(isValidCookieDomain("sub.jadren.moe")).toBe(true);
  expect(isValidCookieDomain("my-site.co.uk")).toBe(true);
});

test("rejects localhost, single-label hosts, IPv4, IPv6, and malformed hosts", () => {
  expect(isValidCookieDomain("")).toBe(false);
  expect(isValidCookieDomain("localhost")).toBe(false);
  expect(isValidCookieDomain("LOCALHOST")).toBe(false);
  expect(isValidCookieDomain("intranet")).toBe(false);
  expect(isValidCookieDomain("127.0.0.1")).toBe(false);
  expect(isValidCookieDomain("192.168.1.10")).toBe(false);
  expect(isValidCookieDomain("::1")).toBe(false);
  expect(isValidCookieDomain("[::1]")).toBe(false);
  expect(isValidCookieDomain("example.com:3000")).toBe(false);
  expect(isValidCookieDomain(".jadren.moe")).toBe(false);
  expect(isValidCookieDomain("jadren.moe.")).toBe(false);
  expect(isValidCookieDomain("bad..domain")).toBe(false);
});
