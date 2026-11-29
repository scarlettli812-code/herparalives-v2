import assert from "node:assert/strict";
import test from "node:test";
import { creationSchema, situationGap } from "./personal-creation.ts";
import { adaptPersonalPremise, isStockQuestion, respondAsCoach } from "./personal-coach.ts";
import { sampleStory } from "../content/stories/sample.ts";

test("a short note asks for length, and a long empty note names what is missing", () => {
  assert.match(situationGap(["哈哈哈哈"]) ?? "", /还短了一点/);
  assert.match(situationGap(["哈".repeat(20)]) ?? "", /发生了什么/);
  assert.equal(situationGap(["我刚失恋，心里空空的，不知道要不要再联系他一次。"]), undefined);
});

test("legacy creation drafts still parse without the newer fields", () => {
  const parsed = creationSchema.parse({
    category: "其他",
    originalQuestion: "我该如何面对刚结束的感情？",
    explorationTheme: "看清失去之后还能留下什么",
    preferences: [3, 3, 2, 5],
    profile: {
      name: "她", portrait: "moon", age: "三十岁上下", occupation: "生活中的她", stage: "感情刚结束",
      situation: "她刚失恋", relations: "前任还在城里", resources: "朋友还在", constraints: "她还没准备好再开始",
      fixedFacts: "故事从失恋出发",
    },
  });
  assert.equal(parsed.intention, "");
  assert.equal(parsed.sourceSituation, "");
  assert.equal(parsed.dialogue.length, 0);
});

test("the coach echoes her words and steers nonsense back", () => {
  const first = respondAsCoach({ situation: "我刚失恋，心里空空的", answers: [] });
  assert.match(first.question, /失恋/);
  assert.equal(isStockQuestion(first.question), false);
  const noise = respondAsCoach({ situation: "我刚失恋，心里空空的", answers: [{ question: first.question, answer: "哈哈哈哈" }] });
  assert.match(noise.question, /失恋|回到/);
  assert.equal(isStockQuestion(noise.question), false);
  assert.equal(isStockQuestion("你希望先看清这件事的哪些条件"), true);
});

test("a fixture about work adopts a heartbroken premise", () => {
  const adapted = adaptPersonalPremise({
    story: sampleStory,
    originalQuestion: "旧问题",
    explorationTheme: "旧主题",
    intention: "未设置体验意图",
    portrait: "moon",
  }, {
    sourceSituation: "我刚失恋，心里还空着，不知道要不要联系他。",
    intention: "看清失去之后我还想留下什么",
    originalQuestion: "失恋之后，我要怎样过接下来的日子？",
    explorationTheme: "故事从感情结束的那一夜出发。",
    lifeNotes: { lifeStage: "", crossroads: "要不要再联系他", bonds: "", longing: "害怕自己回不去", unlived: "" },
    dialogue: [],
  });
  assert.match(adapted.story.situation.who, /失恋/);
  assert.match(adapted.story.situation.wants, /失去/);
  assert.match(adapted.story.card.tagline + adapted.story.chapters[0].title + adapted.story.chapters[0].forks[0].scenes[0], /失恋/);
});
