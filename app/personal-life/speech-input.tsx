"use client";

import { useEffect, useRef, useState } from "react";

type SpeechResults = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type Recognition = {
  lang: string;
  onresult: ((event: SpeechResults) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

function recognitionConstructor() {
  const browser = window as SpeechWindow;
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

export default function SpeechInput({ onText, disabled, embedded = false }: {
  onText: (text: string) => void;
  disabled?: boolean;
  embedded?: boolean;
}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState("");
  const active = useRef<Recognition | null>(null);
  const receiveText = useRef(onText);
  receiveText.current = onText;

  useEffect(() => {
    setSupported(Boolean(recognitionConstructor()));
    return () => {
      if (active.current) {
        active.current.onend = null;
        active.current.onerror = null;
        active.current.onresult = null;
        active.current.abort();
      }
    };
  }, []);

  function toggle() {
    if (active.current) { active.current.stop(); return; }
    const Recognition = recognitionConstructor();
    if (!Recognition) return;
    setMessage("");
    const recognition = new Recognition();
    recognition.lang = "zh-CN";
    recognition.onresult = ({ results }) => {
      const text = Array.from(results, (result) => result[0]?.transcript ?? "").join("").trim();
      if (text) {
        receiveText.current(text);
        setMessage(embedded ? "已写入，可改" : "已转成文字，可以修改后再继续。");
      }
    };
    recognition.onerror = ({ error }) => {
      setMessage(error === "not-allowed" || error === "service-not-allowed"
        ? "麦克风还没打开。直接写也很好。"
        : "没听清。可以再试，或直接写。");
    };
    recognition.onend = () => { active.current = null; setListening(false); };
    try {
      recognition.start();
      active.current = recognition;
      setListening(true);
    } catch { setMessage("这会儿听不见。直接写也很好。"); }
  }

  if (!supported) return null;
  return <span className={embedded ? "pl-mic-slot" : "pl-speech"}>
    <button type="button" className={embedded ? "pl-mic" : "secondary"} disabled={disabled} onClick={toggle}
      aria-pressed={listening} aria-label={listening ? "停止聆听" : "语音输入"}>
      {embedded ? <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path d="M12 14.5a3 3 0 0 0 3-3v-5a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3z" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M8 11.5a4 4 0 0 0 8 0M12 15.5v2.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg> : listening ? "停止听写" : "语音输入"}
    </button>
    {(listening || message) && <small className="pl-mic-status" role="status">{listening ? "在听" : message}</small>}
  </span>;
}
