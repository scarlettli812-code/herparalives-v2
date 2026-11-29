import type { ReactNode } from "react";
import { DIMENSIONS, DIMENSION_INFO } from "@/lib/dimensions";
import { journeyState } from "@/lib/journey";
import type { Story, StoryOption } from "@/lib/story-schema";

export function StoryOpening({ story, onStart, disabled, children, attribution = true, footnote }: {
  story: Story;
  onStart: () => void;
  disabled?: boolean;
  children?: ReactNode;
  attribution?: boolean;
  footnote?: ReactNode;
}) {
  return (
    <section className="reader">
      <p className="eyebrow">BEFORE THE STORY BEGINS</p>
      <h1>先认识一下，{story.card.name}。</h1>
      {attribution && <p className="notice">
        {story.status === "placeholder"
          ? "原创虚构开发样篇 · AI 辅助起草 · 尚未内容审校"
          : story.inspiredBy
            ? "灵感来自 " + story.inspiredBy.person + " · " + story.inspiredBy.note
            : "原创虚构人物"}
        {story.aiAssisted && story.status !== "placeholder" ? " · AI 辅助创作" : ""}
      </p>}
      <p className="prose">{story.situation.who}</p>
      <h3>她想要什么</h3>
      <p className="prose">{story.situation.wants}</p>
      <div className="situation-grid">
        <div>
          <h3>手里的资源</h3>
          {story.situation.resources.map((item) => <p key={item}>＋ {item}</p>)}
        </div>
        <div>
          <h3>现实的限制</h3>
          {story.situation.constraints.map((item) => <p key={item}>· {item}</p>)}
        </div>
      </div>
      {children}
      <button className="primary" disabled={disabled} onClick={onStart}>故事从这里开始 →</button>
      {footnote}
    </section>
  );
}

function Radar({ choices, name }: { choices: StoryOption[]; name: string }) {
  const state = journeyState(choices);
  const point = (index: number, radius: number) => {
    const angle = (index * Math.PI * 2) / DIMENSIONS.length;
    return `${110 + Math.sin(angle) * radius},${110 - Math.cos(angle) * radius}`;
  };
  return (
    <svg viewBox="0 0 220 220" className="radar" role="img" aria-label={name + "的五维处境示意，无数字评分"}>
      {[35, 60, 85].map((radius) => (
        <polygon key={radius} points={DIMENSIONS.map((_, index) => point(index, radius)).join(" ")}
          fill="none" stroke="#ddd8df" />
      ))}
      <polygon points={DIMENSIONS.map((dim, index) => point(index, Math.max(0, Math.min(85, 35 + state[dim] * 5)))).join(" ")}
        fill="#9d8eb642" stroke="#88749f" strokeWidth="2" />
      {DIMENSIONS.map((dim, index) => {
        const [x, y] = point(index, 100).split(",");
        return <text key={dim} x={x} y={y} textAnchor="middle" dominantBaseline="middle" fill={DIMENSION_INFO[dim].color}
          fontSize="12">{DIMENSION_INFO[dim].label}</text>;
      })}
    </svg>
  );
}

export function StoryChapterReview({ chapter, chapterIndex, name, choices, coach, finished, onContinue, disabled, children }: {
  chapter: Story["chapters"][number];
  chapterIndex: number;
  coach?: string;
  name: string;
  choices: StoryOption[];
  finished: boolean;
  onContinue: () => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className="reader chapter-recap">
      <p className="eyebrow">A MOMENT TO LOOK BACK</p>
      <div className="recap-head">
        <span className="chapter-number">{String(chapterIndex + 1).padStart(2, "0")}</span>
        <h1>{chapter.title}</h1>
        <p className="recap-label">章末回望</p>
      </div>
      <Radar choices={choices} name={name} />
      <p className="muted center small">五维描述{name}的处境，不是你的分数。</p>
      <div className="coach"><span>✧ 一点回望</span><p>{coach ?? chapter.coachDefault}</p></div>
      {children}
      <button className="primary" disabled={disabled} onClick={onContinue}>
        {finished ? "走向结局与回望" : "翻开下一章"} →
      </button>
    </section>
  );
}

export function StoryEnding({ story, ending, steps, children }: {
  story: Story;
  ending: Story["endings"][number];
  steps: { option: StoryOption; chapter: number }[];
  children: ReactNode;
}) {
  return (
    <section className="reader">
      <p className="eyebrow">AN ENDING, AND A BEGINNING</p>
      <h1>{ending.title}</h1>
      <p className="prose">{ending.text}</p>
      <Radar choices={steps.map(({ option }) => option)} name={story.card.name} />
      <h3>这一路，你替她做过的选择</h3>
      <ol className="choice-history">
        {steps.map(({ option, chapter }) => <li key={option.id}>
          <small>第 {chapter} 章 · {DIMENSION_INFO[option.dimension].label}</small>{option.text}
        </li>)}
      </ol>
      <div className="coach"><span>✧ 留给自己的问题</span><p>{story.closingQuestion}</p></div>
      <div className="actions">{children}</div>
    </section>
  );
}
