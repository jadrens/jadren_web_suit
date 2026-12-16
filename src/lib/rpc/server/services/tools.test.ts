import { create } from "@bufbuild/protobuf";
import type { HandlerContext } from "@connectrpc/connect";
import { describe, expect, test } from "bun:test";
import {
  CheckDnsLeakRequestSchema,
  LookupIpGeoRequestSchema,
  SearchPostsRequestSchema,
} from "@gen/jadren/v1/tools_pb";
import { parseArticleInput, WorkflowError } from "@lib/publishing/editor";
import { toolsService } from "./tools";

function fakeContext(ip = "198.51.100.10") {
  return {
    requestHeader: new Headers({ "x-real-ip": ip }),
    responseHeader: new Headers(),
  } as unknown as HandlerContext;
}

describe("toolsService validation", () => {
  test("searchPosts rejects unsupported locales", async () => {
    for (const locale of ["fr", "en-US", "../en", "toString"]) {
      const request = create(SearchPostsRequestSchema, { query: "test", locale });
      await expect(toolsService.searchPosts!(request, fakeContext()))
        .rejects.toMatchObject({ message: expect.stringContaining("Invalid locale") });
    }
  });

  test("lookupIpGeo rejects invalid IPs and path traversal strings", async () => {
    for (const ip of ["../batch", "1.2.3.4/extra", "example..com", "foo?key=1", "localhost", "bad host"]) {
      const request = create(LookupIpGeoRequestSchema, { ip });
      await expect(toolsService.lookupIpGeo!(request, fakeContext()))
        .rejects.toMatchObject({ message: expect.stringContaining("Invalid IP address or hostname") });
    }
  });

  test("checkDnsLeak enforces maximum 20 domains before regex validation", async () => {
    const prev = process.env.DNS_MANAGER_TOKEN;
    process.env.DNS_MANAGER_TOKEN = "test-token";
    try {
      const domains = Array.from({ length: 21 }, (_, i) => `invalid-${i}`);
      const request = create(CheckDnsLeakRequestSchema, { domains });
      await expect(toolsService.checkDnsLeak!(request, fakeContext()))
        .rejects.toMatchObject({ message: expect.stringContaining("Maximum 20 domains") });
    } finally {
      if (prev === undefined) delete process.env.DNS_MANAGER_TOKEN;
      else process.env.DNS_MANAGER_TOKEN = prev;
    }
  });
});

describe("publishing editor validation", () => {
  test("parseArticleInput rejects non-UUID 36-char hex/hyphen strings with WorkflowError(400)", () => {
    let caught: unknown;
    try {
      parseArticleInput({
        pendingId: "------------------------------------",
        postId: null,
        locale: "en",
        slug: "valid-slug",
        title: "Valid Title",
        description: "",
        content: "",
        tags: [],
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(WorkflowError);
    expect((caught as WorkflowError).status).toBe(400);
    expect((caught as WorkflowError).code).toBe("invalid_request");
  });
});
