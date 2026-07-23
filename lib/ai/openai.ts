import { createOpenAI } from "@ai-sdk/openai";

export function createOpenAIProvider() {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    throw new Error("Missing OPENAI_API_KEY environment variable");
  }

  return createOpenAI({ apiKey });
}
