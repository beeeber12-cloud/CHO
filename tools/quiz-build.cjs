/**
 * 성경퀴즈대회 문제지(md) → 앱 데이터(src/data/bibleQuiz.ts)
 *
 *   node tools/quiz-build.cjs
 *
 * 문제지는 `tools/data/quiz-source-{1,2}.md` 두 장이다. 교회에서 받은 그대로 두고
 * 여기서 긁어낸다 — 126 문항을 손으로 옮기면 오타가 안 날 수 없다.
 * 문제지가 바뀌면 md 만 갈아 끼우고 다시 돌리면 된다.
 *
 * 문제지의 생김새 (두 파일이 조금 다르다)
 *   1번: `## 구역` 아래 `**3.** 문제` → 보기 → `**정답: …**` → `> 📖 근거 본문`
 *   2번: `### 07. 빈칸 채우기 · 에베소서 5:18 · ✏️수정됨` 아래 같은 모양
 * 둘 다 문제 끝에 `✏️ **수정:** …` 이 붙기도 한다 (원본에서 고친 자리).
 */
const fs = require("fs");
const path = require("path");
const DATA = path.join(__dirname, "data");

const SUP = { 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
const toSup = (n) => String(n).split("").map((d) => SUP[d] || d).join("");

/** 근거 본문 덩어리를 뽑는다 — `> 📖 **참조** (개역개정)` + 다음 줄들 */
function proofsOf(block) {
  const out = [];
  const lines = block.split("\n");
  let cur = null;
  for (const raw of lines) {
    if (!raw.startsWith(">")) {
      if (cur && cur.text) { out.push(cur); cur = null; }
      continue;
    }
    const line = raw.replace(/^>\s?/, "").trimEnd();
    const head = line.match(/^📖\s*\*\*(.+?)\*\*\s*\(개역개정\)\s*$/);
    if (head) {
      if (cur && cur.text) out.push(cur);
      cur = { ref: head[1].trim(), text: "" };
      continue;
    }
    if (!cur) continue;
    if (!line.trim()) continue;
    const body = line.replace(/<sup>(\d+)<\/sup>/g, (_, n) => (cur.text ? " " : "") + toSup(n) + " ");
    cur.text = (cur.text + " " + body).replace(/\s+/g, " ").trim();
  }
  if (cur && cur.text) out.push(cur);
  return out;
}

/** 한 문항 덩어리를 뜯는다 */
function parseQuestion(block) {
  const ansLine = block.match(/^\*\*정답:\s*([\s\S]*?)\*\*\s*$/m);
  if (!ansLine) return null;
  const answer = ansLine[1].replace(/\s+/g, " ").trim();

  const before = block.slice(0, block.indexOf(ansLine[0]));
  // 보기 줄 — ①②③④ 로 시작하는 한 줄
  let choices;
  let promptLines = [];
  for (const raw of before.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith(">")) continue;
    if (/^①/.test(line)) {
      choices = line
        .split(/(?=[①②③④⑤])/)
        .map((s) => s.replace(/^[①②③④⑤]\s*/, "").trim())
        .filter(Boolean);
      continue;
    }
    promptLines.push(line);
  }
  const prompt = promptLines.join(" ").replace(/\s+/g, " ").trim();

  const fixedLine = block.match(/^✏️\s*\*\*수정:\*\*\s*([\s\S]*?)$/m);
  const fixed = fixedLine ? fixedLine[1].replace(/\s+/g, " ").trim() : undefined;

  return { prompt, choices, answer, proofs: proofsOf(block), fixed };
}

/** 1번 파일 — `## 구역` 으로 나누고 `**n.**` 로 문항을 센다 */
function parseFile1() {
  const md = fs.readFileSync(path.join(DATA, "quiz-source-1.md"), "utf8").replace(/\r\n/g, "\n");
  const chunks = md.split(/^## /m).slice(1);
  const sections = [];
  for (const chunk of chunks) {
    const title = chunk.slice(0, chunk.indexOf("\n")).trim();
    if (title.includes("힌트찾기")) continue;      // 빼 달라고 하신 구역
    if (title.includes("추천 사용량")) continue;    // 진행자용 표
    // `### OX 문제` 같은 작은 머리는 문항 구분에 쓰지 않는다 — 번호가 이어진다.
    // 개인전 B 만 `**3. [에베소서]**` 처럼 책 이름을 달고 있다 (그 꼬리표는 버린다)
    const blocks = chunk.split(/^\*\*\d+\.(?:\s*\[[^\]]*\])?\*\*\s*/m).slice(1);
    const qs = [];
    for (const b of blocks) {
      const q = parseQuestion(b);
      if (q) qs.push(q);
    }
    sections.push({ title, qs });
  }
  return sections;
}

/** 2번 파일 — `### 07. 빈칸 채우기 · 에베소서 5:18` 이 문항 머리다 */
function parseFile2() {
  const md = fs.readFileSync(path.join(DATA, "quiz-source-2.md"), "utf8").replace(/\r\n/g, "\n");
  const blocks = md.split(/^### /m).slice(1);
  const qs = [];
  for (const b of blocks) {
    const head = b.slice(0, b.indexOf("\n")).trim();
    const m = head.match(/^\d+\.\s*([^·]+?)\s*·\s*([^·]+?)\s*(?:·.*)?$/);
    if (!m) continue;
    const q = parseQuestion(b.slice(b.indexOf("\n")));
    if (!q) continue;
    q.type = m[1].trim();
    q.ref = m[2].trim();
    qs.push(q);
  }
  return qs;
}

/* ── 구역 이름을 앱에서 쓸 짧은 이름으로 ─────────────────── */
const SEC = [
  { match: "단체전 기본", id: "team", title: "단체전 기본", sub: "OX · 객관식 · 단답형" },
  { match: "초성퀴즈", id: "chosung", title: "초성 퀴즈", sub: "자음만 보고 맞히기" },
  { match: "성경암송", id: "memory", title: "성경 암송", sub: "빈칸 채우기" },
  { match: "개인전 A", id: "soloA", title: "개인전 A", sub: "대표 릴레이" },
  { match: "개인전 B", id: "soloB", title: "개인전 B", sub: "대표 최강전 · 고난도" },
  { match: "최종전", id: "final", title: "최종전", sub: "고난도 변별" }
];

const kindOf = (sid, q) => {
  if (sid === "chosung") return "chosung";
  if (q.answer === "O" || q.answer === "X") return "ox";
  if (q.choices) return "choice";
  if (q.prompt.includes("　") || q.prompt.includes("______")) return "fill";
  return "short";
};

const j = JSON.stringify;
const emitQ = (id, q, kind) =>
  "      {\n" +
  [
    `        id: ${j(id)}`,
    `        prompt: ${j(q.prompt)}`,
    q.choices ? `        choices: ${j(q.choices)}` : null,
    `        answer: ${j(q.answer.replace(/^[①②③④⑤]\s*/, "").trim())}`,
    q.ref ? `        ref: ${j(q.ref)}` : null,
    `        kind: ${j(kind)}`,
    q.proofs.length
      ? `        proofs: [\n` +
        q.proofs.map((p) => `          { ref: ${j(p.ref)}, text: ${j(p.text)} }`).join(",\n") +
        `\n        ]`
      : null,
    q.fixed ? `        fixed: ${j(q.fixed)}` : null
  ]
    .filter(Boolean)
    .join(",\n") +
  "\n      },";

const sections1 = parseFile1();
const fill = parseFile2();

const out = [];
out.push(`/**
 * 은혜교회 전교인 성경퀴즈대회 문제.
 *
 * **손으로 쓴 파일이 아니다.** 교회 문제지(\`tools/data/quiz-source-{1,2}.md\`)에서
 * \`node tools/quiz-build.cjs\` 로 뽑아낸다. 고칠 일이 있으면 md 를 고치고 다시 돌릴 것.
 *
 * 문항마다 **근거 성경 본문**(\`proofs\`)이 붙어 있다 — 정답만 보여 주면 "왜 그게 답이지"
 * 에서 멈추는데, 본문을 같이 보면 거기서 한 번 더 읽게 된다.
 * 본문 안의 \`**…**\` 는 정답에 해당하는 자리다 (화면에서 굵게 그린다).
 *
 * 대회 전 '힌트찾기' 16장은 빼 달라고 하셔서 넣지 않았다.
 */

export type QuizKind = "ox" | "choice" | "short" | "fill" | "chosung";

/** 정답의 근거가 되는 성경 본문 */
export interface QuizProof {
  /** "에베소서 2:8-9" */
  ref: string;
  /** 본문. 절 번호는 위첨자(⁸)로, 정답 자리는 \`**…**\` 로 표시돼 있다 */
  text: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  /** 객관식 보기 (없으면 주관식) */
  choices?: string[];
  /** 정답 — 객관식은 보기 글귀와 같게 맞춰 두었다 */
  answer: string;
  /** 성경 어디인지 (빈칸 문제 머리에 적혀 있다) */
  ref?: string;
  kind: QuizKind;
  proofs?: QuizProof[];
  /** 원본 문제지에서 고친 자리 — 왜 고쳤는지 */
  fixed?: string;
}

export interface QuizSection {
  id: string;
  title: string;
  sub: string;
  questions: QuizQuestion[];
}

export const QUIZ_TITLE = "은혜교회 전교인 성경퀴즈대회";
export const QUIZ_RANGE = "에베소서 · 빌립보서 · 골로새서 · 빌레몬서";
export const QUIZ_MODE = "단체전 & 개인전";

export const QUIZ_SECTIONS: QuizSection[] = [`);

for (const def of SEC) {
  const found = sections1.find((s) => s.title.includes(def.match));
  if (!found) throw new Error("구역을 못 찾음: " + def.match);
  out.push(`  {
    id: ${j(def.id)},
    title: ${j(def.title)},
    sub: ${j(def.sub)},
    questions: [`);
  found.qs.forEach((q, i) => out.push(emitQ(`${def.id}-${i + 1}`, q, kindOf(def.id, q))));
  out.push(`    ]
  },`);
}

out.push(`  {
    id: "verses",
    title: "말씀 빈칸 30",
    sub: "에베소서 · 빌립보서 · 골로새서 · 빌레몬서",
    questions: [`);
fill.forEach((q, i) =>
  out.push(emitQ(`verses-${i + 1}`, q, q.choices ? "choice" : q.type === "단답형" ? "short" : "fill"))
);
out.push(`    ]
  }
];

/** 전체 문항 수 */
export const QUIZ_TOTAL = QUIZ_SECTIONS.reduce((n, s) => n + s.questions.length, 0);
`);

fs.writeFileSync(
  path.join(__dirname, "..", "src", "data", "bibleQuiz.ts"),
  out.join("\n").split("\n").join("\r\n"),
  "utf8"
);

const n1 = sections1.filter((s) => SEC.some((d) => s.title.includes(d.match)));
console.log("bibleQuiz.ts 썼다");
for (const def of SEC) {
  const s = n1.find((x) => x.title.includes(def.match));
  const withProof = s.qs.filter((q) => q.proofs.length).length;
  const fixedN = s.qs.filter((q) => q.fixed).length;
  console.log(`  ${def.title.padEnd(12)} ${String(s.qs.length).padStart(3)} 문항 · 근거 ${withProof} · 고침 ${fixedN}`);
}
const wp = fill.filter((q) => q.proofs.length).length;
console.log(`  말씀 빈칸 30   ${String(fill.length).padStart(3)} 문항 · 근거 ${wp} · 고침 ${fill.filter((q) => q.fixed).length}`);
