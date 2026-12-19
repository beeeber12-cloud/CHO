import React, { useMemo } from "react";
import { motion } from "motion/react";

/**
 * 첫 화면(오늘 함께 읽을 말씀)의 겨울 꾸밈 — 내리는 눈 + 가운데 줄 위의 작은 장면.
 *
 * 장면: 눈사람 · 사람 둘 · **예수님(가운데)** · 사람 둘 · 트리 (2026-12-19)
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
const GREEN_DARK = "#3E8262";
const TEAL = "#3F7A68";
const GOLD = "#FFD166";
const SKIN = "#F4CDA5";
const CHEEK = "#F0A48C";
const EYE = "#3A3A3A";
const PANTS = "#3B4150";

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

/* ── 그림 ─────────────────────────────────────────────── */

/** 바닥에 쌓인 눈 한 무더기 — 눈사람·트리 발밑에 깐다 */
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

function Tree({ height }: { height: number }) {
  return (
    <svg viewBox="0 0 60 84" style={{ height, width: "auto" }} aria-hidden="true">
      <Drift w={60} h={84} />
      <rect x="26" y="70" width="8" height="10" fill="#8A5A3B" />
      {/* 세 단 — 아래부터 */}
      <polygon points="30,40 57,73 3,73" fill={GREEN_DARK} />
      <path d="M3 73 Q9 68 15 71 Q22 67 30 71 Q38 67 45 71 Q51 68 57 73 Z" fill={SNOW} />
      <polygon points="30,22 50,51 10,51" fill={GREEN} />
      <path d="M10 51 Q15 47 20 50 Q25 46.5 30 50 Q35 46.5 40 50 Q45 47 50 51 Z" fill={SNOW} />
      <polygon points="30,9 44,31 16,31" fill={GREEN_DARK} />
      <path d="M16 31 Q20 28 24 30.5 Q30 27 36 30.5 Q40 28 44 31 Z" fill={SNOW} />
      {/* 장식 */}
      <circle cx="21" cy="62" r="2" fill={RUST} />
      <circle cx="38" cy="59" r="2" fill={GOLD} />
      <circle cx="31" cy="66" r="2" fill={GOLD} />
      <circle cx="24" cy="44" r="1.8" fill={GOLD} />
      <circle cx="35" cy="41" r="1.8" fill={RUST} />
      <circle cx="30" cy="24" r="1.6" fill={RUST} />
      {/* 별 */}
      <polygon
        points="30,1 31.8,5.6 36.6,5.8 32.8,8.8 34.1,13.4 30,10.8 25.9,13.4 27.2,8.8 23.4,5.8 28.2,5.6"
        fill={GOLD}
      />
    </svg>
  );
}

/** 예수님 — 흰 옷에 붉은 겉옷, 두 팔을 벌려 맞아 주신다. 뒤로 은은한 빛 */
function Jesus({ height }: { height: number }) {
  const HAIR = "#6B4A32";
  return (
    <svg viewBox="0 0 48 76" style={{ height, width: "auto" }} aria-hidden="true">
      {/* 뒤의 빛 */}
      <circle cx="24" cy="15" r="13.5" fill="#FFF3C4" opacity="0.22" />
      <circle cx="24" cy="15" r="11" fill="#FFF3C4" opacity="0.3" />
      {/* 뒷머리 (어깨까지) */}
      <path d="M15 15 Q15 5 24 5 Q33 5 33 15 L34 26 Q24 29 14 26 Z" fill={HAIR} />
      {/* 벌린 두 팔 (소매) */}
      <path d="M17 28 L5 42 L9.5 45 L19 34 Z" fill={SNOW} />
      <path d="M31 28 L43 42 L38.5 45 L29 34 Z" fill={SNOW} />
      <circle cx="6.4" cy="44.2" r="2.6" fill={SKIN} />
      <circle cx="41.6" cy="44.2" r="2.6" fill={SKIN} />
      {/* 흰 옷 */}
      <path d="M15 30 Q15 24 24 24 Q33 24 33 30 L38 73 H10 Z" fill={SNOW} />
      {/* 붉은 겉옷 — 왼어깨에서 오른쪽 아래로 */}
      <path d="M15 27 Q18 24 22 24.5 L37 64 L38 73 H31 Z" fill={RUST} />
      {/* 허리끈 */}
      <path d="M13.2 46 L34.6 46 L34.9 49 L12.9 49 Z" fill={GOLD} opacity="0.9" />
      {/* 발 */}
      <ellipse cx="19" cy="74" rx="3.4" ry="1.8" fill="#8A5A3B" />
      <ellipse cx="29" cy="74" rx="3.4" ry="1.8" fill="#8A5A3B" />
      {/* 얼굴 */}
      <ellipse cx="24" cy="15.5" rx="7" ry="8" fill={SKIN} />
      <path d="M16.8 11.5 Q17.5 6.5 24 6.5 Q30.5 6.5 31.2 11.5 Q27.5 8.6 24 9.8 Q20.5 8.6 16.8 11.5 Z" fill={HAIR} />
      {/* 수염 */}
      <path d="M17.2 17 Q17.6 25.5 24 26 Q30.4 25.5 30.8 17 Q28 20.6 24 20.6 Q20 20.6 17.2 17 Z" fill={HAIR} />
      <circle cx="21.2" cy="15" r="1.1" fill={EYE} />
      <circle cx="26.8" cy="15" r="1.1" fill={EYE} />
      <circle cx="19.4" cy="18" r="1.3" fill={CHEEK} opacity="0.55" />
      <circle cx="28.6" cy="18" r="1.3" fill={CHEEK} opacity="0.55" />
    </svg>
  );
}

interface PersonLook {
  coat: string;
  scarf: string;
  /** 털모자 색 — 없으면 모자 없이 머리카락 */
  hat?: string;
  hair: string;
  /** 어깨까지 오는 긴 머리 */
  longHair?: boolean;
}

/** 겨울옷 입은 사람 한 명 — 앞을 보고 선 모습 */
function Person({ height, look }: { height: number; look: PersonLook }) {
  const { coat, scarf, hat, hair, longHair } = look;
  return (
    <svg viewBox="0 0 32 64" style={{ height, width: "auto" }} aria-hidden="true">
      {/* 긴 머리는 몸 뒤로 */}
      {longHair && <path d="M8.5 14 Q8.5 5 16 5 Q23.5 5 23.5 14 L24.5 27 H7.5 Z" fill={hair} />}
      {/* 다리·신발 */}
      <rect x="11" y="48" width="4" height="14" rx="1.2" fill={PANTS} />
      <rect x="17" y="48" width="4" height="14" rx="1.2" fill={PANTS} />
      <ellipse cx="12.6" cy="62.4" rx="3.2" ry="1.6" fill="#2E2A28" />
      <ellipse cx="19.4" cy="62.4" rx="3.2" ry="1.6" fill="#2E2A28" />
      {/* 팔 */}
      <rect x="4.2" y="25" width="4.4" height="18" rx="2.2" fill={coat} transform="rotate(8 6.4 25)" />
      <rect x="23.4" y="25" width="4.4" height="18" rx="2.2" fill={coat} transform="rotate(-8 25.6 25)" />
      <circle cx="4.4" cy="43" r="2.3" fill={scarf} />
      <circle cx="27.6" cy="43" r="2.3" fill={scarf} />
      {/* 외투 */}
      <path d="M9 28 Q9 23 14 23 H18 Q23 23 23 28 L25 51 H7 Z" fill={coat} />
      <rect x="15.4" y="29" width="1.2" height="21" fill="#000" opacity="0.12" />
      <circle cx="13.6" cy="34" r="0.9" fill="#000" opacity="0.18" />
      <circle cx="13.6" cy="40" r="0.9" fill="#000" opacity="0.18" />
      {/* 목도리 */}
      <rect x="9" y="21" width="14" height="4.6" rx="2.3" fill={scarf} />
      <rect x="17.6" y="23" width="4" height="9" rx="1.6" fill={scarf} />
      {/* 얼굴 */}
      <circle cx="16" cy="14" r="7.4" fill={SKIN} />
      <circle cx="13.4" cy="14.6" r="0.95" fill={EYE} />
      <circle cx="18.6" cy="14.6" r="0.95" fill={EYE} />
      <circle cx="11.6" cy="17" r="1.3" fill={CHEEK} opacity="0.55" />
      <circle cx="20.4" cy="17" r="1.3" fill={CHEEK} opacity="0.55" />
      <path d="M14.6 17.6 Q16 18.8 17.4 17.6" stroke={EYE} strokeWidth="0.7" fill="none" strokeLinecap="round" />
      {hat ? (
        <>
          {/* 털모자 */}
          <path d="M8.4 12.5 Q8.6 4 16 4 Q23.4 4 23.6 12.5 Z" fill={hat} />
          <rect x="7.8" y="10.6" width="16.4" height="3.6" rx="1.8" fill={SNOW_SHADE} />
          <circle cx="16" cy="3.4" r="2.4" fill={SNOW} />
        </>
      ) : (
        /* 앞머리 */
        <path d="M8.6 13 Q8.6 6 16 6 Q23.4 6 23.4 13 Q20 9.4 15 10.4 Q11 10.4 8.6 13 Z" fill={hair} />
      )}
    </svg>
  );
}

/** 좌우에 둘씩 — 어른과 아이가 섞이게 */
const LEFT: { look: PersonLook; height: number }[] = [
  { look: { coat: TEAL, scarf: GOLD, hat: SNOW_SHADE, hair: "#4A3326", longHair: true }, height: 50 },
  { look: { coat: RUST, scarf: GREEN, hat: GREEN_DARK, hair: "#3A2A20" }, height: 40 }
];
const RIGHT: { look: PersonLook; height: number }[] = [
  { look: { coat: "#E2A73F", scarf: RUST, hat: RUST, hair: "#3A2A20" }, height: 40 },
  { look: { coat: "#4B5D7A", scarf: RUST, hair: "#2F2620" }, height: 52 }
];

/**
 * 가운데 줄 위에 서는 장면. 밑변이 줄에 닿도록 부모가 줄 바로 위에 둔다.
 * 하나씩 톡톡 솟아오르며 나타난다 — 예수님이 맨 먼저, 그다음 양옆으로 퍼진다.
 */
export function WinterVillage() {
  const items: { key: string; el: React.ReactNode; order: number; gap?: string }[] = [
    { key: "snowman", el: <Snowman height={50} />, order: 3, gap: "mr-1.5" },
    { key: "p1", el: <Person height={LEFT[0].height} look={LEFT[0].look} />, order: 2 },
    { key: "p2", el: <Person height={LEFT[1].height} look={LEFT[1].look} />, order: 1 },
    { key: "jesus", el: <Jesus height={66} />, order: 0 },
    { key: "p3", el: <Person height={RIGHT[0].height} look={RIGHT[0].look} />, order: 1 },
    { key: "p4", el: <Person height={RIGHT[1].height} look={RIGHT[1].look} />, order: 2 },
    { key: "tree", el: <Tree height={58} />, order: 3, gap: "ml-1.5" }
  ];
  return (
    <span className="flex items-end justify-center gap-1 w-full" aria-hidden="true">
      {items.map((it) => (
        <motion.span
          key={it.key}
          className={`block leading-none ${it.gap || ""}`}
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
