import { z } from "zod";
import { DIMENSIONS, emptyDimensionState } from "./dimensions.ts";
import { firstFork, findFork, linearNext, chooseEnding, earnedFragments } from "./journey.ts";
import { PORTRAITS } from "./personal-creation.ts";
import { personalStoryContentSchema } from "./story-schema.ts";

export const REFLECTION_VERSION = 1;
const id = z.string().min(1).max(150);
const copy = z.string().trim().min(1).max(1000);

export const personalStorySchema = z.object({
  story: personalStoryContentSchema,
  originalQuestion: copy,
  explorationTheme: copy,
  intention: copy,
  portrait: z.enum(PORTRAITS).default("tarot"),
});

export type PersonalStory = z.infer<typeof personalStorySchema>;

const refs = z.array(id).min(1).max(6).refine((xs) => new Set(xs).size === xs.length);
export const reflectionSchema = z.strictObject({
  reflectionTitle: copy,
  narrativeSummary: copy,
  turningPoints: z.array(z.strictObject({ choiceId: id, meaning: copy })).min(2).max(3),
  trendInterpretation: z.strictObject({
    dimensions: z.array(z.enum(DIMENSIONS)).length(2).refine(([a, b]) => a !== b),
    chapters: z.array(id).min(1).max(3),
    text: copy,
  }),
  insights: z.array(z.strictObject({ title: copy, analysis: copy, otherReading: copy, evidence: refs })).min(2).max(3),
  valueTensions: z.array(z.strictObject({ firstValue: copy, secondValue: copy, tension: copy, evidence: refs })).min(1).max(3),
  unresolved: z.strictObject({
    context: copy,
    constraints: z.array(copy).min(1).max(3),
    assumptions: z.array(copy).min(1).max(3),
    agency: z.array(copy).min(1).max(3),
    external: z.array(copy).min(1).max(3),
    explore: z.array(copy).min(1).max(3),
  }),
  alternativePaths: z.strictObject({
    choiceId: id,
    unchosenId: id,
    chosenValue: copy,
    unchosenValue: copy,
    hypothetical: copy,
    prerequisite: copy,
  }),
  realLifeBridge: copy,
  reflectionPrompts: z.array(z.strictObject({ question: copy, evidence: refs })).min(2).max(4),
  closingMessage: copy,
});
export type Reflection = z.infer<typeof reflectionSchema>;

export function buildReflectionFacts(bundle: PersonalStory, ids: string[]) {
  const { story } = bundle;
  let node = firstFork(story);
  const seen = new Set<string>();
  const flags = new Set<string>();
  const totals = emptyDimensionState();
  const points = [{ id: "start", label: "起点", values: { ...totals }, choices: [] as string[] }];
  let chapterChoices: string[] = [];
  const steps = ids.map((choiceId) => {
    if (!node || seen.has(node.fork.id)) throw new Error("Invalid journey");
    const { fork, chapterIndex } = node;
    const chapter = story.chapters[chapterIndex];
    const option = fork.options.find((candidate) => candidate.id === choiceId);
    if (!option) throw new Error("Invalid choice");
    seen.add(fork.id);
    const echoes = fork.echoes.filter(({ ifFlag }) => flags.has(ifFlag));
    option.sets.forEach((flag) => flags.add(flag));
    const next = option.next ? findFork(story, option.next) : linearNext(story, node);
    if (option.next && !next) throw new Error("Broken story jump");
    chapterChoices.push(option.text);
    for (const dim of DIMENSIONS) totals[dim] += option.deltas[dim] ?? 0;
    if (!next || next.chapterIndex !== chapterIndex) {
      points.push({ id: chapter.id, label: chapter.title, values: { ...totals }, choices: chapterChoices });
      chapterChoices = [];
    }
    node = next;
    return {
      nodeId: fork.id, chapterId: chapter.id, chapter: chapter.title, prompt: fork.prompt,
      option, echoes, alternatives: fork.options.filter((candidate) => candidate.id !== choiceId),
    };
  });
  const evidence = steps.flatMap(({ nodeId, chapterId, chapter, option, echoes }) => [
    { id: option.id, nodeId, choiceId: option.id, chapterId, chapter, kind: "choice", text: option.text },
    ...(option.outcome ? [{
      id: nodeId + ":outcome", nodeId, choiceId: option.id, chapterId, chapter, kind: "outcome", text: option.outcome,
    }] : []),
    ...echoes.map((echo, index) => ({
      id: nodeId + ":echo:" + index, nodeId,
      choiceId: steps.find((past) => past.option.sets.includes(echo.ifFlag))?.option.id ?? option.id,
      chapterId, chapter, kind: "echo", text: echo.text,
    })),
  ]);
  const ending = node ? undefined : chooseEnding(story, steps.map(({ option }) => option));
  return { steps, evidence, points, ending, next: node as ReturnType<typeof firstFork> };
}
export type ReflectionFacts = ReturnType<typeof buildReflectionFacts>;

export function personalJourneyFragments(bundle: PersonalStory, choiceIds: string[]) {
  const { steps } = buildReflectionFacts(bundle, choiceIds);
  return earnedFragments(bundle.story, steps.map(({ option }) => option));
}

export function validateReflection(value: unknown, facts: ReflectionFacts) {
  const result = reflectionSchema.safeParse(value);
  if (!result.success || !facts.ending) return;
  const report = result.data;
  const evidence = new Map(facts.evidence.map((item) => [item.id, item]));
  const choices = new Map(facts.steps.map((item) => [item.option.id, item]));
  const alternative = choices.get(report.alternativePaths.choiceId);
  const trendChapters = new Set(facts.points.map((p) => p.id));
  if (!alternative?.alternatives.some((option) => option.id === report.alternativePaths.unchosenId) ||
      !report.trendInterpretation.chapters.every((chapter) => chapter !== "start" && trendChapters.has(chapter)) ||
      !report.turningPoints.every((item) => choices.has(item.choiceId)) ||
      new Set(report.turningPoints.map((item) => item.choiceId)).size !== report.turningPoints.length) return;
  for (const item of [...report.insights, ...report.valueTensions, ...report.reflectionPrompts]) {
    if (!item.evidence.every((ref) => evidence.has(ref))) return;
  }
  for (const { evidence: ids } of report.insights) {
    const items = ids.map((ref) => evidence.get(ref)!);
    const citedChoices = items.filter((item) => item.kind === "choice");
    const comparesChapters = new Set(citedChoices.map((item) => item.chapterId)).size >= 2;
    const connectsConsequence = citedChoices.some((choice) =>
      items.some((item) => item.kind !== "choice" && item.choiceId === choice.choiceId)
    );
    if (!comparesChapters && !connectsConsequence) return;
  }
  return report;
}

export const reflectionNoteSchema = z.object({
  agreement: z.enum(["agree", "partly", "disagree"]).nullable(),
  note: z.string().max(2000),
  selectedPrompt: z.number().int().min(0).max(3).nullable(),
});
export type ReflectionNote = z.infer<typeof reflectionNoteSchema>;
