"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Creation } from "@/lib/personal-creation";
import type { GenerationSummary } from "@/server/personal-generation-store";
import CreationWizard from "./creation-wizard";
import Departure, { jobLabel } from "./departure";
import { launchRequest } from "./launch-request";

type Overview = { eligible: boolean; remaining: number; jobs: GenerationSummary[]; modelAvailable: boolean };
export default function LaunchPanel({ onStart, reloadLibrary, onMode }: {
  onStart: (id: string, intention: string, awareness?: string) => Promise<void>;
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
    modelAvailable={data.modelAvailable} onExit={close} onJob={(next) => { setDraft(undefined); setJob(next); }} />;

  const active = data?.jobs.find(({ status }) => status === "queued" || status === "running");
  return <section className="reader pl-entry">
    <div className="pl-entry-copy">
      <p className="eyebrow">我的平行人生</p><h1>如果人生能够重新展开一次</h1>
      <p className="prose">有没有一个问题，你反复思考了很久，却始终没有找到自己的答案？你可以创造另一个她，陪她走过与你有关的岔路。</p>
      <p>五章十五次选择，多条人生路线。每章有 Coach 回望，结局后可以保存完整的综合回望。体验约 20–30 分钟，故事准备时可以抽取启示牌。</p>
      {loading && <p role="status">正在检查内测资格…</p>}
      {error === "请先登录账号。" ? <Link className="primary" href="/#collection">登录后查看内测资格</Link>
        : error && <p className="pl-error" role="alert">{error} <button className="pl-link" onClick={refresh}>重试</button></p>}
      {data && <p role="status">{data.eligible ? `可用内测资格 ${data.remaining} 次` : "此账号暂未获得内测资格。"}
        {!data.modelAvailable && " · 故事 AI 生成暂未开放。"}</p>}
      {active ? <button className="primary" onClick={() => setJob(active)}>继续准备这段人生</button>
        : data?.eligible && <button className="primary" onClick={() => setDraft({ id: crypto.randomUUID() })}>创建我的故事</button>}
    </div>
    <details className="pl-example"><summary>看一段体验示例</summary>
      <p>林岚在日常工作之外收到一个临时邀约。答应意味着失去固定的周末，拒绝也可能让她继续想象那是一段怎样的生活。</p>
      <p>她可以先问清真实投入、把邀约改成一周试做，或者决定暂时保留现在的安排。</p>
      <p>体验中的 Coach 可能会问：她愿意改变什么，才能知道自己向往的是这份工作，还是一种重新决定时间的权利？</p>
    </details>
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
