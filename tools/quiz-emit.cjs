/**
 * 긁어낸 문항을 앱 데이터(src/data/bibleQuiz.ts)로 쓴다.
 * 개역개정 본문과 대조해 찾은 오류는 여기서 바로잡는다 (FIXES 참고).
 */
const fs = require("fs");
const SP = __dirname + "/data/";
const { sections, fill } = JSON.parse(fs.readFileSync(SP + "quiz-raw.json", "utf8"));

/* ── 구역 이름을 앱에서 쓸 짧은 이름으로 ─────────────────── */
const SEC = [
  { match: "단체전 기본", id: "team", title: "단체전 기본", sub: "OX · 객관식 · 단답형" },
  { match: "초성퀴즈", id: "chosung", title: "초성 퀴즈", sub: "자음만 보고 맞히기" },
  { match: "성경암송", id: "memory", title: "성경 암송", sub: "빈칸 채우기" },
  { match: "개인전 A", id: "soloA", title: "개인전 A", sub: "대표 릴레이" },
  { match: "개인전 B", id: "soloB", title: "개인전 B", sub: "대표 최강전 · 고난도" },
  { match: "최종전", id: "final", title: "최종전", sub: "고난도 변별" }
];

/* ── 개역개정과 대조해 찾은 오류 ────────────────────────
   [구역 id, 문항 번호(1부터), 바꿀 것, 바꿀 값] */
const FIXES = [
  // 암송 7번 — "원망과 시비이 없이" 가 되어 조사가 틀린다
  ["memory", 7, "prompt", "(빌립보서 2:14) “모든 일을 원망과 (　　　　)가 없이 하라”"],
  // 암송 13번 — 본문은 "이로써" 로 시작한다
  ["memory", 13, "prompt", "(빌레몬서 1:6) “이로써 네 믿음의 교제가 우리 가운데 있는 선을 알게 하고 그리스도께 이르도록 역사하느니라”에서 강조되는 것은?"],
  // 암송 14번 — 빈칸을 채우면 "무익하지 아니하였으나" 가 되어 뜻이 **정반대**가 된다
  ["memory", 14, "prompt", "(빌레몬서 1:11) “그가 전에는 네게 (　　　　)하였으나 이제는 나와 네게 유익하므로”"],
  // 단체전 단답 16번 — 본문에 바울을 '아버지' 라 한 말은 없다. "낳은 아들 오네시모" 가 본문이다
  ["team", 16, "prompt", "빌레몬서에서 바울은 오네시모를 무엇이라고 부릅니까? (갇힌 중에서 낳은 …)"],
  ["team", 16, "answer", "아들"],
  // 최종전 15번 — 본문은 "내가 갚으려니와"
  ["final", 15, "answer", "“내가 갚으려니와” (빌레몬서 1:19)"]
];

const byId = {};
for (const s of sections) {
  const def = SEC.find((d) => s.title.includes(d.match));
  if (!def) throw new Error("구역 이름을 못 찾음: " + s.title);
  byId[def.id] = { def, qs: s.qs };
}
for (const [sid, no, field, value] of FIXES) {
  const q = byId[sid].qs[no - 1];
  if (!q) throw new Error(`${sid} ${no}번이 없다`);
  q[field] = value;
}

/* ── 2번 파일(빈칸 30문제)의 오류 ───────────────────────── */
const F2 = {
  8: { prompt: "또 아비들아 너희 자녀를 노엽게 하지 말고 오직 주의 교훈과 (　　　　)로 양육하라." },
  23: {
    prompt:
      "그리스도의 (　　　　)이 너희 마음을 주장하게 하라 너희는 평강을 위하여 한 몸으로 부르심을 받았나니 너희는 또한 감사하는 자가 되라."
  },
  28: { prompt: "아마 그가 잠시 떠나게 된 것은 너로 하여금 그를 (　　　　) 두게 함이리니." },
  29: { prompt: "그가 만일 네게 불의를 하였거나 네게 빚진 것이 있으면 그것을 (　　　　) 계산하라." },
  30: { prompt: "오직 너는 나를 위하여 (　　　　)를 마련하라 너희 기도로 내가 너희에게 나아갈 수 있기를 바라노라.", answer: "숙소" }
};
fill.forEach((q, i) => {
  const fix = F2[i + 1];
  if (fix) Object.assign(q, fix);
});

/* ── 종류 알아내기 ──────────────────────────────────────── */
const kindOf = (sid, q) => {
  if (sid === "chosung") return "chosung";
  if (q.answer === "O" || q.answer === "X") return "ox";
  if (q.choices) return "choice";
  if (/[①②③④]/.test(q.prompt)) return "choice";
  if (q.prompt.includes("　")) return "fill";
  return "short";
};

/* 본문 안에 ①②③④ 로 박혀 있는 보기를 떼어낸다 */
function splitInlineChoices(prompt) {
  const i = prompt.search(/①/);
  if (i < 0) return { prompt, choices: undefined };
  const head = prompt.slice(0, i).trim();
  const tail = prompt.slice(i);
  const choices = tail
    .split(/(?=[①②③④])/)
    .map((s) => s.replace(/^[①②③④]\s*/, "").trim())
    .filter(Boolean);
  return { prompt: head, choices };
}

const q = JSON.stringify;
/** HTML 에서 긁어오며 전각 공백이 한 칸으로 뭉개졌다 — 빈칸답게 되돌린다 */
const blank = (s) => s.split("( )").join("(　　　　)");
const out = [];
out.push(`/**
 * 은혜교회 전교인 성경퀴즈대회 문제.
 *
 * 교회에서 받은 문제지 두 장(HTML)을 **그대로 옮긴 것**이다 — 손으로 다시 치면
 * 126 문항에서 오타가 안 날 수 없어 파일에서 긁어 왔다.
 * 대회 전 '힌트찾기' 16장은 빼 달라고 하셔서 넣지 않았다.
 *
 * ⚠️ 옮기면서 **개역개정 본문과 한 절씩 대조해 오류를 고쳤다.**
 *    고친 자리는 \`fixed\` 에 적어 두었다 — 원래 문제지와 달라 보이면 그 때문이다.
 *
 * 문제지가 바뀌면 손으로 고치지 말고 다시 긁어내는 편이 낫다.
 */

export type QuizKind = "ox" | "choice" | "short" | "fill" | "chosung";

export interface QuizQuestion {
  id: string;
  /** 문제 */
  prompt: string;
  /** 객관식 보기 (없으면 주관식) */
  choices?: string[];
  /** 정답 — 객관식은 보기 글귀와 같게 맞춰 두었다 */
  answer: string;
  /** 성경 어디인지 (빈칸 문제에만 있다) */
  ref?: string;
  kind: QuizKind;
  /** 개역개정과 달라 고친 자리 — 왜 고쳤는지 */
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

const FIXNOTE = {
  "memory-7": "본문은 “원망과 시비가 없이” — 빈칸 뒤 조사를 ‘이’에서 ‘가’로 고쳤다",
  "memory-13": "본문은 “이로써” 로 시작한다",
  "memory-14": "“무익하지 아니하였으나” 로 채워져 뜻이 정반대였다 → “무익하였으나”",
  "team-16": "본문에 바울을 ‘아버지’ 라 한 말은 없다. “갇힌 중에서 낳은 아들 오네시모”(1:10)",
  "final-15": "본문은 “내가 갚으려니와”(1:19)",
  "fill-8": "“훈계으로” 가 되어 조사가 틀렸다 → “훈계로”",
  "fill-23": "본문은 “주장하게”, 그리고 “너희는 또한 감사하는 자가 되라”",
  "fill-28": "본문은 “아마 그가 … 너로 하여금 … 함이리니”",
  "fill-29": "본문은 “불의를 하였거나 … 그것을 내 앞으로”",
  "fill-30": "개역개정은 “숙소를 마련하라 … 나아갈 수 있기를” (‘처소를 예비하라’ 는 개역한글)"
};

for (const def of SEC) {
  const { qs } = byId[def.id];
  out.push(`  {
    id: ${q(def.id)},
    title: ${q(def.title)},
    sub: ${q(def.sub)},
    questions: [`);
  qs.forEach((item, i) => {
    const kind = kindOf(def.id, item);
    const { prompt, choices } = splitInlineChoices(item.prompt);
    const note = FIXNOTE[`${def.id}-${i + 1}`];
    const lines = [
      `        id: ${q(def.id + "-" + (i + 1))}`,
      `        prompt: ${q(blank(prompt))}`,
      choices ? `        choices: ${q(choices)}` : null,
      `        answer: ${q(item.answer.replace(/^[①②③④]/, "").trim())}`,
      `        kind: ${q(kind)}`,
      note ? `        fixed: ${q(note)}` : null
    ].filter(Boolean);
    out.push("      {\n" + lines.join(",\n") + "\n      },");
  });
  out.push(`    ]
  },`);
}

/* 2번 파일 — 빈칸 30문제를 한 구역으로 */
out.push(`  {
    id: "verses",
    title: "말씀 빈칸 30",
    sub: "에베소서 · 빌립보서 · 골로새서 · 빌레몬서",
    questions: [`);
fill.forEach((item, i) => {
  const kind = item.choices ? "choice" : "fill";
  const note = FIXNOTE[`fill-${i + 1}`];
  // 정답에 붙은 "② " 같은 번호를 떼어 보기 글귀와 맞춘다
  const answer = item.answer.replace(/^[①②③④]\s*/, "");
  const lines = [
    `        id: ${q("verses-" + (i + 1))}`,
    `        prompt: ${q(blank(item.prompt))}`,
    item.choices ? `        choices: ${q(item.choices)}` : null,
    `        answer: ${q(answer)}`,
    `        ref: ${q(item.ref)}`,
    `        kind: ${q(kind)}`,
    note ? `        fixed: ${q(note)}` : null
  ].filter(Boolean);
  out.push("      {\n" + lines.join(",\n") + "\n      },");
});
out.push(`    ]
  }
];

/** 전체 문항 수 */
export const QUIZ_TOTAL = QUIZ_SECTIONS.reduce((n, s) => n + s.questions.length, 0);
`);

const src = out.join("\n").split("\n").join("\r\n");
fs.writeFileSync(__dirname + "/../src/data/bibleQuiz.ts", src, "utf8");
console.log("bibleQuiz.ts 썼다 —", SEC.length + 1, "구역");
for (const def of SEC) console.log("  ", def.title, byId[def.id].qs.length);
console.log("   말씀 빈칸 30", fill.length);
