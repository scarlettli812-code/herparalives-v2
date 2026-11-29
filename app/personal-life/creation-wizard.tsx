"use client";

import { useState } from "react";
import { creationSchema, emptyProfile, issueSchema, PORTRAITS, PREFERENCES, PRESETS, redact,
  type CoachClarification, type Creation, type Issue, type Profile } from "@/lib/personal-creation";
import type { GenerationSummary } from "@/server/personal-generation-store";
import { launchRequest } from "./launch-request";
import CreationDialog from "./creation-dialog";
import { portraits } from "./reflection";
import SpeechInput from "./speech-input";

const illustrations = ["短发戴眼镜的她", "卷发捧着幼苗的她", "扎辫子拿信的她", "夹起长发拿画本的她", "高马尾拿时刻表的她"];
const titles = ["你正在犹豫什么？", "和 Coach 找到故事的岔路", "认识故事里的她", "选一种故事风格"];
const steps = ["写下处境", "找到方向", "认识角色", "故事风格"];
const moodNotes: Record<keyof typeof PRESETS, string> = {
  温柔探索: "留一点喘息的空间，慢慢看清她在意的事。",
  真实人生: "在生活的限制里，做一些说得通却不容易的选择。",
  未知旅程: "让意料之外的变化带她走到陌生的地方。",
  深度探索: "靠近两难，看看她愿意为重要的事付出什么。",
};
const fields = { name: "虚构姓名", age: "年龄或年龄阶段", occupation: "职业", stage: "人生阶段", situation: "故事起点",
  relations: "主要人物关系", resources: "她已有的资源", constraints: "现实约束", fixedFacts: "固定事实" } as const;
const defaultIssue: Issue = { category: "其他", situation: "", question: "" };
const initialClarification: CoachClarification = { question: "", originalQuestion: "", explorationTheme: "" };

export default function CreationWizard({ id, draft, remaining, modelAvailable, demo = false, onExit, onJob }: {
  id: string; draft?: Creation; remaining: number; modelAvailable: boolean; demo?: boolean;
  onExit: () => void; onJob: (job: GenerationSummary) => void;
}) {
  const [step, setStep] = useState(draft ? 2 : 0);
  const [issue, setIssue] = useState<Issue>(draft ? { category: draft.category, situation: "", question: "" } : defaultIssue);
  const [consent, setConsent] = useState(Boolean(draft));
  const [clarification, setClarification] = useState<CoachClarification>(draft
    ? { originalQuestion: draft.originalQuestion, explorationTheme: draft.explorationTheme, question: "" } : initialClarification);
  const [answers, setAnswers] = useState<{ question: string; answer: string }[]>([]);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [selectedPortrait, setSelectedPortrait] = useState<Profile["portrait"] | undefined>(draft?.profile.portrait);
  const [answer, setAnswer] = useState("");
  const [profile, setProfile] = useState<Profile>(draft?.profile ?? emptyProfile);
  const [profileDirection, setProfileDirection] = useState(draft ? JSON.stringify([draft.originalQuestion, draft.explorationTheme]) : "");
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
      const lastQuestion = nextAnswers.at(-1)?.question;
      const fallback = nextAnswers.length === 0
        ? "你眼下最想试的那条路是什么？可以说说你得先做哪个决定。"
        : "如果照你刚说的办法做，哪一个现实条件最可能卡住你？比如时间、钱，或有个人需要同意。";
      const question = nextAnswers.length >= 3 ? ""
        : value.question && value.question !== lastQuestion ? value.question
        : nextAnswers.length < 2 ? fallback : "";
      setClarification({ ...value, question });
      setAnswers(nextAnswers); setAnswer("");
      if (!question) setSummaryOpen(true);
    });
  }
  function generateProfile(input = clarification) {
    const direction = JSON.stringify([input.originalQuestion, input.explorationTheme]);
    return perform(async () => {
      const { value } = await launchRequest<{ value: Profile }>({ action: "profile", consent,
        category: issue.category, clarification: { ...input, question: "" }, portrait: profile.portrait });
      setProfile({ ...value, portrait: profile.portrait });
      setProfileDirection(direction);
      setStale(false);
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
    if (step === 0 && !issueSchema.safeParse(issue).success) {
      setError("请补一句具体情况，比如发生了什么，或你正在哪两个做法间犹豫。"); return;
    }
    if (step === 1) { openSummary(); return; }
    if (step === 2 && !selectedPortrait) { setError("请先选择一张角色形象。"); return; }
    if (step === 2 && !creationSchema.shape.profile.safeParse(profile).success) {
      setError("请补全角色设定后再继续。"); return;
    }
    setStep(step + 1);
    window.scrollTo(0, 0);
  }

  function openSummary() {
    if (!clarification.originalQuestion) {
      const hint = redact(issue.question || issue.situation).trim().slice(0, 240);
      setClarification({ question: "", originalQuestion: hint, explorationTheme: hint });
    }
    setSummaryOpen(true);
  }

  return <section className="reader pl-create" aria-labelledby="creation-title">
    <ol className="pl-stepper" aria-label="创建进度">
      {steps.map((name, i) => <li key={name} aria-current={step === i ? "step" : undefined} data-complete={step > i || undefined}>
        <span aria-hidden="true">{step > i ? "✓" : i + 1}</span>{name}
      </li>)}
    </ol>
    <div className="pl-create-main">
    <h1 id="creation-title">{titles[step]}</h1>
    <fieldset disabled={busy}>
      {step === 0 && <>
        <p className="pl-create-lead">想一件你还没拿定主意的事。写得越具体，后面的故事越能从你真正关心的地方开始。</p>
        <ul className="pl-writing-cues" id="pl-writing-cues">
          <li><strong>发生了什么？</strong> 用一两句交代变化，以及谁也会受到影响。</li>
          <li><strong>在犹豫什么？</strong> 写下你实际在考虑的做法，以及时间、钱或关系上的限制。</li>
          <li><strong>你想看清什么？</strong> 想想故事里出现怎样的变化，会让你对这件事有新认识。</li>
        </ul>
        <label htmlFor="pl-situation">写下这件事</label>
        <div className="pl-jelly-input">
          <textarea id="pl-situation" rows={5} maxLength={500}
            aria-describedby="pl-writing-cues pl-writing-privacy"
            placeholder="最近发生了……我在考虑……但卡在……我希望看清……" value={issue.situation}
            onChange={(e) => updateIssue({ ...issue, situation: e.target.value })} />
          <span>{issue.situation.length} / 500</span>
        </div>
        <SpeechInput onText={(text) => updateIssue({ ...issue, situation: [issue.situation.trim(), text].filter(Boolean).join("\n").slice(0, 500) })} />
        <p className="pl-muted" id="pl-writing-privacy">可以用「同事」「家人」代替真实姓名，请省略地点和联系方式。</p>
        <label className="pl-consent"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          {demo ? "我了解这是模拟试玩，输入仅留在当前标签页。" : "我同意将去除可识别信息后的内容用于 AI 对话及故事生成。"}
        </label>
      </>}
      {step === 1 && <>
        <p className="pl-create-lead">Coach 会接着你写的事问两三个具体问题，找出故事里要面对的决定。聊完后，你可以修改并确认故事方向。</p>
        <div className="pl-chat" aria-label="与 Coach 的对话">
          {issue.situation && <p className="pl-chat-you">{issue.situation}</p>}
          {answers.map((turn, i) => <div className="pl-chat-turn" key={i}>
            <p className="pl-chat-coach">{turn.question}</p><p className="pl-chat-you">{turn.answer}</p>
          </div>)}
          {clarification.question && <p className="pl-chat-coach">{clarification.question}</p>}
          {!clarification.question && clarification.explorationTheme && <p className="pl-chat-coach">我整理了一个探索方向，你可以确认或改成自己的说法。</p>}

        </div>
        {!consent && <label className="pl-consent"><input type="checkbox" checked={consent}
          onChange={(e) => setConsent(e.target.checked)} />{demo ? "我了解这是模拟试玩。" : "我同意将脱敏内容用于 AI 对话。"}</label>}
        {modelAvailable && issue.situation && !clarification.question && !clarification.explorationTheme &&
          <button className="secondary" disabled={!consent} onClick={() => clarify()}>开始和 Coach 聊聊</button>}
        {clarification.question && <div className="pl-chat-compose">
          <label className="sr-only" htmlFor="pl-coach-answer">回复 Coach</label>
          <textarea id="pl-coach-answer" value={answer} maxLength={240} rows={2} placeholder="写下你的回答…"
            onChange={(e) => setAnswer(e.target.value)} />
          <button className="primary" disabled={!consent || !answer.trim()} onClick={() =>
            clarify([...answers, { question: clarification.question, answer }])}>发送</button>
          <SpeechInput onText={(text) => setAnswer((previous) => [previous.trim(), text].filter(Boolean).join(" ").slice(0, 240))} />
        </div>}
      </>}
      {step === 2 && <>
        <p className="pl-create-lead">选一张人物立绘。下方的故事设定可以直接修改。</p>
        {stale && <p role="status">议题已更新，请重新核对她的角色设定。</p>}
        <div className="pl-character">
          <div className="pl-portrait">{selectedPortrait ? <img src={portraits[selectedPortrait]} alt="虚构人物牌面预览" /> : <span aria-hidden="true">✧</span>}</div>
          <div><h2>{profile.name || "她的名字"}</h2><p>{profile.occupation || "她的故事由你确认"}</p>
            <div className="pl-portrait-picker" aria-label="选择角色形象">
              {PORTRAITS.map((portrait, i) => <button key={portrait} aria-label={illustrations[i]}
                aria-pressed={selectedPortrait === portrait} onClick={() => { setSelectedPortrait(portrait); setProfile({ ...profile, portrait }); }}>
                <img src={portraits[portrait]} alt="" />
              </button>)}
            </div>
          </div>
        </div>
        <div className="pl-profile-heading">
          <h2>她的设定</h2>
          {modelAvailable && <button type="button" className="secondary" disabled={!consent}
            onClick={() => { void generateProfile(); }}>{profile.name ? "重新构思角色" : "生成角色设定"}</button>}
        </div>
        <div className="pl-fields">{Object.entries(fields).map(([field, label]) => {
          const key = field as keyof typeof fields;
          const props = { value: profile[key], maxLength: key === "name" ? 24 : 240,
            onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
              setProfile({ ...profile, [key]: event.target.value }) };
          return <label key={field}>{label}
            {["name", "age", "occupation", "stage"].includes(key) ? <input {...props} /> : <textarea {...props} rows={2} />}
          </label>;
        })}</div>
      </>}
      {step === 3 && <>
        <div className="pl-moods">{(Object.entries(PRESETS) as [keyof typeof PRESETS, readonly number[]][]).map(([name, values]) =>
          <button className="secondary" key={name}
            aria-pressed={values.every((value, index) => value === preferences[index])}
            onClick={() => setPreferences([...PRESETS[name]])}><strong>{name}</strong><small>{moodNotes[name]}</small></button>
        )}</div>
        <details><summary>细调故事风格</summary>{PREFERENCES.map((label, i) => <label key={label}>{label} · {preferences[i]}
          <input type="range" min={1} max={5} value={preferences[i]} onChange={(e) => setPreferences(
            preferences.map((value, j) => i === j ? Number(e.target.value) : value) as Creation["preferences"])} /></label>)}</details>
      </>}
      <div className="pl-actions pl-create-actions">
        <button className="pl-link" onClick={step === 0 ? onExit : () => { setStep(step - 1); setError(""); window.scrollTo(0, 0); }}>返回</button>
        {step < 3 ? <button className="primary" onClick={next}>{step === 1 ? (clarification.explorationTheme && !clarification.question ? "确认故事方向" : "自己定故事方向") : step === 2 ? "确认角色设定" : "继续"}</button>
          : <><button className="secondary" onClick={() => send("draft")}>保存脱敏草稿</button>
            <button className="primary" onClick={() => setUnlockOpen(true)}>开启这段人生</button></>}
      </div>
    </fieldset>
    {busy && <p role="status">正在处理，请稍候…</p>}{saved && <p role="status">脱敏草稿已保存。</p>}
    {error && <p className="pl-error" role="alert">{error}</p>}
    {summaryOpen && <CreationDialog title="把这个方向带进故事？" onClose={() => setSummaryOpen(false)}>
      <label>你想带进故事的问题<input maxLength={240} value={clarification.originalQuestion}
        onChange={(e) => setClarification({ ...clarification, originalQuestion: e.target.value })} /></label>
      <label>这段故事想探索什么<textarea rows={3} maxLength={240} value={clarification.explorationTheme}
        onChange={(e) => setClarification({ ...clarification, explorationTheme: e.target.value })} /></label>
      <div className="pl-actions"><button className="pl-link" onClick={() => setSummaryOpen(false)}>返回对话</button>
        <button className="primary" disabled={!clarification.originalQuestion.trim() || !clarification.explorationTheme.trim()} onClick={() => {
          const direction = JSON.stringify([clarification.originalQuestion, clarification.explorationTheme]);
          setSummaryOpen(false); setStep(2); window.scrollTo(0, 0);
          if (modelAvailable && consent && direction !== profileDirection) void generateProfile();
        }}>就从这里开始</button></div>
    </CreationDialog>}
    {unlockOpen && <CreationDialog title="开启一段属于你的故事" onClose={() => setUnlockOpen(false)}>
      <p>付费开启，或用五种人生碎片各一枚兑换一次。</p>
      {demo ? <p className="pl-muted">当前为团队预览，直接开启故事。</p> :
        (!modelAvailable || remaining < 1) && <p className="pl-muted">{!modelAvailable ? "故事生成暂未开放。" : "当前没有可用的开启次数，付费和碎片兑换入口暂未接通。"}</p>}
      <div className="pl-actions"><button className="pl-link" onClick={() => setUnlockOpen(false)}>返回</button>
        {(demo || (modelAvailable && remaining > 0)) && <button className="primary" onClick={() => { setUnlockOpen(false); void send("enqueue"); }}>
          {demo ? "开始体验" : "使用一次开启次数"}
        </button>}</div>
    </CreationDialog>}
    </div>
  </section>;
}
