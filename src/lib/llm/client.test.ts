import { afterEach, describe, expect, test } from "bun:test";
import { callLlm, LlmClient, type LlmProfile } from "./client";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

function sse(events: unknown[]) {
  return new Response(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join("") + "data: [DONE]\n\n", {
    headers: { "content-type": "text/event-stream" },
  });
}

describe("DeepSeek tool requests", () => {
  test("omits unsupported tool_choice and passes reasoning through retries and tool rounds", async () => {
    const profile: LlmProfile = { id: "deepseek", name: "DeepSeek", type: "openai-completions", token: "test", baseUrl: "https://api.deepseek.com" };
    const requests: Array<{ tool_choice?: unknown; messages: Array<{ role: string; reasoning_content?: string; tool_calls?: unknown[] }> }> = [];
    const responses = [
      sse([{ choices: [{ delta: { reasoning_content: "first thought" } }] }, { choices: [{ delta: { content: "I should use a tool" } }] }]),
      sse([{ choices: [{ delta: { reasoning_content: "second thought" } }] }, { choices: [{ delta: { tool_calls: [{ index: 0, id: "call-1", function: { name: "complete", arguments: '{"value":"done"}' } }] } }] }]),
      sse([{ choices: [{ delta: { content: "Finished" } }] }]),
    ];
    globalThis.fetch = Object.assign(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(JSON.parse(String(init?.body)));
      return responses[requests.length - 1];
    }, { preconnect: originalFetch.preconnect });

    let completed = false;
    const client = new LlmClient({ profile, model: "deepseek-reasoner" });
    for await (const event of client.stream({
      messages: [{ role: "user", content: "Complete this entry" }],
      tools: [{ name: "complete", parameters: { type: "object", properties: { value: { type: "string" } }, required: ["value"] }, execute: () => { completed = true; return { accepted: true }; } }],
      isComplete: () => completed,
      maxIncompleteRetries: 1,
    })) { if (event.type === "done") break; }

    expect(completed).toBe(true);
    expect(requests).toHaveLength(3);
    expect(requests.every(request => !("tool_choice" in request))).toBe(true);
    expect(requests[1].messages.find(message => message.role === "assistant")?.reasoning_content).toBe("first thought");
    expect(requests[2].messages.find(message => message.tool_calls)?.reasoning_content).toBe("second thought");
  });

  test("keeps required tool choice for other OpenAI compatible providers", async () => {
    const profile: LlmProfile = { id: "other", name: "Other", type: "openai-completions", token: "test", baseUrl: "https://example.com" };
    let toolChoice: unknown;
    globalThis.fetch = Object.assign(async (_input: RequestInfo | URL, init?: RequestInit) => {
      toolChoice = JSON.parse(String(init?.body)).tool_choice;
      return Response.json({ choices: [{ message: { content: "done" } }] });
    }, { preconnect: originalFetch.preconnect });
    await callLlm({ profile, model: "other-model", messages: [{ role: "user", content: "test" }], toolChoice: "required" });
    expect(toolChoice).toBe("required");
  });

  test("replays reasoning items on a Responses API retry without forcing tool choice", async () => {
    const profile: LlmProfile = { id: "deepseek-responses", name: "DeepSeek Responses", type: "openai-responses", token: "test", baseUrl: "https://api.deepseek.com" };
    const requests: Array<{ tool_choice?: unknown; input: Array<{ type?: string; role?: string }> }> = [];
    const responses = [
      sse([{ type: "response.completed", response: { status: "completed", output: [
        { type: "reasoning", content: [{ type: "reasoning_text", text: "first thought" }] },
        { type: "message", role: "assistant", content: [{ type: "output_text", text: "I should use a tool" }] },
      ] } }]),
      sse([
        { type: "response.output_item.added", output_index: 0, item: { type: "function_call", call_id: "call-1", name: "complete" } },
        { type: "response.function_call_arguments.delta", output_index: 0, delta: '{"value":"done"}' },
        { type: "response.completed", response: { status: "completed", output: [{ type: "function_call", call_id: "call-1", name: "complete", arguments: '{"value":"done"}' }] } },
      ]),
      sse([{ type: "response.completed", response: { status: "completed", output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Finished" }] }] } }]),
    ];
    globalThis.fetch = Object.assign(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(JSON.parse(String(init?.body)));
      return responses[requests.length - 1];
    }, { preconnect: originalFetch.preconnect });

    let completed = false;
    const client = new LlmClient({ profile, model: "deepseek-flash" });
    for await (const event of client.stream({
      messages: [{ role: "user", content: "Complete this entry" }],
      tools: [{ name: "complete", parameters: { type: "object", properties: { value: { type: "string" } }, required: ["value"] }, execute: () => { completed = true; return { accepted: true }; } }],
      isComplete: () => completed,
      maxIncompleteRetries: 1,
    })) { if (event.type === "done") break; }

    expect(completed).toBe(true);
    expect(requests).toHaveLength(3);
    expect(requests.every(request => !("tool_choice" in request))).toBe(true);
    expect(requests[1].input.some(item => item.type === "reasoning")).toBe(true);
    expect(requests[2].input.some(item => item.type === "function_call")).toBe(true);
    expect(requests[2].input.some(item => item.type === "function_call_output")).toBe(true);
  });
});

describe("LLM client protocol and streaming edge cases", () => {
  test("merges consecutive tool results into a single user message for Claude", async () => {
    const profile: LlmProfile = { id: "claude", name: "Claude", type: "claude", token: "test", baseUrl: "https://api.anthropic.com" };
    const requests: Array<{ messages: Array<{ role: string; content: unknown }> }> = [];
    const responses = [
      Response.json({
        id: "msg_1",
        model: "claude-sonnet-4-5",
        stop_reason: "tool_use",
        content: [
          { type: "tool_use", id: "toolu_1", name: "first", input: { a: 1 } },
          { type: "tool_use", id: "toolu_2", name: "second", input: { b: 2 } },
        ],
      }),
      Response.json({
        id: "msg_2",
        model: "claude-sonnet-4-5",
        stop_reason: "end_turn",
        content: [{ type: "text", text: "All done" }],
      }),
    ];
    globalThis.fetch = Object.assign(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(JSON.parse(String(init?.body)));
      return responses[requests.length - 1];
    }, { preconnect: originalFetch.preconnect });

    const client = new LlmClient({ profile, model: "claude-sonnet-4-5" });
    const result = await client.call({
      messages: [{ role: "user", content: "Run both tools" }],
      tools: [
        { name: "first", parameters: { type: "object", properties: {} }, execute: () => ({ ok: 1 }) },
        { name: "second", parameters: { type: "object", properties: {} }, execute: () => ({ ok: 2 }) },
      ],
    });

    expect(result.text).toBe("All done");
    expect(requests).toHaveLength(2);
    const secondTurnMessages = requests[1].messages;
    expect(secondTurnMessages).toHaveLength(3);
    expect(secondTurnMessages[0].role).toBe("user");
    expect(secondTurnMessages[1].role).toBe("assistant");
    expect(secondTurnMessages[2]).toEqual({
      role: "user",
      content: [
        { type: "tool_result", tool_use_id: "toolu_1", content: '{"ok":1}' },
        { type: "tool_result", tool_use_id: "toolu_2", content: '{"ok":2}' },
      ],
    });
  });

  test("returns final response instead of crashing when incomplete retry hits maxToolRounds in call()", async () => {
    const profile: LlmProfile = { id: "openai", name: "OpenAI", type: "openai-completions", token: "test", baseUrl: "https://api.openai.com" };
    let calls = 0;
    globalThis.fetch = Object.assign(async () => {
      calls++;
      return Response.json({ choices: [{ message: { content: `attempt-${calls}` }, finish_reason: "stop" }] });
    }, { preconnect: originalFetch.preconnect });

    const client = new LlmClient({ profile, model: "gpt-4o", maxToolRounds: 1 });
    const result = await client.call({
      messages: [{ role: "user", content: "Complete" }],
      isComplete: () => false,
      maxIncompleteRetries: 5,
    });

    expect(calls).toBe(2);
    expect(result.text).toBe("attempt-2");
  });

  test("emits done event when incomplete retry hits maxToolRounds in stream()", async () => {
    const profile: LlmProfile = { id: "openai", name: "OpenAI", type: "openai-completions", token: "test", baseUrl: "https://api.openai.com" };
    let calls = 0;
    globalThis.fetch = Object.assign(async () => {
      calls++;
      return sse([{ choices: [{ delta: { content: `stream-${calls}` }, finish_reason: "stop" }] }]);
    }, { preconnect: originalFetch.preconnect });

    const client = new LlmClient({ profile, model: "gpt-4o", maxToolRounds: 1 });
    const events: Array<{ type: string; text?: string }> = [];
    for await (const event of client.stream({
      messages: [{ role: "user", content: "Complete" }],
      isComplete: () => false,
      maxIncompleteRetries: 5,
    })) {
      events.push(event.type === "done" ? { type: "done", text: event.response.text } : { type: event.type });
    }

    expect(calls).toBe(2);
    expect(events[events.length - 1]).toEqual({ type: "done", text: "stream-2" });
  });

  test("flushes trailing SSE block without final blank line and preserves openai-completions finishReason", async () => {
    const profile: LlmProfile = { id: "openai", name: "OpenAI", type: "openai-completions", token: "test", baseUrl: "https://api.openai.com" };
    const body = [
      `data: ${JSON.stringify({ choices: [{ delta: { content: "Hello" }, finish_reason: null }] })}`,
      "",
      `data: ${JSON.stringify({ choices: [{ delta: { content: " world" }, finish_reason: "length" }] })}`,
      "",
      `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 } })}`,
    ].join("\n"); // Intentionally omits trailing \n\n
    globalThis.fetch = Object.assign(
      async () => new Response(body, { headers: { "content-type": "text/event-stream" } }),
      { preconnect: originalFetch.preconnect }
    );

    let doneResponse: { text: string; finishReason?: string; usage?: { totalTokens?: number } } | undefined;
    for await (const event of callLlm({
      profile,
      model: "gpt-4o",
      stream: true,
      messages: [{ role: "user", content: "Hi" }],
    })) {
      if (event.type === "done") doneResponse = event.response;
    }

    expect(doneResponse?.text).toBe("Hello world");
    expect(doneResponse?.finishReason).toBe("length");
    expect(doneResponse?.usage?.totalTokens).toBe(30);
  });

  test("cancels and releases SSE reader when consumer breaks early", async () => {
    const profile: LlmProfile = { id: "openai", name: "OpenAI", type: "openai-completions", token: "test", baseUrl: "https://api.openai.com" };
    let cancelled = false;
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: "first" } }] })}\n\n`));
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: "second" } }] })}\n\n`));
      },
      cancel() {
        cancelled = true;
      },
    });
    globalThis.fetch = Object.assign(
      async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
      { preconnect: originalFetch.preconnect }
    );

    const seen: string[] = [];
    for await (const event of callLlm({
      profile,
      model: "gpt-4o",
      stream: true,
      messages: [{ role: "user", content: "Hi" }],
    })) {
      if (event.type === "text_delta") {
        seen.push(event.text);
        break;
      }
    }

    expect(seen).toEqual(["first"]);
    expect(cancelled).toBe(true);
    expect(stream.locked).toBe(false);
  });
});
