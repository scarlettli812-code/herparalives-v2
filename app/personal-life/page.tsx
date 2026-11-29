import type { Metadata } from "next";
import PersonalLibrary from "./personal-library";
import "./personal-life.css";

export const metadata: Metadata = {
  title: "我的平行人生｜私人故事与回望",
  robots: { index: false, follow: false },
};

export default function PersonalLifePage() {
  return <PersonalLibrary />;
}
