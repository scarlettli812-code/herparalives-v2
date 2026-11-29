import type { Fork, StoryOption } from "@/lib/story-schema";

export function ReadingPassage({ fork, flags, font }: {
  fork: Fork;
  flags: ReadonlySet<string>;
  font: number;
}) {
  return <>
    {fork.echoes.filter(({ ifFlag }) => flags.has(ifFlag)).map(({ ifFlag, text }) =>
      <p className="echo" key={ifFlag}>↳ {text}</p>,
    )}
    <div className="prose" style={{ fontSize: font }}>
      {fork.scenes.map((scene, index) => <p key={index}>{scene}</p>)}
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
