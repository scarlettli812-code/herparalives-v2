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

function clausesOf(text: string) {
  return text.split(/[，。！？；\n]/u).map((item) => item.trim()).filter(Boolean);
}

function isIntroClause(clause: string) {
  return /今年?\s*\d+\s*岁|\d+\s*岁|我今年|工作一直|工作稳定/.test(clause) && !/但|却|担心|不确定|不想|想|怕/.test(clause);
}

function dilemma(text: string) {
  const want = (text.match(/(?:又想|也想|想要)([^，。；\n]{2,12})/) ?? text.match(/想([^，。；\n]{2,12})/))?.[1]?.trim();
  const worry = text.match(/(?:担心|害怕|怕)(?:失去|丢掉)?([^，。；\n]{2,12})/)?.[1]?.trim();
  if (want && worry) return { want, worry };
}

function topicOf(text: string) {
  const named = text.match(/失恋|分手|创业|稳定的收入|管理/)?.[0];
  if (named) return named;
  return clausesOf(text).find((clause) => !isIntroClause(clause))?.slice(0, 12) ?? "";
}

function confused(text: string) {
  return /什么意思|没看懂|不明白|听不懂|没懂|啥意思/.test(text.trim());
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
  const sides = dilemma(source);
  const topic = topicOf(source);
  const turn = input.answers.length;
  const originalQuestion = sides
    ? `你是想${sides.want}，还是先保住${sides.worry}？`
    : topic ? `关于${topic}，你现在最放不下的是什么？` : "这件事里，你现在最放不下的是什么？";
  const explorationTheme = sides
    ? `你想${sides.want}，又放不下${sides.worry}。`
    : topic ? `故事从你写下的「${topic}」出发。` : clip(source, 160) || "还需要一件具体的事，故事才知道从哪里出发。";
  const pack = (question: string) => ({
    question, originalQuestion: clip(originalQuestion, 240), explorationTheme: clip(explorationTheme, 240),
  });
  if (turn > 0 && confused(last)) {
    return pack(sides
      ? `我换个说法：你是更想保住${sides.worry}，还是更想试试${sides.want}？`
      : "我换个说法：这件事里，你更想留下什么，又更想试试什么？");
  }
  if (turn > 0 && isThin(last)) {
    return pack(topic
      ? `我们回到你写的${topic}。用你自己的话说，已经发生的是哪一件？`
      : "你刚才那句我没法接住。用一两句说说，已经发生了什么？");
  }
  if (turn === 0) {
    return pack(sides
      ? `你想${sides.want}，又放不下${sides.worry}。这两边，你现在更靠近哪一边？`
      : topic
        ? `你提到${topic}。这件事里，你现在最放不下的是什么？`
        : "这件事里，你现在最放不下的是什么？");
  }
  if (turn === 1) {
    return pack(`你说更在意${clip(last, 18)}。如果先按这个来，你觉得会错过什么？`);
  }
  return pack("");
}

type ProfileContext = {
  lifeStage?: string;
  bonds?: string;
  dialogue?: CoachTurn[];
};

const missingDetail = "未提及，可以补写。";

function groundedDetails(source: string, context: ProfileContext) {
  const original = clausesOf(source);
  const answers = context.dialogue?.flatMap(({ answer }) => clausesOf(answer)) ?? [];
  const clauses = [...original, ...answers];
  const constraint = /每月|每周|一个月|第.{1,4}天|还贷|房贷|学费|排班|工时|通勤|照顾|不能|没办法|不够|只剩|有限|需要.{0,7}同意|预算|时间紧|先保住|担心|害怕/;
  const resource = /积蓄|存款|储蓄|有人愿意|愿意帮|愿意借|支持|手头还有|手里有|可以借|可调用|可以动用|空余|空闲|可用|留出|能帮|有.{0,10}(?:缓冲|预算|时间|经验)/;
  const people = /邀请|老板|同事|主管|领导|朋友|合伙人|邻居|父母|妈妈|爸爸|伴侣|对象|爱人|前任|妹妹|姐姐|孩子|家人/;
  function collect(pattern: RegExp, items = clauses) {
    return clip([...new Set(items.filter((clause) => pattern.test(clause)))].slice(0, 3).join("。"), 240);
  }
  return {
    relations: clip(context.bonds || collect(people), 240),
    resources: collect(resource, clauses.filter((clause) => !/没有|用完了|不够|不能借|不愿意帮|不支持/.test(clause))),
    constraints: collect(constraint),
    fixedFacts: collect(/已经|最近|那天|收到|邀请|提出|刚刚|刚分手|分手了|辞职了|离职了|正在|目前|我在.{1,18}工作/, original),
  };
}

export function groundProfile(profile: Profile, source: string, context: ProfileContext): Profile {
  const details = groundedDetails(source, context);
  const supportingText = [source, ...(context.dialogue?.map(({ answer }) => answer) ?? [])].join("。");
  const fields = Object.entries(details).map(([key, grounded]) => {
    const suggested = profile[key as keyof typeof details];
    return [key, grounded || (suggested && reflects(supportingText, suggested) ? suggested : missingDetail)];
  });
  return {
    ...profile,
    situation: reflects(source, profile.situation) ? profile.situation : clip(source, 240) || profile.situation,
    ...Object.fromEntries(fields),
  };
}

export function demoProfile(source: string, context: ProfileContext, portrait: Profile["portrait"]): Profile {
  const text = source.trim() || "她正站在自己的生活里。";
  const details = groundedDetails(text, context);
  return {
    name: "她",
    portrait,
    age: "由你设定",
    occupation: clip(text.match(/我在([^，。；]{1,16})工作/u)?.[1] ?? "由你设定", 240),
    stage: clip(context.lifeStage || firstClause(text), 240),
    situation: clip(text, 240),
    relations: details.relations || missingDetail,
    resources: details.resources || missingDetail,
    constraints: details.constraints || missingDetail,
    fixedFacts: details.fixedFacts || missingDetail,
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
