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
export function hasSituationDetails(text: string) {
  const characters = [...text.replace(/[^\p{L}\p{N}]/gu, "")];
  return characters.length >= 8 && new Set(characters).size >= 4 &&
    !/^(.{1,4})\1+$/u.test(characters.join(""));
}
export const issueSchema = z.object({
  category: z.enum(THEMES),
  situation: z.string().trim().max(500).refine(hasSituationDetails),
  question: z.string().trim().max(240),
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
export const creationSchema = z.object({
  category: z.enum(THEMES),
  originalQuestion: required,
  explorationTheme: required,
  profile: profileSchema,
  preferences: z.tuple([score, score, score, score]),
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
export function needsSafetySupport(value: unknown) {
  const text = JSON.stringify(value);
  return /(?:想|要|计划|打算|准备|正在|今晚|现在).{0,12}(?:自杀|自残|结束生命|结束自己的生命|结束我的生命|杀人|杀死|伤害自己|伤害别人|死掉)|不想活|活不下去|轻生|被家暴|被殴打|被威胁杀害/u.test(text);
}

export const creationActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("coach"), consent: z.literal(true), issue: issueSchema, answers: z.array(z.object({
    question: required, answer: required,
  })).max(3) }),
  z.object({ action: z.literal("profile"), consent: z.literal(true), category: z.enum(THEMES), clarification: coachSchema, portrait: z.enum(PORTRAITS) }),
  z.object({ action: z.enum(["draft", "enqueue"]), consent: z.literal(true), id: z.uuid(), creation: creationSchema }),
  z.object({ action: z.enum(["advance", "retry", "cancel"]), id: z.uuid() }),
]);
