import React, { useMemo, useState } from "react";
import { Check, X, Eye, RotateCcw, Trophy } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import {
  QUIZ_SECTIONS,
  QUIZ_TITLE,
  QUIZ_RANGE,
  QUIZ_MODE,
  QuizQuestion
} from "../data/bibleQuiz";

/**
 * 성경퀴즈대회 — 혼자 풀어 보는 자리.
 *
 * 대회 날 쓰는 진행용 문제지가 아니라, **미리 풀어 보며 익히는 곳**이다.
 * 그래서 정답을 처음부터 보여 주지 않는다.
 *
 *  · 객관식·OX 는 누르면 바로 맞았는지 알려 준다 (스스로 채점된다)
 *  · 단답·빈칸·초성은 머릿속으로 답한 뒤 '정답 보기' 를 누른다 — 받아쓰게 하면
 *    띄어쓰기 하나로 틀렸다고 해 버려서 오히려 공부에 방해가 된다
 *
 * 문항은 교회 문제지를 그대로 옮긴 것이고, 개역개정과 대조해 고친 자리는
 * 문제 아래에 작게 적어 둔다 (`fixed`).
 */
export default function BibleQuizTab() {
  const [sectionId, setSectionId] = useState(QUIZ_SECTIONS[0].id);
  /** 문항마다 고른 보기 (객관식·OX) */
  const [picked, setPicked] = useState<Record<string, string>>({});
  /** 정답을 펼쳐 본 문항 */
  const [shown, setShown] = useState<Record<string, boolean>>({});

  const section = useMemo(
    () => QUIZ_SECTIONS.find((s) => s.id === sectionId) || QUIZ_SECTIONS[0],
    [sectionId]
  );

  /** 이 구역에서 스스로 채점되는 문항의 성적 */
  const score = useMemo(() => {
    let done = 0;
    let right = 0;
    for (const q of section.questions) {
      if (q.kind !== "choice" && q.kind !== "ox") continue;
      const p = picked[q.id];
      if (!p) continue;
      done++;
      if (p === q.answer) right++;
    }
    return { done, right };
  }, [section, picked]);

  const resetSection = () => {
    const next = { ...picked };
    const next2 = { ...shown };
    for (const q of section.questions) {
      delete next[q.id];
      delete next2[q.id];
    }
    setPicked(next);
    setShown(next2);
  };

  return (
    <div className="space-y-4">
      {/* ── 대회 현수막 ──────────────────────────────────
          큰 글씨 한 줄(대회 이름)에 작은 글씨 두 줄(범위·방식)을 받쳐 둔다 */}
      <div className="grad-forest rounded-[28px] px-5 py-6 text-center text-white">
        <p className="text-2xs font-bold tracking-[0.18em] text-white/70">BIBLE QUIZ</p>
        <h2 className="mt-1.5 text-xl sm:text-2xl font-bold break-keep leading-snug">
          {QUIZ_TITLE}
        </h2>
        <p className="mt-2.5 text-2xs sm:text-xs text-white/80 break-keep">
          범위 : {QUIZ_RANGE}
        </p>
        <p className="mt-1 text-2xs sm:text-xs font-bold text-[#FFBA00]">{QUIZ_MODE}</p>
      </div>

      {/* 구역 고르기 — 옆으로 밀어 넘긴다.
          data-no-tab-swipe 가 없으면 이 줄을 밀 때 탭이 넘어가 버린다 */}
      <div
        data-no-tab-swipe
        className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-thin"
      >
        {QUIZ_SECTIONS.map((s) => {
          const on = s.id === sectionId;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setSectionId(s.id)}
              className={`shrink-0 px-3.5 py-2 rounded-3xl text-2xs sm:text-xs font-bold transition cursor-pointer ${
                on ? "grad-forest text-white" : "bg-[#F1F4F0] text-[#4A6B57] hover:bg-[#E8EDE6]"
              }`}
            >
              {s.title}
              <span className={`ml-1.5 ${on ? "text-white/70" : "text-[#8B9B90]"}`}>
                {s.questions.length}
              </span>
            </button>
          );
        })}
      </div>

      {/* 구역 머리 — 이름과 성적 */}
      <div className="flex items-end justify-between gap-2 px-1">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-[#0C3B2E]">{section.title}</h3>
          <p className="text-2xs text-[#6F8377] mt-0.5 truncate">{section.sub}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {score.done > 0 && (
            <span className="flex items-center gap-1 text-2xs font-bold text-[#2F5D4A] bg-[#E8F0E9] px-2.5 py-1.5 rounded-3xl">
              <Trophy size={12} />
              {score.right} / {score.done}
            </span>
          )}
          <button
            type="button"
            onClick={resetSection}
            className="flex items-center gap-1 text-2xs font-bold text-[#6F8377] hover:text-[#2F5D4A] px-2 py-1.5 cursor-pointer transition"
          >
            <RotateCcw size={12} /> 다시
          </button>
        </div>
      </div>

      <div className="space-y-2.5">
        {section.questions.map((q, i) => (
          <QuestionCard
            key={q.id}
            no={i + 1}
            q={q}
            picked={picked[q.id]}
            shown={!!shown[q.id]}
            onPick={(v) => setPicked((p) => ({ ...p, [q.id]: v }))}
            onShow={() => setShown((s) => ({ ...s, [q.id]: true }))}
          />
        ))}
      </div>

      <p className="text-2xs text-[#8B9B90] text-center px-4 break-keep leading-relaxed pb-2">
        문항은 교회 문제지를 그대로 옮겼고, 개역개정 본문과 한 절씩 대조해 고친 자리는
        문제 아래에 적어 두었습니다.
      </p>
    </div>
  );
}

function QuestionCard({
  no,
  q,
  picked,
  shown,
  onPick,
  onShow
}: {
  no: number;
  q: QuizQuestion;
  picked?: string;
  shown: boolean;
  onPick: (v: string) => void;
  onShow: () => void;
}) {
  const selfGraded = q.kind === "choice" || q.kind === "ox";
  const right = selfGraded && picked === q.answer;
  const answered = selfGraded ? !!picked : shown;

  return (
    <div
      className={`rounded-3xl p-4 transition-colors ${
        selfGraded && picked ? (right ? "bg-[#EAF2EC]" : "bg-[#FBF0EE]") : "bg-[#F9F9F9]"
      }`}
    >
      <div className="flex items-start gap-2.5">
        <span className="w-6 h-6 rounded-full bg-white text-[#4A6B57] text-2xs font-black flex items-center justify-center shrink-0 mt-px">
          {no}
        </span>
        <div className="flex-1 min-w-0">
          {q.ref && (
            <span className="inline-block text-2xs font-bold text-[#2F5D4A] bg-white px-2 py-0.5 rounded-full mb-1.5">
              {q.ref}
            </span>
          )}
          <p
            className={`text-sm leading-relaxed text-[#14261E] break-keep ${
              q.kind === "chosung" ? "font-bold tracking-[0.15em] text-base" : ""
            }`}
          >
            {q.prompt}
          </p>

          {/* OX — 두 칸 */}
          {q.kind === "ox" && (
            <div className="flex gap-2 mt-3">
              {["O", "X"].map((v) => (
                <Choice
                  key={v}
                  label={v}
                  wide
                  state={pickState(v, picked, q.answer)}
                  onClick={() => !picked && onPick(v)}
                />
              ))}
            </div>
          )}

          {/* 객관식 */}
          {q.kind === "choice" && q.choices && (
            <div className="space-y-1.5 mt-3">
              {q.choices.map((c, i) => (
                <Choice
                  key={c}
                  label={`${"①②③④⑤"[i] || i + 1} ${c}`}
                  state={pickState(c, picked, q.answer)}
                  onClick={() => !picked && onPick(c)}
                />
              ))}
            </div>
          )}

          {/* 단답·빈칸·초성 — 머릿속으로 답하고 펼쳐 본다 */}
          {!selfGraded && !shown && (
            <button
              type="button"
              onClick={onShow}
              className="mt-3 flex items-center gap-1.5 text-2xs font-bold text-[#2F5D4A] bg-white px-3 py-2 rounded-3xl cursor-pointer hover:bg-[#F0F4F0] transition"
            >
              <Eye size={13} /> 정답 보기
            </button>
          )}

          <AnimatePresence initial={false}>
            {answered && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="overflow-hidden"
              >
                <p className="mt-3 text-sm font-bold text-[#0C3B2E] bg-white rounded-2xl px-3.5 py-2.5 break-keep">
                  <span className="text-2xs text-[#6F8377] mr-1.5">정답</span>
                  {q.answer}
                </p>

                {/* 왜 그게 답인지 — 근거가 된 성경 본문.
                    정답만 보여 주면 "왜 그게 답이지" 에서 멈춘다. 본문을 같이 두면
                    거기서 한 번 더 읽게 된다. 정답 자리는 굵게 나온다. */}
                {q.proofs?.map((p, i) => (
                  <div key={i} className="mt-2 bg-white/70 rounded-2xl px-3.5 py-2.5">
                    <p className="text-2xs font-bold text-[#2F5D4A]">{p.ref}</p>
                    <p className="mt-1 text-xs leading-relaxed text-[#33413a] break-keep scripture-font">
                      <Marked text={p.text} />
                    </p>
                  </div>
                ))}

                {q.fixed && (
                  <p className="mt-1.5 text-2xs text-[#8B9B90] leading-relaxed break-keep px-1">
                    고친 자리 — {q.fixed}
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

/**
 * 근거 본문 안의 `**…**` 를 굵게 그린다.
 * 문제지가 정답에 해당하는 자리를 그렇게 표시해 두었다 — 그 자리가 눈에 들어와야
 * 본문을 훑으며 "아, 여기구나" 가 된다.
 */
function Marked({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={i} className="font-bold text-[#0C3B2E]">
            {part.slice(2, -2)}
          </strong>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

type State = "idle" | "right" | "wrong" | "missed";

/** 이 보기가 지금 어떤 상태인가 (아직 안 고름 / 맞음 / 틀림 / 못 고른 정답) */
function pickState(value: string, picked: string | undefined, answer: string): State {
  if (!picked) return "idle";
  if (value === answer) return picked === answer ? "right" : "missed";
  return value === picked ? "wrong" : "idle";
}

function Choice({
  label,
  state,
  wide,
  onClick
}: {
  label: string;
  state: State;
  wide?: boolean;
  onClick: () => void;
}) {
  const tone =
    state === "right"
      ? "bg-[#2F7358] text-white"
      : state === "missed"
      ? "bg-white text-[#2F7358] ring-2 ring-[#2F7358]"
      : state === "wrong"
      ? "bg-[#C9594A] text-white"
      : "bg-white text-[#14261E] hover:bg-[#F0F4F0]";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`${wide ? "flex-1 py-3 text-base" : "w-full px-3.5 py-2.5 text-sm text-left"} rounded-2xl font-bold transition cursor-pointer flex items-center gap-2 ${
        wide ? "justify-center" : ""
      } ${tone}`}
    >
      {state === "right" && <Check size={15} strokeWidth={3} />}
      {state === "wrong" && <X size={15} strokeWidth={3} />}
      <span className="break-keep">{label}</span>
    </button>
  );
}
