import React, { useMemo } from "react";
import { motion } from "motion/react";

/**
 * 첫 화면(오늘 함께 읽을 말씀)의 겨울 꾸밈 — 내리는 눈 + 가운데 줄 위의 작은 마을.
 *
 * - 그림은 PNG 가 아니라 **손으로 그린 벡터(SVG)** 다. 어느 폰에서도 흐려지지 않고,
 *   파일을 따로 내려받지 않아 첫 화면이 늦게 뜨지 않는다.
 * - 생김새는 납작한(flat) 일러스트 — 흰 눈 + 벽돌빛 빨강 + 초록, 윤곽선 없이 면으로만.
 * - 네 그림 모두 **밑변이 viewBox 맨 아래**에 닿게 그렸다. 그래서 `items-end` 로 세우면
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
      <circle cx="37.5" cy="35" r="1.6" fill="#3A3A3A" />
      <circle cx="46.5" cy="35" r="1.6" fill="#3A3A3A" />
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

function House({ height }: { height: number }) {
  return (
    <svg viewBox="0 0 76 72" style={{ height, width: "auto" }} aria-hidden="true">
      <Drift w={76} h={72} />
      {/* 굴뚝 */}
      <rect x="51" y="15" width="8" height="14" fill={RUST_DARK} />
      <rect x="49.5" y="12.5" width="11" height="4" rx="2" fill={SNOW} />
      {/* 벽 */}
      <rect x="12" y="33" width="52" height="35" fill={CREAM} />
      {/* 지붕 — 벽돌빛 위에 눈이 소복이 */}
      <polygon points="4,38 38,10 72,38" fill={RUST} />
      <path d="M8 34.5 L38 10.5 L68 34.5 Q63 31.5 58 34 Q52 30.5 47 33.5 Q42 30 37 33 Q31 30 26 33.5 Q20 30.5 15 33.5 Q11 31.5 8 34.5 Z" fill={SNOW} />
      {/* 창 — 따뜻한 불빛 */}
      <rect x="18" y="42" width="13" height="12" rx="1.5" fill={LIGHT} />
      <rect x="24" y="42" width="1.4" height="12" fill={CREAM_DARK} />
      <rect x="18" y="47.4" width="13" height="1.4" fill={CREAM_DARK} />
      <rect x="16.5" y="53.5" width="16" height="2.6" rx="1.3" fill={SNOW} />
      {/* 문과 화환 */}
      <path d="M40 68 V52 a6.5 6.5 0 0 1 13 0 V68 Z" fill={TEAL} />
      <circle cx="46.5" cy="53" r="3" fill="none" stroke={GREEN} strokeWidth="1.8" />
      <circle cx="46.5" cy="56" r="0.9" fill={RUST} />
      <circle cx="50.3" cy="61" r="0.9" fill={LIGHT} />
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

/**
 * 가운데 줄 위에 서는 작은 마을. 밑변이 줄에 닿도록 부모가 줄 바로 위에 둔다.
 * 하나씩 톡톡 솟아오르며 나타난다.
 */
export function WinterVillage() {
  const items: { key: string; el: React.ReactNode }[] = [
    { key: "snowman", el: <Snowman height={62} /> },
    { key: "house", el: <House height={58} /> },
    { key: "tree", el: <Tree height={70} /> },
    { key: "church", el: <Church height={88} /> }
  ];
  return (
    <span className="flex items-end justify-center gap-2.5 w-full" aria-hidden="true">
      {items.map((it, i) => (
        <motion.span
          key={it.key}
          className="block leading-none"
          style={{ transformOrigin: "50% 100%" }}
          initial={{ opacity: 0, scaleY: 0.6, y: 6 }}
          animate={{ opacity: 1, scaleY: 1, y: 0 }}
          transition={{ delay: 0.22 + i * 0.08, type: "spring", stiffness: 380, damping: 18 }}
        >
          {it.el}
        </motion.span>
      ))}
    </span>
  );
}
