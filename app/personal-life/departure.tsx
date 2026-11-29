"use client";

import { useEffect, useRef, useState } from "react";
import { INTENTIONS } from "@/lib/personal-creation";
import { drawOptions, INSPIRATION_CARDS, ROUNDS } from "@/lib/personal-ritual";
import type { GenerationSummary } from "@/server/personal-generation-store";
import { launchRequest } from "./launch-request";

type Card = typeof INSPIRATION_CARDS[number];
export function jobLabel(job: GenerationSummary) {
  if (job.status === "draft") return "脱敏草稿";
  if (job.status === "failed") return "生成已暂停";
  if (job.status === "ready") return "故事已准备好";
  if (!job.stage) return "构思全局故事蓝图";
  const chapter = Math.ceil(job.stage / 2);
  return job.stage % 2 ? `准备第 ${chapter} 章` : `审校第 ${chapter} 章`;
}
export default function Departure({ initial, onExit, onStart }: {
  initial: GenerationSummary;
  onExit: () => void;
  onStart: (id: string, intention: string, awareness?: string) => Promise<void>;
}) {
  const [job, setJob] = useState(initial);
  const [round, setRound] = useState(0);
  const [cards, setCards] = useState(() => drawOptions(0, []));
  const [history, setHistory] = useState<Card[]>([]);
  const [flipping, setFlipping] = useState<string>();
  const flipTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(flipTimer.current), []);
  const [revealed, setRevealed] = useState<Card>();
  const [intention, setIntention] = useState("");
  const [note, setNote] = useState("");
  const [keepNote, setKeepNote] = useState(false);
  const [error, setError] = useState("");
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const completedChapters = job.status === "ready" ? 5 : Math.floor(Math.max(0, job.stage - 1) / 2);
  const active = job.status === "queued" || job.status === "running";

  useEffect(() => {
    if (!active || paused) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      try {
        const updated = await launchRequest<{ job?: GenerationSummary; busy?: boolean }>(
          { action: "advance", id: initial.id }, undefined, controller.signal);
        if (controller.signal.aborted) return;
        if (updated.job) {
          setJob(updated.job);
          if (!["queued", "running"].includes(updated.job.status)) return;
        } else if (updated.busy) {
          const current = await launchRequest<{ job: GenerationSummary }>(undefined, initial.id, controller.signal);
          setJob(current.job);
          if (!["queued", "running"].includes(current.job.status)) return;
        }
        timer = setTimeout(tick, updated.busy ? 4500 : 400);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "任务暂时无法连接。");
        setPaused(true);
      }
    }
    timer = setTimeout(tick, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [initial.id, active, paused]);

  async function action(run: () => Promise<void>) {
    setBusy(true); setError("");
    try { await run(); }
    catch (cause) { setPaused(false); setError(cause instanceof Error ? cause.message : "暂时无法继续。"); }
    finally { setBusy(false); }
  }
  function nextRound(next: number) {
    clearTimeout(flipTimer.current);
    setFlipping(undefined);
    setRound(next);
    setCards(next < ROUNDS.length ? drawOptions(next, history.map(({ id }) => id)) : []);
    setRevealed(undefined);
  }
  return <section className="reader pl-departure">
    <div className="pl-ritual-intro">
      <h1>去见另一个她</h1>

    </div>
    <fieldset disabled={busy} className="pl-ritual-stage">
      {round < ROUNDS.length && <p className="pl-round-title">{ROUNDS[round]}</p>}
      {revealed ? <div className="coach pl-card-reading">
        <p aria-hidden="true" className="pl-card-symbol">{revealed.symbol}</p>
        <h3>{revealed.name} · {revealed.english}</h3><p>{revealed.meaning} · {revealed.reading}</p>
        <blockquote>{revealed.prompt}</blockquote>
        <button className="secondary" onClick={() => nextRound(Math.min(round + 1, ROUNDS.length))}>{round < ROUNDS.length - 1 ? "带着这句话，抽下一张" : "收起牌卡"}</button>
      </div> : cards.length > 0 && <div className="pl-card-hand">{cards.map((card, index) =>
        <button key={card.id} className={"tarot-card-back pl-card-back" + (flipping === card.id ? " pl-flipping" : "")} disabled={Boolean(flipping)} aria-label={`翻开第 ${index + 1} 张牌`} onClick={() => {
          setFlipping(card.id);
          const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches ||
            localStorage.getItem("herpara-personal-motion") === "off";
          flipTimer.current = setTimeout(() => {
            setFlipping(undefined); setRevealed(card); setHistory((previous) => [...previous, card]);
          }, reduced ? 0 : 290);
        }}><span className="tarot-card-seal">HER PARALLEL LIVES</span><span aria-hidden="true">✧</span></button>)}</div>}
      <div className="pl-actions">
        {round < ROUNDS.length ? <>
          {!revealed && <button className="pl-link" onClick={() => nextRound(round + 1)}>跳过这一轮</button>}
          <button className="pl-link" onClick={() => nextRound(ROUNDS.length)}>结束抽卡</button>
        </> : history.length < INSPIRATION_CARDS.length &&
          <button className="secondary" onClick={() => { setRevealed(undefined); setCards(drawOptions(round, history.map(({ id }) => id))); }}>自由抽牌</button>}
      </div>
      {job.status === "ready" && job.story_id && <button className="primary pl-ritual-enter" onClick={() =>
        action(() => onStart(job.story_id!, intention, keepNote ? note : undefined))}>打开专属故事</button>}
      <div className="pl-ritual-footer">
      <div className="pl-generation-status">
        <p role="status">{jobLabel(job)}<small>{completedChapters} / 5 章已审校</small></p>
        <progress max={5} value={completedChapters} aria-label="故事审校进度" />
      </div>
      {active && <p className="pl-wait-note">留在这里，故事会继续准备。</p>}
      {error && <p role="alert" className="pl-error">{error}</p>}
      {paused && active && <button className="secondary" onClick={() => { setError(""); setPaused(false); }}>恢复连接</button>}
      {job.status === "failed" && <button className="primary" disabled={busy} onClick={() => action(async () => {
        const updated = await launchRequest<{ job: GenerationSummary }>({ action: "retry", id: job.id });
        setJob(updated.job); setPaused(false);
      })}>从上一个已保存阶段重试</button>}
      <details className="pl-ritual-options">
      <summary>出发前的小记</summary>
      <details><summary>给这趟旅程留一个意图（选填）</summary>
      <label>出发之前，你想带着怎样的好奇心？
        <select value={intention} onChange={(e) => setIntention(e.target.value)}>
          <option value="">跳过体验意图</option>{INTENTIONS.map((option) => <option key={option}>{option}</option>)}
        </select>
      </label>
      </details>
      <details><summary>停一下，写下此刻的觉察</summary>
        <p>感受一次呼吸，留意现在浮现了什么。</p>
        <label>写给自己<textarea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></label>
        <label className="pl-consent"><input type="checkbox" checked={keepNote} onChange={(e) => setKeepNote(e.target.checked)} />
          进入故事时存到私人觉察。发送给 AI 前会在回望页另外征求同意。
        </label>
      </details>
      {history.length > 0 && <details><summary>已抽到的牌</summary><ul>{history.map((card) =>
        <li key={card.id}>{card.symbol} {card.name} · {card.prompt}</li>)}</ul></details>}
      </details>
      <div className="pl-actions">
        <button className="pl-link" onClick={onExit}>返回我的人生</button>
        {job.status !== "ready" && <button className="pl-link" onClick={() => {
          if (!window.confirm("取消这次生成并删除这份私人设定？已预留的开启次数会释放。")) return;
          setPaused(true);
          void action(async () => { await launchRequest({ action: "cancel", id: job.id }); onExit(); });
        }}>取消生成</button>}
      </div>
      </div>
    </fieldset>
  </section>;
}
