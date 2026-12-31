import { describe, expect, it, vi } from "vitest";
import { openAiChat } from "@/lib/openai";

function reply(body: unknown, ok = true, status = 200) {
  return vi.fn().mockResolvedValue({ ok, status, json: async () => body });
}

const base = {
  apiKey: "sk-test",
  messages: [{ role: "user", content: "hi" }],
  timeoutMs: 1_000,
  maxCompletionTokens: 50,
};

describe("openAiChat", () => {
  it("sends only parameters GPT-6 Luna accepts", async () => {
    const fetchImpl = reply({ choices: [{ message: { content: "{}" } }] });
    await openAiChat({
      ...base,
      json: true,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const sent = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(sent).toEqual({
      model: "gpt-6-luna",
      reasoning_effort: "none",
      max_completion_tokens: 50,
      response_format: { type: "json_object" },
      messages: base.messages,
    });
  });

  it("surfaces OpenAI's error message", async () => {
    const fetchImpl = reply({ error: { message: "No such model" } }, false, 404);
    await expect(
      openAiChat({ ...base, fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toThrow("No such model");
  });

  it("rejects an empty answer", async () => {
    const fetchImpl = reply({ choices: [{ message: { content: "" } }] });
    await expect(
      openAiChat({ ...base, fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toThrow("empty response");
  });
});
