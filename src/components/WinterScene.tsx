import React, { useMemo } from "react";
import { motion } from "motion/react";

/**
 * 첫 화면(오늘 함께 읽을 말씀)의 겨울 꾸밈 — 내리는 눈 + 가운데 줄 위의 작은 장면.
 *
 * 장면: 눈사람 · 사람 · **예수님(가운데)** · 사람 · 교회 (2026-12-19)
 * 사람과 예수님도 눈사람처럼 동글동글한 2등신으로 그려 한 그림체로 맞춘다.
 *
 * - 그림은 PNG 가 아니라 **손으로 그린 벡터(SVG)** 다. 어느 폰에서도 흐려지지 않고,
 *   파일을 따로 내려받지 않아 첫 화면이 늦게 뜨지 않는다.
 * - 생김새는 납작한(flat) 일러스트 — 흰 눈 + 벽돌빛 빨강 + 초록, 윤곽선 없이 면으로만.
 * - 그림 모두 **밑변이 viewBox 맨 아래**에 닿게 그렸다. 그래서 `items-end` 로 세우면
 *   가운데 줄을 바닥 삼아 나란히 선다.
 * - 바탕색은 건드리지 않는다. 눈은 글씨 **뒤**로 내린다 (글씨가 가려지면 안 된다).
 */

/** 겨울(12·1·2월, 한국 날짜)에만 꾸민다 — 봄이 오면 저절로 걷힌다 */
export function isWinterInKorea(iso: string): boolean {
  const m = Number(iso.slice(5, 7));
  return m === 12 || m === 1 || m === 2;
}

const SNOW = "#FBFAF5";
const SNOW_SHADE = "#E9E6DC";
const RUST = "#C2502E";
const RUST_DARK = "#9E3F24";
const GREEN = "#4F9A74";
const SKIN = "#F4CDA5";
const CHEEK = "#F0A48C";
const EYE = "#3A3A3A";
const TEAL = "#3F7A68";
const GOLD = "#FFD166";
const LIGHT = "#FFDD85";
const CREAM = "#F3E7D3";
const CREAM_DARK = "#E4D3B8";

/* ── 내리는 눈 ─────────────────────────────────────────── */

export function Snowfall({ count = 46 }: { count?: number }) {
  // 눈송이 자리는 한 번만 정한다 (다시 그릴 때마다 튀지 않게)
  const flakes = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const size = 2 + Math.random() * 4; // 2~6px
        return {
          id: i,
          left: Math.random() * 100,
          size,
          // 큰 눈송이일수록 가깝다 — 조금 더 빨리, 조금 더 진하게
          duration: 13 - size * 1.2 + Math.random() * 4,
          delay: -Math.random() * 14,
          sway: 10 + Math.random() * 22,
          opacity: 0.35 + (size / 6) * 0.5
        };
      }),
    [count]
  );

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
      <style>{`
        @keyframes winter-fall {
          from { transform: translate3d(0, -12px, 0); }
          to   { transform: translate3d(0, calc(100vh + 24px), 0); }
        }
        @keyframes winter-sway {
          0%, 100% { margin-left: 0; }
          50%      { margin-left: var(--sway); }
        }
        .winter-flake {
          position: absolute;
          top: -12px;
          border-radius: 9999px;
          background: #FFFFFF;
          will-change: transform;
          animation-name: winter-fall, winter-sway;
          animation-timing-function: linear, ease-in-out;
          animation-iteration-count: infinite, infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .winter-flake { display: none; }
        }
      `}</style>
      {flakes.map((f) => (
        <span
          key={f.id}
          className="winter-flake"
          style={
            {
              left: `${f.left}%`,
              width: f.size,
              height: f.size,
              opacity: f.opacity,
              animationDuration: `${f.duration}s, ${f.duration / 2.5}s`,
              animationDelay: `${f.delay}s, ${f.delay}s`,
              "--sway": `${f.sway}px`
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/* ── 그림 네 장 ─────────────────────────────────────────── */

/** 바닥에 쌓인 눈 한 무더기 — 그림마다 발밑에 깐다 */
function Drift({ w, h }: { w: number; h: number }) {
  return <path d={`M0 ${h} Q2 ${h - 6} 10 ${h - 6} H${w - 10} Q${w - 2} ${h - 6} ${w} ${h} Z`} fill={SNOW_SHADE} />;
}

function Snowman({ height }: { height: number }) {
  return (
    <svg viewBox="0 0 80 84" style={{ height, width: "auto" }} aria-hidden="true">
      <Drift w={80} h={84} />
      {/* 몸 */}
      <circle cx="42" cy="61" r="19" fill={SNOW} />
      <circle cx="42" cy="35" r="13" fill={SNOW} />
      {/* 모자 — 끝이 오른쪽으로 접힌 산타 모자 */}
      <path d="M30 28 C31 16 40 10 48 12 C55 14 59 20 61 26 L57 27 C54 22 50 20 47 21 C50 23 53 25 54 28 Z" fill={RUST} />
      <rect x="28" y="25.5" width="28" height="6" rx="3" fill={SNOW_SHADE} />
      <circle cx="60" cy="27" r="3.6" fill={SNOW} />
      {/* 눈·코 */}
      <circle cx="37.5" cy="35" r="1.6" fill={EYE} />
      <circle cx="46.5" cy="35" r="1.6" fill={EYE} />
      <path d="M42 38 L53 40 L42 41.6 Z" fill="#EE9A2E" />
      {/* 목도리 */}
      <rect x="29" y="44.5" width="26" height="6" rx="3" fill={RUST} />
      <rect x="45" y="47" width="6" height="15" rx="2.5" fill={RUST_DARK} transform="rotate(-8 48 47)" />
      {/* 단추 */}
      <circle cx="42" cy="58" r="2.2" fill={TEAL} />
      <circle cx="42" cy="66" r="2.2" fill={TEAL} />
      {/* 선물 상자 */}
      <rect x="6" y="66" width="15" height="13" rx="1" fill="#CFE3DC" />
      <rect x="5" y="62.5" width="17" height="4.5" rx="1" fill="#E4F0EB" />
      <rect x="12.4" y="62.5" width="2.2" height="16.5" fill={RUST} />
      <ellipse cx="11.2" cy="61.4" rx="2.6" ry="1.6" fill={RUST} />
      <ellipse cx="15.8" cy="61.4" rx="2.6" ry="1.6" fill={RUST} />
    </svg>
  );
}

interface PersonLook {
  coat: string;
  scarf: string;
  hat: string;
  hair: string;
  /** 어깨까지 오는 긴 머리 */
  longHair?: boolean;
}

/**
 * 겨울옷 입은 사람 — 눈사람처럼 **동글동글한 2등신**.
 * 큰 얼굴 · 종 모양 외투(밑단에 흰 털) · 벙어리장갑 · 방울 털모자.
 */
function Person({ height, look }: { height: number; look: PersonLook }) {
  const { coat, scarf, hat, hair, longHair } = look;
  return (
    <svg viewBox="0 0 56 76" style={{ height, width: "auto" }} aria-hidden="true">
      <Drift w={56} h={76} />
      {/* 긴 머리는 몸 뒤로 */}
      {longHair && <path d="M14 24 Q14 10 28 10 Q42 10 42 24 L43.5 41 Q28 45 12.5 41 Z" fill={hair} />}
      {/* 팔 + 벙어리장갑 */}
      <rect x="9" y="40" width="8" height="18" rx="4" fill={coat} transform="rotate(18 13 40)" />
      <rect x="39" y="40" width="8" height="18" rx="4" fill={coat} transform="rotate(-18 43 40)" />
      <circle cx="7.6" cy="57" r="3.6" fill={scarf} />
      <circle cx="48.4" cy="57" r="3.6" fill={scarf} />
      {/* 장화 */}
      <ellipse cx="22" cy="71" rx="4.6" ry="2.8" fill="#5A3A2A" />
      <ellipse cx="34" cy="71" rx="4.6" ry="2.8" fill="#5A3A2A" />
      {/* 종 모양 외투 + 밑단 흰 털 */}
      <path d="M17 44 Q17 37 28 37 Q39 37 39 44 L43 66 Q43 69 40 69 H16 Q13 69 13 66 Z" fill={coat} />
      <rect x="12.6" y="63.4" width="30.8" height="5.6" rx="2.8" fill={SNOW} />
      <circle cx="28" cy="50" r="1.6" fill="#000" opacity="0.18" />
      <circle cx="28" cy="56.5" r="1.6" fill="#000" opacity="0.18" />
      {/* 목도리 */}
      <rect x="31" y="37" width="5.6" height="12" rx="2.4" fill={scarf} transform="rotate(-8 33.8 37)" />
      <rect x="16" y="34" width="24" height="6" rx="3" fill={scarf} />
      {/* 얼굴 */}
      <circle cx="28" cy="24" r="12" fill={SKIN} />
      <circle cx="23.6" cy="25" r="1.5" fill={EYE} />
      <circle cx="32.4" cy="25" r="1.5" fill={EYE} />
      <circle cx="20.6" cy="28.6" r="2.2" fill={CHEEK} opacity="0.6" />
      <circle cx="35.4" cy="28.6" r="2.2" fill={CHEEK} opacity="0.6" />
      <path d="M25.8 29.2 Q28 31.2 30.2 29.2" stroke={EYE} strokeWidth="1" fill="none" strokeLinecap="round" />
      {/* 방울 털모자 */}
      <path d="M15.5 21 Q16 9 28 9 Q40 9 40.5 21 Z" fill={hat} />
      <rect x="14" y="17.8" width="28" height="5.6" rx="2.8" fill={SNOW_SHADE} />
      <circle cx="28" cy="8" r="3.8" fill={SNOW} />
    </svg>
  );
}

/**
 * 예수님 — 같은 2등신 그림체. 흰 옷에 붉은 겉옷, 두 팔을 활짝 벌려 맞아 주신다.
 * 머리 뒤로 은은한 금빛 고리. 눈은 웃는 눈.
 */
function Jesus({ height }: { height: number }) {
  const HAIR = "#6B4A32";
  return (
    <svg viewBox="0 0 64 88" style={{ height, width: "auto" }} aria-hidden="true">
      <Drift w={64} h={88} />
      {/* 뒤의 빛 */}
      <circle cx="32" cy="26" r="18" fill={GOLD} opacity="0.16" />
      <circle cx="32" cy="26" r="15" fill="none" stroke={GOLD} strokeWidth="1.6" opacity="0.85" />
      {/* 뒷머리 (어깨까지) */}
      <path d="M19 27 Q19 12 32 12 Q45 12 45 27 L46.5 45 Q32 49 17.5 45 Z" fill={HAIR} />
      {/* 활짝 벌린 두 팔 */}
      <rect x="18.5" y="44" width="9" height="20" rx="4.5" fill={SNOW} transform="rotate(52 23 44)" />
      <rect x="36.5" y="44" width="9" height="20" rx="4.5" fill={SNOW} transform="rotate(-52 41 44)" />
      <circle cx="7.4" cy="56.4" r="3.4" fill={SKIN} />
      <circle cx="56.6" cy="56.4" r="3.4" fill={SKIN} />
      {/* 발 */}
      <ellipse cx="26" cy="83.4" rx="4" ry="2.2" fill="#8A5A3B" />
      <ellipse cx="38" cy="83.4" rx="4" ry="2.2" fill="#8A5A3B" />
      {/* 흰 옷 */}
      <path d="M21 50 Q21 41 32 41 Q43 41 43 50 L48 79 Q48 82 45 82 H19 Q16 82 16 79 Z" fill={SNOW} />
      {/* 붉은 겉옷 — 왼어깨에서 오른쪽 아래로 */}
      <path d="M21.5 44 Q25 40.6 30.5 41 L45.6 73 L47.4 79.5 Q47.4 82 45 82 H38.5 Z" fill={RUST} />
      {/* 허리끈 */}
      <path d="M19.6 58.5 H44.4 L44.9 61.5 H19.1 Z" fill={GOLD} opacity="0.95" />
      {/* 얼굴 */}
      <ellipse cx="32" cy="27.5" rx="11" ry="12" fill={SKIN} />
      <path d="M21 24 Q21.5 15.5 32 15.5 Q42.5 15.5 43 24 Q38 19 32 20.6 Q26 19 21 24 Z" fill={HAIR} />
      {/* 수염 */}
      <path d="M21.4 29.5 Q22 40 32 40.5 Q42 40 42.6 29.5 Q38.6 34.4 32 34.4 Q25.4 34.4 21.4 29.5 Z" fill={HAIR} />
      {/* 웃는 눈 · 볼 · 입 */}
      <path d="M26.4 27.6 Q28 25.8 29.6 27.6" stroke={EYE} strokeWidth="1.1" fill="none" strokeLinecap="round" />
      <path d="M34.4 27.6 Q36 25.8 37.6 27.6" stroke={EYE} strokeWidth="1.1" fill="none" strokeLinecap="round" />
      <circle cx="24.6" cy="31" r="2" fill={CHEEK} opacity="0.55" />
      <circle cx="39.4" cy="31" r="2" fill={CHEEK} opacity="0.55" />
      <path d="M30.2 31.8 Q32 33.4 33.8 31.8" stroke={EYE} strokeWidth="0.9" fill="none" strokeLinecap="round" />
    </svg>
  );
}

function Church({ height }: { height: number }) {
  return (
    <svg viewBox="0 0 84 104" style={{ height, width: "auto" }} aria-hidden="true">
      <Drift w={84} h={104} />
      {/* 양쪽 날개 */}
      <rect x="6" y="60" width="26" height="40" fill={CREAM_DARK} />
      <rect x="52" y="60" width="26" height="40" fill={CREAM_DARK} />
      <polygon points="2,63 31,45 31,63" fill={RUST} />
      <path d="M5 61 L31 45.5 V59 Q24 56.5 19 59.5 Q13 56.5 5 61 Z" fill={SNOW} />
      <polygon points="53,45 82,63 53,63" fill={RUST} />
      <path d="M53 45.5 L79 61 Q71 56.5 65 59.5 Q60 56.5 53 59 Z" fill={SNOW} />
      {/* 날개 창 */}
      <path d="M14 88 V77 a4 4 0 0 1 8 0 V88 Z" fill={LIGHT} />
      <path d="M62 88 V77 a4 4 0 0 1 8 0 V88 Z" fill={LIGHT} />
      {/* 종탑 */}
      <rect x="30" y="33" width="24" height="67" fill={CREAM} />
      <polygon points="26,36 42,13 58,36" fill={RUST} />
      <path d="M29 33.5 L42 14 L55 33.5 Q51 31 47.5 33 Q44 30 40 32.6 Q36 30.5 33 33 Q31 31.5 29 33.5 Z" fill={SNOW} />
      {/* 십자가 */}
      <rect x="40.8" y="0.5" width="2.4" height="13.5" rx="0.6" fill={GOLD} />
      <rect x="37" y="4.4" width="10" height="2.4" rx="0.6" fill={GOLD} />
      {/* 둥근 창 */}
      <circle cx="42" cy="50" r="6.2" fill={LIGHT} />
      <circle cx="42" cy="50" r="6.2" fill="none" stroke={CREAM_DARK} strokeWidth="1.4" />
      <rect x="41.3" y="43.8" width="1.4" height="12.4" fill={CREAM_DARK} />
      <rect x="35.8" y="49.3" width="12.4" height="1.4" fill={CREAM_DARK} />
      {/* 문 */}
      <path d="M35 100 V83 a7 7 0 0 1 14 0 V100 Z" fill={RUST_DARK} />
      <rect x="41.4" y="79" width="1.2" height="21" fill="#7E321D" />
    </svg>
  );
}

/** 예수님 양옆에 한 명씩 */
const LEFT_PERSON: PersonLook = { coat: "#E8A93A", scarf: RUST, hat: RUST, hair: "#3A2A20" };
const RIGHT_PERSON: PersonLook = { coat: RUST, scarf: CREAM, hat: GREEN, hair: "#4A3326", longHair: true };

/**
 * 가운데 줄 위에 서는 장면: 눈사람 · 사람 · **예수님(가운데)** · 사람 · 교회.
 * 밑변이 줄에 닿도록 부모가 줄 바로 위에 둔다.
 * 하나씩 톡톡 솟아오른다 — 예수님이 맨 먼저, 그다음 양옆으로 퍼진다.
 */
export function WinterVillage() {
  const items: { key: string; el: React.ReactNode; order: number }[] = [
    { key: "snowman", el: <Snowman height={58} />, order: 2 },
    { key: "left", el: <Person height={54} look={LEFT_PERSON} />, order: 1 },
    { key: "jesus", el: <Jesus height={76} />, order: 0 },
    { key: "right", el: <Person height={54} look={RIGHT_PERSON} />, order: 1 },
    { key: "church", el: <Church height={82} />, order: 2 }
  ];
  return (
    <span className="flex items-end justify-center gap-1.5 w-full" aria-hidden="true">
      {items.map((it) => (
        <motion.span
          key={it.key}
          className="block leading-none"
          style={{ transformOrigin: "50% 100%" }}
          initial={{ opacity: 0, scaleY: 0.6, y: 6 }}
          animate={{ opacity: 1, scaleY: 1, y: 0 }}
          transition={{ delay: 0.22 + it.order * 0.1, type: "spring", stiffness: 380, damping: 18 }}
        >
          {it.el}
        </motion.span>
      ))}
    </span>
  );
}
