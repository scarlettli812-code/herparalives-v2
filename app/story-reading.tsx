import type { ReactNode } from "react";
import { DIMENSION_INFO } from "@/lib/dimensions";
import type { Fork, Story, StoryOption } from "@/lib/story-schema";

export function ReadingPassage({ fork, flags, font, continuation }: {
  fork: Fork;
  flags: ReadonlySet<string>;
  font: number;
  continuation?: string;
}) {
  return <>
    {fork.echoes.filter(({ ifFlag }) => flags.has(ifFlag)).map(({ ifFlag, text }) =>
      <p className="echo" key={ifFlag}>↳ {text}</p>,
    )}
    <div className="prose" style={{ fontSize: font }}>
      {fork.scenes.map((scene, index) => <p key={index}>{scene}</p>)}
      {continuation?.trim() ? <p>{continuation}</p> : null}
    </div>
  </>;
}

export function ReadingChoices({ fork, onChoose, disabled }: {
  fork: Fork;
  onChoose: (option: StoryOption) => void;
  disabled?: boolean;
}) {
  return <>
    <p className="choice-prompt">{fork.prompt}</p>
    <div className="options">
      {fork.options.map((option, index) => (
        <button key={option.id} onClick={() => onChoose(option)} disabled={disabled}>
          <span>{String(index + 1).padStart(2, "0")}</span>
          {option.text}
          <b aria-hidden="true">↗</b>
        </button>
      ))}
    </div>
    <p className="muted small">每个选择都有获得，也有代价。</p>
  </>;
}

export function StoryReader({ story, chapterIndex, forkIndex, completedChapters, font, onFontChange, tools, children }: {
  story: Story;
  chapterIndex: number;
  forkIndex: number;
  completedChapters: number;
  font: number;
  onFontChange: (size: number) => void;
  tools?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="reader">
      <div className="reader-meta">
        <span>第 {chapterIndex + 1} 章 / 共 {story.chapters.length} 章 · 岔路 {forkIndex + 1}</span>
        <div>
          {tools}
          <button type="button" aria-label="减小字号" onClick={() => onFontChange(Math.max(16, font - 2))}>A−</button>
          <button type="button" aria-label="增大字号" onClick={() => onFontChange(Math.min(26, font + 2))}>A＋</button>
        </div>
      </div>
      <div className="progress" aria-hidden="true">
        <i style={{ width: `${(completedChapters / story.chapters.length) * 100}%` }} />
      </div>
      <h1>{story.chapters[chapterIndex].title}</h1>
      {children}
    </section>
  );
}

export function ChoiceFeedback({ option, description, onContinue, disabled, children }: {
  option: StoryOption;
  description?: string;
  onContinue: () => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="coach" aria-live="polite">
      <p className="eyebrow">选择之后 · {DIMENSION_INFO[option.dimension].label}</p>
      <h3>{option.text}</h3>
      <p>{description ?? option.reason}</p>
      <p className="muted">代价：{option.cost}</p>
      {children}
      <button className="primary" disabled={disabled} onClick={onContinue}>继续这段人生 →</button>
    </div>
  );
}
