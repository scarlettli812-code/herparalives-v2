import type { LifeNotes, Profile } from "./personal-creation.ts";
import type { PersonalStory } from "./personal-reflection.ts";
import { THEMES } from "./personal-creation.ts";

export type CoachTurn = { question: string; answer: string };
export type CreationNotes = {
  sourceSituation: string;
  intention: string;
  originalQuestion: string;
  explorationTheme: string;
  lifeNotes: LifeNotes;
  dialogue: CoachTurn[];
};

const stockQuestion = /哪些条件|现实条件|时间、钱|某个人|卡住你|先看清这件事/;

export function contentTokens(text: string) {
  const chunks = text.split(/[，。！？、；\s,.!?;：:""「」『』]/u).map((item) => item.trim()).filter((item) => item.length >= 2);
  const picked = chunks.length ? chunks : [];
  if (!picked.length) {
    const compact = text.replace(/[^\p{L}\p{N}]/gu, "");
    for (let index = 0; index < compact.length - 1; index += 2) picked.push(compact.slice(index, index + 2));
  }
  return [...new Set(picked.map((item) => item.slice(0, 12)))].slice(0, 6);
}

export function isThin(text: string) {
  const characters = [...text.replace(/[^\p{L}\p{N}]/gu, "")];
  return characters.length < 2 || new Set(characters).size <= 2 || /^(.{1,3})\1+$/u.test(characters.join(""));
}

export function isStockQuestion(question: string) {
  return stockQuestion.test(question);
}

export function keywords(text: string) {
  return contentTokens(text).filter((token) => token.length >= 2);
}

export function reflects(source: string, text: string) {
  const keys = keywords(source);
  if (!keys.length || !text.trim()) return !keys.length;
  return keys.some((key) => text.includes(key.slice(0, Math.min(4, key.length))));
}

export function composeSituation(parts: {
  situation?: string; lifeStage?: string; crossroads?: string; bonds?: string; longing?: string; unlived?: string;
}) {
  return [
    parts.lifeStage && `这阵子的生活：${parts.lifeStage}`,
    parts.crossroads && `眼前的路口：${parts.crossroads}`,
    parts.bonds && `身边的人与限制：${parts.bonds}`,
    parts.longing && `渴望或害怕：${parts.longing}`,
    parts.unlived && `还没走的路：${parts.unlived}`,
    parts.situation,
  ].filter(Boolean).join("\n");
}

export function inferCategory(text: string): (typeof THEMES)[number] {
  if (/恋|分手|喜欢的人|伴侣|婚姻|爱人|复合/.test(text)) return "亲密关系";
  if (/父母|孩子|家人|照顾/.test(text)) return "家庭与责任";
  if (/辞职|工作|上班|职业|同事|升职/.test(text)) return "职业与发展";
  if (/自由|独处/.test(text)) return "自由与自我";
  if (/离开|搬家|转折|重新开始/.test(text)) return "人生转折";
  return "其他";
}

function firstClause(text: string) {
  return text.split(/[。！？\n]/u).map((item) => item.trim()).find(Boolean) ?? "";
}

function clip(text: string, max: number) {
  const value = text.trim();
  return value.length > max ? value.slice(0, max - 1) + "…" : value;
}

function vary(seed: string, options: string[]) {
  const index = [...seed].reduce((total, char) => total + char.charCodeAt(0), options.length) % options.length;
  return options[index];
}

export function respondAsCoach(input: {
  situation: string;
  lifeStage?: string;
  crossroads?: string;
  bonds?: string;
  longing?: string;
  unlived?: string;
  intention?: string;
  answers: CoachTurn[];
}) {
  const source = composeSituation(input);
  const last = input.answers.at(-1)?.answer ?? "";
  const focus = !isThin(last) ? last : source;
  const token = contentTokens(focus)[0] || contentTokens(source)[0] || "";
  const quote = token ? `「${token}」` : "这件事";
  const turn = input.answers.length;
  const steer = vary(source + turn, [
    "我先停在这儿。等你愿意时，用一句平常的话说说她这阵子的日子。",
    "那一声我先收下。故事还需要一个具体的人，和她正站着的地方。",
    "我们先不往下走。她此刻最真实的一件小事，是什么？",
  ]);
  const bringBack = vary(token + last, [
    token ? `我们回到${quote}。用你自己的话说，已经发生的是哪一件？` : "我们回到她写下的处境。已经发生的是哪一件？",
    token ? `${quote}还在。你刚才那句我没法接住，就从这件事里的一个细节再说一次。` : "你刚才那句我没法接住。回到她的日子里，说一件已经发生的小事。",
  ]);
  const banks = [
    [
      `你写到${quote}。她最放不下的，是其中的哪一头？`,
      `${quote}里，哪一件已经发生，哪一件还只是她的念头？`,
      `若只看${quote}，她现在最想被谁看见？`,
    ],
    [
      `你说到${quote}。若她朝这边走一步，谁会最先感觉到？`,
      `听你说${quote}。这件事里，她怕失去的是什么？`,
      `${quote}之后，哪一个事实已经没法当作没发生过？`,
    ],
    [
      `我记下${quote}。若故事只替她多看一种可能，你希望那是什么？`,
      `${quote}已经够让故事出发。还有哪一句，是你想让她带在身上的？`,
    ],
  ];
  const thinFocus = isThin(focus);
  const question = turn >= 3 ? ""
    : thinFocus && turn === 0 ? steer
    : thinFocus ? bringBack
    : vary(quote + turn, banks[Math.min(turn, 2)]);
  const originalQuestion = token ? `${quote}里，她要怎样走下去？` : "她正站在哪一段日子里？";
  const explorationTheme = [
    token && `故事从${quote}出发。`,
    input.intention && `她想看清的是：${input.intention}`,
    input.crossroads && `路口在于：${input.crossroads}`,
    !isThin(last) && `她已经说起：${last.slice(0, 80)}`,
  ].filter(Boolean).join("") || clip(source, 160) || "还需要一个具体的处境，故事才知道从哪里出发。";
  const done = turn >= 2 && !thinFocus;
  return {
    question: done ? "" : question,
    originalQuestion: clip(originalQuestion, 240),
    explorationTheme: clip(explorationTheme, 240),
  };
}

export function groundProfile(profile: Profile, source: string): Profile {
  const text = source.trim();
  if (!text || reflects(text, profile.situation)) return profile;
  return { ...profile, situation: clip(text, 240), stage: clip(firstClause(text) || profile.stage, 240) };
}

export function demoProfile(source: string, notes: { lifeStage?: string; bonds?: string; intention?: string }, portrait: Profile["portrait"]): Profile {
  const text = source.trim() || "她正站在自己的生活里。";
  return {
    name: "她",
    portrait,
    age: "与写下这段话的人相仿",
    occupation: "生活中的她",
    stage: clip(notes.lifeStage || firstClause(text), 240),
    situation: clip(text, 240),
    relations: clip(notes.bonds || "她在意的人还在旁边", 240),
    resources: "她还愿意把这件事说出来",
    constraints: clip(notes.bonds || "这件事还没有一个轻松的答案", 240),
    fixedFacts: clip(notes.intention ? `她想看清：${notes.intention}` : "故事从她写下的处境出发，不另换一个主题。", 240),
  };
}

export function adaptPersonalPremise(bundle: PersonalStory, notes: CreationNotes): PersonalStory {
  const source = notes.sourceSituation.trim();
  if (!source) return bundle;
  const story = structuredClone(bundle.story);
  story.situation.who = clip(source, 500);
  story.situation.wants = clip(notes.intention || notes.explorationTheme || story.situation.wants, 500);
  if (notes.lifeNotes.bonds.trim()) story.situation.constraints = [clip(notes.lifeNotes.bonds, 240)];
  if (!reflects(source, story.card.tagline)) story.card.tagline = clip(firstClause(source), 42);
  if (notes.originalQuestion.trim()) story.card.question = clip(notes.originalQuestion, 120);
  const opening = story.chapters[0];
  if (opening && !reflects(source, opening.title)) opening.title = clip(firstClause(source), 18);
  const fork = opening?.forks[0];
  if (fork && !fork.scenes.some((scene) => reflects(source, scene))) {
    fork.scenes = [`${clip(firstClause(source), 80)}。这件事还放在她心上，下面的日子从这里长出来。`, ...fork.scenes];
  }
  return {
    ...bundle,
    intention: notes.intention.trim() || bundle.intention,
    originalQuestion: notes.originalQuestion.trim() || bundle.originalQuestion,
    explorationTheme: notes.explorationTheme.trim() || bundle.explorationTheme,
    story,
  };
}
