import { z } from "zod";
import { chapterSchema, endingSchema } from "./story-schema.ts";
import type { Creation } from "./personal-creation.ts";
import { adaptPersonalPremise } from "./personal-coach.ts";
import { personalStorySchema, type PersonalStory } from "./personal-reflection.ts";

export const GENERATION_VERSION = "personal-v1.0.0";
const copy = z.string().trim().min(1).max(800);
export const blueprintSchema = z.object({
  title: copy,
  conflict: copy,
  closingQuestion: copy,
  routes: z.array(copy).length(3),
  chapters: z.array(z.object({
    title: copy, timeline: copy, sharedFacts: copy, events: copy, continuity: copy, payoff: copy,
  })).length(5),
  endings: z.array(endingSchema.extend({ text: copy, title: copy, gains: z.array(copy).min(1),
    losses: z.array(copy).min(1), unresolved: z.array(copy).min(1) })).length(5),
});
export type Blueprint = z.infer<typeof blueprintSchema>;

export const chapterOutputSchema = chapterSchema.extend({
  title: copy, coachDefault: copy,
  forks: z.array(chapterSchema.shape.forks.element.extend({
    scenes: z.array(copy).min(1).max(5), prompt: copy,
    options: z.array(chapterSchema.shape.forks.element.shape.options.element.extend({
      text: copy, intent: copy, gain: copy, cost: copy, unknown: copy, outcome: copy, reason: copy,
    })).length(3),
  })).length(4),
});
export type GeneratedChapter = z.infer<typeof chapterOutputSchema>;

const locations = ["entry", "a", "b", "merge"] as const;
export const forkId = (chapter: number, position: typeof locations[number]) => `c${chapter + 1}-${position}`;
export const optionId = (chapter: number, position: typeof locations[number], option: number) =>
  `${forkId(chapter, position)}-${option + 1}`;
export const optionFlag = (chapter: number, position: typeof locations[number], option: number) =>
  optionId(chapter, position, option).replaceAll("-", "_");
export const endingRequirements = [
  ["c1_entry_1", "c5_merge_1"],
  ["c1_entry_2", "c5_merge_2"],
  ["c1_entry_3", "c5_merge_3"],
  ["c5_merge_3"],
  [],
];
export function graphContract(chapter: number) {
  return locations.map((position) => ({
    id: forkId(chapter, position),
    options: [0, 1, 2].map((index) => ({
      id: optionId(chapter, position, index),
      sets: [optionFlag(chapter, position, index)],
      next: position === "entry" ? forkId(chapter, index === 1 ? "b" : "a")
        : position !== "merge" ? forkId(chapter, "merge")
        : chapter < 4 ? forkId(chapter + 1, "entry") : undefined,
    })),
  }));
}

export function validBlueprint(blueprint: Blueprint) {
  const titles = new Set(blueprint.endings.map(({ title }) => title));
  return titles.size === 5 && blueprint.endings.every((ending, index) =>
    ending.id === `ending-${index + 1}` && ending.fallback === (index === 4) &&
    JSON.stringify(ending.requires) === JSON.stringify(endingRequirements[index]));
}

export function validChapter(chapter: GeneratedChapter, index: number) {
  const graph = graphContract(index);
  if (chapter.id !== `chapter-${index + 1}`) return false;
  return chapter.forks.every((fork, forkIndex) => {
    const contract = graph[forkIndex];
    const earlier = Array.from({ length: index }, (_, chapterIndex) => graphContract(chapterIndex)).flat();
    if (forkIndex > 0) earlier.push(graph[0]);
    if (forkIndex === 3) earlier.push(graph[1], graph[2]);
    const available = new Set(earlier.flatMap((entry) => entry.options.flatMap(({ sets }) => sets)));
    return fork.id === contract.id &&
      new Set(fork.options.map(({ text }) => text)).size === 3 &&
      new Set(fork.options.map(({ outcome }) => outcome)).size === 3 &&
      new Set(fork.echoes.map(({ ifFlag }) => ifFlag)).size === fork.echoes.length &&
      fork.echoes.every(({ ifFlag, text }) => available.has(ifFlag) && Boolean(text.trim())) &&
      fork.options.every((option, optionIndex) => {
        const expected = contract.options[optionIndex];
        const strongest = option.deltas[option.dimension] ?? 0;
        return option.id === expected.id && option.next === expected.next &&
          option.sets.length === 1 && option.sets[0] === expected.sets[0] &&
          (option.direction === "up" ? strongest > 0 : strongest < 0) &&
          Object.values(option.deltas).every((value) => Math.abs(value) <= Math.abs(strongest));
      });
  }) && (index === 0 || chapter.forks[0].echoes.some(({ ifFlag }) => ifFlag.startsWith("c" + index + "_")));
}

export function assemblePersonalStory(id: string, creation: Creation, blueprint: Blueprint, chapters: GeneratedChapter[]): PersonalStory {
  if (!validBlueprint(blueprint) || chapters.length !== 5 || !chapters.every(validChapter))
    throw new Error("Invalid personal story");
  const { profile, explorationTheme, originalQuestion } = creation;
  const intention = creation.intention.trim() || explorationTheme;
  const built = personalStorySchema.parse({
    originalQuestion, explorationTheme, intention, portrait: profile.portrait,
    story: {
      id, version: GENERATION_VERSION, status: "reviewed", kind: "ordinary", aiAssisted: true, access: "free",
      disclaimer: { text: "这是虚构人生。故事中的选择提供探索线索，不定义你的现实人格。", virtualInstitutions: true },
      card: { name: profile.name, tagline: blueprint.title, theme: explorationTheme, minutes: 25,
        intensity: creation.preferences[1] >= 4 ? "重" : creation.preferences[1] === 1 ? "轻" : "中", question: originalQuestion },
      person: { ageRange: profile.age, stage: profile.stage, occupation: profile.occupation,
        relations: [profile.relations], fixedFacts: [profile.fixedFacts] },
      situation: { who: profile.situation, wants: explorationTheme, resources: [profile.resources], constraints: [profile.constraints] },
      chapters, endings: blueprint.endings, closingQuestion: blueprint.closingQuestion,
    },
  });
  return adaptPersonalPremise(built, {
    sourceSituation: creation.sourceSituation.trim() || profile.situation,
    intention,
    originalQuestion,
    explorationTheme,
    lifeNotes: creation.lifeNotes,
    dialogue: creation.dialogue,
  });
}
