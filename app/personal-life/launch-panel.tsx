"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Creation } from "@/lib/personal-creation";
import type { GenerationSummary } from "@/server/personal-generation-store";
import CreationWizard from "./creation-wizard";
import Departure, { jobLabel } from "./departure";
import { launchRequest } from "./launch-request";

type Overview = { eligible: boolean; remaining: number; jobs: GenerationSummary[]; modelAvailable: boolean };
export default function LaunchPanel({ onStart, reloadLibrary, onMode, demo = false, hasArchive }: {
  onStart: (id: string, intention: string, awareness?: string) => Promise<void>;
  demo?: boolean;
  hasArchive: boolean;
  reloadLibrary: () => Promise<void>;
  onMode: (focused: boolean) => void;
}) {
  const [data, setData] = useState<Overview>();
  const [draft, setDraft] = useState<{ id: string; creation?: Creation }>();
  const [job, setJob] = useState<GenerationSummary>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function refresh() {
    setError(""); setLoading(true);
    try { setData(await launchRequest<Overview>()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "暂时无法读取资格。"); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);
  useEffect(() => { onMode(Boolean(draft || job)); }, [draft, job, onMode]);
  function close() { setDraft(undefined); setJob(undefined); void refresh(); void reloadLibrary(); }
  if (job) return <Departure initial={job} onExit={close} onStart={onStart} />;
  if (draft && data) return <CreationWizard key={draft.id} id={draft.id} draft={draft.creation} remaining={data.remaining}
    modelAvailable={data.modelAvailable} demo={demo} onExit={close} onJob={(next) => { setDraft(undefined); setJob(next); }} />;

  const active = data?.jobs.find(({ status }) => status === "queued" || status === "running");
  return <section className="reader pl-entry">
    <div className="pl-entry-hero">
      <div className="pl-entry-copy">
        <h1>把现实里的问号，<br />放进另一段人生。</h1>
        <p className="prose">写下一件你正在犹豫的事，AI 会把它写成一段由你选择走向的故事。走到结局后，Coach 会陪你回看这些选择，换个角度看看最初的问题。</p>
        {loading && <p role="status">正在为你打开这段旅程…</p>}
        {error === "请先登录账号。" ? <Link className="primary" href="/#collection">登录后创建故事</Link>
          : error && <p className="pl-error" role="alert">{error} <button className="pl-link" onClick={refresh}>重试</button></p>}
        {active ? <button className="primary" onClick={() => setJob(active)}>继续准备这段人生</button>
          : data && <button className="primary" onClick={() => setDraft({ id: crypto.randomUUID() })}>创建我的故事</button>}
        {data && !data.modelAvailable && <p className="pl-muted" role="status">故事生成暂未开放。</p>}
        {hasArchive && <a className="pl-link pl-archive-link" href="#personal-archive">继续或回看我的故事</a>}
        <p className="pl-unlock-note">付费开启，或用五种人生碎片各一枚兑换一次。</p>
      </div>
    </div>
    {data?.jobs.filter(({ status, id }) => status !== "cancelled" && id !== active?.id).map((item) => <div className="pl-job-row" key={item.id}>
      <strong>{jobLabel(item)}</strong>
      <button className="pl-link" onClick={async () => {
        try {
          if (item.status !== "draft") { setJob(item); return; }
          const entry = await launchRequest<{ creation: Creation }>(undefined, item.id);
          setDraft({ id: item.id, creation: entry.creation });
        } catch (cause) { setError(cause instanceof Error ? cause.message : "暂时无法读取草稿。"); }
      }}>{item.status === "draft" ? "继续创建" : item.status === "ready" ? "查看故事卡" : "查看生成状态"}</button>
      {item.status === "draft" && <button className="pl-link" onClick={async () => {
        if (!window.confirm("删除这份私人草稿？")) return;
        try { await launchRequest({ action: "cancel", id: item.id }); await refresh(); }
        catch (cause) { setError(cause instanceof Error ? cause.message : "暂时无法删除草稿。"); }
      }}>删除草稿</button>}
    </div>)}
  </section>;
}
