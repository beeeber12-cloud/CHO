/**
 * 앱 색 꾸미기 · 밝게/어둡게.
 *
 * 앱의 색은 화면 코드 곳곳에 `bg-[#F9F9F9]` 같은 값으로 박혀 있다(1,200 곳 남짓).
 * 그걸 하나하나 고치지 않고도 색을 바꿀 수 있게, **덮어쓰기 규칙**을 만들어 붙인다.
 *
 *   [class~="bg-[#F9F9F9]"] { background-color: var(--u-box) !important }
 *
 * 이렇게 하면 그 색을 쓰는 모든 자리가 한 번에 바뀐다.
 * 같은 뜻으로 쓰이던 비슷한 색들(연한 면 예닐곱 가지 등)은 한 갈래로 묶었다.
 *
 * - 색은 **기기마다 각자** 고른다 (2026-09-10부터). 내가 고른 색은 내 기기에만 남고
 *   다른 지체·다른 공동체에는 아무 영향이 없다. 고르지 않으면 APP_DEFAULT_THEME.
 * - 어둡게(다크)도 기기마다 각자. 어둡게로 두면 아래 DARK_THEME 을 쓴다.
 *
 * ⚠️ 화면 코드의 색 값을 바꾸면 아래 ROLE_HEXES 도 함께 고쳐야 한다.
 *    안 그러면 그 색만 꾸미기·다크에서 안 바뀐다.
 */

export interface ThemeGradient {
  from: string;
  to: string;
  /** 그라데이션이 흐르는 방향 (도) */
  angle: number;
}

export type ThemeFontKey = "sans" | "serif" | "myeongjo";

export interface AppTheme {
  /* 면 */
  page: string;
  card: string;
  box: string;
  soft: string;
  mint: string;
  line: string;
  /* 글씨 */
  title: string;
  body: string;
  muted: string;
  faint: string;
  scripture: string;
  /* 강조 */
  accent: string;
  accent2: string;
  point: string;
  ink: string;
  /* 그라데이션 */
  gradMain: ThemeGradient;
  gradSub: ThemeGradient;
  /* 글꼴 */
  font: ThemeFontKey;
  /**
   * 같은 갈래가 **바탕으로 쓰일 때만** 다른 색 (밝은 화면에서).
   * 예: '보조 강조' 는 글씨로는 진한 코코아, 단추 바탕으로는 연한 그레이지 — 하나로 묶여 있으면
   * 글씨를 진하게 할 때 단추까지 진해진다. 갈래 이름 → 색. 없으면 글씨 색과 같다.
   */
  surface?: Record<string, string>;
}

/** 지금 앱이 실제로 쓰고 있는 색 (화면 코드에 박혀 있는 값 그대로) */
export const DEFAULT_THEME: AppTheme = {
  page: "#EDF0EA",
  card: "#FFFFFF",
  box: "#F9F9F9",
  soft: "#F5F5F5",
  mint: "#D2DDD3",
  line: "#E3E9E2",

  title: "#0C3B2E",
  body: "#14261E",
  muted: "#6F8377",
  faint: "#A8B3A9",
  scripture: "#333333",

  accent: "#0F4A39",
  accent2: "#4A6B57",
  point: "#FFBA00",
  ink: "#072A20",

  gradMain: { from: "#2F7358", to: "#153A2B", angle: 135 },
  gradSub: { from: "#2B8577", to: "#195C50", angle: 135 },

  font: "sans"
};

/**
 * **기본색** — 지금 앱이 입고 있는 색.
 *
 * DEFAULT_THEME 은 '화면 코드에 박혀 있는 값' 이라 덮어쓰기의 기준으로만 쓰고,
 * 사람이 보는 기본값은 이쪽이다. 꾸미기 창의 '기본색' 단추가 이 색으로 되돌린다.
 *
 * 2026-12-19 — **핑크 그레이지** (시안 4번) 로 바꿨다. 여덟 번의 시안 끝에 사용자가 고른 색.
 *   - 바탕·카드는 화이트, 상자·입력칸은 아주 옅은 핑크빛 크림 (4번에서 한 단계 더 옅게)
 *   - 넓게 칠하는 자리(머리말·큰 단추)는 **핑크빛 그레이지 #C4B5AF 한 가지 색, 그라데이션 없음**
 *     (사용자가 준 그레이지 #C0B9AB 를 밝기는 그대로 두고 분홍 쪽으로 살짝 돌린 색)
 *   - 진한 색은 포인트로만 — 피치 #F7BCA9 는 이름 동그라미 같은 **작은 자리에만**,
 *     글씨 포인트는 조금 진한 피치 #DB8167 (accent — 아래 탭의 선택된 메뉴 등). 바탕에는 안 쓴다
 *   - 배경·상자 위의 글씨는 **'오늘의 말씀' 제목과 같은 코코아 #5E4A42** 하나로.
 *     그래서 '보조 강조'·'강조'·'제목' 은 글씨는 코코아, 단추 바탕은 `surface` 의 그레이지로 갈라 쓴다
 * 첫 화면(TodayVerseIntro)은 이 색을 따르지 않고 예전 청록으로 고정돼 있다.
 * 같은 날 거쳐 간 시안들은 '미리 만든 색' 에 남겼다:
 *   `PREV_DEFAULT_THEME`(청록 코랄 — 바로 전 기본색) · `SAND_SAGE_THEME` · `SAGE_NAVY_THEME` ·
 *   `TEAL_PEACH_THEME` · `CORAL_MINT_THEME`
 */
const PINK_GREIGE = "#C4B5AF";
const COCOA = "#5E4A42";
/**
 * 포인트색 — 이름 동그라미의 피치(#F7BCA9)를 **글씨로 읽힐 만큼** 짙게 한 것.
 * 사용자 규칙: 포인트색은 **글씨에만** (아래 탭에서 고른 칸 등). 바탕에는 쓰지 않는다 —
 * 그래서 '강조' 갈래는 글씨만 이 색이고, 바탕으로 쓰일 때는 `surface.accent` 의 그레이지다.
 */
const PEACH_TEXT = "#DB8167";
export const APP_DEFAULT_THEME: AppTheme = {
  page: "#FFFFFF",
  card: "#FFFFFF",
  box: "#FCF9F7",
  soft: "#F7F0EC",
  mint: "#F4D8CF",
  line: "#F2E9E5",

  title: COCOA,
  body: COCOA,
  muted: "#A08D87",
  faint: "#C9B9B3",
  scripture: "#4A3B35",

  accent: PEACH_TEXT,
  accent2: COCOA,
  point: "#F7BCA9",
  ink: "#4A3A33",

  gradMain: { from: PINK_GREIGE, to: PINK_GREIGE, angle: 135 },
  gradSub: { from: "#CCBEB8", to: "#CCBEB8", angle: 135 },

  font: "sans",

  // 바탕으로 쓰일 때 — 진한 코코아·포인트 대신 그레이지 (단추·고른 칸)
  surface: {
    title: "#B9A8A2",
    accent: "#B9A8A2",
    accent2: PINK_GREIGE
  }
};

/** 2026-12-19 시안 8번 — 코랄 · 민트 · 크림 · 네이비 (꾸미기 창 '미리 만든 색' 에서 고를 수 있다) */
const NAVY_DEEP = "#06112D";
const SLATE = "#56627F";
export const CORAL_MINT_THEME: AppTheme = {
  page: "#FFFCF7",
  card: "#FFFFFF",
  box: "#FAF5EC",
  soft: "#E9F6F2",
  mint: "#E7F9F4",
  line: "#EFE8DC",

  title: NAVY_DEEP,
  body: "#1C2438",
  muted: "#5F6577",
  faint: "#9EA3AF",
  scripture: "#121A2E",

  accent: "#E0694A",
  accent2: "#2C3A5A",
  point: "#FF9575",
  ink: NAVY_DEEP,

  gradMain: { from: SLATE, to: SLATE, angle: 135 },
  gradSub: { from: "#7A86A1", to: "#7A86A1", angle: 135 },

  font: "sans",

  // 바탕으로 쓰일 때 — 고른 칸·진한 단추는 짙은 네이비(작은 자리), 보조 단추는 슬레이트
  surface: {
    title: "#1B2747",
    accent: "#1B2747",
    accent2: SLATE
  }
};

/** 2026-12-19 시안 — 틸 · 화이트 · 피치 (꾸미기 창 '미리 만든 색' 에서 고를 수 있다) */
const DEEP_TEAL = "#425B58";
const TEAL_MID = "#7A9C96";
export const TEAL_PEACH_THEME: AppTheme = {
  page: "#F7FAF9",
  card: "#FFFFFF",
  box: "#F0F6F5",
  soft: "#E5EFED",
  mint: "#FFEFE6",
  line: "#E0EAE8",

  title: DEEP_TEAL,
  body: "#2E3A38",
  muted: "#687673",
  faint: "#A3B0AD",
  scripture: "#26302E",

  accent: "#C8754C",
  accent2: DEEP_TEAL,
  point: "#FFC3A1",
  ink: "#22302E",

  gradMain: { from: TEAL_MID, to: TEAL_MID, angle: 135 },
  gradSub: { from: "#8FAFA9", to: "#8FAFA9", angle: 135 },

  font: "sans",

  // 바탕으로 쓰일 때 — 고른 칸·진한 단추는 딥틸(작은 자리), 보조 단추는 중간 틸
  surface: {
    title: DEEP_TEAL,
    accent: DEEP_TEAL,
    accent2: TEAL_MID
  }
};

/** 2026-12-19 시안 — 세이지 · 네이비 · 로즈베이지 (꾸미기 창 '미리 만든 색' 에서 고를 수 있다) */
const SAGE_DEEP = "#879C85";
const NAVY = "#1E2D4C";
export const SAGE_NAVY_THEME: AppTheme = {
  page: "#F8F9F6",
  card: "#FFFFFF",
  box: "#F2F5F0",
  soft: "#E8EDE5",
  mint: "#F1EAE7",
  line: "#E2E7DF",

  title: NAVY,
  body: "#283247",
  muted: "#6C717B",
  faint: "#A3A7AD",
  scripture: "#222A3A",

  accent: NAVY,
  accent2: "#4D624F",
  point: "#C9B3AC",
  ink: "#16213A",

  gradMain: { from: SAGE_DEEP, to: SAGE_DEEP, angle: 135 },
  gradSub: { from: "#AE9A94", to: "#AE9A94", angle: 135 },

  font: "sans",

  // 바탕으로 쓰일 때 — 고른 칸·진한 단추는 네이비(작은 포인트), 보조 단추는 세이지
  surface: {
    title: NAVY,
    accent: NAVY,
    accent2: SAGE_DEEP
  }
};

/** 2026-12-19 시안 — 샌드 · 세이지 · 살구 (꾸미기 창 '미리 만든 색' 에서 고를 수 있다) */
const SAGE = "#87938B";
export const SAND_SAGE_THEME: AppTheme = {
  page: "#FAF8F4",
  card: "#FFFFFF",
  box: "#F7F4EE",
  soft: "#EFEAE1",
  mint: "#F4E6DD",
  line: "#E8E2D7",

  title: "#3B3731",
  body: "#3B3731",
  muted: "#6E695F",
  faint: "#A29C91",
  scripture: "#2F2C27",

  accent: "#B0683F",
  accent2: "#5E6B63",
  point: "#E4A47E",
  ink: "#2F2C27",

  gradMain: { from: SAGE, to: SAGE, angle: 135 },
  gradSub: { from: "#9A9476", to: "#9A9476", angle: 135 },

  font: "sans",

  // 바탕으로 쓰일 때 — 진한 글씨색 대신 세이지 (단추·고른 칸)
  surface: {
    title: "#6F7B73",
    accent: "#C98A63",
    accent2: SAGE
  }
};

/** 2026-09-08 ~ 2026-12-19 의 기본색 (청록 + 코랄) — 꾸미기 창에서 다시 고를 수 있다 */
export const PREV_DEFAULT_THEME: AppTheme = {
  page: "#FFFFFF",
  card: "#FFFFFF",
  box: "#F8F8F6",
  soft: "#EFEFEB",
  mint: "#FFFFFF",
  line: "#EFEFEB",

  title: "#0C2C3B",
  body: "#14261E",
  muted: "#6F8377",
  faint: "#A8B3A9",
  scripture: "#333333",

  accent: "#FB835B",
  accent2: "#2D6161",
  point: "#FB835B",
  ink: "#072A20",

  gradMain: { from: "#327777", to: "#2D6161", angle: 360 },
  gradSub: { from: "#2D6161", to: "#2D6161", angle: 135 },

  font: "sans"
};

/**
 * 어두운 화면.
 *
 * 같은 갈래가 글씨로도 쓰이고 바탕으로도 쓰이는 자리가 있어서
 * (예: accent2 는 아이콘 색이면서 '공유하기' 단추의 바탕이다),
 * 강조 초록은 **흰 글씨를 얹어도 읽히는 중간 밝기**로 잡았다.
 */
export const DARK_THEME: AppTheme = {
  page: "#0D1411",
  card: "#161E1A",
  box: "#1D2723",
  soft: "#232E29",
  mint: "#2B3A34",
  line: "#2A3630",

  title: "#EAF2EC",
  body: "#DDE7E1",
  muted: "#9FB2A8",
  faint: "#7B8D84",
  scripture: "#F2F7F3",

  accent: "#3FA07C",
  accent2: "#35906F",
  point: "#FFC533",
  ink: "#C6D6CE",

  gradMain: { from: "#17493A", to: "#0A1F18", angle: 135 },
  gradSub: { from: "#1B6455", to: "#0E3A30", angle: 135 },

  font: "sans"
};

/**
 * 어두운 화면에서 **바탕으로 쓰일 때만** 다른 색을 쓰는 갈래.
 *
 * 예: 진초록(#0C3B2E)은 밝은 화면에서 제목 글씨이면서 진초록 단추의 바탕이다.
 * 어둡게에서 글씨는 밝아져야 하지만, 단추 바탕까지 밝아지면 그 위의 흰 글씨가 사라진다.
 * 그래서 바탕에는 이 표의 색을 쓴다.
 */
const DARK_SURFACE: Partial<Record<ThemeColorKey, string>> = {
  title: "#24453A", // 진초록 단추 · 알림 띠
  ink: "#0A120F"    // 눌렸을 때 더 어두워지는 자리
};

export type ThemeColorKey = Exclude<keyof AppTheme, "gradMain" | "gradSub" | "font" | "surface">;
export type ThemeGradientKey = "gradMain" | "gradSub";

/** 밝게 / 어둡게 / 기기 설정 따름 */
export type ThemeMode = "light" | "dark" | "system";

/**
 * 한 갈래가 실제로 덮어쓰는 색들.
 * 화면 코드에 박혀 있는 값 그대로 적는다 — 여기 없는 색은 안 바뀐다.
 */
const ROLE_HEXES: Record<ThemeColorKey, string[]> = {
  page: ["#EDF0EA"],
  card: [], // 흰 카드는 .bg-white 로 따로 덮는다
  box: ["#F9F9F9", "#F0F0F0", "#FBFBFB", "#FAFAFA"],
  // #F2F6F3 은 면이 아니라 **진초록 머리말 위의 글씨색** 이라 여기 넣지 않는다
  // 2026-12-19 — #EAF2EC · #F4F6F3 · #F0F4F0 · #E7ECE2 (연한 초록 면) 를 더했다.
  // 베이지로 바꿨더니 이 면들만 초록으로 남아 튀었다.
  soft: ["#F5F5F5", "#F4F4F4", "#F2F2F2", "#F1F4EE", "#EDF2EE", "#E8F0E9", "#FFFBEE", "#FFF6DC", "#FFF7E0", "#FFF4DC", "#EAF2EC", "#F4F6F3", "#F0F4F0", "#E7ECE2"],
  mint: ["#D2DDD3", "#C7D8C9", "#C3D6C6", "#D8DED9"],
  line: ["#E3E9E2", "#EDEDED", "#EAEAEA", "#E8E8E8", "#E4E4E4", "#DEE3E6"],

  // #12503B 도 진초록 글씨라 '제목' 갈래에 묶는다 (2026-12-19)
  // ⚠️ #14584A 는 묶지 않는다 — 꾸미기 창 자기 단추 색이라 앱 색에 따라 바뀌면 안 된다
  title: ["#0C3B2E", "#12503B"],
  body: ["#14261E"],
  muted: ["#6F8377"],
  faint: ["#A8B3A9", "#AFC0B2", "#C7CFC8", "#8B8B8B", "#85888F"],
  scripture: ["#333333"],

  // 2026-12-19 — 따로 놀던 청록 글씨(#195C50 · #2F5D4A · #2F7358)를 '보조 강조' 에 묶었다.
  // ('이어서 읽기' 같은 글씨가 베이지 화면에서 혼자 초록으로 남았다)
  accent: ["#0F4A39", "#226347"],
  accent2: ["#4A6B57", "#6D9773", "#195C50", "#2F5D4A", "#2F7358"],
  point: ["#FFBA00"],
  ink: ["#072A20"]
};

/** 꾸미기 창에 보이는 이름과 설명 */
export const COLOR_ROLES: { key: ThemeColorKey; name: string; desc: string; group: string }[] = [
  { key: "page", name: "바탕", desc: "화면 맨 뒤 색", group: "면" },
  { key: "card", name: "카드", desc: "흰 카드와 본문 시트", group: "면" },
  { key: "box", name: "상자", desc: "설정 줄 · 묵상 글 · 통독 상자", group: "면" },
  { key: "soft", name: "연한 면", desc: "입력칸 · 상자 안의 상자", group: "면" },
  { key: "mint", name: "연둣빛 면", desc: "아이콘 동그라미 · 작은 뱃지", group: "면" },
  { key: "line", name: "구분선", desc: "칸을 가르는 가는 줄", group: "면" },

  { key: "title", name: "제목", desc: "화면 이름 · 굵은 제목", group: "글씨" },
  { key: "body", name: "본문", desc: "읽는 글 대부분", group: "글씨" },
  { key: "muted", name: "설명 글씨", desc: "제목 밑 작은 설명", group: "글씨" },
  { key: "faint", name: "흐린 글씨", desc: "옅은 안내 · 지난 날짜", group: "글씨" },
  { key: "scripture", name: "성경 본문", desc: "성경 구절 글씨", group: "글씨" },

  { key: "accent", name: "강조", desc: "강조 글씨 · 진한 단추", group: "포인트" },
  { key: "accent2", name: "보조 강조", desc: "아이콘 · 초록 단추", group: "포인트" },
  { key: "point", name: "포인트", desc: "이름 동그라미 · 좋아요 · 뱃지", group: "포인트" },
  { key: "ink", name: "가장 진한 색", desc: "눌렸을 때 · 짙은 바탕", group: "포인트" }
];

export const GRADIENT_ROLES: { key: ThemeGradientKey; name: string; desc: string }[] = [
  { key: "gradMain", name: "머리말 · 기본 버튼", desc: "맨 위 띠와 진초록 버튼" },
  { key: "gradSub", name: "보조 버튼", desc: "구약 버튼처럼 밝은 쪽" }
];

export const FONTS: { key: ThemeFontKey; name: string; stack: string }[] = [
  { key: "sans", name: "기본 (프리텐다드)", stack: '"Pretendard", "Inter", ui-sans-serif, system-ui, sans-serif' },
  { key: "serif", name: "노토 세리프", stack: '"Noto Serif KR", Georgia, serif' },
  { key: "myeongjo", name: "나눔명조", stack: '"Nanum Myeongjo", "Noto Serif KR", Georgia, serif' }
];

const HEX = /^#[0-9A-Fa-f]{6}$/;

export function isHex(v: unknown): v is string {
  return typeof v === "string" && HEX.test(v);
}

/** 서버·기기에서 온 값을 믿지 않고 한 번 걸러 낸다 (색이 아닌 것이 끼면 화면이 깨진다) */
export function normalizeTheme(raw: unknown, base: AppTheme = DEFAULT_THEME): AppTheme {
  const t = { ...base };
  if (!raw || typeof raw !== "object") return t;
  const src = raw as Record<string, unknown>;

  for (const { key } of COLOR_ROLES) {
    const v = src[key];
    if (isHex(v)) t[key] = v.toUpperCase();
  }
  for (const { key } of GRADIENT_ROLES) {
    const g = src[key];
    if (g && typeof g === "object") {
      const gg = g as Record<string, unknown>;
      const angle = Number(gg.angle);
      t[key] = {
        from: isHex(gg.from) ? gg.from.toUpperCase() : base[key].from,
        to: isHex(gg.to) ? gg.to.toUpperCase() : base[key].to,
        angle: Number.isFinite(angle) ? Math.min(360, Math.max(0, Math.round(angle))) : base[key].angle
      };
    }
  }
  if (FONTS.some((f) => f.key === src.font)) t.font = src.font as ThemeFontKey;
  if (src.surface && typeof src.surface === "object") {
    const s: Record<string, string> = {};
    for (const { key } of COLOR_ROLES) {
      const v = (src.surface as Record<string, unknown>)[key];
      if (isHex(v)) s[key] = v.toUpperCase();
    }
    t.surface = Object.keys(s).length ? s : undefined;
  }
  return t;
}

export function gradientCss(g: ThemeGradient): string {
  return `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})`;
}

/* ── 덮어쓰기 규칙 만들기 ─────────────────────────────────── */

/** 한 색이 쓰일 수 있는 자리들 (Tailwind 로 적어 둔 그대로) */
function rulesForHex(hex: string, varName: string): string[] {
  const v = `var(${varName})`;
  // 바탕은 따로 — 어두운 화면에서 글씨와 바탕이 서로 반대여야 하는 갈래가 있다
  const bg = `var(${varName}-bg)`;
  return [
    `[class~="bg-[${hex}]"]{background-color:${bg} !important}`,
    `[class~="hover:bg-[${hex}]"]:hover{background-color:${bg} !important}`,
    `[class~="text-[${hex}]"]{color:${v} !important}`,
    `[class~="hover:text-[${hex}]"]:hover{color:${v} !important}`,
    `[class~="border-[${hex}]"]{border-color:${v} !important}`,
    `[class~="ring-[${hex}]"]{--tw-ring-color:${v} !important}`,
    `[class~="fill-[${hex}]"]{fill:${v} !important}`,
    `[class~="focus:ring-[${hex}]"]:focus{--tw-ring-color:${v} !important}`,
    `[class~="disabled:bg-[${hex}]"]:disabled{background-color:${bg} !important}`
  ];
}

export function buildThemeCss(t: AppTheme, dark: boolean): string {
  const out: string[] = [];
  const base = dark ? DARK_THEME : DEFAULT_THEME;

  for (const { key } of COLOR_ROLES) {
    // 어두운 화면에서는 갈래를 전부 덮어야 한다 (기본색과 같은 값이 하나도 없다)
    if (!dark && t[key] === DEFAULT_THEME[key]) continue;
    for (const hex of ROLE_HEXES[key]) out.push(...rulesForHex(hex, `--u-${key}`));
  }

  if (dark || t.page !== DEFAULT_THEME.page) out.push(`body{background-color:var(--u-page) !important}`);
  if (dark || t.card !== DEFAULT_THEME.card) {
    out.push(`[class~="bg-white"],[class~="bg-[#FFFFFF]"]{background-color:var(--u-card-bg) !important}`);
    out.push(`[class~="hover:bg-white"]:hover{background-color:var(--u-card-bg) !important}`);
  }

  // 진행률 막대는 두 색을 이어 쓴다 — 한 규칙으로 통째로 다시 그린다
  if (dark || t.accent2 !== DEFAULT_THEME.accent2 || t.point !== DEFAULT_THEME.point) {
    out.push(
      `[class~="from-[#6D9773]"][class~="to-[#FFBA00]"]{background-image:linear-gradient(90deg,var(--u-accent2),var(--u-point)) !important}`
    );
  }

  out.push(`.grad-forest,.grad-forest-sheen{background-image:var(--u-grad-main) !important}`);
  // 한 가지 색(그라데이션 없음)으로 고른 경우 — 머리말 위를 지나가는 빛줄기도 끈다 (그것도 그라데이션처럼 보인다)
  if (!dark && t.gradMain.from === t.gradMain.to) {
    out.push(`.grad-forest-sheen::after{display:none !important}`);
  }
  out.push(`.grad-teal{background-image:var(--u-grad-sub) !important}`);

  if (t.font !== base.font) {
    out.push(`body,.scripture-font{font-family:var(--u-font) !important}`);
  }

  return out.join("\n");
}

const STYLE_ID = "cho-user-theme";

/** 지금 앱에 이 색을 입힌다 (화면을 새로 그리지 않고 즉시 바뀐다) */
export function applyTheme(t: AppTheme, dark = false): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  for (const { key } of COLOR_ROLES) {
    root.style.setProperty(`--u-${key}`, t[key]);
    // 바탕으로 쓰일 때의 색 (어두운 화면에서만 갈라진다)
    root.style.setProperty(
      `--u-${key}-bg`,
      (dark ? DARK_SURFACE[key] : t.surface?.[key]) || t[key]
    );
  }
  root.style.setProperty("--u-grad-main", gradientCss(t.gradMain));
  root.style.setProperty("--u-grad-sub", gradientCss(t.gradSub));
  root.style.setProperty("--u-font", FONTS.find((f) => f.key === t.font)?.stack || FONTS[0].stack);

  // 어두운 화면에서만 손봐야 하는 것들(그림자·붉은 알림 상자 등)은 CSS 쪽에서 이 표시를 본다
  root.setAttribute("data-theme", dark ? "dark" : "light");

  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = buildThemeCss(t, dark);
}

/* ── 기기에 기억해 두기 ───────────────────────────────────── */

const CACHE_KEY = "bible_med_theme";
const MODE_KEY = "bible_med_theme_mode";

export function cachedTheme(): AppTheme | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? normalizeTheme(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function cacheTheme(t: AppTheme | null): void {
  try {
    if (t) localStorage.setItem(CACHE_KEY, JSON.stringify(t));
    else localStorage.removeItem(CACHE_KEY);
  } catch {
    // 저장이 막힌 기기 — 이번 접속에만 적용된다
  }
}

export function savedMode(): ThemeMode {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === "dark" || v === "light" || v === "system" ? v : "light";
  } catch {
    return "light";
  }
}

export function saveMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // 무시
  }
}

/** 기기 설정을 따를 때, 지금 이 기기가 어두운 화면인지 */
export function systemPrefersDark(): boolean {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

export function isDarkNow(mode: ThemeMode): boolean {
  return mode === "dark" || (mode === "system" && systemPrefersDark());
}

/** 지금 화면에 입힐 색 한 벌 (어두우면 공동체 색 대신 어두운 색을 쓴다) */
export function effectiveTheme(community: AppTheme, mode: ThemeMode): AppTheme {
  return isDarkNow(mode) ? DARK_THEME : community;
}

/**
 * 앱이 뜨자마자 기억해 둔 색을 먼저 입힌다.
 * (서버 값을 기다렸다 입히면 기본색이 한 번 번쩍이고 바뀐다)
 */
export function bootTheme(): void {
  const mode = savedMode();
  const dark = isDarkNow(mode);
  // 고른 색이 없으면 기본색으로 시작한다 (기본색이 곧 지금 앱의 모습이다)
  const t = dark ? DARK_THEME : cachedTheme() || APP_DEFAULT_THEME;
  applyTheme(t, dark);
}
