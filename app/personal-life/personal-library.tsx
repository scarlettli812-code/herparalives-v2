"use client";

import Link from "next/link";
import { ReadingChoices, ReadingPassage } from "../story-reading";
import StoryCard from "../story-card";
import VortexScene from "../vortex-scene";
import { useEffect, useState } from "react";
import {
  buildReflectionFacts, REFLECTION_VERSION, validateReflection, type PersonalStory, type ReflectionNote,
} from "@/lib/personal-reflection";
import type { PrivateJourney } from "@/server/personal-reflection-store";
import LaunchPanel from "./launch-panel";
import { DIMENSION_INFO, DIMENSIONS } from "@/lib/dimensions";
import { INTENTIONS } from "@/lib/personal-creation";
import PersonalReflection, { portraits } from "./reflection";

type StoryEntry = { id: string; name: string; title: string };
type JourneyEntry = Pick<PrivateJourney, "id" | "story_id" | "completed" | "reflection_status">;
type Listing = { stories: StoryEntry[]; journeys: JourneyEntry[] };
type Loaded = { journey: PrivateJourney; bundle: PersonalStory };

async function request<T>(body?: unknown, id?: string): Promise<T> {
  const result = await fetch("/api/personal-life" + (id ? "?id=" + encodeURIComponent(id) : ""), {
    cache: "no-store",
    ...(body !== undefined && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await result.json();
  if (!result.ok) throw new Error(data.message ?? "私人故事暂时打不开。");
  return data as T;
}

function statusOf(journey: PrivateJourney) {
  if (journey.reflection_status === "generating" && journey.reflection_started_at &&
      Date.now() - Date.parse(journey.reflection_started_at) > 180000) return "failed";
  return journey.reflection_status;
}

export default function PersonalLibrary() {
  const [listing, setListing] = useState<Listing>();
  const [loaded, setLoaded] = useState<Loaded>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [launchFocused, setLaunchFocused] = useState(false);
  const [intention, setIntention] = useState("");
  const [font, setFont] = useState(18);
  const [motion, setMotion] = useState(true);
  const [generateOnCompletion, setGenerateOnCompletion] = useState(false);
  const [requestedId, setRequestedId] = useState<string>();
  const activeId = loaded?.journey.id;
  const running = loaded && statusOf(loaded.journey) === "generating";

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setRequestedId(params.get("journey") ?? undefined);
    const saved = Number(localStorage.getItem("herpara-personal-font"));
    if (saved >= 16 && saved <= 26) setFont(saved);
    setMotion(!matchMedia("(prefers-reduced-motion: reduce)").matches &&
      localStorage.getItem("herpara-personal-motion") !== "off");
  }, []);

  useEffect(() => {
    let cancelled = false;
    request<Listing>().then((data) => { if (!cancelled) setListing(data); })
      .catch((cause: Error) => { if (!cancelled) setError(cause.message); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!requestedId) return;
    let cancelled = false;
    request<Loaded>(undefined, requestedId).then((data) => {
      if (!cancelled) setLoaded(data);
    }).catch((cause: Error) => { if (!cancelled) setError(cause.message); });
    return () => { cancelled = true; };
  }, [requestedId]);

  useEffect(() => {
    if (!activeId || !running) return;
    let cancelled = false;
    let inFlight = false;
    const timer = window.setInterval(async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const latest = await request<Loaded>(undefined, activeId);
        if (!cancelled) setLoaded(latest);
      } catch {
        // Preserve the already-rendered basic reflection while offline.
      } finally { inFlight = false; }
    }, 3500);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [activeId, running]);

  async function begin(storyId: string, selectedIntention = "", awareness?: string) {
    const created = await request<{ id: string }>({ action: "start", storyId, intention: selectedIntention, awareness });
    await open(created.id);
  }
  const start = (storyId: string) => perform(() => begin(storyId, intention));

  async function open(id: string) {
    const next = await request<Loaded>(undefined, id);
    setLoaded(next);
    setIntention("");
    setLaunchFocused(false);
    setGenerateOnCompletion(false);
    history.replaceState(null, "", "/personal-life?journey=" + id);
    window.scrollTo(0, 0);
  }

  async function showList() {
    setLoaded(undefined);
    setRequestedId(undefined);
    history.replaceState(null, "", "/personal-life");
    await perform(async () => setListing(await request<Listing>()));
  }

  async function perform(action: () => Promise<void>) {
    if (pending) return;
    setPending(true);
    setError("");
    try { await action(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "暂时无法继续。"); }
    finally { setPending(false); }
  }

  const facts = loaded && buildReflectionFacts(loaded.bundle, loaded.journey.choice_ids);
  const story = loaded?.bundle.story;
  const report = facts && loaded?.journey.reflection_version === REFLECTION_VERSION &&
    loaded.journey.reflection_status === "ready" ? validateReflection(loaded.journey.reflection, facts) : undefined;
  const lastStep = facts?.steps.at(-1);
  const activeChapter = facts?.next && story?.chapters[facts.next.chapterIndex];
  const feedbackDue = loaded && lastStep && loaded.journey.last_feedback < loaded.journey.revision;
  async function saveReading(action: Record<string, unknown>) {
    if (!loaded) return;
    const { journey } = await request<{ journey: PrivateJourney }>({ journeyId: loaded.journey.id,
      revision: loaded.journey.revision, ...action });
    setLoaded({ ...loaded, journey });
    window.scrollTo(0, 0);
    return journey;
  }
  const reviewDue = Boolean(loaded && lastStep && facts &&
    loaded.journey.last_reviewed < loaded.journey.revision &&
    facts.points.at(-1)?.id === lastStep.chapterId && activeChapter?.id !== lastStep.chapterId);
  const reviewed = story?.chapters.find(({ id }) => id === lastStep?.chapterId);
  const flags = new Set(facts?.steps.flatMap(({ option }) => option.sets));

  return (
    <main className={"museum immersive" + (loaded ? " screen-read" : " screen-personal") + (motion ? "" : " motion-paused")}>
      <VortexScene active={false} paused={!motion} />
      <header className="game-hud">
        {loaded ? <button className="game-back" onClick={showList}>← 我的平行人生</button> :
          <Link className="game-back" href="/#personal">← 主界面</Link>}
        <span className="game-location">{story?.card.tagline ?? "我的平行人生"}</span>
        <div className="hud-tools">
          <button className="motion-toggle" aria-label={motion ? "暂停动效" : "开启动效"} aria-pressed={!motion}
            onClick={() => { setMotion(!motion); localStorage.setItem("herpara-personal-motion", motion ? "off" : "on"); }}>
            {motion ? "Ⅱ" : "▷"}<span>动效</span>
          </button>
          <Link href="/#collection" className="my-entry" aria-label="我的">
            <span className="my-avatar" aria-hidden="true">✧</span>我的
          </Link>
        </div>
      </header>
      <div className={"pl-shell" + (motion ? " pl-motion" : "")} style={{ "--pl-reading-size": font + "px" } as React.CSSProperties}>
      {error && (loaded || requestedId || error !== "请先登录账号。") && <p className="pl-error" role="alert">{error} {loaded && <button className="pl-link" onClick={() => perform(() => open(loaded.journey.id))}>重新加载存档</button>}</p>}
      {!loaded && <LaunchPanel onStart={begin} onMode={setLaunchFocused}
        reloadLibrary={async () => { try { setListing(await request<Listing>()); } catch { /* The entry handles unavailability. */ } }} />}
      {!loaded && listing && !launchFocused && <div className="pl-library">
        <h2>我的私人故事</h2>
        {listing && !listing.stories.length && <p>这里会收录已确认并完成生成的私人故事。你的资料只在自己的账号下可见。</p>}
        {listing?.stories.map((entry) => <section key={entry.id}>
          <h3>{entry.name} · {entry.title}</h3>
          <label className="pl-replay-intention">重玩意图（选填）<select value={intention} onChange={(e) => setIntention(e.target.value)}>
            <option value="">不设置</option>{INTENTIONS.map((option) => <option key={option}>{option}</option>)}
          </select></label>
          <button className="secondary" disabled={pending} onClick={() => start(entry.id)}>重新体验</button>
          <button className="pl-link" disabled={pending} onClick={() => {
            if (!window.confirm("删除这段私人故事、所有体验进度及回望？")) return;
            void perform(async () => {
              await request({ action: "delete_story", storyId: entry.id });
              setListing(await request<Listing>());
            });
          }}>删除故事</button>
          {listing.journeys.filter(({ story_id }) => story_id === entry.id).map((journey, index) =>
            <button className="pl-link" key={journey.id} disabled={pending} onClick={() => perform(() => open(journey.id))}>
              {journey.completed ? (journey.reflection_status === "generating" ? "已完成 · 正在生成回望" : "查看综合回望") : "继续体验"} · 第 {listing.journeys.filter(({ story_id }) => story_id === entry.id).length - index} 次
            </button>)}
        </section>)}
      </div>}
      {loaded && story && facts && (
        feedbackDue ? <section className="reader pl-reader">
          <h1>{lastStep.chapter}</h1>
          <div className="coach" aria-live="polite">
          <p className="eyebrow">选择之后 · {DIMENSION_INFO[lastStep.option.dimension].label}</p>
          <h3>{lastStep.option.text}</h3>
          <p className="prose">{lastStep.option.outcome || lastStep.option.reason}</p>
          {lastStep.option.outcome && <p>{lastStep.option.reason}</p>}
          <dl className="pl-brief">
            {lastStep.option.gain && <><dt>获得</dt><dd>{lastStep.option.gain}</dd></>}
            <dt>代价</dt><dd>{lastStep.option.cost}</dd>
            {lastStep.option.unknown && <><dt>未可知</dt><dd>{lastStep.option.unknown}</dd></>}
            <dt>主要变化</dt><dd>{DIMENSION_INFO[lastStep.option.dimension].label}{lastStep.option.direction === "up" ? "上升" : "回落"}</dd>
          </dl>
          <button className="primary" disabled={pending} onClick={() => perform(async () => {
            await saveReading({ action: "feedback" });
          })}>继续这段人生</button>
          </div>
        </section> : reviewDue && lastStep ? <section className="reader pl-reader">
          <p className="eyebrow">章末回望</p><h1>{lastStep.chapter}</h1>
          <ul>{facts.steps.filter((step) => step.chapterId === lastStep.chapterId).map(({ option }) =>
            <li key={option.id}><strong>{option.text}</strong><p>{option.outcome || option.reason}</p></li>
          )}</ul>
          {reviewed && <>
            <div className="coach"><span>✧ 一点回望</span><p>{reviewed.coachDefault}</p></div>
            <p className="pl-muted">本章五维变化 · {DIMENSIONS.filter((dim) => {
              const values = facts.points.slice(-2).map((point) => point.values[dim]);
              return values[0] !== values[1];
            }).map((dim) => {
              const values = facts.points.slice(-2).map((point) => point.values[dim]);
              return DIMENSION_INFO[dim].label + (values[1] > values[0] ? "上升" : "回落");
            }).join("、") || "暂时持平"}</p>
            {activeChapter && <p className="pl-muted">下一章 · {activeChapter.title}</p>}
            <dl className="pl-brief"><dt>获得</dt><dd>{lastStep.option.gain ?? "这一章发生的变化见上方记录。"}</dd>
              <dt>代价</dt><dd>{lastStep.option.cost}</dd>{lastStep.option.unknown && <><dt>未可知</dt><dd>{lastStep.option.unknown}</dd></>}</dl>
          </>}
          <button className="primary" disabled={pending} onClick={() => perform(async () => {
            const result = await request<{ journey: PrivateJourney }>({ action: "review",
              journeyId: loaded.journey.id, revision: loaded.journey.revision });
            setLoaded({ ...loaded, journey: result.journey }); window.scrollTo(0, 0);
          })}>
            {facts.ending ? "走向结局与回望" : "翻开下一章"}
          </button>
        </section> : facts.ending ? <PersonalReflection key={loaded.journey.id} bundle={loaded.bundle} facts={facts}
          report={report} status={statusOf(loaded.journey)} initialNote={loaded.journey.reflection_note}
          onReplay={() => start(loaded.journey.story_id)}
          onGenerate={async (includeNote) => {
            await request({ action: "generate", consent: true, includeNote, journeyId: loaded.journey.id });
            setLoaded(await request<Loaded>(undefined, loaded.journey.id));
          }}
          onSave={async (note: ReflectionNote) => {
            const result = await request<{ journey: PrivateJourney }>({ action: "note", journeyId: loaded.journey.id, note });
            setLoaded((existing) => existing && { ...existing, journey: result.journey });
          }} />
        : !loaded.journey.started ? <section className="reader pl-reader">
          <p className="eyebrow">在故事开始之前</p>
          <h1>先认识一下，{story.card.name}。</h1>
          <div className="pl-story-intro">
            <StoryCard
              entry={{ story: { ...story, card: { ...story.card, portrait: portraits[loaded.bundle.portrait] } }, categories: [] }}
              drawn={false}
              index={0}
              startLabel="走进她的人生"
              startDisabled={pending}
              onStart={() => perform(async () => {
                await saveReading({ action: "enter", consent: generateOnCompletion });
              })}
            />
            <div>
              <p className="notice">原创虚构人物 · AI 辅助创作</p>
              <p className="prose">{story.situation.who}</p>
              <h3>她想要什么</h3>
              <p className="prose">{story.situation.wants}</p>
              <div className="situation-grid">
                <div><h3>手里的资源</h3>{story.situation.resources.map((item) => <p key={item}>＋ {item}</p>)}</div>
                <div><h3>现实的限制</h3>{story.situation.constraints.map((item) => <p key={item}>· {item}</p>)}</div>
              </div>
            </div>
          </div>
          <label className="pl-consent"><input type="checkbox" checked={generateOnCompletion}
            onChange={(event) => setGenerateOnCompletion(event.target.checked)} />
            完成故事后生成深度回望。同意把已确认的脱敏主题、虚构故事和本局路径发送至当前 AI 服务。
          </label>
        </section> : facts.next && activeChapter && <section className="reader pl-reader">
          <div className="reader-meta">
            <span>第 {facts.next.chapterIndex + 1} 章 / 共 {story.chapters.length} 章 · 岔路 {facts.steps.filter(({ chapterId }) => chapterId === activeChapter.id).length + 1}</span>
            <div>
              <button aria-label="减小字号" onClick={() => { const next = Math.max(16, font - 2); setFont(next); localStorage.setItem("herpara-personal-font", String(next)); }}>A−</button>
              <button aria-label="增大字号" onClick={() => { const next = Math.min(26, font + 2); setFont(next); localStorage.setItem("herpara-personal-font", String(next)); }}>A＋</button>
            </div>
          </div>
          <div className="progress" aria-hidden="true"><i style={{ width: `${(facts.points.length - 1) / story.chapters.length * 100}%` }} /></div>
          <h1>{activeChapter.title}</h1>
          <ReadingPassage fork={facts.next.fork} flags={flags} font={font} />
          <ReadingChoices fork={facts.next.fork} disabled={pending} onChoose={(option) => perform(async () => {
            const journey = await saveReading({ action: "choose", choiceId: option.id });
            if (!journey?.completed || !journey.reflection_consent) return;
            try {
              await request({ action: "generate", consent: true, journeyId: journey.id });
              const updated = await request<Loaded>(undefined, journey.id);
              setLoaded((current) => current?.journey.id === updated.journey.id &&
                current.journey.last_feedback === updated.journey.last_feedback ? updated : current);
            } catch { /* The basic reflection stays available and offers a retry. */ }
          })} />
        </section>
      )}
      </div>
      <p className="game-endnote">人物与未来均为虚构 · 不替你选择人生</p>
    </main>
  );
}
