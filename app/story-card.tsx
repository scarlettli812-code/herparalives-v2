"use client";

import { useState } from "react";
import { STORY_CATEGORIES, type CatalogEntry } from "@/lib/story-catalog";
import type { Story } from "@/lib/story-schema";

export default function StoryCard({
  entry,
  drawn,
  onStart,
  index,
  startLabel = "体验这一段人生",
  startDisabled,
}: {
  entry: CatalogEntry;
  drawn: boolean;
  onStart: (story: Story) => void;
  index: number;
  startLabel?: string;
  startDisabled?: boolean;
}) {
  const [flipped, setFlipped] = useState(false);
  const { story, categories } = entry;
  return (
    <article
      className={[
        "story-card hall-card relic-card",
        drawn ? "drawn-card" : "",
      ].join(" ")}
      aria-label={story.card.tagline}
    >
      {drawn && (
        <p className="drawn-label" role="status">
          ✧ 这一次，她与你相遇
        </p>
      )}
      <button
        className={["cover relic-cover", flipped ? "is-flipped" : ""].join(" ")}
        aria-label={(flipped ? "翻回" : "翻看") + story.card.name + "的故事卡"}
        aria-pressed={flipped}
        onClick={() => setFlipped(!flipped)}
      >
        <div className="relic-inner">
          <div className="relic-front" aria-hidden={flipped}>
            <span className="relic-corner top-left" />
            <span className="relic-corner top-right" />
            <span className="relic-serial">
              LIFE / {(index + 1).toString().padStart(2, "0")}
            </span>
            <div className="portrait-halo" />
            {story.card.portrait ? (
              <div
                className="story-specific-portrait"
                style={{ backgroundImage: `url("${story.card.portrait}")` }}
              />
            ) : (
              <svg
                className="story-card-concept"
                viewBox="0 0 160 200"
                aria-hidden="true"
              >
                <path fill="#9fae8d15" stroke="#cbbc8a" d="M36 36h88v132H36z" />
                <path
                  fill="#cbbb8a22"
                  stroke="#d7cca1"
                  d="M36 36l47 17v132l-47-17z"
                />
                <path
                  fill="none"
                  stroke="#d7cca1"
                  d="M44 52l30 11m-30 3l30 11m-30 3l30 11m-30 3l30 11M76 121v10M83 150l41-35"
                />
                <circle cx="107" cy="73" r="8" fill="#d7cca1" />
                <path
                  stroke="#b6c49b"
                  fill="none"
                  d="M90 100h25m-25 5h25m-25 5h25"
                />
              </svg>
            )}
            <div className="portrait-floor" />
            <span className="relic-theme">{story.card.theme}</span>
            <div className="cover-title">
              <small>{story.card.name}</small>
              {!story.card.portrait && (
                <span className="story-character-pending">
                  角色待建立 · 封面示意
                </span>
              )}
              <h3>{story.card.tagline}</h3>
            </div>
            <span className="relic-star">✧</span>
          </div>
          <div
            className={
              "relic-back" + (story.card.portrait ? " has-character" : "")
            }
            aria-hidden={!flipped}
          >
            {story.card.portrait && (
              <div
                className="character-card-back"
                style={{ backgroundImage: `url("${story.card.portrait}")` }}
                aria-hidden="true"
              />
            )}
            <span className="relic-star">✧</span>
            <dl className="relic-profile">
              <div>
                <dt>姓名</dt>
                <dd>{story.card.name}</dd>
              </div>
              {story.person?.ageRange && (
                <div>
                  <dt>年龄</dt>
                  <dd>{story.person.ageRange}</dd>
                </div>
              )}
              {story.person?.occupation && (
                <div>
                  <dt>职业</dt>
                  <dd>{story.person.occupation}</dd>
                </div>
              )}
              {(story.person?.state || story.person?.stage) && (
                <div>
                  <dt>状态</dt>
                  <dd>{story.person.state || story.person.stage}</dd>
                </div>
              )}
            </dl>
            <h3>{story.card.question}</h3>
            <p className="relic-back-meta">
              约 {story.card.minutes} 分钟 · 情绪强度 {story.card.intensity}
            </p>
            <small>
              {story.inspiredBy ? "受真实人物启发 · 虚构改编" : "原创虚构人物"}
            </small>
          </div>
        </div>
        <span className="flip-hint">
          {flipped ? "↶ 翻回人物" : "轻触，翻开她的处境"}
        </span>
      </button>
      <div className="card-bottom">
        <div className="story-tags">
          {categories.map((id) => (
            <span key={id}>
              {STORY_CATEGORIES.find((c) => c.id === id)?.label}
            </span>
          ))}
        </div>
        <button className="card-play" onClick={() => onStart(story)} disabled={startDisabled}>
          {startLabel} <span aria-hidden="true">→</span>
        </button>
        <div className="story-card-meta">
          <small>
            {story.status === "placeholder"
              ? "体验样篇 · AI 辅助 · 未审校"
              : story.aiAssisted
                ? "AI 辅助创作"
                : "策展故事"}
          </small>
          <span>约 {story.card.minutes} 分钟</span>
        </div>
      </div>
    </article>
  );
}
