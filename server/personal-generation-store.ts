import "server-only";
import { z } from "zod";
import { owner, privateRest } from "./personal-reflection-store";
import { creationSchema } from "@/lib/personal-creation";
import { blueprintSchema, chapterOutputSchema } from "@/lib/personal-generation";
import { chatJSON, type LlmResult } from "./llm";

const status = z.enum(["draft", "queued", "running", "failed", "ready", "cancelled"]);
const jobSummary = z.object({
  id: z.uuid(), status, stage: z.number(), story_id: z.uuid().nullable(),
  lease_until: z.string().nullable(),
});
const jobSchema = jobSummary.extend({
  creation: creationSchema, version: z.string(), lease: z.uuid().nullable(),
  blueprint: blueprintSchema.nullable(), candidate: chapterOutputSchema.nullable(),
  chapters: z.array(chapterOutputSchema), issues: z.array(z.string()).nullable(),
});
export type GenerationJob = z.infer<typeof jobSchema>;
export type GenerationSummary = z.infer<typeof jobSummary>;

export async function generationOverview(userId: string) {
  const [creditRows, jobRows] = await Promise.all([
    privateRest("personal_beta_credits?select=remaining&" + owner(userId)),
    privateRest("personal_generation_jobs?select=id,status,stage,story_id,lease_until&" + owner(userId) + "&order=updated_at.desc&limit=25"),
  ]);
  const [credit] = z.array(z.object({ remaining: z.number() })).parse(creditRows);
  return { eligible: Boolean(credit), remaining: credit?.remaining ?? 0, jobs: z.array(jobSummary).parse(jobRows) };
}

export async function readGeneration(userId: string, id: string) {
  const rows = await privateRest("personal_generation_jobs?select=*&" + owner(userId) + "&id=eq." + id);
  return z.array(jobSchema).parse(rows)[0];
}

export async function updateGeneration(userId: string, id: string, operation: string, payload: unknown = {}) {
  return privateRest("rpc/update_personal_generation", "POST",
    { owner_id: userId, job_id: id, operation, payload }) as Promise<Record<string, unknown>>;
}
export const publicJob = (value: unknown) => jobSummary.parse(value);
export const claimedJob = (value: unknown) => jobSchema.parse(value);

export async function privateModel<T>(
  userId: string, kind: "coach" | "profile" | "blueprint" | "chapter" | "audit" | "reflection",
  prompt: string, input: unknown, schema: z.ZodType<T>,
  options: { maxTokens?: number; timeoutMs: number; model?: string; structuredSchemaName?: string },
): Promise<LlmResult<T> | { ok: false; error: { code: "limited" } }> {
  const id = await privateRest("rpc/claim_personal_model_call", "POST", { owner_id: userId, call_kind: kind });
  if (typeof id !== "number" && typeof id !== "string") return { ok: false, error: { code: "limited" } };
  const start = Date.now();
  let result: LlmResult<T> | undefined;
  try {
    result = await chatJSON(prompt, JSON.stringify(input), {
      ...options, schema, temperature: kind === "audit" ? 0.2 : 0.65,
      enableThinking: false, maxAttempts: 1, privateContent: true,
    });
    return result;
  } finally {
    await privateRest("personal_model_usage?" + owner(userId) + "&id=eq." + id, "PATCH", {
      duration_ms: Date.now() - start, outcome: result?.ok ? "ok" : result?.error.code ?? "error",
      input_tokens: result?.usage?.input ?? null, output_tokens: result?.usage?.output ?? null,
    }).catch(() => undefined);
  }
}
