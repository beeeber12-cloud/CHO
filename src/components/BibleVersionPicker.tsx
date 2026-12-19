import React from "react";
import { BIBLE_VERSIONS, BibleVersionKey, MAX_COMPARE, toggleVersion } from "../lib/bibleVersions";

interface Props {
  selected: BibleVersionKey[];
  onChange: (next: BibleVersionKey[]) => void;
  /** 제목 옆에 나란히 둘 때 — 칩을 한 치수 작게 */
  compact?: boolean;
}

/**
 * 번역본 고르기 — 최대 두 개까지.
 * 하나면 그 번역본만, 두 개면 대조해서 본다.
 */
export default function BibleVersionPicker({ selected, onChange, compact = false }: Props) {
  const comparing = selected.length === MAX_COMPARE;

  return (
    // 2026-12-20 레이아웃 B — 회색 틀 없이 알약 칩을 나란히. 고른 것은 민트로 채운다
    <div className="flex items-center gap-1.5 flex-wrap">
      <div className={`flex items-center ${compact ? "gap-1.5" : "gap-2"} w-fit`}>
        {BIBLE_VERSIONS.map((v) => {
          const on = selected.includes(v.key);
          const order = selected.indexOf(v.key);
          return (
            <button
              key={v.key}
              type="button"
              onClick={() => onChange(toggleVersion(selected, v.key))}
              aria-pressed={on}
              className={`${compact ? "px-2 py-1 text-2xs" : "px-3.5 py-1.5 text-xs"} rounded-full border-[1.5px] font-bold transition cursor-pointer whitespace-nowrap flex items-center gap-1 font-sans ${
                on
                  ? "bg-[#6DCCB0] border-[#6DCCB0] text-white"
                  : "border-[#D9D6E0] text-[#0C3B2E] hover:bg-[#F5F5F5]"
              }`}
            >
              {/* 두 개를 대조 중일 때만 위·아래 순서를 숫자로 알려준다 */}
              {on && comparing && (
                <span className="text-2xs bg-white/25 w-3.5 h-3.5 rounded-full flex items-center justify-center">
                  {order + 1}
                </span>
              )}
              {v.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
