const CHAT_COMPLETIONS_URL = "https://api.openai.com/v1/chat/completions";

/** Vision + text model behind Scan Label and the Discover summary. */
export const OPENAI_MODEL = "gpt-6-luna";

type OpenAiChatResponse = {
  choices?: Array<{
    message?: { content?: string | null };
  }>;
  error?: { message?: string };
};

/**
 * One chat completion, returned as text. Reasoning is off so the token cap and
 * latency cover only the answer. Temperature stays at its default, the only
 * value GPT-6 Luna accepts at every reasoning effort.
 */
export async function openAiChat(input: {
  apiKey: string;
  messages: unknown[];
  timeoutMs: number;
  maxCompletionTokens: number;
  json?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const res = await fetchImpl(CHAT_COMPLETIONS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(input.timeoutMs),
    body: JSON.stringify({
      model: OPENAI_MODEL,
      reasoning_effort: "none",
      max_completion_tokens: input.maxCompletionTokens,
      ...(input.json ? { response_format: { type: "json_object" } } : {}),
      messages: input.messages,
    }),
  });

  const body = (await res.json()) as OpenAiChatResponse;
  if (!res.ok) {
    throw new Error(
      body.error?.message ?? `OpenAI request failed (${res.status})`,
    );
  }

  const content = body.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("OpenAI returned an empty response");
  }
  return content;
}
