"use client";

import Link from "next/link";
import StoryBook from "./story-book";
import { ChoiceFeedback, ReadingPassage, StoryReader } from "../story-reading";
import { StoryChapterReview, StoryEnding, StoryOpening } from "../story-stages";
import VortexScene from "../vortex-scene";
import { useEffect, useState } from "react";
import {
  buildReflectionFacts, REFLECTION_VERSION, validateReflection, type PersonalStory, type ReflectionNote,
} from "@/lib/personal-reflection";
import type { PrivateJourney } from "@/server/personal-reflection-store";
import LaunchPanel from "./launch-panel";
import { DIMENSION_INFO, DIMENSIONS } from "@/lib/dimensions";
import { INTENTIONS } from "@/lib/personal-creation";
import { findFork } from "@/lib/journey";
import PersonalReflection from "./reflection";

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

export default function PersonalLibrary({ demo = false }: { demo?: boolean }) {
  const [listing, setListing] = useState<Listing>();
  const [loaded, setLoaded] = useState<Loaded>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [launchFocused, setLaunchFocused] = useState(false);
  const [intention, setIntention] = useState("");
  const [font, setFont] = useState(18);
  const [paginated, setPaginated] = useState(false);
  const [motion, setMotion] = useState(true);
  const [generateOnCompletion, setGenerateOnCompletion] = useState(false);
  const [showReflection, setShowReflection] = useState(false);
  const [requestedId, setRequestedId] = useState<string>();
  const activeId = loaded?.journey.id;
  const running = loaded && statusOf(loaded.journey) === "generating";

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setRequestedId(params.get("journey") ?? undefined);
    const saved = Number(localStorage.getItem("herpara-personal-font"));
    if (saved >= 16 && saved <= 26) setFont(saved);
    setPaginated(localStorage.getItem("herpara-personal-reader") === "pages");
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
      if (cancelled) return;
      setLoaded(data);
      const hash = location.hash;
      setShowReflection(hash === "#reflection" || hash === "#life-insight");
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

  async function open(id: string, reflection = false) {
    const next = await request<Loaded>(undefined, id);
    setLoaded(next);
    setIntention("");
    setLaunchFocused(false);
    setGenerateOnCompletion(false);
    setShowReflection(reflection);
    history.replaceState(null, "", "/personal-life?journey=" + id + (reflection ? "#reflection" : ""));
    window.scrollTo(0, 0);
  }

  function enterReflection() {
    if (!loaded) return;
    setShowReflection(true);
    history.replaceState(null, "", "/personal-life?journey=" + loaded.journey.id + "#reflection");
    window.scrollTo(0, 0);
  }

  function backToEnding() {
    if (!loaded) return;
    setShowReflection(false);
    history.replaceState(null, "", "/personal-life?journey=" + loaded.journey.id);
    window.scrollTo(0, 0);
  }

  async function showList() {
    setLoaded(undefined);
    setRequestedId(undefined);
    setShowReflection(false);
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
    if (action.action !== "choose") window.scrollTo(0, 0);
    return journey;
  }
  const reviewDue = Boolean(loaded && lastStep && facts &&
    loaded.journey.last_reviewed < loaded.journey.revision &&
    facts.points.at(-1)?.id === lastStep.chapterId && activeChapter?.id !== lastStep.chapterId);
  const reviewed = story?.chapters.find(({ id }) => id === lastStep?.chapterId);
  const feedbackFork = feedbackDue && story ? findFork(story, lastStep.nodeId) : undefined;
  const readerPosition = feedbackFork || facts?.next;
  const visibleSteps = feedbackFork ? facts?.steps.slice(0, -1) : facts?.steps;
  const flags = new Set(visibleSteps?.flatMap(({ option }) => option.sets));
  const screen = !loaded ? "personal" : feedbackFork ? "read"
    : reviewDue ? "chapter" : facts?.ending ? "ending" : loaded.journey.started ? "read" : "situation";
  const reflecting = showReflection && screen === "ending";
  const chapterCount = (facts?.points.length ?? 1) - 1 - (feedbackFork && reviewDue ? 1 : 0);

  function changeFont(size: number) {
    setFont(size);
    localStorage.setItem("herpara-personal-font", String(size));
  }

  function changeReadingMode() {
    setPaginated(!paginated);
    localStorage.setItem("herpara-personal-reader", paginated ? "continuous" : "pages");
  }

  return (
    <main className={`museum immersive screen-${screen}${loaded ? " personal-story-flow" : " personal-museum"}${motion ? "" : " motion-paused"}`}>
      <VortexScene active={false} paused={!motion} />
      <header className="game-hud">
        {loaded ? <button className="game-back" onClick={() => { if (reflecting) backToEnding(); else void showList(); }}>
          ← {reflecting ? "结局" : "我的平行人生"}
        </button> :
          <Link className="game-back" href="/#home">← 主界面</Link>}
        <span className="game-location">{reflecting ? "综合回望" : story?.card.tagline ?? "我的平行人生"}</span>
        <div className="hud-tools">
          <button className="motion-toggle" aria-label={motion ? "暂停动效" : "开启动效"} aria-pressed={!motion}
            onClick={() => { setMotion(!motion); localStorage.setItem("herpara-personal-motion", motion ? "off" : "on"); }}>
            {motion ? "Ⅱ" : "▷"}<span>动效</span>
          </button>
          <Link href="/#collection" className="my-entry" aria-label="我的">
            <span className="my-avatar" aria-hidden="true">✧</span>
            <span>我的</span>
          </Link>
        </div>
      </header>
      {error && (loaded || requestedId || error !== "请先登录账号。") && (
        <div className="pl-shell personal-story-error">
          <p className="pl-error" role="alert">{error} {loaded && <button className="pl-link"
            onClick={() => perform(() => open(loaded.journey.id))}>重新加载存档</button>}</p>
        </div>
      )}
      {!loaded && <div className={"pl-shell" + (motion ? " pl-motion" : "")}>
      <LaunchPanel demo={demo} hasArchive={Boolean(listing?.stories.length)} onStart={begin} onMode={setLaunchFocused}
        reloadLibrary={async () => { try { setListing(await request<Listing>()); } catch { /* The entry handles unavailability. */ } }} />
      {listing?.stories.length && !launchFocused ? <div className="pl-library" id="personal-archive">
        <h2>我的私人故事</h2>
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
            <button className="pl-link" key={journey.id} disabled={pending} onClick={() => perform(() => open(journey.id, journey.completed))}>
              {journey.completed ? (journey.reflection_status === "generating" ? "已完成 · 正在生成回望" : "查看综合回望") : "继续体验"} · 第 {listing.journeys.filter(({ story_id }) => story_id === entry.id).length - index} 次
            </button>)}
        </section>)}
      </div> : null}
      </div>}
      {loaded && story && facts && (
        <>
          {screen === "situation" && <StoryOpening story={story} disabled={pending} onStart={() => perform(async () => {
            await saveReading({ action: "enter", consent: generateOnCompletion });
          })}>
            <label className="notice personal-story-consent">
              <input type="checkbox" checked={generateOnCompletion}
                onChange={(event) => setGenerateOnCompletion(event.target.checked)} />
              {demo ? "完成故事后自动展开回望。" : "完成故事后生成深度回望。同意把已确认的脱敏主题、虚构故事和本局路径发送至当前 AI 服务。"}
            </label>
          </StoryOpening>}
          {screen === "read" && readerPosition && (
            <StoryReader story={story} chapterIndex={readerPosition.chapterIndex} forkIndex={readerPosition.forkIndex}
              completedChapters={chapterCount} font={font} onFontChange={changeFont}
              tools={!feedbackFork && readerPosition.fork.scenes.length > 1 && (
                <button type="button" className="reader-mode" onClick={changeReadingMode}>{paginated ? "连续阅读" : "逐页阅读"}</button>
              )}>
              {feedbackFork && lastStep ? <>
                <ReadingPassage fork={feedbackFork.fork} flags={flags} font={font} continuation={lastStep.option.outcome} />
                <ChoiceFeedback option={lastStep.option} description={lastStep.option.reason} disabled={pending}
                  onContinue={() => perform(async () => { await saveReading({ action: "feedback" }); })} />
              </> : <StoryBook key={loaded.journey.id + ":" + readerPosition.fork.id}
                fork={readerPosition.fork} flags={flags} font={font} initialPage={loaded.journey.scene_index}
                paginated={paginated} disabled={pending}
                onPage={(index) => {
                  if (loaded.journey.scene_index >= index) return;
                  void perform(async () => {
                    const { journey } = await request<{ journey: PrivateJourney }>({
                      action: "scene", index, journeyId: loaded.journey.id, revision: loaded.journey.revision,
                    });
                    setLoaded({ ...loaded, journey });
                  });
                }}
                onChoose={(option) => perform(async () => {
                  const journey = await saveReading({ action: "choose", choiceId: option.id });
                  if (!journey?.completed || !journey.reflection_consent) return;
                  try {
                    await request({ action: "generate", consent: true, journeyId: journey.id });
                    const updated = await request<Loaded>(undefined, journey.id);
                    setLoaded((current) => current?.journey.id === updated.journey.id &&
                      current.journey.last_feedback === updated.journey.last_feedback ? updated : current);
                  } catch { /* The basic reflection stays available and offers a retry. */ }
                })} />}
            </StoryReader>
          )}
          {screen === "chapter" && lastStep && reviewed && (
            <StoryChapterReview chapter={reviewed} name={story.card.name} choices={facts.steps.map(({ option }) => option)}
              finished={Boolean(facts.ending)} disabled={pending} onContinue={() => perform(async () => {
                await saveReading({ action: "review" });
              })}>
              <p className="fragment-earned">
                ✦ 本章处境 · {DIMENSIONS.flatMap((dim) => {
                  const [before, after] = facts.points.slice(-2).map(({ values }) => values[dim]);
                  return before === after ? [] : [DIMENSION_INFO[dim].label + (after > before ? "上升" : "回落")];
                }).join("、") || "暂时持平"}
              </p>
              <p className="muted small">只标出这一章有起落的维度。</p>
            </StoryChapterReview>
          )}
          {screen === "ending" && facts.ending && (reflecting ? (
            <div className={"pl-shell" + (motion ? " pl-motion" : "")} style={{ "--pl-reading-size": font + "px" } as React.CSSProperties}>
              <PersonalReflection key={loaded.journey.id} bundle={loaded.bundle} facts={facts}
                report={report} status={statusOf(loaded.journey)} initialNote={loaded.journey.reflection_note}
                onReplay={() => start(loaded.journey.story_id)}
                onGenerate={async (includeNote) => {
                  await request({ action: "generate", consent: true, includeNote, journeyId: loaded.journey.id });
                  setLoaded(await request<Loaded>(undefined, loaded.journey.id));
                }}
                onSave={async (note: ReflectionNote) => {
                  const result = await request<{ journey: PrivateJourney }>({
                    action: "note", journeyId: loaded.journey.id, note,
                  });
                  setLoaded((existing) => existing && { ...existing, journey: result.journey });
                }} />
            </div>
          ) : (
            <StoryEnding story={story} ending={facts.ending} steps={facts.steps.map(({ chapterId, option }) => ({
              option, chapter: story.chapters.findIndex(({ id }) => id === chapterId) + 1,
            }))}>
              <button type="button" className="primary" onClick={enterReflection}>阅读综合回望 →</button>
              <button type="button" className="secondary" disabled={pending} onClick={() => start(loaded.journey.story_id)}>
                再走一次岔路
              </button>
            </StoryEnding>
          ))}
        </>
      )}
      <p className="game-endnote">人物与未来均为虚构 · 不替你选择人生</p>
    </main>
  );
}
