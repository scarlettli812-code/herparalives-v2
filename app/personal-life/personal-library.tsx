"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  buildReflectionFacts, REFLECTION_VERSION, validateReflection, type PersonalStory, type ReflectionNote,
} from "@/lib/personal-reflection";
import type { PrivateJourney } from "@/server/personal-reflection-store";
import PersonalReflection, { PersonalPortrait } from "./reflection";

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
  const [intro, setIntro] = useState(false);
  const [chapterReview, setChapterReview] = useState("");
  const [previewChoice, setPreviewChoice] = useState("");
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
      if (!cancelled) { setLoaded(data); setIntro(data.journey.choice_ids.length === 0); }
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

  async function start(storyId: string) {
    await perform(async () => {
      const created = await request<{ id: string }>({ action: "start", storyId });
      await open(created.id);
    });
  }

  async function open(id: string) {
    const next = await request<Loaded>(undefined, id);
    setLoaded(next);
    setIntro(next.journey.choice_ids.length === 0);
    setChapterReview("");
    setPreviewChoice("");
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
  const selected = facts?.next?.fork.options.find(({ id }) => id === previewChoice);
  const flags = new Set(facts?.steps.flatMap(({ option }) => option.sets));

  return (
    <main className={"pl-shell" + (motion ? " pl-motion" : "")} style={{ "--pl-reading-size": font + "px" } as React.CSSProperties}>
      <header className="pl-top">
        {loaded ? <button className="pl-link" onClick={showList}>我的平行人生</button> :
          <Link className="pl-link" href="/#personal">返回主站</Link>}
        {loaded && <div className="pl-preferences">
          <button onClick={() => { const next = Math.max(16, font - 2); setFont(next); localStorage.setItem("herpara-personal-font", String(next)); }} aria-label="减小字号">A−</button>
          <button onClick={() => { const next = Math.min(26, font + 2); setFont(next); localStorage.setItem("herpara-personal-font", String(next)); }} aria-label="增大字号">A＋</button>
          <button aria-label="播放回望动效" aria-pressed={motion} onClick={() => { setMotion(!motion); localStorage.setItem("herpara-personal-motion", motion ? "off" : "on"); }}>动效</button>
        </div>}
      </header>
      {error && <p className="pl-error" role="alert">{error} {loaded && <button className="pl-link" onClick={() => perform(() => open(loaded.journey.id))}>重新加载存档</button>}</p>}
      {!loaded && <div className="pl-library">
        <p className="pl-kicker">私人故事</p>
        <h1>我的平行人生</h1>
        {!listing && !error && <p role="status">正在读取私人故事…</p>}
        {error === "请先登录账号。" && <Link href="/#collection" className="primary">前往「我的」登录</Link>}
        {listing && !listing.stories.length && <p>这里会收录已确认并完成生成的私人故事。你的资料只在自己的账号下可见。</p>}
        {listing?.stories.map((entry) => <section key={entry.id}>
          <h2>{entry.name} · {entry.title}</h2>
          <button className="secondary" disabled={pending} onClick={() => start(entry.id)}>开启一段新体验</button>
          {listing.journeys.filter(({ story_id }) => story_id === entry.id).map((journey, index) =>
            <button className="pl-link" key={journey.id} disabled={pending} onClick={() => perform(() => open(journey.id))}>
              {journey.completed ? "查看综合回望" : "继续体验"} · 第 {listing.journeys.filter(({ story_id }) => story_id === entry.id).length - index} 次
            </button>)}
        </section>)}
      </div>}
      {loaded && story && facts && (
        chapterReview && lastStep ? <section className="pl-reader">
          <p className="pl-kicker">章末回望</p><h1>{lastStep.chapter}</h1>
          <ul>{facts.steps.filter((step) => step.chapterId === lastStep.chapterId).map(({ option }) =>
            <li key={option.id}><strong>{option.text}</strong><p>{option.outcome || option.reason}</p></li>
          )}</ul>
          <button className="primary" onClick={() => { setChapterReview(""); window.scrollTo(0, 0); }}>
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
        : intro ? <section className="pl-reader pl-start">
          <PersonalPortrait bundle={loaded.bundle} /><h1>{story.card.name} · {story.card.tagline}</h1>
          <p>{story.situation.who}</p><p>{story.situation.wants}</p><p className="pl-muted">{loaded.bundle.explorationTheme}</p>
          <label className="pl-consent"><input type="checkbox" checked={generateOnCompletion}
            onChange={(event) => setGenerateOnCompletion(event.target.checked)} />
            完成故事后生成深度回望。同意把已确认的脱敏主题、虚构故事和本局路径发送至当前 AI 服务。
          </label>
          <button className="primary" onClick={() => setIntro(false)}>走进她的人生</button>
        </section> : facts.next && activeChapter && <section className="pl-reader">
          <p className="pl-kicker">第 {facts.next.chapterIndex + 1} 章 · {activeChapter.title}</p>
          <h1>{facts.next.fork.prompt}</h1>
          {facts.next.fork.echoes.filter(({ ifFlag }) => flags.has(ifFlag)).map(({ text }, i) => <p className="pl-muted" key={i}>{text}</p>)}
          {facts.next.fork.scenes.map((scene, index) => <p key={index}>{scene}</p>)}
          {selected ? <div className="pl-hypothesis">
            <h2>{selected.text}</h2><p>{selected.outcome}</p><p>{selected.reason}</p>
            <p className="pl-muted">代价 · {selected.cost}</p>
            <button className="primary" disabled={pending} onClick={() => perform(async () => {
              const result = await request<{ journey: PrivateJourney }>({
                action: "choose", journeyId: loaded.journey.id, revision: loaded.journey.revision, choiceId: selected.id,
              });
              const nextFacts = buildReflectionFacts(loaded.bundle, result.journey.choice_ids);
              if (nextFacts.points.length > facts.points.length) setChapterReview(activeChapter.id);
              setLoaded({ ...loaded, journey: result.journey });
              setPreviewChoice("");
              window.scrollTo(0, 0);
              if (result.journey.completed && generateOnCompletion) {
                try {
                  await request({ action: "generate", consent: true, journeyId: loaded.journey.id });
                  const refreshed = await request<Loaded>(undefined, loaded.journey.id);
                  setLoaded((current) => current?.journey.id === refreshed.journey.id ? refreshed : current);
                } catch {
                  // The base reflection stays available and includes a retry control.
                }
              }
            })}>继续这段人生</button>
          </div> : <div className="pl-options">
            {facts.next.fork.options.map((option) => <button className="secondary" key={option.id}
              onClick={() => setPreviewChoice(option.id)}>{option.text}</button>)}
          </div>}
        </section>
      )}
    </main>
  );
}
