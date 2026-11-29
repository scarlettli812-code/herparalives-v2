import "server-only";
import { z } from "zod";
import { buildReflectionFacts, personalJourneyFragments, personalStorySchema, reflectionNoteSchema, type Reflection } from "@/lib/personal-reflection";

import { emptyDimensionState } from "@/lib/dimensions";

const projection = "id,story_id,choice_ids,revision,completed,reflection,reflection_version,reflection_status,reflection_started_at,reflection_attempts,reflection_note,intention,last_reviewed,last_feedback,scene_index,started,reflection_consent";
const privateJourney = z.object({
  id: z.uuid(),
  story_id: z.uuid(),
  choice_ids: z.array(z.string()).max(32),
  revision: z.number().int(),
  completed: z.boolean(),
  reflection: z.unknown(),
  reflection_version: z.number().nullable(),
  reflection_status: z.enum(["idle", "generating", "ready", "failed"]),
  reflection_started_at: z.string().nullable(),
  reflection_attempts: z.number(),
  reflection_note: reflectionNoteSchema.nullable(),
  intention: z.string().nullable(),
  last_reviewed: z.number().int(),
  last_feedback: z.number().int(),
  scene_index: z.number().int(),
  started: z.boolean(),
  reflection_consent: z.boolean(),
});
const storedStory = z.object({ id: z.uuid(), bundle: personalStorySchema });

export type PrivateJourney = z.infer<typeof privateJourney>;

export function reflectionStoreConfigured() {
  return Boolean(process.env.SUPABASE_URL && (process.env.SUPABASE_PERSONAL_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY));
}

export async function privateRest(path: string, method = "GET", body?: unknown) {
  const key = (process.env.SUPABASE_PERSONAL_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  const root = new URL(process.env.SUPABASE_URL ?? "");
  if (!key || (root.protocol !== "https:" && !root.origin.startsWith("http://127.0.0.1:")) ||
      root.username || root.password) throw new Error("Database unavailable");
  const response = await fetch(root.origin + "/rest/v1/" + path, {
    method,
    headers: {
      apikey: key,
      ...(!key.startsWith("sb_secret_") && { Authorization: "Bearer " + key }),
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
    cache: "no-store",
    signal: AbortSignal.timeout(8500),
  });
  if (!response.ok) throw new Error("Database unavailable");
  return response.json() as Promise<unknown>;
}

export const owner = (userId: string) => "user_id=eq." + encodeURIComponent(userId);

const libraryJourney = z.object({
  id: z.uuid(),
  story_id: z.uuid(),
  completed: z.boolean(),
  reflection_status: privateJourney.shape.reflection_status,
  choice_ids: z.array(z.string()).default([]),
  started: z.boolean().default(false),
});

export async function privateLibrary(userId: string) {
  const [stories, journeys] = await Promise.all([
    privateRest("personal_stories?select=id,bundle&" + owner(userId) + "&order=created_at.desc&limit=20"),
    privateRest("personal_journeys?select=id,story_id,completed,reflection_status,choice_ids,started&" + owner(userId) + "&order=created_at.desc&limit=50"),
  ]);
  const storyRows = z.array(storedStory).parse(stories);
  const journeyRows = z.array(libraryJourney).parse(journeys);
  const bundles = new Map(storyRows.map((row) => [row.id, row.bundle]));
  const current = journeyRows.find((journey) => !journey.completed) ?? journeyRows[0];
  const bundle = current && bundles.get(current.story_id);
  let resume;
  if (current && bundle) {
    let chapterIndex = 0;
    let forkIndex = 0;
    let chapterTitle = bundle.story.chapters[0]?.title ?? "";
    try {
      const facts = buildReflectionFacts(bundle, current.choice_ids);
      const position = facts.next;
      chapterIndex = position?.chapterIndex ?? Math.max(0, bundle.story.chapters.length - 1);
      forkIndex = position?.forkIndex ?? 0;
      chapterTitle = bundle.story.chapters[chapterIndex]?.title ?? chapterTitle;
    } catch { /* A damaged path still shows the story card. */ }
    const line = current.completed ? "已经读完" : !current.started ? "还没开始读" : "可以接着读";
    resume = {
      journeyId: current.id, storyId: current.story_id, name: bundle.story.card.name,
      title: bundle.story.card.tagline, chapterTitle, chapterIndex, forkIndex,
      chapterCount: bundle.story.chapters.length, completed: current.completed, started: current.started, line,
    };
  }
  return {
    stories: storyRows.map(({ id, bundle: item }) => ({ id, name: item.story.card.name, title: item.story.card.tagline })),
    journeys: journeyRows.map(({ id, story_id, completed, reflection_status }) => ({ id, story_id, completed, reflection_status })),
    ...(resume && { resume }),
  };
}

const fragmentJourney = z.object({
  id: z.uuid(),
  choice_ids: z.array(z.string()).max(32),
  personal_stories: z.object({ bundle: personalStorySchema }),
});

export async function privateFragments(userId: string) {
  const fragments = emptyDimensionState();
  let after = "";
  for (;;) {
    const rows = await privateRest(
      "personal_journeys?select=id,choice_ids,personal_stories!inner(bundle)&" + owner(userId) +
      "&personal_stories." + owner(userId) + "&revision=gte.1&order=id.asc&limit=50" +
      (after ? "&id=gt." + after : ""),
    );
    const page = z.array(z.unknown()).parse(rows);
    for (const row of page) {
      const journey = fragmentJourney.safeParse(row);
      if (!journey.success) continue;
      try {
        const { choice_ids, personal_stories } = journey.data;
        for (const dimension of personalJourneyFragments(personal_stories.bundle, choice_ids)) fragments[dimension]++;
      } catch { /* An invalid saved path does not remove fragments from other stories. */ }
    }
    if (page.length < 50) return { fragments };
    after = z.object({ id: z.uuid() }).parse(page.at(-1)).id;
  }
}

export async function updateStoryIntention(userId: string, storyId: string, intention: string) {
  const story = await loadPrivateStory(userId, storyId);
  if (!story) return;
  const bundle = personalStorySchema.parse({
    ...story.bundle,
    intention,
    story: {
      ...story.bundle.story,
      card: { ...story.bundle.story.card, question: intention },
      situation: { ...story.bundle.story.situation, wants: intention },
    },
  });
  const rows = await privateRest("personal_stories?select=id,bundle&id=eq." + storyId + "&" + owner(userId), "PATCH", { bundle });
  return z.array(storedStory).parse(rows)[0];
}

export async function loadPrivateStory(userId: string, id: string) {
  const rows = await privateRest("personal_stories?select=id,bundle&id=eq." + id + "&" + owner(userId) + "&limit=1");
  return z.array(storedStory).parse(rows)[0];
}

export async function loadPrivateJourney(userId: string, id: string) {
  const rows = await privateRest("personal_journeys?select=" + projection + "&id=eq." + id + "&" + owner(userId) + "&limit=1");
  const journey = z.array(privateJourney).parse(rows)[0];
  if (!journey) return;
  const story = await loadPrivateStory(userId, journey.story_id);
  if (story) return { journey, bundle: story.bundle };
}

export async function createPrivateJourney(userId: string, storyId: string, intention?: string, awareness?: string) {
  if (!await loadPrivateStory(userId, storyId)) return;
  const rows = await privateRest("personal_journeys?select=id", "POST", {
    user_id: userId, story_id: storyId, intention,
    ...(awareness && { reflection_note: { agreement: null, selectedPrompt: null, note: awareness } }),
  });
  return z.array(privateJourney.pick({ id: true })).parse(rows)[0];
}

export async function updatePrivateJourney(userId: string, id: string, patch: Record<string, unknown>, filter: Record<string, string> = {}) {
  const query = new URLSearchParams({ select: projection, id: "eq." + id, ...filter });
  const rows = await privateRest("personal_journeys?" + owner(userId) + "&" + query, "PATCH", patch);
  return z.array(privateJourney).parse(rows)[0];
}

export async function claimReflection(userId: string, journeyId: string, version: number) {
  return z.uuid().nullable().parse(await privateRest("rpc/claim_personal_reflection", "POST",
    { owner_id: userId, journey_id: journeyId, requested_version: version }));
}

export async function finishReflection(userId: string, journey: PrivateJourney, report: Reflection | undefined) {
  return updatePrivateJourney(userId, journey.id, {
    reflection_status: report ? "ready" : "failed",
    ...(report && { reflection: report }),
  }, {
    reflection_status: "eq.generating",
    reflection_started_at: "eq." + journey.reflection_started_at,
  });
}
