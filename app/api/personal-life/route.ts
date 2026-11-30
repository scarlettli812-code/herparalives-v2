import { sameBrowserOrigin } from "@/server/request-origin";
import { after } from "next/server";
import { z } from "zod";
import {
  buildReflectionFacts, REFLECTION_VERSION, reflectionNoteSchema, reflectionSchema, validateReflection,
} from "@/lib/personal-reflection";
import { INTENTIONS, needsSafetySupport, redact, redactFields } from "@/lib/personal-creation";
import { privateModel, updateGeneration } from "@/server/personal-generation-store";
import { currentSession } from "@/server/auth";
import { llmConfigured, reviewModel } from "@/server/llm";
import { PERSONAL_COACH_PROMPT } from "@/server/personal-coach-prompt";
import {
  claimReflection, createPrivateJourney, finishReflection, loadPrivateJourney, privateFragments, privateLibrary,
  reflectionStoreConfigured, updatePrivateJourney, updateStoryIntention,
} from "@/server/personal-reflection-store";

export const maxDuration = 120;
const response = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
const error = (message: string, status: number) => response({ message }, status);
const unavailable = () => error("私人故事存档暂不可用。", 503);
const unauthorized = () => error("请先登录账号。", 401);
const notFound = () => error("找不到这段私人旅程。", 404);
const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), storyId: z.uuid(), intention: z.union([z.literal(""), z.enum(INTENTIONS)]).optional(), awareness: z.string().trim().max(500).optional() }),
  z.object({ action: z.literal("delete_story"), storyId: z.uuid() }),
  z.object({ action: z.literal("enter"), journeyId: z.uuid(), consent: z.boolean() }),
  z.object({ action: z.literal("scene"), journeyId: z.uuid(), revision: z.number().int().min(0), index: z.number().int().min(1).max(20) }),
  z.object({ action: z.literal("feedback"), journeyId: z.uuid(), revision: z.number().int().min(1) }),
  z.object({ action: z.literal("review"), journeyId: z.uuid(), revision: z.number().int().min(1) }),
  z.object({ action: z.literal("choose"), journeyId: z.uuid(), revision: z.number().int().min(0), choiceId: z.string().min(1).max(150) }),
  z.object({ action: z.literal("generate"), journeyId: z.uuid(), consent: z.literal(true), includeNote: z.boolean().optional() }),
  z.object({ action: z.literal("note"), journeyId: z.uuid(), note: reflectionNoteSchema }),
  z.object({ action: z.literal("intention"), storyId: z.uuid(), intention: z.string().trim().min(1).max(240) }),
]);

export async function GET(request: Request) {
  try {
    const session = await currentSession();
    if (!session) return unauthorized();
    if (!reflectionStoreConfigured()) return unavailable();
    const params = new URL(request.url).searchParams;
    if (params.get("view") === "fragments") return response(await privateFragments(session.userId));
    const id = params.get("id");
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
  if (!sameBrowserOrigin(request)) return error("请求来源无效。", 403);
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
    if (body.action === "delete_story") {
      await updateGeneration(userId, body.storyId, "delete_story");
      return response({ deleted: true });
    }
    if (body.action === "start") {
      const created = await createPrivateJourney(userId, body.storyId, body.intention || undefined, body.awareness);
      return created ? response(created, 201) : notFound();
    }
    if (body.action === "intention") {
      const saved = await updateStoryIntention(userId, body.storyId, redact(body.intention));
      return saved ? response({ intention: saved.bundle.intention, bundle: saved.bundle }) : notFound();
    }
    const saved = await loadPrivateJourney(userId, body.journeyId);
    if (!saved) return notFound();
    const { bundle, journey } = saved;
    if (body.action === "enter" || body.action === "scene" || body.action === "feedback") {
      const filter = { revision: "eq." + journey.revision };
      let patch: Record<string, unknown>;
      if (body.action === "enter") {
        if (journey.started) return response({ journey });
        patch = { started: true, reflection_consent: body.consent };
      } else {
        if (body.revision !== journey.revision) return error("存档已更新，请重新加载后继续。", 409);
        if (body.action === "scene") {
          const current = buildReflectionFacts(bundle, journey.choice_ids).next;
          if (!current || body.index > current.fork.scenes.length)
            return error("这个场景暂不可读。", 400);
          if (body.index <= journey.scene_index) return response({ journey });
          patch = { scene_index: body.index };
        } else {
          patch = { last_feedback: body.revision };
        }
      }
      const next = await updatePrivateJourney(userId, journey.id, patch, filter);
      return next ? response({ journey: next }) : error("存档已更新，请重新加载。", 409);
    }
    if (body.action === "review") {
      const current = buildReflectionFacts(bundle, journey.choice_ids);
      const boundary = current.points.at(-1);
      if (body.revision !== journey.revision || boundary?.id === "start" ||
          boundary?.id !== current.steps.at(-1)?.chapterId ||
          current.next?.chapterIndex === bundle.story.chapters.findIndex(({ id }) => id === boundary?.id))
        return error("请重新加载后继续。", 409);
      const next = await updatePrivateJourney(userId, journey.id, { last_reviewed: journey.revision },
        { revision: "eq." + body.revision });
      return next ? response({ journey: next }) : notFound();
    }
    if (body.action === "choose") {
      if (journey.completed || journey.revision !== body.revision)
        return error("存档已更新，请重新加载后继续。", 409);
      const ids = [...journey.choice_ids, body.choiceId];
      let facts;
      try { facts = buildReflectionFacts(bundle, ids); }
      catch { return error("这个选择不属于当前故事节点。", 400); }
      const next = await updatePrivateJourney(userId, journey.id, {
        choice_ids: ids, revision: body.revision + 1, completed: Boolean(facts.ending), scene_index: 0, started: true,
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
    if (body.includeNote && needsSafetySupport(journey.reflection_note?.note))
      return error("如果你或他人现在可能受到伤害，请联系当地紧急服务或可以到场帮助你的可信任的人。可以先查看基础回望。", 422);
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
        const model = await privateModel(userId, "reflection", PERSONAL_COACH_PROMPT, redactFields({
          originalQuestion: bundle.originalQuestion, explorationTheme: bundle.explorationTheme,
          intention: bundle.intention, character: bundle.story.person, situation: bundle.story.situation,
          ending: facts.ending, trajectory: facts.points, evidence: facts.evidence,
          path: facts.steps.map(({ nodeId, chapterId, prompt, option, alternatives }) => ({
            nodeId, chapterId, prompt, option,
            alternatives: alternatives.map(({ id, text, gain, cost, unknown }) => ({ id, text, gain, cost, unknown })),
          })),
          ...(body.includeNote && journey.reflection_note?.note && { userNote: journey.reflection_note.note }),
        }), reflectionSchema, { timeoutMs: 90000, model: reviewModel(), structuredSchemaName: "personal_reflection" });
        if (model.ok) report = validateReflection(redactFields(model.data), facts);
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
