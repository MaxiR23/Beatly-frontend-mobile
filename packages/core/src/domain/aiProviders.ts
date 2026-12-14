// INFO: the response schemas of the three AI providers' model-list requests (Claude, ChatGPT, Gemini), from .claude/loop/ai-provider-docs-182.md; they declare only the fields the model lists read and are lenient on purpose: an unknown key is stripped, a field the docs only summarize is optional (ADR 039).
import { z } from "zod";

export const claudeModelsSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      display_name: z.string().optional(),
      lifecycle: z.string().optional(),
    }),
  ),
});
export type ClaudeModels = z.infer<typeof claudeModelsSchema>;

export const openAiModelsSchema = z.object({
  data: z.array(z.object({ id: z.string() })),
});
export type OpenAiModels = z.infer<typeof openAiModelsSchema>;

// An absent `models` is an empty list.
export const geminiModelsSchema = z.object({
  models: z
    .array(
      z.object({
        name: z.string(),
        displayName: z.string().optional(),
        supportedGenerationMethods: z.array(z.string()).optional(),
      }),
    )
    .default([]),
});
export type GeminiModels = z.infer<typeof geminiModelsSchema>;
