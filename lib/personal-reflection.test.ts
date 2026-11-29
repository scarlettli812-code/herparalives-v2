import { strict as assert } from "node:assert";
import { test } from "node:test";
import { buildReflectionFacts, validateReflection } from "./personal-reflection.ts";
import { journeyState } from "./journey.ts";
import { testBundle, reflectionCases } from "../scripts/fixtures/personal-reflection-cases.ts";

test("three verified paths lead to distinct endings and Coach reports", () => {
  const ends = ["longer-reach", "held-the-line", "push-harder"];
  const results = [
    [7, 3, 5, 3, -2],
    [8, 0, -1, 4, -3],
    [4, 7, 2, -1, -4],
  ];
  reflectionCases.forEach(({ ids, report }, index) => {
    const facts = buildReflectionFacts(testBundle, ids);
    assert.equal(facts.ending?.id, ends[index]);
    assert.equal(facts.steps.length, 15);
    assert.equal(facts.points.length, 6);
    assert.deepEqual(Object.values(facts.points.at(-1)!.values), results[index]);
    let choices = 0;
    facts.points.forEach((point) => {
      choices += point.choices.length;
      assert.deepEqual(point.values, journeyState(facts.steps.slice(0, choices).map(({ option }) => option)));
    });
    assert.equal(validateReflection(report, facts)?.reflectionTitle, report.reflectionTitle);
    assert.equal(validateReflection(reflectionCases[(index + 1) % 3].report, facts), undefined);
  });
});

test("evidence must be from the actual path and alternatives share the fork", () => {
  const { ids, report } = reflectionCases[0];
  const facts = buildReflectionFacts(testBundle, ids);
  assert.equal(validateReflection({ ...report, alternativePaths: { ...report.alternativePaths, unchosenId: ids[1] } }, facts), undefined);
  assert.equal(validateReflection({ ...report, insights: [{ ...report.insights[0], evidence: [ids[0]] }, report.insights[1]] }, facts), undefined);
  assert.equal(validateReflection({ ...report, trendInterpretation: { ...report.trendInterpretation, chapters: ["invented"] } }, facts), undefined);
  assert.equal(validateReflection(report, buildReflectionFacts(testBundle, ids.slice(0, 5))), undefined);
  assert.throws(() => buildReflectionFacts(testBundle, [ids[1]]), /Invalid choice/);
  assert.throws(() => buildReflectionFacts(testBundle, [...ids, ids[0]]), /Invalid journey/);
});
