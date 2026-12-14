// INFO: the response schemas of the three AI providers' model-list and generation requests (Claude, ChatGPT, Gemini), from .claude/loop/ai-provider-docs-182.md; they declare only the fields the model lists and the replies read and are lenient on purpose: an unknown key is stripped, a field the docs only summarize is optional (ADR 039).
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

// Generation responses. Every field is optional where the docs only summarize it or do not state it.
export const claudeMessageSchema = z.object({
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })).default([]),
  stop_reason: z.string().nullable().optional(),
});
export type ClaudeMessage = z.infer<typeof claudeMessageSchema>;

export const openAiResponseSchema = z.object({
  status: z.string().nullable().optional(),
  incomplete_details: z.unknown().optional(),
  output: z
    .array(
      z.object({
        type: z.string(),
        content: z
          .array(
            z.object({
              type: z.string(),
              text: z.string().optional(),
              refusal: z.string().optional(),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
});
export type OpenAiResponse = z.infer<typeof openAiResponseSchema>;

export const geminiInteractionSchema = z.object({
  status: z.string().nullable().optional(),
  steps: z
    .array(
      z.object({
        type: z.string(),
        content: z.array(z.object({ type: z.string(), text: z.string().optional() })).default([]),
      }),
    )
    .default([]),
});
export type GeminiInteraction = z.infer<typeof geminiInteractionSchema>;
