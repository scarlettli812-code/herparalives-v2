"use client";

import { useState } from "react";
import { creationSchema, emptyProfile, issueSchema, PORTRAITS, PREFERENCES, PRESETS, THEMES,
  type CoachClarification, type Creation, type Issue, type Profile } from "@/lib/personal-creation";
import type { GenerationSummary } from "@/server/personal-generation-store";
import { launchRequest } from "./launch-request";
import { portraits } from "./reflection";

const illustrations = ["林澈", "清禾", "舒言", "闻溪", "岚秋"];
const titles = ["此刻的你，站在哪一个岔路口？", "听见真正的问题", "遇见另一个她", "定义这段人生的气质"];
const examples = ["我有一份稳定的工作，但想尝试自己喜欢的事。", "我很难在关系里表达自己的需要。",
  "我正在面对家庭责任与个人生活之间的选择。", "我想看看另一种生活里，我会怎样安排时间。",
  "一个新机会让我重新考虑过去的生活。", "我只是好奇另一种人生。"];
const fields = { name: "虚构姓名", age: "年龄或年龄阶段", occupation: "职业", stage: "人生阶段", situation: "故事起点",
  relations: "主要人物关系", resources: "她已有的资源", constraints: "现实约束", fixedFacts: "固定事实" } as const;
const defaultIssue: Issue = { category: THEMES[0], situation: "", question: "" };
const initialClarification: CoachClarification = { question: "", originalQuestion: "", explorationTheme: "" };

export default function CreationWizard({ id, draft, remaining, modelAvailable, onExit, onJob }: {
  id: string; draft?: Creation; remaining: number; modelAvailable: boolean;
  onExit: () => void; onJob: (job: GenerationSummary) => void;
}) {
  const [step, setStep] = useState(draft ? 2 : 0);
  const [issue, setIssue] = useState<Issue>(draft ? { category: draft.category, situation: "", question: "" } : defaultIssue);
  const [consent, setConsent] = useState(Boolean(draft));
  const [clarification, setClarification] = useState<CoachClarification>(draft
    ? { originalQuestion: draft.originalQuestion, explorationTheme: draft.explorationTheme, question: "" } : initialClarification);
  const [answers, setAnswers] = useState<{ question: string; answer: string }[]>([]);
  const [answer, setAnswer] = useState("");
  const [profile, setProfile] = useState<Profile>(draft?.profile ?? emptyProfile);
  const [stale, setStale] = useState(false);
  const [preferences, setPreferences] = useState<Creation["preferences"]>(draft?.preferences ?? [...PRESETS["真实人生"]]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  function updateIssue(next: Issue) {
    setIssue(next);
    setClarification(initialClarification);
    setAnswers([]);
    setAnswer("");
    if (profile.name) setStale(true);
  }
  async function perform(action: () => Promise<void>) {
    setBusy(true); setError(""); setSaved(false);
    try { await action(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "暂时无法继续。"); }
    finally { setBusy(false); }
  }
  function clarify(nextAnswers = answers) {
    return perform(async () => {
      const { value } = await launchRequest<{ value: CoachClarification }>({ action: "coach", consent, issue, answers: nextAnswers });
      setClarification({ ...value, question: nextAnswers.length === 3 ? "" : value.question }); setAnswers(nextAnswers); setAnswer("");
    });
  }
  async function send(action: "draft" | "enqueue") {
    const data = creationSchema.safeParse({ category: issue.category, originalQuestion: clarification.originalQuestion,
      explorationTheme: clarification.explorationTheme, profile, preferences });
    if (!data.success || !consent) { setError("请补齐角色、探索主题和数据处理授权。"); return; }
    await perform(async () => {
      const { job } = await launchRequest<{ job: GenerationSummary }>({ action, id, consent, creation: data.data });
      if (action === "enqueue") onJob(job);
      else setSaved(true);
    });
  }
  function next() {
    setError("");
    if (step === 0 && !issueSchema.safeParse(issue).success) { setError("请写下目前的处境。"); return; }
    if (step === 1 && (!clarification.originalQuestion.trim() || !clarification.explorationTheme.trim())) {
      setError("请确认原始问题的脱敏摘要及探索主题。"); return;
    }
    if (step === 2 && Object.values(profile).some((value) => !value.trim())) { setError("请补全角色档案。"); return; }
    setStep(step + 1);
  }

  return <section className="pl-create" aria-labelledby="creation-title">
    <p className="pl-kicker">创建个人故事 · {step + 1} / 4</p>
    <h1 id="creation-title">{titles[step]}</h1>
    <fieldset disabled={busy}>
      {step === 0 && <>
        <label>探索主题<select value={issue.category} onChange={(e) => updateIssue({ ...issue, category: e.target.value as Issue["category"] })}>
          {THEMES.map((name) => <option key={name}>{name}</option>)}</select></label>
        <label>此刻的处境 <span>{issue.situation.length}/500</span><textarea rows={5} maxLength={500}
          placeholder={examples[THEMES.indexOf(issue.category)]} value={issue.situation}
          onChange={(e) => updateIssue({ ...issue, situation: e.target.value })} /></label>
        <label>你想探索的问题（选填）<input value={issue.question} maxLength={240} onChange={(e) => updateIssue({ ...issue, question: e.target.value })} /></label>
        <p className="pl-muted">请省略真实姓名、公司、地址和联系方式。原始文字及澄清回答只在当前页面暂存。</p>
      </>}
      {step <= 1 && <label className="pl-consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        我同意在主动使用 AI 时，将尽量去除可识别信息的问题与回答发给当前模型服务。跨设备草稿只保存我确认过的脱敏主题及虚构设定。
      </label>}
      {step === 1 && <>
        <p>先找到这次真正想探索的议题。你可以请 Coach 提问，也可以直接写下你的答案。</p>
        {modelAvailable && issue.situation && <button className="secondary" disabled={!consent || answers.length > 0 || Boolean(clarification.question)} onClick={() => clarify()}>
          请 Coach 帮我澄清
        </button>}
        {clarification.question && answers.length < 3 && <>
          <label>{clarification.question}<textarea value={answer} maxLength={240} onChange={(e) => setAnswer(e.target.value)} /></label>
          <button className="secondary" disabled={!consent || !answer.trim()} onClick={() =>
            clarify([...answers, { question: clarification.question, answer }])}>提交这一轮回答</button>
        </>}
        <label>原始问题的脱敏摘要<input maxLength={240} value={clarification.originalQuestion} onChange={(e) => setClarification({ ...clarification, originalQuestion: e.target.value })} /></label>
        <label>我确认的探索主题<input maxLength={240} value={clarification.explorationTheme}
          onChange={(e) => { setClarification({ ...clarification, explorationTheme: e.target.value }); setStale(Boolean(profile.name)); }} /></label>
      </>}
      {step === 2 && <>
        <p>她的人生可以从你的议题出发。下面是可编辑的虚构设定。</p>
        {stale && <p role="status">议题已更新，请重新核对她的角色设定。</p>}
        <div className="pl-character">
          <div className={"pl-portrait pl-portrait-" + profile.portrait}><img src={portraits[profile.portrait]} alt="虚构人物牌面预览" /></div>
          <div><h2>{profile.name || "她的名字"}</h2><p>{profile.occupation || "她的故事由你确认"}</p>
            <div className="pl-actions">{PORTRAITS.map((portrait, i) => <button key={portrait} className="secondary"
              aria-pressed={profile.portrait === portrait} onClick={() => setProfile({ ...profile, portrait })}>{illustrations[i]}</button>)}</div>
            {modelAvailable && <button className="primary" disabled={!consent} onClick={() => perform(async () => {
              const { value } = await launchRequest<{ value: Profile }>({ action: "profile", consent,
                category: issue.category, clarification: { ...clarification, question: "" }, portrait: profile.portrait });
              setProfile({ ...value, portrait: profile.portrait }); setStale(false);
            })}>{profile.name ? "请 AI 重新构思" : "请 AI 构思角色"}</button>}
          </div>
        </div>
        <div className="pl-fields">{Object.entries(fields).map(([field, label]) => {
          const key = field as keyof typeof fields;
          const props = { value: profile[key], maxLength: key === "name" ? 24 : 240,
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
              setProfile({ ...profile, [key]: e.target.value }) };
          return <label key={field}>{label}
            {["name", "age", "occupation", "stage"].includes(key) ? <input {...props} /> : <textarea {...props} rows={2} />}
          </label>;
        })}</div>
      </>}
      {step === 3 && <>
        <div className="pl-actions">{Object.entries(PRESETS).map(([name, values]) => <button className="secondary" key={name}
          aria-pressed={values.every((value, index) => value === preferences[index])} onClick={() => setPreferences([...values])}>{name}</button>)}</div>
        <details><summary>自定义气质</summary>{PREFERENCES.map((label, i) => <label key={label}>{label} · {preferences[i]}
          <input type="range" min={1} max={5} value={preferences[i]} onChange={(e) => setPreferences(
            preferences.map((value, j) => i === j ? Number(e.target.value) : value) as Creation["preferences"])} /></label>)}</details>
        <dl className="pl-brief"><dt>她是</dt><dd>{profile.name}，{profile.occupation}</dd>
          <dt>探索主题</dt><dd>{clarification.explorationTheme}</dd><dt>资源</dt><dd>{profile.resources}</dd>
          <dt>约束</dt><dd>{profile.constraints}</dd><dt>规格</dt><dd>五章十五次选择 · 预计 20–30 分钟</dd>
          <dt>内测资格</dt><dd>可用 {remaining} 次，开始生成将预留 1 次</dd></dl>
        <p className="pl-muted">保存或生成前，请确认摘要和角色资料都已脱敏。开始后本次故事设定将锁定。</p>
      </>}
      <div className="pl-actions">
        <button className="pl-link" onClick={step === 0 ? onExit : () => { setStep(step - 1); setError(""); }}>返回</button>
        {step < 3 ? <button className="primary" onClick={next}>{step === 1 ? "确认探索主题" : step === 2 ? "确认角色设定" : "继续"}</button>
          : <><button className="secondary" onClick={() => send("draft")}>保存脱敏草稿</button>
            <button className="primary" disabled={!modelAvailable || remaining < 1} onClick={() => send("enqueue")}>确认并准备故事</button></>}
      </div>
    </fieldset>
    {busy && <p role="status">正在处理，请稍候…</p>}{saved && <p role="status">脱敏草稿已保存。</p>}
    {error && <p className="pl-error" role="alert">{error}</p>}
  </section>;
}
