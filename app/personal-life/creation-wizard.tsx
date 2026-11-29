"use client";

import { useEffect, useRef, useState } from "react";
import {
  creationSchema, emptyProfile, issueSchema, PORTRAITS, PREFERENCES, PRESETS, situationGap,
  type CoachClarification, type Creation, type Issue, type Profile,
} from "@/lib/personal-creation";
import {
  composeSituation, demoProfile, groundProfile, inferCategory, isStockQuestion, reflects, respondAsCoach, type CreationNotes,
} from "@/lib/personal-coach";
import type { GenerationSummary } from "@/server/personal-generation-store";
import { launchRequest } from "./launch-request";
import CreationDialog from "./creation-dialog";
import { portraits } from "./reflection";
import SpeechInput from "./speech-input";

const NOTES_KEY = "herpara-demo-notes";
const illustrations = ["短发戴眼镜的她", "卷发捧着幼苗的她", "扎辫子拿信的她", "夹起长发拿画本的她", "高马尾拿时刻表的她"];
const titles = ["你正在犹豫什么？", "顺着她的话，找到岔路", "认识故事里的她", "选一种故事气质"];
const steps = ["写下处境", "找到方向", "认识角色", "故事气质"];
const moodNotes: Record<keyof typeof PRESETS, string> = {
  温柔探索: "留一点喘息的空间，慢慢看清她在意的事。",
  真实人生: "在生活的限制里，做一些说得通却不容易的选择。",
  未知旅程: "让意料之外的变化带她走到陌生的地方。",
  深度探索: "靠近两难，看看她愿意为重要的事付出什么。",
};
const fields = { name: "虚构姓名", age: "年龄或年龄阶段", occupation: "职业", stage: "人生阶段", situation: "故事起点",
  relations: "主要人物关系", resources: "她已有的资源", constraints: "现实约束", fixedFacts: "固定事实" } as const;
const guides = [
  ["lifeStage", "这阵子，她的日子停在哪一段？", "年纪、节奏，或一段刚刚改变的生活"],
  ["crossroads", "眼前的路口是什么？", "两件都想要，又不能一起放下"],
  ["bonds", "谁在旁边，什么让她慢下来？", "一个人、一笔开支，或一句没说出口的话"],
  ["longing", "她渴望靠近的，或害怕失去的？", "可以很小，只要是真的"],
  ["unlived", "有没有一条还没走过的路？", "哪怕只是闪过的念头"],
] as const;
const defaultIssue: Issue = {
  category: "其他", situation: "", question: "", lifeStage: "", crossroads: "", bonds: "",
  longing: "", unlived: "", intention: "",
};
const initialClarification: CoachClarification = { question: "", originalQuestion: "", explorationTheme: "" };

function remember(notes: CreationNotes) {
  sessionStorage.setItem(NOTES_KEY, JSON.stringify(notes));
}

export default function CreationWizard({ id, draft, remaining, modelAvailable, demo = false, onExit, onJob }: {
  id: string; draft?: Creation; remaining: number; modelAvailable: boolean; demo?: boolean;
  onExit: () => void; onJob: (job: GenerationSummary) => void;
}) {
  const [step, setStep] = useState(draft ? 2 : 0);
  const [issue, setIssue] = useState<Issue>(draft ? {
    ...defaultIssue, category: draft.category, intention: draft.intention, ...draft.lifeNotes,
  } : defaultIssue);
  const [consent, setConsent] = useState(Boolean(draft) || demo);
  const [clarification, setClarification] = useState<CoachClarification>(draft
    ? { originalQuestion: draft.originalQuestion, explorationTheme: draft.explorationTheme, question: "" } : initialClarification);
  const [answers, setAnswers] = useState<{ question: string; answer: string }[]>(draft?.dialogue ?? []);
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
  const [hint, setHint] = useState("");
  const [saved, setSaved] = useState(false);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const asked = useRef(false);

  function notes(input = clarification): CreationNotes {
    return {
      sourceSituation: composeSituation(issue),
      intention: issue.intention,
      originalQuestion: input.originalQuestion,
      explorationTheme: input.explorationTheme,
      lifeNotes: { lifeStage: issue.lifeStage, crossroads: issue.crossroads, bonds: issue.bonds, longing: issue.longing, unlived: issue.unlived },
      dialogue: answers,
    };
  }
  function updateIssue(next: Issue) {
    setIssue(next);
    setHint("");
    asked.current = false;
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
  function applyCoach(nextAnswers: { question: string; answer: string }[], value: CoachClarification) {
    setClarification(value);
    setAnswers(nextAnswers);
    setAnswer("");
    if (!value.question) setSummaryOpen(true);
  }
  function clarify(nextAnswers = answers) {
    const local = respondAsCoach({ ...issue, answers: nextAnswers });
    if (demo || !consent || !modelAvailable) { applyCoach(nextAnswers, local); return; }
    return perform(async () => {
      let value = local;
      try {
        const response = await launchRequest<{ value: CoachClarification }>({ action: "coach", consent, issue, answers: nextAnswers });
        const source = [composeSituation(issue), ...nextAnswers.map((turn) => turn.answer)].join("\n");
        const echoed = Boolean(response.value.question) && !isStockQuestion(response.value.question) && reflects(source, response.value.question);
        value = {
          question: echoed ? response.value.question : local.question,
          originalQuestion: reflects(composeSituation(issue), response.value.originalQuestion) ? response.value.originalQuestion : local.originalQuestion,
          explorationTheme: reflects(composeSituation(issue), response.value.explorationTheme) ? response.value.explorationTheme : local.explorationTheme,
        };
      } catch { value = local; }
      applyCoach(nextAnswers, value);
    });
  }
  function generateProfile(input = clarification) {
    const source = composeSituation(issue);
    const direction = JSON.stringify([input.originalQuestion, input.explorationTheme]);
    const portrait = selectedPortrait ?? profile.portrait;
    if (demo || !consent || !modelAvailable) {
      setProfile(demoProfile(source, issue, portrait));
      setProfileDirection(direction);
      setStale(false);
      remember(notes(input));
      return;
    }
    return perform(async () => {
      const { value } = await launchRequest<{ value: Profile }>({
        action: "profile", consent, category: issue.category, clarification: { ...input, question: "" }, portrait,
        intention: issue.intention, sourceSituation: source, lifeNotes: notes(input).lifeNotes, dialogue: answers,
      });
      setProfile(groundProfile({ ...value, portrait }, source));
      setProfileDirection(direction);
      setStale(false);
    });
  }

  async function send(action: "draft" | "enqueue") {
    const packet = notes();
    const data = creationSchema.safeParse({
      category: issue.category, originalQuestion: clarification.originalQuestion,
      explorationTheme: clarification.explorationTheme, profile, preferences,
      intention: packet.intention, sourceSituation: packet.sourceSituation, lifeNotes: packet.lifeNotes, dialogue: packet.dialogue,
    });
    if (!data.success) { setError("角色，或她想看清的方向，还没写全。"); return; }
    if (!demo && !consent) { setError("若愿意，勾上那一句：用这些话，写她的故事。"); return; }
    remember(packet);
    await perform(async () => {
      const { job } = await launchRequest<{ job: GenerationSummary }>({ action, id, consent: true, creation: data.data });
      if (action === "enqueue") onJob(job);
      else setSaved(true);
    });
  }
  function next() {
    setError("");
    if (step === 0) {
      const gap = situationGap([issue.lifeStage, issue.crossroads, issue.bonds, issue.longing, issue.unlived, issue.situation]);
      if (gap || !issueSchema.safeParse({ ...issue, category: inferCategory(composeSituation(issue)) }).success) {
        const message = gap ?? "再多写一两句她的日子，故事才知道从哪里出发。";
        setHint(message);
        requestAnimationFrame(() => hintRef.current?.scrollIntoView({ block: "center" }));
        return;
      }
      setHint("");
      setIssue({ ...issue, category: inferCategory(composeSituation(issue)) });
      if (demo) setConsent(true);
    }
    if (step === 1) { openSummary(); return; }
    if (step === 2 && !selectedPortrait) { setError("请先选择一张角色形象。"); return; }
    if (step === 2 && !creationSchema.shape.profile.safeParse(profile).success) {
      setError("请补全角色设定后再继续。"); return;
    }
    setStep(step + 1);
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    if (step !== 1 || asked.current || clarification.question || clarification.explorationTheme || answers.length) return;
    asked.current = true;
    clarify();
  }, [step]);

  function openSummary() {
    const local = respondAsCoach({ ...issue, answers });
    setClarification((current) => ({
      question: "",
      originalQuestion: current.originalQuestion || local.originalQuestion,
      explorationTheme: reflects(composeSituation(issue), current.explorationTheme) ? current.explorationTheme : local.explorationTheme,
    }));
    setSummaryOpen(true);
  }

  const privacy = demo
    ? "你写下的话只用于这一次铺陈她的故事。故事是想象，不是建议，也不替你做决定。"
    : "这些话会先去掉常见的联系方式，只用来写她的故事。故事是想象，不是建议，也不替你做决定。";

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
        <p className="pl-create-lead">从她的生活说起。不用一次写完，哪一句是真的，就先留下哪一句。</p>
        <div className="pl-guide">
          {guides.map(([key, label, placeholder]) => <label key={key}>{label}
            <input maxLength={key === "lifeStage" ? 80 : 160} placeholder={placeholder} value={issue[key]}
              onChange={(event) => updateIssue({ ...issue, [key]: event.target.value })} />
          </label>)}
        </div>
        <label htmlFor="pl-situation">若还想多说一点</label>
        <div className="pl-jelly-input">
          <textarea id="pl-situation" rows={5} maxLength={500} aria-invalid={Boolean(hint)}
            aria-describedby="pl-writing-privacy pl-writing-hint"
            placeholder="最近，她……" value={issue.situation}
            onChange={(event) => updateIssue({ ...issue, situation: event.target.value })} />
          <SpeechInput embedded onText={(text) => updateIssue({ ...issue, situation: [issue.situation.trim(), text].filter(Boolean).join("\n").slice(0, 500) })} />
          <span className="pl-count">{issue.situation.length} / 500</span>
        </div>
        <label>你希望借她的故事看清什么
          <input maxLength={240} placeholder="一种不敢选的生活，或一个还没说出口的愿望" value={issue.intention}
            onChange={(event) => updateIssue({ ...issue, intention: event.target.value })} />
        </label>
        <p className="pl-quiet-note" id="pl-writing-privacy">{privacy}</p>
        {!demo && <label className="pl-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          我愿意用这些话，写她的故事。
        </label>}
        {hint && <p className="pl-hint" id="pl-writing-hint" role="alert" ref={hintRef}>{hint}</p>}
      </>}
      {step === 1 && <>
        <p className="pl-create-lead">顺着你已经写下的话，再问一两句。问完后，方向仍由你改、由你确认。</p>
        <div className="pl-chat" aria-label="顺着她的话">
          {composeSituation(issue) && <p className="pl-chat-you">{composeSituation(issue)}</p>}
          {answers.map((turn, index) => <div className="pl-chat-turn" key={index}>
            <p className="pl-chat-coach">{turn.question}</p><p className="pl-chat-you">{turn.answer}</p>
          </div>)}
          {clarification.question && <p className="pl-chat-coach">{clarification.question}</p>}
          {!clarification.question && clarification.explorationTheme && <p className="pl-chat-coach">我按你的话收了一个方向。你可以改成自己的说法。</p>}
        </div>
        {!demo && !consent && <label className="pl-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          我愿意用这些话，写她的故事。
        </label>}
        {issue.situation && !clarification.question && !clarification.explorationTheme &&
          <button type="button" className="secondary" onClick={() => clarify()}>顺着这句话问下去</button>}
        {clarification.question && <div className="pl-chat-compose">
          <div className="pl-jelly-input">
            <label className="sr-only" htmlFor="pl-coach-answer">回复</label>
            <textarea id="pl-coach-answer" value={answer} maxLength={240} rows={2} placeholder="接着说…"
              onChange={(event) => setAnswer(event.target.value)} />
            <SpeechInput embedded onText={(text) => setAnswer((previous) => [previous.trim(), text].filter(Boolean).join(" ").slice(0, 240))} />
          </div>
          <button type="button" className="primary" disabled={!answer.trim()} onClick={() =>
            clarify([...answers, { question: clarification.question, answer }])}>发送</button>
        </div>}
      </>}
      {step === 2 && <>
        <p className="pl-create-lead">选一张人物立绘。故事从你写下的处境出发，下面的句子都可以改。</p>
        {stale && <p role="status">处境改过了，请再看一眼她的设定。</p>}
        <div className="pl-character">
          <div className="pl-portrait">{selectedPortrait ? <img src={portraits[selectedPortrait]} alt="虚构人物牌面预览" /> : <span aria-hidden="true">✧</span>}</div>
          <div><h2>{profile.name || "她的名字"}</h2><p>{profile.occupation || "她的故事由你确认"}</p>
            <div className="pl-portrait-picker" aria-label="选择角色形象">
              {PORTRAITS.map((portrait, index) => <button type="button" key={portrait} aria-label={illustrations[index]}
                aria-pressed={selectedPortrait === portrait} onClick={() => { setSelectedPortrait(portrait); setProfile({ ...profile, portrait }); }}>
                <img src={portraits[portrait]} alt="" />
              </button>)}
            </div>
          </div>
        </div>
        <label>你希望借她的故事看清什么
          <textarea rows={2} maxLength={240} value={issue.intention} onChange={(event) => setIssue({ ...issue, intention: event.target.value })} />
        </label>
        <div className="pl-profile-heading">
          <h2>她的设定</h2>
          <button type="button" className="secondary" onClick={() => { void generateProfile(); }}>
            {profile.name ? "按她的处境再写一稿" : "按她的处境写一稿"}
          </button>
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
          <button type="button" className="secondary" key={name}
            aria-pressed={values.every((value, index) => value === preferences[index])}
            onClick={() => setPreferences([...PRESETS[name]])}><strong>{name}</strong><small>{moodNotes[name]}</small></button>
        )}</div>
        <details><summary>细调故事气质</summary>{PREFERENCES.map((label, index) => <label key={label}>{label} · {preferences[index]}
          <input type="range" min={1} max={5} value={preferences[index]} onChange={(event) => setPreferences(
            preferences.map((value, item) => index === item ? Number(event.target.value) : value) as Creation["preferences"])} /></label>)}</details>
        {!demo && !consent && <label className="pl-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          我愿意用这些话，写她的故事。
        </label>}
      </>}
      <div className="pl-actions pl-create-actions">
        <button type="button" className="pl-link" onClick={step === 0 ? onExit : () => { setStep(step - 1); setError(""); setHint(""); window.scrollTo(0, 0); }}>返回</button>
        {step < 3 ? <button type="button" className="primary" onClick={next}>{step === 1 ? (clarification.explorationTheme && !clarification.question ? "确认故事方向" : "自己定故事方向") : step === 2 ? "确认角色设定" : "继续"}</button>
          : <><button type="button" className="secondary" onClick={() => send("draft")}>保存草稿</button>
            <button type="button" className="primary" onClick={() => setUnlockOpen(true)}>开启这段人生</button></>}
      </div>
    </fieldset>
    {busy && <p role="status">正在听你说的，请稍候…</p>}{saved && <p role="status">草稿已收好。</p>}
    {error && <p className="pl-error" role="alert">{error}</p>}
    {summaryOpen && <CreationDialog title="就从这里，走进她的故事？" onClose={() => setSummaryOpen(false)}>
      <label>你想带进故事的问题<input maxLength={240} value={clarification.originalQuestion}
        onChange={(event) => setClarification({ ...clarification, originalQuestion: event.target.value })} /></label>
      <label>这段故事想靠近什么<textarea rows={3} maxLength={240} value={clarification.explorationTheme}
        onChange={(event) => setClarification({ ...clarification, explorationTheme: event.target.value })} /></label>
      <label>你希望看清什么<textarea rows={2} maxLength={240} value={issue.intention}
        onChange={(event) => setIssue({ ...issue, intention: event.target.value })} /></label>
      <div className="pl-actions"><button type="button" className="pl-link" onClick={() => setSummaryOpen(false)}>返回对话</button>
        <button type="button" className="primary" disabled={!clarification.originalQuestion.trim() || !clarification.explorationTheme.trim()} onClick={() => {
          const direction = JSON.stringify([clarification.originalQuestion, clarification.explorationTheme]);
          const packet = notes();
          setSummaryOpen(false); setStep(2); window.scrollTo(0, 0);
          remember(packet);
          if (direction !== profileDirection) void generateProfile();
        }}>就从这里开始</button></div>
    </CreationDialog>}
    {unlockOpen && <CreationDialog title="开启一段属于你的故事" onClose={() => setUnlockOpen(false)}>
      <p>付费开启，或用五种人生碎片各一枚兑换一次。</p>
      {demo ? <p className="pl-muted">当前为预览，直接走进她的故事。开场会按你写下的处境来写。</p> :
        (!modelAvailable || remaining < 1) && <p className="pl-muted">{!modelAvailable ? "故事这会儿还不能写成。" : "当前没有可用的开启次数，付费和碎片兑换入口暂未接通。"}</p>}
      <div className="pl-actions"><button type="button" className="pl-link" onClick={() => setUnlockOpen(false)}>返回</button>
        {(demo || (modelAvailable && remaining > 0)) && <button type="button" className="primary" onClick={() => { setUnlockOpen(false); void send("enqueue"); }}>
          {demo ? "开始体验" : "使用一次开启次数"}
        </button>}</div>
    </CreationDialog>}
    </div>
  </section>;
}
