/**
 * 퀴즈 HTML 두 장을 앱이 쓰는 데이터로 옮긴다.
 * 손으로 옮겨 적으면 126 문항에서 오타가 안 날 수 없다 — 파일에서 그대로 긁어낸다.
 */
const fs = require("fs");
const DIR = __dirname + "/data/";

const unesc = (s) =>
  s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\u3000/g, " ");
const strip = (s) => unesc(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

/* ── 1번 파일 ─────────────────────────────────────────── */
const h1 = fs.readFileSync(DIR + "quiz-source-1.html", "utf8");
const sections = [];
// <h2> 로 잘라 구역을 만든다
const parts = h1.split(/<h2>/).slice(1);
for (const part of parts) {
  const title = strip(part.slice(0, part.indexOf("</h2>")));
  if (title.includes("힌트찾기")) continue;       // 빼라고 하신 구역
  if (title.includes("추천 사용량")) continue;     // 진행자용 표
  const cards = [...part.matchAll(/<div class="question-card">([\s\S]*?)<\/div>\s*<\/div>/g)];
  const qs = [];
  for (const m of cards) {
    const body = m[1];
    const ai = body.indexOf('<div class="answer">');
    const head = strip(body.slice(0, ai));
    const answer = strip(body.slice(ai)).replace(/^정답:\s*/, "");
    // "1." 또는 "1. [에베소서]" 같은 머리 번호를 뗀다
    const prompt = head.replace(/^\d+\.\s*(\[[^\]]+\]\s*)?/, "").trim();
    const tag = (head.match(/^\d+\.\s*\[([^\]]+)\]/) || [])[1];
    qs.push({ prompt, answer, tag });
  }
  sections.push({ title, qs });
}

/* ── 2번 파일 ─────────────────────────────────────────── */
const h2 = fs.readFileSync(DIR + "quiz-source-2.html", "utf8");
const arts = [...h2.matchAll(/<article class="question-card">([\s\S]*?)<\/article>/g)];
const fill = [];
for (const m of arts) {
  const b = m[1];
  const type = strip((b.match(/<span class="type">([\s\S]*?)<\/span>/) || [])[1] || "");
  const ref = strip((b.match(/<span class="ref">([\s\S]*?)<\/span>/) || [])[1] || "");
  const prompt = strip((b.match(/<p class="prompt">([\s\S]*?)<\/p>/) || [])[1] || "");
  const choiceRaw = (b.match(/<div class="choices">([\s\S]*?)<\/div>/) || [])[1];
  const answer = strip((b.match(/<div class="answer">([\s\S]*?)<\/div>/) || [])[1] || "").replace(/^정답\s*/, "");
  let choices;
  if (choiceRaw) {
    choices = strip(choiceRaw)
      .split(/\s(?=[1-4]\s)/)
      .map((s) => s.replace(/^[1-4]\s*/, "").trim())
      .filter(Boolean);
  }
  fill.push({ type, ref, prompt, choices, answer });
}

console.log("1번 파일 구역:");
sections.forEach((s) => console.log("  -", s.title, "/", s.qs.length, "문항"));
console.log("2번 파일:", fill.length, "문항");
console.log("\n--- 1번 첫 문항 ---");
console.log(JSON.stringify(sections[0].qs[0], null, 1));
console.log("--- 2번 첫 문항 ---");
console.log(JSON.stringify(fill[0], null, 1));
console.log("--- 2번 객관식 예 ---");
console.log(JSON.stringify(fill.find((f) => f.choices), null, 1));

fs.writeFileSync(
  __dirname + "/data/quiz-raw.json",
  JSON.stringify({ sections, fill }, null, 1)
);
