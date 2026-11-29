import { after } from "next/server";
import { z } from "zod";
import {
  buildReflectionFacts, REFLECTION_VERSION, reflectionNoteSchema, reflectionSchema, validateReflection,
} from "@/lib/personal-reflection";
import { currentSession } from "@/server/auth";
import { chatJSON, llmConfigured } from "@/server/llm";
import { PERSONAL_COACH_PROMPT } from "@/server/personal-coach-prompt";
import {
  claimReflection, createPrivateJourney, finishReflection, loadPrivateJourney, privateLibrary,
  reflectionStoreConfigured, updatePrivateJourney,
} from "@/server/personal-reflection-store";

export const maxDuration = 120;
const response = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
const error = (message: string, status: number) => response({ message }, status);
const unavailable = () => error("私人故事存档暂不可用。", 503);
const unauthorized = () => error("请先登录账号。", 401);
const notFound = () => error("找不到这段私人旅程。", 404);
const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), storyId: z.uuid() }),
  z.object({ action: z.literal("choose"), journeyId: z.uuid(), revision: z.number().int().min(0), choiceId: z.string().min(1).max(150) }),
  z.object({ action: z.literal("generate"), journeyId: z.uuid(), consent: z.literal(true), includeNote: z.boolean().optional() }),
  z.object({ action: z.literal("note"), journeyId: z.uuid(), note: reflectionNoteSchema }),
]);

export async function GET(request: Request) {
  try {
    const session = await currentSession();
    if (!session) return unauthorized();
    if (!reflectionStoreConfigured()) return unavailable();
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return response(await privateLibrary(session.userId));
    const parsedId = z.uuid().safeParse(id);
    if (!parsedId.success) return notFound();
    const saved = await loadPrivateJourney(session.userId, parsedId.data);
    if (!saved) return notFound();
    return response(saved);
  } catch {
    return unavailable();
  }
}

export async function POST(request: Request) {
  const destination = new URL(request.url);
  const origin = request.headers.get("origin");
  const host = request.headers.get("host") ?? destination.host;
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      (origin !== destination.origin && origin !== destination.protocol + "//" + host)) {
    return error("请求来源无效。", 403);
  }
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return error("提交格式无效。", 415);
  try {
    const session = await currentSession();
    if (!session) return unauthorized();
    if (!reflectionStoreConfigured()) return unavailable();
    const raw = await request.text();
    if (raw.length > 12000) return error("提交内容太长。", 413);
    const parsed = bodySchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return error("请检查提交内容。", 400);
    const body = parsed.data;
    const userId = session.userId;
    if (body.action === "start") {
      const created = await createPrivateJourney(userId, body.storyId);
      return created ? response(created, 201) : notFound();
    }
    const saved = await loadPrivateJourney(userId, body.journeyId);
    if (!saved) return notFound();
    const { bundle, journey } = saved;
    if (body.action === "choose") {
      if (journey.completed || journey.revision !== body.revision)
        return error("存档已更新，请重新加载后继续。", 409);
      const ids = [...journey.choice_ids, body.choiceId];
      let facts;
      try { facts = buildReflectionFacts(bundle, ids); }
      catch { return error("这个选择不属于当前故事节点。", 400); }
      const next = await updatePrivateJourney(userId, journey.id, {
        choice_ids: ids, revision: body.revision + 1, completed: Boolean(facts.ending),
      }, { revision: "eq." + body.revision, completed: "eq.false" });
      return next ? response({ journey: next }) : error("存档已更新，请重新加载后继续。", 409);
    }
    if (!journey.completed) return error("完成故事后可以查看回望。", 409);
    const facts = buildReflectionFacts(bundle, journey.choice_ids);
    if (!facts.ending) return error("当前存档尚未抵达结局。", 409);
    if (body.action === "note") {
      const report = validateReflection(journey.reflection, facts);
      if (body.note.selectedPrompt !== null && !report?.reflectionPrompts[body.note.selectedPrompt])
        return error("所选的探索问题已更新。", 400);
      const next = await updatePrivateJourney(userId, journey.id, { reflection_note: body.note });
      return next ? response({ journey: next }) : notFound();
    }

    if (journey.reflection_status === "ready" && journey.reflection_version === REFLECTION_VERSION &&
        validateReflection(journey.reflection, facts)) return response({ status: "ready" });
    if (!llmConfigured()) return error("深度回望暂不可用。你仍可以查看完整的基础回望。", 503);
    const claimed = await claimReflection(userId, journey.id, REFLECTION_VERSION);
    if (!claimed) {
      const running = journey.reflection_status === "generating" && journey.reflection_started_at &&
        Date.now() - Date.parse(journey.reflection_started_at) < 180000;
      return running ? response({ status: "generating" }, 202) :
        error("生成请求较多，或已达本次旅程的重试上限。", 429);
    }
    const current = await loadPrivateJourney(userId, journey.id);
    if (!current) return notFound();
    after(async () => {
      let report;
      try {
        const model = await chatJSON(PERSONAL_COACH_PROMPT, JSON.stringify({
          originalQuestion: bundle.originalQuestion, explorationTheme: bundle.explorationTheme,
          intention: bundle.intention, character: bundle.story.person, situation: bundle.story.situation,
          ending: facts.ending, trajectory: facts.points, evidence: facts.evidence,
          path: facts.steps.map(({ nodeId, chapterId, prompt, option, alternatives }) => ({
            nodeId, chapterId, prompt, option,
            alternatives: alternatives.map(({ id, text, gain, cost, unknown }) => ({ id, text, gain, cost, unknown })),
          })),
          ...(body.includeNote && journey.reflection_note?.note && { userNote: journey.reflection_note.note }),
        }), {
          schema: reflectionSchema, temperature: 0.5, maxAttempts: 1,
          timeoutMs: 90000, maxTokens: 4300, enableThinking: false, privateContent: true,
        });
        if (model.ok) report = validateReflection(model.data, facts);
      } catch {
        // Provider and validation details can include private material.
      }
      try { await finishReflection(userId, current.journey, report); }
      catch { /* A stale generating job becomes retryable. */ }
    });
    return response({ status: "generating" }, 202);
  } catch (cause) {
    if (cause instanceof SyntaxError) return error("提交内容无效。", 400);
    return unavailable();
  }
}
