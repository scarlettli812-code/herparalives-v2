import assert from "node:assert/strict";
import test from "node:test";
import { simulatedGeneration } from "../scripts/fixtures/personal-generation-cases.ts";
import { buildReflectionFacts, personalJourneyFragments, personalStorySchema } from "./personal-reflection.ts";
import { assemblePersonalStory, blueprintSchema, chapterOutputSchema, validChapter } from "./personal-generation.ts";
import { confirmedCreation, needsSafetySupport, redact } from "./personal-creation.ts";
import { storySchema } from "./story-schema.ts";
import { drawOptions, INSPIRATION_CARDS } from "./personal-ritual.ts";

test("all funded story formats have five chapters, with branch, merge and five reachable endings", () => {
  for (let index = 0; index < 3; index += 1) {
    const { creation, blueprint, chapters } = simulatedGeneration(index);
    const story = assemblePersonalStory(`case-${index}`, creation, blueprintSchema.parse(blueprint), chapters.map((c) => chapterOutputSchema.parse(c)));
    const endings = new Set<string>();
    for (let first = 0; first < 3; first += 1) {
      for (let last = 0; last < 3; last += 1) {
        const ids: string[] = [];
        for (let n = 0; n < 15; n += 1) {
          const facts = buildReflectionFacts(story, ids);
          assert.ok(facts.next);
          ids.push(facts.next.fork.options[n === 0 ? first : n === 14 ? last : 0].id);
        }
        const facts = buildReflectionFacts(story, ids);
        assert.ok(facts.ending);
        endings.add(facts.ending.id);
        assert.equal(facts.points.length, 6);
        assert.match(ids[1], first === 1 ? /^c1-b-/ : /^c1-a-/);
        assert.ok(facts.steps[3].echoes.length);
        assert.equal(facts.points.at(-1)?.values.freedom, ids.reduce((total, _, i) => total + (facts.steps[i].option.deltas.freedom ?? 0), 0));
      }
    }
    assert.equal(endings.size, 5);
  }
});
test("rejects future echoes, broken next edges, changed flag sets and incorrect dimensional direction", () => {
  const fixture = simulatedGeneration(0);
  const original = fixture.chapters[0];
  assert.ok(validChapter(original, 0));
  for (const change of [
    (chapter: typeof original) => { chapter.forks[0].echoes.push({ ifFlag: "c5_merge_1", text: "未来事件" }); },
    (chapter: typeof original) => { chapter.forks[0].options[0].next = "c2-entry"; },
    (chapter: typeof original) => { chapter.forks[0].options[0].sets = ["missing"]; },
    (chapter: typeof original) => { chapter.forks[0].options[0].direction = "down"; },
  ]) {
    const invalid = structuredClone(original);
    change(invalid);
    assert.equal(validChapter(invalid, 0), false);
  }
  assert.throws(() => assemblePersonalStory("case-id", fixture.creation, fixture.blueprint, fixture.chapters.slice(0, 4)));
});
test("the 25 originals draw within the round without replacement of revealed cards", () => {
  assert.equal(INSPIRATION_CARDS.length, 25);
  assert.equal(new Set(INSPIRATION_CARDS.map(({ id }) => id)).size, 25);
  const first = drawOptions(0, []);
  assert.ok(first.every(({ rounds }) => rounds.includes(0)));
  assert.equal(drawOptions(0, first.map(({ id }) => id)).some(({ id }) => first.some((card) => card.id === id)), false);
});
test("common identifiers are scrubbed and explicit immediate risk is intercepted", () => {
  assert.equal(redact("邮箱 t123@example.cn，电话：13812345678。"), "邮箱 ［已隐去］，［已隐去］。");
  assert.equal(needsSafetySupport("我想今天结束自己的生命"), true);
  assert.equal(needsSafetySupport("我想今天结束这份工作"), false);
});


test("public stories reject negative dimensions while generated and saved personal stories keep them", () => {
  const { creation, blueprint, chapters } = simulatedGeneration(0);
  const bundle = assemblePersonalStory("signed-private", creation, blueprint, chapters);
  assert.equal(storySchema.safeParse(bundle.story).success, false);
  assert.equal(personalStorySchema.parse(bundle).story.chapters[0].forks[0].options[0].deltas.stability, -1);
});

test("generation saves confirmed fictional details and keeps the audited opening intact", () => {
  const { creation, blueprint, chapters } = simulatedGeneration(0);
  const raw = "用户原话中提及只为本轮澄清而写的内容";
  const confirmed = confirmedCreation({
    ...creation,
    sourceSituation: raw,
    dialogue: [{ question: "什么时候发生的？", answer: raw }],
    lifeNotes: { ...creation.lifeNotes, bonds: raw },
    profile: { ...creation.profile, situation: "虚构的她考虑离开家乡。联系方式 sample@example.test。" },
  });
  assert.equal(confirmed.sourceSituation, "虚构的她考虑离开家乡。联系方式 ［已隐去］。");
  assert.equal(confirmed.dialogue.length, 0);
  assert.equal(confirmed.lifeNotes.bonds, "");
  assert.doesNotMatch(JSON.stringify(confirmed), new RegExp(raw));
  const bundle = assemblePersonalStory("approved-opening", confirmed, blueprint, chapters);
  assert.equal(bundle.story.card.tagline, blueprint.title);
  assert.deepEqual(bundle.story.chapters[0].forks[0].scenes, chapters[0].forks[0].scenes);
});


test("personal fragments follow completed chapters and can be recalculated from a saved path", () => {
  const { creation, blueprint, chapters } = simulatedGeneration(0);
  const bundle = assemblePersonalStory("fragment-fixture", creation, blueprint, chapters);
  const choices: string[] = [];
  for (let index = 0; index < 6; index++) {
    const { next } = buildReflectionFacts(bundle, choices);
    assert.ok(next);
    choices.push(next.fork.options[0].id);
  }
  assert.deepEqual(personalJourneyFragments(bundle, choices.slice(0, 2)), []);
  assert.deepEqual(personalJourneyFragments(bundle, choices.slice(0, 3)), ["freedom"]);
  assert.deepEqual(personalJourneyFragments(bundle, choices), ["freedom", "freedom"]);
  assert.deepEqual(personalJourneyFragments(bundle, [...choices]), ["freedom", "freedom"]);
});
