import assert from "node:assert/strict";
import test from "node:test";
import { simulatedGeneration } from "../scripts/fixtures/personal-generation-cases.ts";
import { buildReflectionFacts } from "./personal-reflection.ts";
import { assemblePersonalStory, blueprintSchema, chapterOutputSchema, validChapter } from "./personal-generation.ts";
import { needsSafetySupport, redact } from "./personal-creation.ts";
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
