"use client";

import { useRef, useState } from "react";
import type { Fork, StoryOption } from "@/lib/story-schema";
import { ReadingChoices, ReadingPassage } from "../story-reading";

export default function StoryBook({ fork, flags, font, initialPage, paginated, disabled, onPage, onChoose }: {
  fork: Fork;
  flags: ReadonlySet<string>;
  font: number;
  initialPage: number;
  paginated: boolean;
  disabled: boolean;
  onPage: (index: number) => void;
  onChoose: (option: StoryOption) => void;
}) {
  const pageCount = fork.scenes.length;
  const [page, setPage] = useState(() => Math.max(0, Math.min(initialPage, pageCount - 1)));
  const [direction, setDirection] = useState<"back" | "forward">();
  const start = useRef<HTMLElement>(null);
  const final = page >= pageCount - 1;

  function turn(next: number) {
    setDirection(next < page ? "back" : "forward");
    setPage(next);
    if (next > page) onPage(next);
    start.current?.focus({ preventScroll: true });
    start.current?.scrollIntoView({ block: "nearest" });
  }

  if (!paginated) return <>
    <ReadingPassage fork={fork} flags={flags} font={font} />
    <ReadingChoices fork={fork} disabled={disabled} onChoose={onChoose} />
  </>;

  return <section className="pl-book" aria-label="故事书" ref={start} tabIndex={-1}>
    <div key={page} data-turn={direction} className="pl-book-leaf">
      <ReadingPassage fork={{ ...fork, scenes: fork.scenes.slice(page, page + 1), echoes: page === 0 ? fork.echoes : [] }}
        flags={flags} font={font} />
    </div>
    {pageCount > 1 && <nav className="pl-book-controls" aria-label="故事翻页">
      <button type="button" className="secondary" disabled={page === 0 || disabled} onClick={() => turn(page - 1)}>← 上一页</button>
      <small className="muted" aria-live="polite">第 {page + 1} / {pageCount} 页</small>
      <button type="button" className="secondary" disabled={final || disabled} onClick={() => turn(page + 1)}>下一页 →</button>
    </nav>}
    {final && <ReadingChoices fork={fork} disabled={disabled} onChoose={onChoose} />}
  </section>;
}
