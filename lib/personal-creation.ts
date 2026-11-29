import { z } from "zod";

export const THEMES = ["职业与发展", "亲密关系", "家庭与责任", "自由与自我", "人生转折", "其他"] as const;
export const PORTRAITS = ["tarot", "silhouette", "vortex", "moon", "dawn"] as const;
export const INTENTIONS = ["看看如果是我，会怎样选择。", "尝试现实中不敢或不会做出的选择。", "理解不同选择背后的获得与代价。", "不带预设，看看会发生什么。"] as const;
export const PRESETS = {
  "温柔探索": [2, 2, 2, 4],
  "真实人生": [3, 3, 2, 5],
  "未知旅程": [3, 3, 5, 2],
  "深度探索": [5, 4, 3, 5],
} as const;
export const PREFERENCES = ["选择难度", "冲突强度", "戏剧程度", "现实质感"] as const;

const required = z.string().trim().min(1).max(240);
const score = z.number().int().min(1).max(5);
const note = (max: number) => z.string().trim().max(max).default("");
export const lifeNotesSchema = z.object({
  lifeStage: note(80),
  crossroads: note(160),
  bonds: note(160),
  longing: note(160),
  unlived: note(160),
});
export type LifeNotes = z.infer<typeof lifeNotesSchema>;
const emptyNotes: LifeNotes = { lifeStage: "", crossroads: "", bonds: "", longing: "", unlived: "" };
export const SITUATION_MIN = 20;
export function situationCharacters(parts: string[]) {
  return [...parts.join("").replace(/[^\p{L}\p{N}]/gu, "")];
}
export function situationFeedback(text: string) {
  const characters = situationCharacters([text]);
  const count = characters.length;
  if (count < SITUATION_MIN) {
    return {
      kind: "short" as const, count, need: SITUATION_MIN,
      message: `还短了一点，再写一些。现在 ${count} 字，写到 ${SITUATION_MIN} 字左右就可以。`,
    };
  }
  const compact = characters.join("");
  const repeated = new Set(characters).size <= 2 || /^(.{1,4})\1+$/u.test(compact);
  const chinese = /[\u4e00-\u9fff]/u.test(text);
  if (repeated || !chinese) {
    return {
      kind: "unclear" as const,
      missing: "还看不清这件事。请写清：发生了什么、谁参与、你在哪两件事之间犹豫。",
      message: "还看不清这件事。请写清：发生了什么、谁参与、你在哪两件事之间犹豫。",
    };
  }
  const missing = [
    !/发生|最近|因为|突然|已经|那天|开始|结束|分手|离职|辞职|搬家|决定|做了|说了|失恋|工作|家里/u.test(text) && "发生了什么",
    !/我|妈|爸|朋友|同事|他|她|伴侣|孩子|家人|领导|对象|父母/u.test(text) && "谁参与",
    !/还是|犹豫|不知道|要不要|一边|舍不得|怕|想|可是|但是|又/u.test(text) && "你在哪两件事之间犹豫",
  ].filter((item): item is string => Boolean(item));
  if (missing.length >= 2) {
    const message = `还可以补上：${missing.join("、")}。`;
    return { kind: "unclear" as const, missing: message, message };
  }
}
export function situationGap(parts: string[]) {
  return situationFeedback(parts.join("\n"))?.message;
}
export const issueSchema = z.object({
  category: z.enum(THEMES),
  situation: z.string().trim().max(800).default(""),
  question: note(240),
  lifeStage: note(80),
  crossroads: note(160),
  bonds: note(160),
  longing: note(160),
  unlived: note(160),
  intention: note(240),
}).superRefine((issue, ctx) => {
  if (situationGap([issue.lifeStage, issue.crossroads, issue.bonds, issue.longing, issue.unlived, issue.situation]))
    ctx.addIssue({ code: "custom", path: ["situation"], message: "处境还不足以让故事出发。" });
});
export const coachSchema = z.object({
  question: z.string().trim().max(240),
  originalQuestion: required,
  explorationTheme: required,
});
export const profileSchema = z.object({
  name: z.string().trim().min(1).max(24),
  portrait: z.enum(PORTRAITS),
  age: required,
  occupation: required,
  stage: required,
  situation: required,
  relations: required,
  resources: required,
  constraints: required,
  fixedFacts: required,
});
const dialogueSchema = z.array(z.object({
  question: z.string().trim().max(240),
  answer: z.string().trim().min(1).max(240),
})).max(3).default([]);
export const creationSchema = z.object({
  category: z.enum(THEMES),
  originalQuestion: required,
  explorationTheme: required,
  profile: profileSchema,
  preferences: z.tuple([score, score, score, score]),
  intention: note(240),
  sourceSituation: z.string().trim().max(800).default(""),
  lifeNotes: lifeNotesSchema.default(emptyNotes),
  dialogue: dialogueSchema,
});
export type Issue = z.infer<typeof issueSchema>;
export type CoachClarification = z.infer<typeof coachSchema>;
export type Profile = z.infer<typeof profileSchema>;
export type Creation = z.infer<typeof creationSchema>;
export const emptyProfile: Profile = {
  name: "", portrait: "tarot", age: "", occupation: "", stage: "", situation: "",
  relations: "", resources: "", constraints: "", fixedFacts: "",
};

const contact = /https?:\/\/[^\s，。]+|[\w.+-]+@[\w.-]+\.\w{2,}|(?:\+?86[\s-]*)?1[3-9]\d{9}|\b\d{17}[\dXx]\b|(?:微信|电话|地址|公司|真实姓名)[：:]\s*[^，。！？；\n]+/giu;
export const redact = (text: string) => text.replace(contact, "［已隐去］");
export const redactFields = <T>(value: T): T => JSON.parse(JSON.stringify(value, (_, field) =>
  typeof field === "string" ? redact(field) : field));
export function confirmedCreation({ category, originalQuestion, explorationTheme, profile, preferences, intention }: Creation): Creation {
  return redactFields({
    category, originalQuestion, explorationTheme, profile, preferences, intention,
    sourceSituation: profile.situation, lifeNotes: emptyNotes, dialogue: [],
  });
}

export function needsSafetySupport(value: unknown) {
  const text = JSON.stringify(value);
  return /(?:想|要|计划|打算|准备|正在|今晚|现在).{0,12}(?:自杀|自残|结束生命|结束自己的生命|结束我的生命|杀人|杀死|伤害自己|伤害别人|死掉)|不想活|活不下去|轻生|被家暴|被殴打|被威胁杀害/u.test(text);
}

export const creationActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assess"), consent: z.literal(true), situation: z.string().trim().min(1).max(800) }),
  z.object({ action: z.literal("coach"), consent: z.literal(true), issue: issueSchema, answers: z.array(z.object({
    question: required, answer: required,
  })).max(3) }),
  z.object({
    action: z.literal("profile"), consent: z.literal(true), category: z.enum(THEMES), clarification: coachSchema,
    portrait: z.enum(PORTRAITS), intention: note(240).optional(), sourceSituation: z.string().trim().max(800).optional(),
    lifeNotes: lifeNotesSchema.optional(), dialogue: dialogueSchema.optional(),
  }),
  z.object({ action: z.enum(["draft", "enqueue"]), consent: z.literal(true), id: z.uuid(), creation: creationSchema }),
  z.object({ action: z.enum(["advance", "retry", "cancel"]), id: z.uuid() }),
]);
