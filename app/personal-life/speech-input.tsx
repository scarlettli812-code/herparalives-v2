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

export default function SpeechInput({ onText, disabled }: {
  onText: (text: string) => void;
  disabled?: boolean;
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
        setMessage("已转成文字，可以修改后再继续。");
      }
    };
    recognition.onerror = ({ error }) => {
      setMessage(error === "not-allowed" || error === "service-not-allowed"
        ? "麦克风或语音识别权限未开启。你也可以直接打字。"
        : "这次没有识别成功，可以再试一次或直接打字。");
    };
    recognition.onend = () => { active.current = null; setListening(false); };
    try {
      recognition.start();
      active.current = recognition;
      setListening(true);
    } catch { setMessage("暂时无法启动麦克风，可以直接打字。"); }
  }

  return <div className="pl-speech">
    {supported ? <>
      <button type="button" className="secondary" disabled={disabled} onClick={toggle} aria-pressed={listening}>
        {listening ? "停止听写" : "语音输入"}
      </button>
      <small>音频可能由浏览器的语音识别服务处理。识别文字可编辑。</small>
    </> : <small>可直接打字，或使用设备键盘自带的听写。</small>}
    {(listening || message) && <small role="status">{listening ? "正在听写…" : message}</small>}
  </div>;
}
