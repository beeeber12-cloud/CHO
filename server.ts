import express, { Request, Response } from "express";
import compression from "compression";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Modality } from "@google/genai";
import dotenv from "dotenv";
import webpush from "web-push";
import { DatabaseSchema, User, Notice, Meditation, WeeklySummary, AlarmConfig, Comment, GratitudeNote, BibleQA, UserBibleProgress, SokGroup, PushSubscriptionRecord, ReactionType, BiblePlan, Community, ReadingChallenge, JournalEntry } from "./src/types";
import { parseAndGenerateBibleText, saveChapterData, preloadAllBooks, getDailyVerse, preloadAllNivBooks, getNivText, getWmText, preloadAllWmBooks, BIBLE_BOOKS } from "./server/bibleData.js";
import {
  buildRjSchedule,
  rjDayOn,
  rjNormalizeSettings,
  rjRangeLabel,
  RJSettings
} from "./src/lib/readingJesus.js";
import { buildTableSchedule, isTableMode, readingTable, tableIdOf } from "./src/lib/readingTables.js";
import {
  fetchFromFirestore,
  saveToFirestore,
  fetchCommunities,
  saveCommunities,
  DEFAULT_COMMUNITY_ID
} from "./server/firebaseDb.js";
import {
  progressOf,
  allProgress,
  shouldFinish,
  visibleChallenge,
  challengeAlarmText
} from "./server/challenge.js";
import {
  newCommunityId,
  newJoinCode,
  normalizeJoinCode,
  isValidCommunityId,
  normalizeCommunityName
} from "./server/community.js";
import {
  hashPin,
  isHashed,
  verifyPin,
  checkLoginAllowed,
  recordLoginFailure,
  clearLoginFailures,
  issueToken,
  verifyToken,
  TokenPayload
} from "./server/auth.js";

dotenv.config();

// ── 공동체별 저장소 ────────────────────────────────────────────
/**
 * 이 앱은 여러 공동체(교회·모임)가 함께 쓴다.
 * 주소는 하나여도 데이터는 완전히 갈라져 있다 — 공동체마다 자기 몫을 하나씩 갖는다.
 *
 * ⚠️ 전역 `db` 를 일부러 없앴다.
 *    라우트마다 `const db = dbOf(req)` 로 **자기 공동체 것**을 집어야 하는데,
 *    전역이 남아 있으면 한 곳만 빠뜨려도 조용히 남의 공동체 데이터를 만지게 된다.
 *    없애 두면 빠뜨린 자리가 타입 검사에서 바로 걸린다.
 */
const stores = new Map<string, DatabaseSchema>();

/**
 * 데이터 덩어리가 어느 공동체 것인지 기억해 둔다.
 * 덕분에 `saveDb(db)` 라고만 써도 알아서 제 자리에 저장된다
 * (호출하는 곳이 60군데라 매번 공동체를 넘기게 하면 빠뜨리기 쉽다).
 */
const ownerOf = new WeakMap<object, string>();

/** 어떤 공동체들이 있는지. 기동할 때 원격에서 읽어 온다. */
let communities: Community[] = [];

function dbFileFor(cid: string): string {
  // 기존 파일 이름을 그대로 둔다 — 옮겨오는 동안 우리 교회 데이터가 끊기지 않게.
  return cid === DEFAULT_COMMUNITY_ID
    ? path.join(process.cwd(), "db.json")
    : path.join(process.cwd(), `db.${cid}.json`);
}

/** (옛 이름 유지) 기본 공동체의 로컬 파일 */
const DB_FILE = dbFileFor(DEFAULT_COMMUNITY_ID);

let saveQueue = Promise.resolve();

// Firestore 를 한 번이라도 정상적으로 읽었는지 (원격 데이터 보호용)
let remoteEverRead = false;

/**
 * Firestore 쓰기를 "절대 서버를 멈추지 않게" 감싼 버전.
 *
 * 2026-07-29 사고: 무료 쓰기 할당량이 소진되자 Firestore SDK 가 최대 백오프로 무한 재시도했고,
 * 기동 중 `await saveToFirestore(...)` 가 영원히 반환되지 않아 **API 서버가 아예 뜨지 않았다**.
 * (정적 페이지는 뜨는데 모든 /api 요청이 타임아웃)
 * 따라서 쓰기에는 반드시 시간 제한을 두고, 실패해도 진행한다.
 */
const FIRESTORE_WRITE_TIMEOUT_MS = 8000;

async function saveToFirestoreSafely(
  data: DatabaseSchema,
  cid: string,
  reason: string
): Promise<boolean> {
  try {
    // Firestore 는 undefined 필드를 거부한다. JSON 왕복으로 undefined 를 제거한 사본을 보낸다.
    const clean: DatabaseSchema = JSON.parse(JSON.stringify(data));
    await Promise.race([
      saveToFirestore(clean, cid),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Firestore write timeout")), FIRESTORE_WRITE_TIMEOUT_MS)
      )
    ]);
    return true;
  } catch (err: any) {
    const msg = err?.message || String(err);
    if (msg.includes("RESOURCE_EXHAUSTED") || err?.code === "resource-exhausted") {
      console.error(`[DB] Firestore 일일 쓰기 할당량 초과 (${reason}). 로컬 저장만 유지합니다.`);
    } else {
      console.error(`[DB] Firestore 쓰기 실패/시간초과 (${reason}):`, msg);
    }
    return false;
  }
}

/**
 * "방금 만들어진 초기 상태(시드) DB"인지 판별.
 * 실제 회원(admin-1 제외)도 없고 묵상/감사/QnA 도 전혀 없으면 시드로 본다.
 * 이런 DB 를 원격에 쓰면 기존 데이터가 전부 지워지므로 쓰기를 막는 데 사용한다.
 */
function isSeedLikeDb(d: DatabaseSchema): boolean {
  if (!d) return true;
  const realUsers = (d.users || []).filter((u) => u.id !== "admin-1");
  return (
    realUsers.length === 0 &&
    (d.meditations || []).length === 0 &&
    (d.gratitudes || []).length === 0 &&
    (d.bibleQAs || []).length === 0
  );
}

/**
 * 한 공동체의 데이터를 메모리로 올린다.
 * 이미 올라와 있으면 그걸 그대로 돌려준다 (컨테이너가 사는 동안 이게 최신이다).
 */
function loadStore(cid: string): DatabaseSchema {
  const hit = stores.get(cid);
  if (hit) return hit;

  let data: DatabaseSchema | null = null;
  const file = dbFileFor(cid);
  try {
    if (fs.existsSync(file)) data = JSON.parse(fs.readFileSync(file, "utf-8"));
  } catch (err) {
    console.error(`[DB] ${cid} 로컬 파일을 읽지 못해 초기값으로 시작합니다:`, err);
  }
  if (!data) data = cid === DEFAULT_COMMUNITY_ID ? getInitialDb() : getEmptyDb();

  stores.set(cid, data);
  ownerOf.set(data, cid);
  return data;
}

/** 배경 작업(자정 공지·알림)처럼 요청 없이 도는 곳에서 쓴다 */
function storeOf(cid: string): DatabaseSchema {
  return loadStore(cid);
}

/**
 * 이 요청이 **어느 공동체 것인지** 가린다.
 *
 * ⚠️ 로그인한 요청은 **증표에 적힌 공동체만** 믿는다.
 *    요청 몸통이나 머리말에 실려 온 값을 믿으면, 남의 공동체 이름을 적어 보내
 *    그 교회 묵상을 들여다볼 수 있다. (예전에 `adminId` 를 그대로 믿어 뚫렸던 것과 같은 실수)
 *
 * 로그인 전 화면(이름 목록·로그인·가입)은 증표가 없으니 머리말을 쓴다.
 * 그 값으로 볼 수 있는 것은 **이름 목록뿐**이고, 공동체 이름표는 짐작할 수 없게 만든다.
 */
function cidOf(req: Request): string {
  const fromToken = tokenOf(req)?.cid;
  if (fromToken && isValidCommunityId(fromToken)) return fromToken;

  const hinted =
    (req.headers["x-community"] as string) ||
    (req.query?.community as string) ||
    (req.body && (req.body as any).communityId) ||
    "";
  if (isValidCommunityId(hinted) && communities.some((c) => c.id === hinted)) return hinted;

  // 아직 갱신 안 된 옛 화면이 아무 표시 없이 들어오는 경우 — 우리 교회로 본다.
  return DEFAULT_COMMUNITY_ID;
}

/** 라우트에서 자기 공동체 데이터를 집는 통로 */
function dbOf(req: Request): DatabaseSchema {
  return loadStore(cidOf(req));
}

// Helper to get current YYYY-MM-DD in Korea Standard Time (KST, UTC+9)
function getKSTDateString(d: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  return formatter.format(d);
}

// Helper to sync and refresh with Firestore
/**
 * 원격 Firestore 와 메모리 상태를 맞춘다.
 *
 * @param writeBack  병합 결과를 원격에 되쓸지 여부.
 *   ⚠️ 2026-07-29 사고 원인: 이 함수가 항상 되쓰기를 했고, API 미들웨어가 1.5초마다 이걸 호출했다.
 *   클라이언트가 4초 주기로 폴링하므로 1분에 수십 번씩 67KB 문서를 통째로 다시 썼고,
 *   Firestore 무료 쓰기 한도(하루 20,000단위)가 20분 만에 소진됐다.
 *   → 평상시 새로고침은 읽기만 하고, 되쓰기는 기동 시와 실제 데이터 변경 시에만 한다.
 */
const DEFAULT_BIBLE_PLAN = { book: "요한복음", currentChapter: 1, active: false };

/** 통독 진도 둘 중 더 최근에 고친 것을 고른다 (없으면 기본값) */
function pickNewerPlan(a?: BiblePlan, b?: BiblePlan): BiblePlan {
  if (!a) return b || { ...DEFAULT_BIBLE_PLAN };
  if (!b) return a;
  // updatedAt 이 없는 옛 데이터는 lastUpdatedDate 로 비교한다
  const stamp = (p: BiblePlan) => p.updatedAt || p.lastUpdatedDate || "";
  return stamp(a) >= stamp(b) ? a : b;
}

async function syncAndRefreshWithFirestore(
  cid: string,
  writeBack: boolean = false
): Promise<DatabaseSchema> {
  try {
    const localDb = loadStore(cid);
    const remoteDb = await fetchFromFirestore(cid);

    /**
     * 앱을 처음 만들 때 넣어 둔 예시 데이터를 걷어내는 규칙.
     *
     * ⚠️ **우리 교회에만 적용한다.** 여기 적힌 이름들은 흔한 이름이라,
     *    다른 교회에 실제로 "김은혜" 님이 계시면 그분이 조용히 지워진다.
     *    새로 만든 공동체에는 애초에 예시 데이터가 없으므로 걸러낼 것도 없다.
     */
    const isHomeCommunity = cid === DEFAULT_COMMUNITY_ID;
    const dummyUserIds = new Set(isHomeCommunity ? ["user-1", "user-2", "user-3", "user-4"] : []);
    const dummyUserNames = new Set(isHomeCommunity ? ["김은혜", "박요한", "이선민", "최영진"] : []);

    const isDummyUser = (u: User) => dummyUserIds.has(u.id) || dummyUserNames.has(u.name);

    if (remoteDb) {
      remoteEverRead = true;
      const userMap = new Map<string, User>();

      // ⚠️ 이 두 계정도 **우리 교회에만** 해당한다.
      //    그냥 두면 새로 만든 교회마다 '관리자 / 비밀번호 1234' 라는 낯선 계정이 생긴다.
      if (isHomeCommunity) {
        userMap.set("admin-1", {
          id: "admin-1",
          name: "관리자",
          role: "admin",
          pin: "1234",
          createdAt: "2026-06-21T12:45:23.303Z"
        });
      }

      if (localDb.users) {
        for (const u of localDb.users) {
          if (!isDummyUser(u)) userMap.set(u.id, u);
        }
      }

      if (remoteDb.users) {
        for (const u of remoteDb.users) {
          if (!isDummyUser(u)) userMap.set(u.id, u);
        }
      }

      // Merge User Bible Progress safely
      const allUserIdsForProgress = new Set([
        ...Object.keys(localDb.userBibleProgress || {}),
        ...Object.keys(remoteDb.userBibleProgress || {})
      ]);
      const mergedProgress: Record<string, UserBibleProgress> = {};
      for (const uId of allUserIdsForProgress) {
        const localP = localDb.userBibleProgress?.[uId];
        const remoteP = remoteDb.userBibleProgress?.[uId];
        // 읽은 장 표시는 절대 유실되지 않도록 항상 합집합(union)
        const combinedChapters = Array.from(new Set([
          ...(localP?.completedChapters || []),
          ...(remoteP?.completedChapters || [])
        ]));
        // 이어읽기 북마크/목표 값은 updatedAt 이 더 최신인 쪽을 채택 (북마크가 뒤로 밀리는 것 방지)
        const localTime = localP?.updatedAt ? new Date(localP.updatedAt).getTime() : 0;
        const remoteTime = remoteP?.updatedAt ? new Date(remoteP.updatedAt).getTime() : 0;
        const newer = localTime >= remoteTime ? (localP || remoteP) : (remoteP || localP);

        // 날짜별 읽은 기록도 잃지 않도록 두 쪽을 날짜마다 합친다
        const combinedReadLog: Record<string, string[]> = {};
        for (const src of [localP?.readLog, remoteP?.readLog]) {
          if (!src) continue;
          for (const [day, keys] of Object.entries(src)) {
            combinedReadLog[day] = Array.from(new Set([...(combinedReadLog[day] || []), ...keys]));
          }
        }

        /*
          ⚠️ 여기서 필드를 하나하나 적어 넣던 것이, 나중에 더한 설정(통독 범위·읽는 요일·
          시작할 권·날짜별 기록)을 동기화 때마다 통째로 지워 버렸다. 목사님이 "왜 자꾸
          설정이 리셋되지?" 하신 원인이 이것이다.
          이제 최신 쪽을 통째로 펼쳐 담고, 합쳐야 하는 것만 그 위에 덮어쓴다.
          => 새 설정을 더할 때 이 자리를 고치지 않아도 살아남는다.
        */
        mergedProgress[uId] = {
          ...(newer || {}),
          userId: uId,
          goalTitle: newer?.goalTitle || "1년 1독 (매일 3장)",
          targetChapters: newer?.targetChapters || 1189,
          dailyTarget: newer?.dailyTarget || 3,
          completedChapters: combinedChapters,
          lastReadBook: newer?.lastReadBook || "요한복음",
          lastReadChapter: newer?.lastReadChapter || 1,
          ...(Object.keys(combinedReadLog).length > 0 ? { readLog: combinedReadLog } : {}),
          updatedAt: newer?.updatedAt || new Date().toISOString()
        };
        if (!userMap.has(uId) && isHomeCommunity) {
          if (uId === "u-gw7xfwjl9") {
            userMap.set(uId, {
              id: "u-gw7xfwjl9",
              name: "조재영",
              role: "member",
              pin: "0000",
              createdAt: new Date().toISOString()
            });
          }
        }
      }

      const mergedUsers = Array.from(userMap.values());

      const isDummyMeditation = (m: Meditation) =>
        isHomeCommunity &&
        (dummyUserIds.has(m.userId) || dummyUserNames.has(m.userName) || ["med-1", "med-2", "med-3"].includes(m.id));

      const medMap = new Map<string, Meditation>();
      if (localDb.meditations) {
        for (const m of localDb.meditations) {
          if (!isDummyMeditation(m)) medMap.set(m.id, m);
        }
      }
      if (remoteDb.meditations) {
        for (const m of remoteDb.meditations) {
          if (!isDummyMeditation(m)) medMap.set(m.id, m);
        }
      }
      const mergedMeds = Array.from(medMap.values());

      const noticeMap = new Map<string, Notice>();
      if (localDb.notices) {
        for (const n of localDb.notices) {
          noticeMap.set(n.id, {
            ...n,
            readBy: (n.readBy || []).filter(id => !dummyUserIds.has(id))
          });
        }
      }
      if (remoteDb.notices) {
        for (const n of remoteDb.notices) {
          const existing = noticeMap.get(n.id);
          const localReadBy = existing ? existing.readBy : [];
          const remoteReadBy = (n.readBy || []).filter(id => !dummyUserIds.has(id));
          const combinedReadBy = Array.from(new Set([...localReadBy, ...remoteReadBy]));

          noticeMap.set(n.id, {
            ...n,
            readBy: combinedReadBy
          });
        }
      }
      const mergedNotices = Array.from(noticeMap.values());

      const sumMap = new Map<string, WeeklySummary>();
      if (localDb.summaries) {
        for (const s of localDb.summaries) {
          if (!isHomeCommunity || s.id !== "sum-1") sumMap.set(s.id, s);
        }
      }
      if (remoteDb.summaries) {
        for (const s of remoteDb.summaries) {
          if (!isHomeCommunity || s.id !== "sum-1") sumMap.set(s.id, s);
        }
      }
      const mergedSummaries = Array.from(sumMap.values());

      const gratMap = new Map<string, GratitudeNote>();
      if (localDb.gratitudes) {
        for (const g of localDb.gratitudes) gratMap.set(g.id, g);
      }
      if (remoteDb.gratitudes) {
        for (const g of remoteDb.gratitudes) gratMap.set(g.id, g);
      }
      const mergedGratitudes = Array.from(gratMap.values());

      const qaMap = new Map<string, BibleQA>();
      if (localDb.bibleQAs) {
        for (const q of localDb.bibleQAs) qaMap.set(q.id, q);
      }
      if (remoteDb.bibleQAs) {
        for (const q of remoteDb.bibleQAs) qaMap.set(q.id, q);
      }
      const mergedBibleQAs = Array.from(qaMap.values());

      const sokMap = new Map<string, SokGroup>();
      if (localDb.sokGroups) {
        for (const s of localDb.sokGroups) sokMap.set(s.id, s);
      }
      if (remoteDb.sokGroups) {
        for (const s of remoteDb.sokGroups) sokMap.set(s.id, s);
      }
      const mergedSokGroups = Array.from(sokMap.values());

      // 푸시 구독은 기기 단위(endpoint)로 합친다. 한쪽에만 있는 구독이 사라지면 알림이 끊긴다.
      // 챌린지·영성일기도 id 로 합친다. (원격이 최신)
      const challengeMap = new Map<string, ReadingChallenge>();
      for (const c of localDb.challenges || []) challengeMap.set(c.id, c);
      for (const c of remoteDb.challenges || []) challengeMap.set(c.id, c);

      const journalMap = new Map<string, JournalEntry>();
      for (const j of localDb.journals || []) journalMap.set(j.id, j);
      for (const j of remoteDb.journals || []) journalMap.set(j.id, j);

      const subMap = new Map<string, PushSubscriptionRecord>();
      for (const s of localDb.pushSubscriptions || []) subMap.set(s.endpoint, s);
      for (const s of remoteDb.pushSubscriptions || []) subMap.set(s.endpoint, s);

      const mergedDb: DatabaseSchema = {
        users: mergedUsers,
        notices: mergedNotices,
        meditations: mergedMeds,
        sokGroups: mergedSokGroups,
        gratitudes: mergedGratitudes,
        bibleQAs: mergedBibleQAs,
        summaries: mergedSummaries,
        alarmConfigs: remoteDb.alarmConfigs || localDb.alarmConfigs || [],
        userBibleProgress: mergedProgress,
        // 통독 진도는 "더 최근에 고친 쪽"을 남긴다.
        // 예전처럼 원격을 무조건 쓰면, 방금 다음 장으로 넘긴 진도가 옛 값으로 되돌아가
        // 같은 장이 다시 공지되거나 어제 장으로 되돌아갔다. (실제로 발생했던 문제)
        biblePlan: pickNewerPlan(remoteDb.biblePlan, localDb.biblePlan),
        // ⚠️ 새 필드를 여기 빠뜨리면 동기화 때마다 조용히 지워진다 (푸시 구독에서 겪었던 문제)
        sharingGoals: { ...(localDb.sharingGoals || {}), ...(remoteDb.sharingGoals || {}) },
        savedVerses: Array.from(
          new Map(
            [...(localDb.savedVerses || []), ...(remoteDb.savedVerses || [])].map((v) => [v.id, v])
          ).values()
        ),
        challenges: Array.from(challengeMap.values()),
        journals: Array.from(journalMap.values()),
        pushSubscriptions: Array.from(subMap.values()),
        updatedAt: new Date().toISOString()
      };

      // ⚠️ VAPID 키가 바뀌면 교인들이 등록해 둔 구독이 전부 무효가 된다. 기존 것을 최우선 보존.
      // (Firestore 는 undefined 필드를 거부하므로 값이 있을 때만 넣는다)
      // 증표 비밀키도 지켜야 한다. 사라지면 로그인한 분들이 전부 튕긴다.
      const keptSecret = remoteDb.sessionSecret || localDb.sessionSecret;
      if (keptSecret) mergedDb.sessionSecret = keptSecret;
      const keptResetMark = remoteDb.pinResetMark || localDb.pinResetMark;
      if (keptResetMark) mergedDb.pinResetMark = keptResetMark;

      const keptVapid = remoteDb.vapidKeys || localDb.vapidKeys;
      if (keptVapid?.publicKey && keptVapid?.privateKey) {
        mergedDb.vapidKeys = keptVapid;
      }

      /**
       * 마지막 그물 — 위 목록에 적어 넣는 것을 잊은 항목이 있어도 사라지지 않게 한다.
       *
       * 위에서 필드를 하나하나 손으로 적어 합치다 보니, 새 기능을 붙일 때 여기에
       * 적는 것을 빠뜨리면 서버가 다시 뜰 때마다 그 데이터가 조용히 없어진다.
       * (푸시 구독에서 한 번, 2026-09-01 에 영성일기·챌린지에서 또 한 번 겪었다.
       *  교인이 쓴 일기가 다음 날 사라져 있었다.)
       *
       * 그래서 이제는 한쪽에만 있는 항목도 무조건 들고 간다.
       */
      for (const key of new Set([...Object.keys(localDb || {}), ...Object.keys(remoteDb || {})])) {
        if ((mergedDb as any)[key] === undefined) {
          (mergedDb as any)[key] = (remoteDb as any)[key] ?? (localDb as any)[key];
        }
      }

      stripStorableVerseText(mergedDb);
      stores.set(cid, mergedDb);
      ownerOf.set(mergedDb, cid);
      // 원격에서 받아온 변경도 클라이언트가 알아챌 수 있게 번호를 올린다
      dataRevision = Date.now();
      try {
        fs.writeFileSync(dbFileFor(cid), JSON.stringify(mergedDb, null, 2), "utf-8");
      } catch (err) {
        console.error("Failed to save merged DB to local file:", err);
      }

      // 쓰기가 실패해도(할당량 초과 등) 서버 기동을 막아선 안 된다.
      if (writeBack) {
        await saveToFirestoreSafely(mergedDb, cid, "startup-merge");
      }
      return mergedDb;
    } else {
      // ⚠️ 여기 도달 = Firestore 를 읽지 못했거나 원격 문서가 없는 상태.
      // 이때 로컬(초기 상태) DB 를 원격에 쓰면 기존 회원·묵상이 전부 삭제된다.
      // (2026-07-24 실제 사고 발생: db.json 없는 새 컨테이너가 빈 DB로 Firestore 를 덮어씀)
      const current = loadStore(cid);
      if (isSeedLikeDb(current)) {
        console.error(
          "[SAFETY] Firestore 읽기 실패/비어있음 + 로컬이 초기상태 → 원격 쓰기를 건너뜁니다. (데이터 보호)"
        );
      } else if (writeBack) {
        await saveToFirestoreSafely(current, cid, "startup-local");
      }
      return current;
    }
  } catch (err) {
    console.error("Error during Firestore sync:", err);
    return loadStore(cid);
  }
}

async function syncFirestoreOnStartup() {
  // 공동체 명단을 먼저 읽어야 어떤 칸들을 준비할지 알 수 있다
  await loadCommunityRegistry();
  // 기동 시에는 로컬/원격 병합 결과를 한 번 확정해 둔다 (되쓰기 허용)
  for (const c of communities) {
    await syncAndRefreshWithFirestore(c.id, true);
  }
  console.log(`Initial Firestore sync completed. (공동체 ${communities.length}개)`);
}

/**
 * 공동체 명단을 원격에서 읽어 온다.
 * 아직 명단이 없으면(=처음 올라가는 판) 지금 쓰고 있는 우리 교회를 첫 공동체로 등록한다.
 */
async function loadCommunityRegistry(): Promise<void> {
  const remote = await fetchCommunities();
  if (remote && remote.length > 0) {
    communities = remote;
    return;
  }
  communities = [
    {
      id: DEFAULT_COMMUNITY_ID,
      // 지금 교인들이 로그인 화면에서 보고 계신 이름 그대로 (바뀌면 낯설어진다)
      name: process.env.DEFAULT_COMMUNITY_NAME || "은혜교회",
      joinCode: newJoinCode(),
      createdBy: "",
      createdAt: new Date().toISOString(),
      active: true
    }
  ];
  await saveCommunities(communities).catch((err) =>
    console.error("첫 공동체 등록 실패:", err)
  );
  console.log(`[공동체] 명단이 없어 기본 공동체를 등록했습니다 (가입코드 ${communities[0].joinCode}).`);
}

/**
 * 공동체 명단을 원격에서 다시 읽어 온다.
 *
 * 명단은 기동할 때 한 번만 읽으므로, 밖에서 공동체를 지우거나 이름을 바꿔도
 * 이 컨테이너는 옛 명단을 계속 들고 있게 된다. 그 상태에서 새 공동체가 하나
 * 만들어지면 옛 명단이 통째로 다시 저장돼 지운 것이 되살아난다.
 * 몇 분에 한 번 맞춰 두면 그런 일이 없다. 읽기는 문서 하나라 거의 공짜다.
 */
async function refreshCommunityRegistry(): Promise<void> {
  try {
    const remote = await fetchCommunities();
    // 읽기에 실패했거나(null) 비어 있으면 지금 것을 그대로 둔다 — 지우는 쪽으로 기울지 않는다
    if (remote && remote.length > 0) communities = remote;
  } catch (err) {
    console.error("공동체 명단 새로고침 실패:", err);
  }
}

/** 명단에서 공동체 하나를 찾는다 */
function findCommunity(cid: string): Community | undefined {
  return communities.find((c) => c.id === cid);
}

// ── Firestore 쓰기 합치기(debounce) ────────────────────────────
// 이 앱은 DB 전체를 문서 하나에 담아 매번 통째로 덮어쓴다.
// Firestore 는 1KB 당 쓰기 단위 1개를 소모하므로, 67KB 문서면 한 번 저장에 약 67단위다.
// 무료 한도(하루 20,000단위) 기준으로 하루 300번만 저장해도 바닥나서
// 실제로 2026-07-29 할당량 초과가 발생했다.
// → 좋아요·댓글 같은 연속 동작을 한 번의 쓰기로 묶어 보낸다.
//   로컬 db.json 은 즉시 저장하므로 컨테이너가 살아있는 동안의 정합성은 유지된다.
const FIRESTORE_FLUSH_MS = 15000;
let flushTimer: NodeJS.Timeout | null = null;
/** 아직 원격에 못 넘긴 변경이 있는 공동체들 */
const dirtyCommunities = new Set<string>();

/** (옛 이름 유지) 넘길 것이 남아 있는지 */
function hasPendingWrites(): boolean {
  return dirtyCommunities.size > 0;
}

async function flushToFirestore(reason: string = "debounce") {
  if (dirtyCommunities.size === 0) return;
  const targets = [...dirtyCommunities];
  dirtyCommunities.clear();
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  for (const cid of targets) {
    const data = stores.get(cid);
    if (!data) continue;
    try {
      // ⚠️ 원격을 한 번도 못 읽은 상태에서 초기(빈) DB 를 쓰면 기존 데이터가 삭제된다.
      if (!remoteEverRead && isSeedLikeDb(data)) {
        console.error(`[SAFETY] 원격 미확인 + 초기상태 DB → ${cid} Firestore 쓰기 차단 (데이터 보호)`);
        continue;
      }
      await saveToFirestoreSafely(data, cid, reason);
    } catch (err) {
      console.error(`Failed to sync save to Firestore (${cid} / ${reason}):`, err);
    }
  }
}

function scheduleFirestoreWrite(cid: string) {
  dirtyCommunities.add(cid);
  if (flushTimer) return; // 이미 예약돼 있으면 그 타이머가 처리
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushToFirestore();
  }, FIRESTORE_FLUSH_MS);
}

// 컨테이너가 내려갈 때 남은 변경분을 반드시 넘긴다 (Cloud Run 축소 시 유실 방지)
let shuttingDown = false;
async function gracefulFlush(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[DB] ${signal} 수신 → 남은 변경분 Firestore 반영 중...`);
  await flushToFirestore(signal);
  process.exit(0);
}
process.on("SIGTERM", () => { gracefulFlush("SIGTERM"); });
process.on("SIGINT", () => { gracefulFlush("SIGINT"); });

// Helper to save database atomically and to Firestore
/**
 * 데이터가 바뀔 때마다 올라가는 번호.
 * 클라이언트는 4초마다 이 번호만 확인하고, 바뀐 경우에만 목록을 다시 받는다.
 * (전에는 4초마다 전체 목록을 통째로 내려받았다)
 */
let dataRevision = Date.now();

// 구절명으로 본문을 되살릴 수 있는지 한 번만 확인하고 기억해 둔다
const rebuildableCache = new Map<string, boolean>();
function isRebuildable(verseTitle: string): boolean {
  const key = verseTitle || "";
  const hit = rebuildableCache.get(key);
  if (hit !== undefined) return hit;
  const ok = canRebuildVerseText(key);
  rebuildableCache.set(key, ok);
  return ok;
}

/**
 * 저장하기 직전에, 되살릴 수 있는 성경 본문은 비워서 내보낸다.
 * 저장 경로에서 한 번에 처리하므로 어떤 경로로 데이터가 들어왔든
 * 파일과 Firestore 에는 성경 본문이 쌓이지 않는다.
 * (읽을 때 withVerseText 가 다시 채우므로 화면에는 영향이 없다)
 */
function stripStorableVerseText(dbData: DatabaseSchema) {
  if (!dbData?.notices) return;
  for (const n of dbData.notices) {
    if (n.verseText && n.verseText.trim() && n.createdBy === "성경 플래너(자동)" && isRebuildable(n.verseTitle)) {
      n.verseText = "";
    }
  }
}

function saveDb(dbData: DatabaseSchema) {
  stripStorableVerseText(dbData);
  // 이 덩어리가 어느 공동체 것인지는 dbOf/loadStore 가 이미 표시해 뒀다.
  // 표시가 없는 덩어리(옛 코드 경로)는 기본 공동체로 본다.
  const cid = ownerOf.get(dbData) || DEFAULT_COMMUNITY_ID;
  ownerOf.set(dbData, cid);
  stores.set(cid, dbData);
  dataRevision = Date.now();

  const file = dbFileFor(cid);
  saveQueue = saveQueue.then(() => {
    return new Promise<void>((resolve) => {
      try {
        const tempFile = `${file}.tmp`;
        fs.writeFileSync(tempFile, JSON.stringify(dbData, null, 2), "utf-8");
        fs.renameSync(tempFile, file);
      } catch (err) {
        console.error("Failed to save DB safely:", err);
      }
      // Firestore 는 즉시 쓰지 않고 모아서 보낸다
      scheduleFirestoreWrite(cid);
      resolve();
    });
  });
}

// Clean initial database without dummy users
function getInitialDb(): DatabaseSchema {
  const users: User[] = [
    { id: "admin-1", name: "관리자(목사님)", role: "admin", pin: "1234", createdAt: "2026-06-21T12:45:23.303Z" }
  ];

  const notices: Notice[] = [
    {
      id: "notice-1",
      date: new Date().toISOString().split("T")[0],
      verseTitle: "이사야 41:10",
      verseText: "두려워하지 말라 내가 너와 함께 함이라 놀라지 말라 나는 네 하나님이 됨이라 내가 너를 굳세게 하리라 참으로 너를 도와 주리라 참으로 나의 의로운 오른손으로 너를 붙들리라",
      content: "오늘 하루도 주님의 약속의 말씀을 붙잡고 담대하게 나아가는 하루가 되시기를 바랍니다. 마음속의 두려움을 내어놓고 하나님의 굳센 손길을 의지합시다.",
      createdBy: "관리자(목사님)",
      readBy: []
    }
  ];

  const meditations: Meditation[] = [];
  const summaries: WeeklySummary[] = [];
  const alarmConfigs: AlarmConfig[] = [];
  const biblePlan = { book: "요한복음", currentChapter: 1, active: false };

  return { users, notices, meditations, summaries, alarmConfigs, biblePlan };
}

/**
 * 새로 만들어진 공동체의 빈 상태.
 *
 * ⚠️ getInitialDb() 를 쓰면 안 된다 — 거기엔 우리 교회의 "관리자(목사님)" 계정과
 *    예시 공지가 들어 있다. 새로 만든 교회에 낯선 관리자가 생기면 안 된다.
 *    첫 관리자는 공동체를 만든 사람이 되며, 만들 때 함께 등록된다.
 */
function getEmptyDb(): DatabaseSchema {
  return {
    users: [],
    notices: [],
    meditations: [],
    summaries: [],
    alarmConfigs: [],
    sokGroups: [],
    gratitudes: [],
    bibleQAs: [],
    savedVerses: [],
    challenges: [],
    journals: [],
    userBibleProgress: {},
    sharingGoals: {},
    pushSubscriptions: [],
    biblePlan: { book: "요한복음", currentChapter: 1, active: false }
  };
}

// 기본 공동체(우리 교회)는 서버가 뜨자마자 준비해 둔다.
{
  const boot = loadStore(DEFAULT_COMMUNITY_ID);
  if (!boot.biblePlan) {
    boot.biblePlan = { book: "요한복음", currentChapter: 1, active: false };
    saveDb(boot);
  }
  if (!fs.existsSync(DB_FILE)) saveDb(boot);
}

// ─────────────────────────────────────────────────────────────
// 웹 푸시 (앱을 닫아둬도 도착하는 진짜 알림)
// ─────────────────────────────────────────────────────────────
// VAPID 키는 "발신자 신원"이라 한 번 정하면 절대 바뀌면 안 된다.
// 바뀌는 순간 교인들이 이미 등록해 둔 구독이 전부 무효가 되기 때문.
// 그래서 환경변수가 있으면 그걸 쓰고, 없으면 DB(Firestore)에 만들어 저장해
// 재배포·재시작에도 같은 키가 유지되게 한다.
let pushReady = false;

/**
 * 푸시 발신자 신원(VAPID)은 **앱 전체가 하나**다. 공동체마다 다르면 안 된다.
 * 그래서 기본 공동체의 저장소에 담아 두고 거기서 읽는다 (원격에서는 app_config/global).
 */
function initWebPush() {
  const db = storeOf(DEFAULT_COMMUNITY_ID);
  try {
    let publicKey = process.env.VAPID_PUBLIC_KEY || "";
    let privateKey = process.env.VAPID_PRIVATE_KEY || "";

    if (!publicKey || !privateKey) {
      if (db.vapidKeys?.publicKey && db.vapidKeys?.privateKey) {
        publicKey = db.vapidKeys.publicKey;
        privateKey = db.vapidKeys.privateKey;
      } else {
        const generated = webpush.generateVAPIDKeys();
        publicKey = generated.publicKey;
        privateKey = generated.privateKey;
        db.vapidKeys = { publicKey, privateKey };
        saveDb(db);
        console.log("[Push] VAPID 키를 새로 생성해 DB에 저장했습니다.");
      }
    }

    webpush.setVapidDetails("mailto:beeeber12@gmail.com", publicKey, privateKey);
    activeVapidPublicKey = publicKey;
    // 동기화로 db 가 교체돼도 키가 남아있도록 다시 심어둔다.
    db.vapidKeys = { publicKey, privateKey };
    pushReady = true;
    console.log("[Push] 웹 푸시 준비 완료.");
  } catch (err) {
    console.error("[Push] 초기화 실패:", err);
    pushReady = false;
  }
}

function getVapidPublicKey(): string {
  return (
    process.env.VAPID_PUBLIC_KEY ||
    storeOf(DEFAULT_COMMUNITY_ID).vapidKeys?.publicKey ||
    activeVapidPublicKey
  );
}

// 주기적 동기화가 db 객체를 통째로 교체해도 실제 사용 중인 키를 잃지 않도록 따로 보관.
let activeVapidPublicKey = "";

// 반응 종류와 표기 (서버 알림 문구용)
const VALID_REACTIONS: string[] = ["like", "pray"];
const REACTION_LABEL: Record<ReactionType, { emoji: string; text: string }> = {
  like: { emoji: "👍", text: "좋아요" },
  pray: { emoji: "🙏", text: "기도할게요" }
};

interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

/**
 * 한 건이 오래 걸려도 화면이 멈추지 않도록 두는 상한.
 * 여기서 끊겨도 이미 보낸 것은 그대로 도착한다.
 */
const PUSH_SEND_TIMEOUT_MS = 4000;

/**
 * 지정한 사용자들에게 푸시를 보낸다.
 * - 발신 본인은 제외(excludeUserId)
 * - 만료된 구독(404/410)은 조용히 정리한다. 안 그러면 죽은 구독이 계속 쌓인다.
 *
 * ⚠️ 이 함수는 **응답을 내보내기 전에 await 해야 한다.**
 * Cloud Run 은 응답이 끝나면 그 인스턴스의 CPU 를 거의 0 으로 줄인다.
 * 예전처럼 `res.json()` 뒤에 던져두면 전송이 시작만 되고 끝나지 않아
 * 알림이 조용히 사라진다. (테스트 알림만 되던 이유가 이것이다 — 그것만 await 했다)
 */
async function sendPushToUsers(
  db: DatabaseSchema,
  userIds: string[],
  payload: PushPayload,
  excludeUserId?: string
): Promise<number> {
  if (!pushReady) return 0;
  if (!db.pushSubscriptions || db.pushSubscriptions.length === 0) return 0;

  const targets = new Set(userIds.filter((id) => id && id !== excludeUserId));
  if (targets.size === 0) return 0;

  const subs = db.pushSubscriptions.filter((s) => targets.has(s.userId));
  if (subs.length === 0) return 0;

  const body = JSON.stringify(payload);
  const dead: string[] = [];
  let sent = 0;

  const work = Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: s.keys } as any,
          body
        );
        sent++;
      } catch (err: any) {
        const code = err?.statusCode;
        if (code === 404 || code === 410) {
          dead.push(s.endpoint);
        } else {
          console.warn("[Push] 전송 실패:", code, err?.body || err?.message);
        }
      }
    })
  );

  await Promise.race([
    work,
    new Promise((resolve) => setTimeout(resolve, PUSH_SEND_TIMEOUT_MS))
  ]);

  if (dead.length > 0) {
    db.pushSubscriptions = (db.pushSubscriptions || []).filter(
      (s) => !dead.includes(s.endpoint)
    );
    saveDb(db);
    console.log(`[Push] 만료된 구독 ${dead.length}건 정리`);
  }

  console.log(`[Push] "${payload.title}" 대상 ${subs.length}대 / 성공 ${sent}대`);
  return sent;
}

/** 전체 교인에게 (발신자 제외) */
async function pushToEveryone(
  db: DatabaseSchema,
  payload: PushPayload,
  excludeUserId?: string
): Promise<number> {
  return sendPushToUsers(db, (db.users || []).map((u) => u.id), payload, excludeUserId);
}

/**
 * 글 안에서 "@이름" 으로 부른 사람을 찾는다.
 * 이름에 괄호가 붙은 경우("관리자(목사님)")는 괄호 앞부분만 써도 찾아준다.
 */
function findMentionedUserIds(db: DatabaseSchema, text: string, excludeUserId?: string): string[] {
  if (!text || !text.includes("@")) return [];
  const found = new Set<string>();
  for (const u of db.users || []) {
    if (!u.name || u.id === excludeUserId) continue;
    const short = u.name.replace(/\s*\(.*\)\s*$/, "").trim();
    if (text.includes("@" + u.name) || (short.length >= 2 && text.includes("@" + short))) {
      found.add(u.id);
    }
  }
  return [...found];
}

/**
 * "@이름" 으로 불린 사람에게 알린다.
 * 같은 글에서 다른 알림(댓글·새 묵상)도 받는 사람은 여기서 빼서 두 번 울리지 않게 한다.
 */
async function pushMentions(
  db: DatabaseSchema,
  text: string,
  fromUserName: string,
  where: string,
  url: string,
  tag: string,
  excludeUserIds: string[] = []
): Promise<number> {
  const skip = new Set(excludeUserIds);
  const targets = findMentionedUserIds(db, text).filter((id) => !skip.has(id));
  if (targets.length === 0) return 0;
  return sendPushToUsers(db, targets, {
    title: `📣 ${fromUserName} 님이 나를 불렀어요`,
    body: `${where} · ${text.replace(/\s+/g, " ").slice(0, 60)}`,
    url,
    tag
  });
}

// ── 로그인 증표와 권한 확인 ───────────────────────────

/**
 * 증표에 서명할 때 쓰는 비밀키.
 * 환경변수가 있으면 그걸 쓰고, 없으면 한 번 만들어 DB 에 넣어 둔다 (VAPID 키와 같은 방식).
 * 서버가 다시 떠도 이미 로그인한 분들이 튕기지 않는다.
 */
function getSessionSecret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  // 공동체마다 다르면 서로의 증표를 확인할 수 없다. 앱 전체가 같은 키를 쓴다.
  const db = storeOf(DEFAULT_COMMUNITY_ID);
  if (!db.sessionSecret) {
    db.sessionSecret = crypto.randomBytes(32).toString("hex");
    saveDb(db);
    console.log("[인증] 로그인 증표용 비밀키를 새로 만들어 저장했습니다.");
  }
  return db.sessionSecret;
}

/**
 * 증표의 서명과 기한만 확인한다. **DB 는 보지 않는다.**
 * 어느 공동체의 DB 를 봐야 하는지가 바로 이 증표에 적혀 있기 때문에,
 * 여기서 DB 를 보려 하면 서로를 기다리는 꼴이 된다.
 */
function tokenOf(req: Request): TokenPayload | null {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  return verifyToken(getSessionSecret(), token);
}

/** 요청에 실려 온 증표에서 "누구인지"를 읽는다. 없거나 위조면 null. */
function whoIs(req: Request): TokenPayload | null {
  const payload = tokenOf(req);
  if (!payload) return null;
  // 탈퇴한 사람의 증표는 더 이상 통하지 않아야 한다.
  // 증표에 적힌 공동체 안에서 찾는다 — 다른 공동체의 동명이인이 통과하면 안 된다.
  const db = loadStore(payload.cid || DEFAULT_COMMUNITY_ID);
  if (!(db.users || []).some((u) => u.id === payload.uid)) return null;
  return payload;
}

/** 로그인한 사람만. 아니면 401 을 보내고 false 를 돌려준다. */
function requireLogin(req: Request, res: Response): TokenPayload | null {
  const me = whoIs(req);
  if (!me) {
    res.status(401).json({ error: "다시 로그인해 주세요." });
    return null;
  }
  return me;
}

/** 관리자만. */
function requireAdmin(req: Request, res: Response): TokenPayload | null {
  const me = requireLogin(req, res);
  if (!me) return null;
  // 증표에 적힌 역할을 그대로 믿지 않고 지금 DB 로 다시 확인한다
  const fresh = (loadStore(me.cid || DEFAULT_COMMUNITY_ID).users || []).find((u) => u.id === me.uid);
  if (fresh?.role !== "admin") {
    res.status(403).json({ error: "관리자만 할 수 있는 일입니다." });
    return null;
  }
  return me;
}

/**
 * 비밀번호를 잊었을 때 되찾는 유일한 통로.
 *
 * 이제 비밀번호는 되돌릴 수 없게 저장되므로, 잊으면 아무도 알아낼 수 없다.
 * 그래서 **Cloud Run 콘솔에 들어갈 수 있는 사람만** 쓸 수 있는 길을 하나 둔다.
 * 인터넷에 열린 주소가 아니라 환경변수라서 밖에서는 건드릴 수 없다.
 *
 *   RESET_PIN_USER      = 이름 또는 계정 ID (예: "관리자(목사님)")
 *   RESET_ADMIN_PIN     = 새 4자리
 *   RESET_PIN_COMMUNITY = 어느 공동체인지 (안 적으면 기본 공동체)
 *
 * 같은 값으로는 한 번만 적용된다. 변수를 지우지 않고 두더라도
 * 나중에 바꾼 비밀번호가 서버 재시작 때 옛 값으로 되돌아가지 않는다.
 */
function applyPinResetFromEnv(): void {
  const newPin = (process.env.RESET_ADMIN_PIN || "").trim();
  if (!newPin) return;

  const cid = (process.env.RESET_PIN_COMMUNITY || "").trim() || DEFAULT_COMMUNITY_ID;
  if (!findCommunity(cid)) {
    console.error(`[비밀번호 재설정] '${cid}' 공동체를 찾지 못했습니다. 건너뜁니다.`);
    return;
  }
  const db = storeOf(cid);

  if (newPin.length !== 4 || !/^[0-9]+$/.test(newPin)) {
    console.error("[비밀번호 재설정] RESET_ADMIN_PIN 은 숫자 4자리여야 합니다. 건너뜁니다.");
    return;
  }

  const who = (process.env.RESET_PIN_USER || "").trim();
  const users = db.users || [];
  let target = who
    ? users.find((u) => u.id === who || u.name.trim() === who)
    : users.filter((u) => u.role === "admin").length === 1
      ? users.find((u) => u.role === "admin")
      : undefined;

  if (!target) {
    if (who) {
      console.error(`[비밀번호 재설정] '${who}' 계정을 찾지 못했습니다.`);
    } else {
      console.error(
        "[비밀번호 재설정] 관리자가 여럿이라 대상을 정할 수 없습니다. RESET_PIN_USER 로 지정해주세요: " +
          users.filter((u) => u.role === "admin").map((u) => u.name).join(", ")
      );
    }
    return;
  }

  // 같은 지시를 이미 처리했는지 확인 (환경변수를 지우지 않아도 안전하도록)
  const mark = crypto.createHash("sha256").update(`${target.id}:${newPin}`).digest("hex");
  if (db.pinResetMark === mark) {
    console.log("[비밀번호 재설정] 이미 적용된 지시입니다. 건너뜁니다. (환경변수를 지워도 됩니다)");
    return;
  }

  target.pin = hashPin(newPin);
  db.pinResetMark = mark;
  clearLoginFailures(target.id);
  clearLoginFailures(target.name.trim());
  saveDb(db);
  console.log(
    `[비밀번호 재설정] '${target.name}' 님의 비밀번호를 새로 설정했습니다. ` +
      "로그인이 확인되면 콘솔에서 RESET_ADMIN_PIN 을 지워주세요."
  );
}

// ── 아침 묵상 시간 알림 ──────────────────────────────────
// 알림설정에서 고른 시간·요일에 맞춰 그 사람에게만 보낸다.

/** 한국 시각 기준 { 요일(0=일), 자정부터 지난 분 } */
function getKSTClock(d: Date = new Date()): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
  const dayIndex = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  // 자정은 로케일에 따라 "24" 로 나오는 경우가 있어 24 → 0 으로 맞춘다
  const hour = Number(get("hour")) % 24;
  return { day: dayIndex, minutes: hour * 60 + Number(get("minute")) };
}

/**
 * 예정 시각이 지난 뒤 이만큼(분) 안에는 아직 보낸다.
 * 컨테이너가 잠들어 있다 깨어난 경우에도 아침 알림을 놓치지 않기 위한 여유다.
 * 너무 길면 엉뚱한 시각에 울리므로 짧게 잡는다.
 */
const ALARM_GRACE_MINUTES = 30;

const ALARM_MESSAGES = [
  "오늘의 말씀이 기다리고 있어요. 잠시 멈추고 한 절 묵상해 보세요.",
  "맑은 아침입니다. 오늘 배달된 말씀으로 하루를 열어 보세요.",
  "5분이면 충분합니다. 오늘의 말씀을 함께 나눠요.",
  "지체들이 묵상을 나누고 있어요. 오늘 내 마음도 적어 보세요."
];

/**
 * 알림설정 화면이 저장 전에 보여주는 기본값.
 * 화면에는 "07:30 · 월~금 · 켜짐" 으로 보이므로,
 * 저장 버튼을 누른 적이 없어도 그대로 동작해야 말과 행동이 맞는다.
 */
const DEFAULT_ALARM = { time: "07:30", days: [1, 2, 3, 4, 5] };

const alarmSweepRunning = new Set<string>();

/** 지금 울릴 차례인 알림을 찾아 보낸다. 1분마다, 그리고 외부 호출로도 돈다. */
async function runAlarmSweep(cid: string = DEFAULT_COMMUNITY_ID): Promise<number> {
  if (alarmSweepRunning.has(cid)) return 0;
  if (!pushReady) return 0;
  const db = storeOf(cid);
  if (!db.pushSubscriptions || db.pushSubscriptions.length === 0) return 0;

  alarmSweepRunning.add(cid);
  try {
    const today = getKSTDateString();
    const { day, minutes } = getKSTClock();
    const runningChallenge = (db.challenges || []).find((c) => c.status === "active") || null;

    if (!db.alarmConfigs) db.alarmConfigs = [];

    // 알림을 켜 둔 사람만 대상으로 한다.
    // 켜지 않은 사람에게 설정을 만들어 둘 이유가 없다.
    const subscribed = new Set(db.pushSubscriptions.map((s) => s.userId));

    const due: AlarmConfig[] = [];
    const newlyCreated: AlarmConfig[] = [];

    for (const userId of subscribed) {
      let cfg = db.alarmConfigs.find((a) => a.userId === userId);
      if (!cfg) {
        // 저장한 적 없는 사람은 화면에 보이는 기본값으로 본다.
        // 실제로 울릴 때만 목록에 넣어 둔다 (안 그러면 쓸데없는 설정이 쌓인다)
        cfg = {
          id: "alarm-" + Math.random().toString(36).substring(2, 11),
          userId,
          time: DEFAULT_ALARM.time,
          enabled: true,
          days: [...DEFAULT_ALARM.days]
        };
        newlyCreated.push(cfg);
      }

      if (!cfg.enabled) continue;
      if (!Array.isArray(cfg.days) || !cfg.days.includes(day)) continue;
      if (cfg.lastFiredDate === today) continue; // 오늘은 이미 보냈다

      const [h, m] = String(cfg.time || "").split(":").map(Number);
      if (!Number.isFinite(h) || !Number.isFinite(m)) continue;

      const elapsed = minutes - (h * 60 + m);
      if (elapsed >= 0 && elapsed <= ALARM_GRACE_MINUTES) due.push(cfg);
    }

    if (due.length === 0) return 0;

    // 오늘 공지가 있으면 어떤 말씀인지 알림에 같이 띄운다
    const todayNotice = (db.notices || []).find((n) => n.date === today);

    // 보내기 전에 먼저 표시해 둔다.
    // 발송 중에 다음 스윕이 돌더라도 두 번 가지 않는다.
    for (const cfg of due) {
      cfg.lastFiredDate = today;
      if (newlyCreated.includes(cfg)) db.alarmConfigs.push(cfg);
    }
    saveDb(db);

    await Promise.all(
      due.map((cfg) => {
        const name = (db.users || []).find((u) => u.id === cfg.userId)?.name;
        const line = ALARM_MESSAGES[Math.floor(Math.random() * ALARM_MESSAGES.length)];
        // 챌린지에 참가 중인 분에게는 오늘의 진행률을 대신 보낸다.
        // 알림 시간·요일은 각자 정한 그대로 쓰고 내용만 바뀐다.
        const forChallenge = runningChallenge
          ? challengeAlarmText(db, runningChallenge, cfg.userId)
          : null;

        return sendPushToUsers(
          db,
          [cfg.userId],
          forChallenge
            ? {
                title: forChallenge.title,
                body: name ? `${name} 님, ${forChallenge.body}` : forChallenge.body,
                url: "/?tab=challenge",
                tag: "alarm-" + today
              }
            : {
                title: todayNotice?.verseTitle
                  ? `📖 오늘의 말씀 · ${todayNotice.verseTitle}`
                  : "📖 아침 묵상 시간이에요",
                body: name ? `${name} 님, ${line}` : line,
                url: "/?tab=notice",
                tag: "alarm-" + today
              }
        ).catch((e) => console.warn("[알림] 발송 실패:", cfg.userId, e));
      })
    );

    console.log(`[알림] 시간 알림 ${due.length}건 발송 (${today})`);
    return due.length;
  } catch (err) {
    console.error("[알림] 스윕 실패:", err);
    return 0;
  } finally {
    alarmSweepRunning.delete(cid);
  }
}

// Initialize Gemini SDK safely
let ai: GoogleGenAI | null = null;
if (process.env.GEMINI_API_KEY) {
  try {
    ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        }
      }
    });
    console.log("Gemini API Client initialized successfully.");
  } catch (err) {
    console.error("Failed to initialize Gemini Client:", err);
  }
} else {
  console.warn("GEMINI_API_KEY is not defined. AI Summary features will run in offline simulation mode.");
}

// 성경 Q&A 답변 생성용 프롬프트
function buildQnaPrompt(question: string): string {
  return `당신은 세계 최고 수준의 성경 학자이자 은혜롭고 신학적으로 깊은 목회적 AI 상담자입니다.
질문자가 성경의 역사, 구절의 시대적 배경, 저작 목적, 주요 인물, 또는 신학적 개념에 대해 물어보았습니다.
다음 질문에 대해 정교하고 학술적이며 은혜롭고 깊이 있는 해설을 한국어 마크다운(Markdown) 형식으로 작성해 주세요:

[답변 작성 지침]
1. 📌 **핵심 결론 요약**: 질문에 대해 한눈에 파악할 수 있는 명확한 답변 요약
2. 📜 **역사적·지리적·시대적 배경**: 성경 본문 집필 당시의 연대, 제국 및 고대 근동/1세기 그레코-로만 문맥, 저자 및 수신자의 구체적 정황
3. 📖 **성경적·신학적 해설**: 관련 구절과 구속사적 하나님 나라의 맥락, 원어(히브리어/헬라어)적 입체적 의미
4. 💡 **오늘날 삶에 주는 영적 통찰**: 현대 성도의 삶과 기도, 묵상에 적용할 깊은 은혜의 메시지

질문: ${question}`;
}

// 앞 모델이 실패하면 다음 모델로 순차 폴백. 키가 없으면 원인을 명확히 알린다.
const QNA_MODEL_CHAIN = ["gemini-3.6-flash", "gemini-flash-latest", "gemini-2.5-flash"];

async function generateQnaAnswer(question: string): Promise<string> {
  if (!process.env.GEMINI_API_KEY || !ai) {
    throw new Error(
      "서버에 GEMINI_API_KEY 환경변수가 설정되어 있지 않습니다. Cloud Run 서비스의 환경변수를 확인해 주세요."
    );
  }

  const prompt = buildQnaPrompt(question);
  let lastError: any = null;

  for (const model of QNA_MODEL_CHAIN) {
    try {
      const result = await ai.models.generateContent({ model, contents: prompt });
      if (result.text && result.text.trim()) return result.text;
      lastError = new Error(`${model} 이(가) 빈 응답을 반환했습니다.`);
      console.warn(`[QnA] ${model} 빈 응답`);
    } catch (err: any) {
      lastError = err;
      console.warn(`[QnA] ${model} 호출 실패:`, err?.message || err);
    }
  }

  throw new Error(
    `사용 가능한 Gemini 모델을 찾지 못했습니다 (${QNA_MODEL_CHAIN.join(", ")}). 마지막 오류: ${lastError?.message || lastError}`
  );
}

/**
 * 통독 순서에서 그 다음 장을 돌려준다.
 * 책의 마지막 장이면 다음 권 1장으로 넘어가고, 요한계시록 끝은 창세기로 돌아간다.
 */
function getNextChapterInOrder(book: string, chapter: number): { book: string; chapter: number } {
  const idx = BIBLE_BOOKS.findIndex(b => b.name === book);
  if (idx === -1) return { book, chapter: chapter + 1 }; // 목록에 없는 책이면 기존 방식 유지
  if (chapter < BIBLE_BOOKS[idx].totalChapters) return { book, chapter: chapter + 1 };
  const next = BIBLE_BOOKS[(idx + 1) % BIBLE_BOOKS.length];
  return { book: next.name, chapter: 1 };
}

/**
 * 저장된 진도가 그 책에 없는 장(예: 5장까지뿐인 요한1서의 9장)을 가리키면
 * 다음 권 1장으로 바로잡는다. 없는 장을 계속 공지하던 문제를 막는다.
 */
function normalizePlanPosition(book: string, chapter: number): { book: string; chapter: number } {
  const idx = BIBLE_BOOKS.findIndex(b => b.name === book);
  if (idx === -1) return { book, chapter: Math.max(1, chapter) };
  if (chapter < 1) return { book, chapter: 1 };
  if (chapter <= BIBLE_BOOKS[idx].totalChapters) return { book, chapter };
  const next = BIBLE_BOOKS[(idx + 1) % BIBLE_BOOKS.length];
  return { book: next.name, chapter: 1 };
}

/**
 * 여러 장을 묶은 구절명을 장 목록으로 푼다.
 *  "마가복음 11~16장"        → 마가복음 11,12,…,16장
 *  "요엘 1장 ~ 아모스 3장"    → 요엘 1~3장 + 아모스 1~3장
 *  "마가복음 11장"           → null (한 장짜리는 기존 조회기가 그대로 처리한다)
 *
 * 리딩지저스 통독표는 하루에 여러 장을 읽히기 때문에 이것이 필요해졌다.
 */
function parsePassageTitle(title: string): { book: string; chapter: number }[] | null {
  const t = (title || "").trim();
  const chaptersOf = (name: string) => BIBLE_BOOKS.find((b) => b.name === name)?.totalChapters || 0;

  // 한 권 안에서 여러 장 — "마가복음 11~16장"
  const same = t.match(/^(.+?)\s*(\d+)\s*[~-]\s*(\d+)\s*[장편]$/);
  if (same) {
    const book = same[1].trim();
    const from = Number(same[2]);
    const to = Number(same[3]);
    const max = chaptersOf(book);
    if (!max || from < 1 || to > max || to < from) return null;
    const out: { book: string; chapter: number }[] = [];
    for (let c = from; c <= to; c++) out.push({ book, chapter: c });
    return out;
  }

  // 권이 바뀌는 범위 — "요엘 1장 ~ 아모스 3장"
  const cross = t.match(/^(.+?)\s*(\d+)\s*[장편]\s*~\s*(.+?)\s*(\d+)\s*[장편]$/);
  if (cross) {
    const fi = BIBLE_BOOKS.findIndex((b) => b.name === cross[1].trim());
    const li = BIBLE_BOOKS.findIndex((b) => b.name === cross[3].trim());
    if (fi === -1 || li === -1 || li < fi) return null;
    const from = Number(cross[2]);
    const to = Number(cross[4]);
    const out: { book: string; chapter: number }[] = [];
    for (let i2 = fi; i2 <= li; i2++) {
      const b = BIBLE_BOOKS[i2];
      const s0 = i2 === fi ? from : 1;
      const e0 = i2 === li ? to : b.totalChapters;
      if (s0 < 1 || e0 > b.totalChapters || e0 < s0) return null;
      for (let c = s0; c <= e0; c++) out.push({ book: b.name, chapter: c });
    }
    return out;
  }

  return null;
}

/**
 * 여러 장을 한 덩어리 본문으로 잇는다.
 * 장이 바뀌는 자리에는 권·장 이름만 적힌 줄을 넣는다 — 절 번호가 없는 줄이라
 * 화면에서는 절이 아니라 소제목처럼 보인다.
 */
function buildPassageText(list: { book: string; chapter: number }[]): string {
  const blocks: string[] = [];
  for (const { book, chapter } of list) {
    const looked = parseAndGenerateBibleText(book + ' ' + chapter + '장');
    if (!looked?.text || !looked.text.trim()) continue;
    blocks.push(list.length > 1 ? book + ' ' + chapter + '장\n' + looked.text : looked.text);
  }
  return blocks.join("\n\n");
}

/** 한 장이든 여러 장이든 구절명만으로 본문을 되살린다 */
function lookupPassageText(title: string): string {
  const many = parsePassageTitle(title);
  if (many) return buildPassageText(many);
  const looked = parseAndGenerateBibleText(title);
  return looked?.text || "";
}

/**
 * 공지는 구절명(예: "요한2서 1장")만 저장하고 성경 본문은 저장하지 않는다.
 * 본문까지 DB 에 넣으면 공지 한 건마다 3~4KB 씩 쌓여 Firestore 문서(1MiB)가 결국 꽉 찬다.
 * 성경 본문은 서버가 이미 갖고 있으므로, 내보낼 때 그때그때 채워 넣는다.
 * → 클라이언트가 받는 모양은 이전과 완전히 같다.
 */
function withVerseText(n: Notice): Notice {
  if (n.verseText && n.verseText.trim()) return n;
  try {
    const text = lookupPassageText(n.verseTitle);
    if (text && text.trim()) return { ...n, verseText: text };
  } catch (err) {
    console.warn("[공지] 성경 본문 복원 실패:", n.verseTitle, err);
  }
  return n;
}

/** 구절명만으로 본문을 되살릴 수 있으면 저장할 필요가 없다 */
function canRebuildVerseText(verseTitle: string): boolean {
  try {
    return lookupPassageText(verseTitle).trim().length > 20;
  } catch {
    return false;
  }
}

/** 공지 제목("마가복음 3장", "시편 23편")에서 책 이름과 장을 뽑는다 */
function parseChapterTitle(title: string): { book: string; chapter: number } | null {
  // 책 이름 안에도 숫자가 있으므로("요한1서") 끝의 장/편을 기준으로 끊는다
  const m = (title || "").match(/^(.+?)\s*(\d+)\s*[장편]\s*$/);
  if (!m) return null;
  const book = m[1].trim();
  if (!BIBLE_BOOKS.some((b) => b.name === book)) return null;
  return { book, chapter: Number(m[2]) };
}

/** 그날 이전에 자동으로 나간 공지 중 가장 최근의 위치 */
function lastAutoNoticePosition(db: DatabaseSchema, beforeDate: string): { book: string; chapter: number } | null {
  const past = (db.notices || [])
    .filter((n) => n.createdBy === "성경 플래너(자동)" && n.date < beforeDate)
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const n of past) {
    const parsed = parseChapterTitle(n.verseTitle);
    if (parsed) return parsed;
  }
  return null;
}

/**
 * 그날 공지할 위치를 정한다.
 *
 * 원칙은 "저장된 진도를 따른다" 이지만, 진도가 **이미 지나온 자리를 가리키면**
 * 실제로 나간 공지 이력을 기준으로 바로잡는다.
 * (원격 동기화가 진도를 되돌려 같은 장이 3일 연속 나가거나 어제 장으로 돌아간 적이 있다)
 *
 * 관리자가 방금 진도를 지정한 경우에는 `lastUpdatedDate` 가 비어 있으므로 그대로 따른다.
 */
function positionForNotice(db: DatabaseSchema, dateStr: string): { book: string; chapter: number } {
  const plan = db.biblePlan!;
  const planned = normalizePlanPosition(plan.book, plan.currentChapter);

  // 관리자가 직접 지정한 직후 → 손대지 않는다
  if (!plan.lastUpdatedDate) return planned;

  const last = lastAutoNoticePosition(db, dateStr);
  if (!last) return planned;

  // 같은 책에서 뒤로 가거나 제자리인 경우만 바로잡는다.
  // 다른 책으로 옮긴 것은 관리자의 뜻이므로 건드리지 않는다.
  if (planned.book === last.book && planned.chapter <= last.chapter) {
    const next = getNextChapterInOrder(last.book, last.chapter);
    console.log(
      `[성경 플래너] 진도가 되돌아가 있어 이력으로 바로잡습니다: ${planned.book} ${planned.chapter}장 -> ${next.book} ${next.chapter}장`
    );
    return normalizePlanPosition(next.book, next.chapter);
  }

  return planned;
}

/**
 * 오늘 공지가 없으면 만든다. 자정이 지나면 1분 타이머가 이걸 호출해서
 * 아무도 앱을 열지 않아도 다음 장으로 넘어간다.
 * 동시에 두 번 들어와 같은 날 공지가 두 개 생기던 문제를 잠금으로 막는다.
 */
const noticeRollRunning = new Set<string>();
async function ensureTodayNotice(cid: string = DEFAULT_COMMUNITY_ID): Promise<Notice | null> {
  if (noticeRollRunning.has(cid)) return null;
  const db = storeOf(cid);
  if (!db.biblePlan?.active) return null;

  const today = getKSTDateString();

  // 예전에는 내일 공지를 하루 앞서 만들어 뒀는데, 그때 진도가 되돌아가 있으면
  // 어제 장으로 돌아간 앞날 공지가 남았다. 이제 앞날 공지는 만들지 않으므로
  // 그 시절에 잘못 만들어진 것은 여기서 걷어낸다.
  // (관리자가 직접 예약해 둔 공지는 createdBy 가 달라 건드리지 않는다)
  const stale = db.notices.filter((n) => n.date > today && n.createdBy === "성경 플래너(자동)");
  if (stale.length > 0) {
    const ids = new Set(stale.map((n) => n.id));
    db.notices = db.notices.filter((n) => !ids.has(n.id));
    console.log(`[성경 플래너] 앞날로 잘못 만들어진 공지 ${stale.length}건 정리: ` +
      stale.map((n) => `${n.date} ${n.verseTitle}`).join(", "));
    saveDb(db);
  }

  const existing = db.notices.find((n) => n.date === today);
  if (existing) return existing;

  noticeRollRunning.add(cid);
  try {
    const made = await autoPostNextBibleChapter(db, today);
    if (made) console.log(`[성경 플래너] ${today} 공지를 만들었습니다: ${made.verseTitle}`);
    return made;
  } catch (err) {
    console.error("[성경 플래너] 오늘 공지 생성 실패:", err);
    return null;
  } finally {
    noticeRollRunning.delete(cid);
  }
}

/** 공동체가 정한 통독 일정 (시작날·읽는 요일·방학). 시작날이 없으면 null */
function readingJesusSettings(db: DatabaseSchema): RJSettings | null {
  const plan = db.biblePlan;
  return rjNormalizeSettings({
    startDate: plan?.rjStartDate || "",
    readingDays: plan?.rjReadingDays,
    breaks: plan?.rjBreaks
  });
}

/** 공동체가 고른 통독표 (리딩지저스 · 성경이 읽어지네 120/240) */
function planTable(db: DatabaseSchema) {
  const id = tableIdOf(db.biblePlan?.mode);
  return id ? readingTable(id) : null;
}

/**
 * 공동체가 고른 통독표를 따라 그날 분량 전체를 오늘의 말씀으로 올린다.
 *
 * 한 장씩 넘기는 방식과 다른 점:
 *  · 진도를 서버가 세지 않는다 — 통독표가 날짜로 정한다. 하루 쉬어도 밀리지 않는다.
 *  · 하루에 여러 장이 올라간다 ("마가복음 11~16장").
 *  · 강해 영상만 있는 주일과 특별주간처럼 읽을 분량이 없는 날은 공지를 만들지 않는다.
 *    (그런 날은 앞 공지가 그대로 남는다)
 */
async function autoPostReadingJesus(db: DatabaseSchema, todayStr: string): Promise<Notice | null> {
  const plan = db.biblePlan!;
  const table = planTable(db);
  const tag = table ? table.short : "통독표";
  const settings = readingJesusSettings(db);
  if (!table) {
    console.log("[통독표] 어느 표를 따르는지 알 수 없어 공지를 만들지 않습니다.");
    return null;
  }
  if (!settings) {
    console.log(`[${tag}] 통독 시작날이 정해지지 않아 공지를 만들지 않습니다.`);
    return null;
  }

  const day = rjDayOn(buildTableSchedule(table, settings), todayStr);
  if (!day) {
    console.log(`[${tag}] ${todayStr} 은 읽는 날이 아닙니다 (쉬는 요일·방학·통독 기간 밖). 공지를 만들지 않습니다.`);
    return null;
  }

  const chapters = day.chapters;
  const verseTitle = rjRangeLabel(day.entry);
  const verseText = buildPassageText(chapters);
  if (!verseText.trim()) {
    console.warn(`[${tag}] ${verseTitle} 본문을 찾지 못해 공지를 건너뜁니다.`);
    return null;
  }

  console.log(`[${tag}] ${todayStr} 통독표 ${day.index + 1}일차 → ${verseTitle} (${chapters.length}장)`);

  let content = `${table.name}에 따라 오늘 읽을 말씀은 ${verseTitle} 입니다. 한 절씩 천천히 읽으며 주님의 마음을 헤아려 보세요.`;

  if (ai) {
    try {
      const prompt = `성도들에게 오늘의 말씀 "${verseTitle}" 을 공지하려 합니다.

이 범위 전체를 아우르는 목회적 묵상 가이드를 한국어로 작성해 주세요.
역사적 배경, 성도들을 향한 따뜻한 하루 적용 질문, 은혜의 권면을 담아 주세요.
성경 본문 자체는 이미 준비되어 있으니 본문은 옮겨 적지 마세요.

꼭 아래의 JSON 형식으로 답변해주십시오:
{
  \"content\": \"이 범위 전체의 깊이 있는 목회적 가이드와 적용 질문\"
}`;

      const result = await ai.models.generateContent({
        model: "gemini-2.0-flash",
        contents: prompt,
        config: { responseMimeType: "application/json" }
      });

      if (result && result.text) {
        const parsed = JSON.parse(result.text.trim());
        if (parsed.content) content = parsed.content;
      }
    } catch (err) {
      console.error(`[${tag}] 묵상 가이드 생성 실패, 기본 문구를 씁니다:`, err);
    }
  }

  const newNotice: Notice = {
    id: "notice-" + Math.random().toString(36).substring(2, 11),
    date: todayStr,
    verseTitle,
    // 구절명만으로 본문을 되살릴 수 있으면 저장하지 않는다 (DB 가 매일 커지는 것을 막는다)
    verseText: canRebuildVerseText(verseTitle) ? "" : verseText,
    content,
    createdBy: "성경 플래너(자동)",
    readBy: []
  };

  db.notices.unshift(newNotice);
  // 진도는 통독표가 날짜로 정하므로 book/currentChapter 는 건드리지 않는다
  plan.lastUpdatedDate = todayStr;
  plan.updatedAt = new Date().toISOString();
  saveDb(db);
  return newNotice;
}

async function autoPostNextBibleChapter(db: DatabaseSchema, todayStr: string): Promise<Notice | null> {
  if (!db.biblePlan || !db.biblePlan.active) return null;

  // 통독표 방식은 진도를 세지 않고 날짜로 정한다 (리딩지저스 · 성경이 읽어지네)
  if (isTableMode(db.biblePlan.mode)) return autoPostReadingJesus(db, todayStr);

  const position = positionForNotice(db, todayStr);
  if (position.book !== db.biblePlan.book || position.chapter !== db.biblePlan.currentChapter) {
    console.log(
      `[성경 플래너] 위치를 바로잡습니다: ${db.biblePlan.book} ${db.biblePlan.currentChapter}장 -> ${position.book} ${position.chapter}장`
    );
  }
  const book = position.book;
  const currentChapter = position.chapter;
  console.log(`Auto-posting next Bible chapter: ${book} ${currentChapter}장 on ${todayStr}`);

  let verseTitle = `${book} ${currentChapter}장`;
  
  // Default to offline complete chapter lookup
  const offlineLookup = parseAndGenerateBibleText(`${book} ${currentChapter}장`);
  let verseText = offlineLookup.text;
  let content = `${book} ${currentChapter}장 전체 말씀입니다. ${offlineLookup.explanation}\n\n💡 오늘의 묵상 가이드:\n${offlineLookup.meditationGuide}`;

  if (ai) {
    try {
      // 성경 본문은 이미 갖고 있는 개역개정 원문을 쓴다.
      // AI 에게 본문을 받으면 틀린 구절이 섞일 수 있으므로 묵상 가이드만 맡긴다.
      const prompt = `성도들에게 오늘의 말씀 "${book} ${currentChapter}장"을 공지하려 합니다.

이 장 전체에 대한 목회적 묵상 가이드를 한국어로 작성해 주세요.
역사적 배경, 성도들을 향한 따뜻한 하루 적용 질문, 은혜의 권면을 담아 주세요.
성경 본문 자체는 이미 준비되어 있으니 본문은 옮겨 적지 마세요.

꼭 아래의 JSON 형식으로 답변해주십시오:
{
  "content": "이 장 전체의 깊이 있는 목회적 가이드와 적용 질문"
}`;

      const result = await ai.models.generateContent({
        model: "gemini-2.0-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json"
        }
      });

      if (result && result.text) {
        const parsed = JSON.parse(result.text.trim());
        if (parsed.content) content = parsed.content;
      }
    } catch (err) {
      console.error("Gemini automatic chapter post failure, using offline generator:", err);
    }
  }

  const newNotice: Notice = {
    id: "notice-" + Math.random().toString(36).substring(2, 11),
    date: todayStr,
    verseTitle,
    // 구절명만으로 본문을 되살릴 수 있으면 저장하지 않는다 (DB 가 매일 커지는 것을 막는다)
    verseText: canRebuildVerseText(verseTitle) ? "" : verseText,
    content,
    createdBy: "성경 플래너(자동)",
    readBy: []
  };

  // Prepend to notices
  db.notices.unshift(newNotice);
  
  // Update Bible plan — 마지막 장이면 다음 권 1장으로 이어진다
  const next = getNextChapterInOrder(book, currentChapter);
  db.biblePlan.book = next.book;
  db.biblePlan.currentChapter = next.chapter;
  db.biblePlan.lastUpdatedDate = todayStr;
  // 원격과 합칠 때 이쪽이 최신임을 알리는 도장 (없으면 옛 진도가 덮어쓴다)
  db.biblePlan.updatedAt = new Date().toISOString();
  if (next.book !== book) {
    console.log(`[성경 플래너] ${book} 통독을 마치고 ${next.book} 로 넘어갑니다.`);
  }
  
  saveDb(db);
  return newNotice;
}

async function startServer() {
  const app = express();

  // 응답을 압축해서 보낸다. 한글 본문과 자바스크립트는 70~80% 가 줄어든다.
  // (Cloud Run 은 자동으로 압축해주지 않아서 그동안 원본 크기 그대로 나가고 있었다)
  app.use(compression());

  app.use(express.json());

  // 개역개정 66권 전권을 메모리에 프리로드 (성경 검색 즉시 응답 + 키워드 검색 지원)
  try {
    const loaded = preloadAllBooks();
    const nivLoaded = preloadAllNivBooks();
    const wmLoaded = preloadAllWmBooks();
    console.log(`[Bible Engine] 개역개정 ${loaded}권 + 우리말성경 ${wmLoaded}권 + NIV ${nivLoaded}권 프리로드 완료.`);
  } catch (e) {
    console.error("[Bible Engine] 프리로드 실패:", e);
  }

  // Synchronize with persistent Firebase Firestore on server startup
  await syncFirestoreOnStartup();

  applyPinResetFromEnv();

  // 아직 평문으로 남아 있는 비밀번호를 되돌릴 수 없는 형태로 바꿔 둔다.
  // 교인들은 쓰던 4자리를 그대로 쓰면 된다 — 바뀌는 건 저장 방식뿐이다.
  for (const c of communities) {
    const db = storeOf(c.id);
    const plain = (db.users || []).filter((u) => u.pin && !isHashed(u.pin));
    if (plain.length > 0) {
      for (const u of plain) u.pin = hashPin(String(u.pin).trim());
      saveDb(db);
      console.log(`[인증] ${c.name}: 평문으로 남아 있던 비밀번호 ${plain.length}건을 암호화했습니다.`);
    }
  }

  // 원격 DB 를 읽은 뒤에 초기화해야 기존 VAPID 키를 그대로 이어받는다.
  initWebPush();

  // 1분마다 두 가지를 확인한다.
  //  ① 오늘 말씀 공지 — 자정이 지났으면 다음 장으로 넘겨 새로 만든다
  //  ② 아침 묵상 시간 알림 — 울릴 차례인 사람에게 보낸다
  // 깨어난 직후에도 한 번 돌려서, 자고 있던 사이에 지난 것을 놓치지 않는다.
  // 공동체마다 진도도 알림 시간도 다르므로 각각 돌려야 한다.
  let minuteTicks = 0;
  const runMinuteJobs = async () => {
    // 5분에 한 번 공동체 명단을 맞춘다
    if (minuteTicks++ % 5 === 0) await refreshCommunityRegistry();
    for (const c of communities) {
      if (!c.active) continue;
      await ensureTodayNotice(c.id).catch(() => {});
      await runAlarmSweep(c.id).catch(() => {});
    }
  };
  runMinuteJobs();
  setInterval(runMinuteJobs, 60 * 1000);

  // 본문이 비어 있는 것은 이제 정상이다 (읽을 때 withVerseText 가 채운다).
  // 옛 버전이 남긴 "불러오는 중" 같은 껍데기 본문만 비워서 정상 경로를 타게 한다.
  for (const c of communities) {
    const db = storeOf(c.id);
    if (!db.notices || db.notices.length === 0) continue;
    let sanitized = false;
    db.notices.forEach((n) => {
      if (n.verseText && n.verseText.includes("불러오는 중")) {
        n.verseText = "";
        sanitized = true;
      }
    });
    if (sanitized) saveDb(db);
  }

  let lastSyncTime = 0;
  // 원격 상태를 다시 읽어오는 주기.
  // 인스턴스를 1개로 고정해 운영하므로 이 컨테이너의 메모리가 사실상 최신이다.
  // 자주 읽을 이유가 없고, 읽기도 무료 한도를 소모하므로 넉넉히 잡는다.
  const REMOTE_REFRESH_MS = 60000;

  app.use("/api", async (req: Request, res: Response, next: express.NextFunction) => {
    const now = Date.now();
    if (now - lastSyncTime > REMOTE_REFRESH_MS) {
      lastSyncTime = now;
      // 아직 원격에 못 넘긴 로컬 변경이 있으면 병합하지 않는다.
      // (병합은 합집합이라, 방금 지운 항목이 원격 사본에서 되살아난다)
      if (!hasPendingWrites()) {
        try {
          // 지금 요청이 향한 공동체만 새로 읽는다 (전부 읽으면 읽기 한도가 아깝다)
          await syncAndRefreshWithFirestore(cidOf(req), false); // 읽기 전용 — 되쓰지 않는다
        } catch (err) {
          console.error("Auto sync in API middleware error:", err);
        }
      }
    }
    next();
  });

  // --- 개인 영성일기 APIs ---
  //
  // ⚠️ 이 글들은 **오직 쓴 사람만** 봅니다.
  //    모든 라우트가 요청 몸통의 userId 를 무시하고 **로그인 증표의 uid** 만 씁니다.
  //    그러지 않으면 남의 id 를 적어 보내 남의 일기를 읽을 수 있습니다.

  /** 내 일기 목록 (최근 순). 남의 것은 절대 섞이지 않는다 */
  app.get("/api/journals", (req: Request, res: Response) => {
    const me = requireLogin(req, res);
    if (!me) return;
    const db = dbOf(req);
    const mine = (db.journals || [])
      .filter((j) => j.userId === me.uid)
      .sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.createdAt.localeCompare(a.createdAt));
    res.json(mine);
  });

  /** 일기 쓰기 */
  app.post("/api/journals", (req: Request, res: Response) => {
    const me = requireLogin(req, res);
    if (!me) return;
    const db = dbOf(req);

    const content = String(req.body?.content ?? "").trim();
    if (!content) {
      return res.status(400).json({ error: "내용을 적어주세요." });
    }

    const entry: JournalEntry = {
      id: "jr-" + Math.random().toString(36).substring(2, 11),
      userId: me.uid, // 몸통의 값을 쓰지 않는다
      date: String(req.body?.date ?? "").trim() || getKSTDateString(),
      verseTitle: String(req.body?.verseTitle ?? "").trim(),
      // 제목·붙잡은 말씀·기도제목 칸은 화면에서 뺐다.
      // 옛 글에는 남아 있을 수 있어 자리는 그대로 둔다.
      title: String(req.body?.title ?? "").trim(),
      content,
      prayer: String(req.body?.prayer ?? "").trim(),
      createdAt: new Date().toISOString()
    };

    if (!db.journals) db.journals = [];
    db.journals.unshift(entry);
    saveDb(db);
    res.json(entry);
  });

  /** 일기 고치기 (본인 것만) */
  app.put("/api/journals/:id", (req: Request, res: Response) => {
    const me = requireLogin(req, res);
    if (!me) return;
    const db = dbOf(req);
    const entry = (db.journals || []).find((j) => j.id === req.params.id);
    // 남의 일기는 '없는 것'으로 답한다 — 있는지 없는지도 알려주지 않는다
    if (!entry || entry.userId !== me.uid) {
      return res.status(404).json({ error: "일기를 찾을 수 없습니다." });
    }

    if (req.body?.title !== undefined) entry.title = String(req.body.title).trim();
    if (req.body?.content !== undefined) entry.content = String(req.body.content).trim();
    if (req.body?.prayer !== undefined) entry.prayer = String(req.body.prayer).trim();
    if (req.body?.verseTitle !== undefined) entry.verseTitle = String(req.body.verseTitle).trim();
    if (req.body?.date !== undefined && String(req.body.date).trim()) entry.date = String(req.body.date).trim();
    entry.updatedAt = new Date().toISOString();

    saveDb(db);
    res.json(entry);
  });

  /** 일기 지우기 (본인 것만) */
  app.delete("/api/journals/:id", (req: Request, res: Response) => {
    const me = requireLogin(req, res);
    if (!me) return;
    const db = dbOf(req);
    const entry = (db.journals || []).find((j) => j.id === req.params.id);
    if (!entry || entry.userId !== me.uid) {
      return res.status(404).json({ error: "일기를 찾을 수 없습니다." });
    }
    db.journals = (db.journals || []).filter((j) => j.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  // --- 성경읽기 챌린지 APIs ---
  //
  // 진행률은 따로 세지 않고 성경통독의 '읽음' 표시를 그대로 읽는다.
  // 통독에서 완료를 누르면 여기 진행률에 바로 반영되고, 두 숫자가 어긋날 일이 없다.

  /**
   * 성경퀴즈대회 탭을 열어 둘지.
   * 문제는 앱 안에 들어 있으므로 서버는 **열렸는지 여부 하나만** 들고 있으면 된다.
   */
  app.get("/api/quiz", (req: Request, res: Response) => {
    const db = dbOf(req);
    res.json({ active: !!db.quiz?.active });
  });

  app.post("/api/quiz", (req: Request, res: Response) => {
    const db = dbOf(req);
    const me = whoIs(req);
    if (!me || me.role !== "admin") {
      return res.status(403).json({ error: "관리자만 바꿀 수 있습니다." });
    }
    db.quiz = { active: !!req.body?.active };
    saveDb(db);
    res.json({ active: db.quiz.active });
  });

  /** 지금 도는 챌린지와 참가자별 진행률. 탭을 그릴지 말지도 여기서 정해진다. */
  app.get("/api/challenges/current", (req: Request, res: Response) => {
    const db = dbOf(req);
    const today = getKSTDateString();

    // 목표일이 지났거나 모두 다 읽었으면 여기서 끝내 준다
    const active = (db.challenges || []).find((c) => c.status === "active");
    if (active && shouldFinish(db, active, today)) {
      active.status = "done";
      active.completedDate = today;
      saveDb(db);
      console.log(`[챌린지] '${active.title}' 을(를) 마쳤습니다.`);
    }

    const challenge = visibleChallenge(db, today);
    if (!challenge) return res.json({ challenge: null });

    res.json({
      challenge,
      progress: allProgress(db, challenge),
      daysLeft: Math.max(
        0,
        Math.round(
          (new Date(challenge.endDate + "T00:00:00+09:00").getTime() -
            new Date(today + "T00:00:00+09:00").getTime()) /
            86400000
        )
      )
    });
  });

  /** 챌린지 시작 (관리자) */
  app.post("/api/challenges", (req: Request, res: Response) => {
    const me = requireAdmin(req, res);
    if (!me) return;
    const db = dbOf(req);

    const { book, endDate, participantIds, title, resetProgress } = req.body || {};
    const info = BIBLE_BOOKS.find((b) => b.name === book);
    if (!info) return res.status(400).json({ error: "성경 권을 골라주세요." });
    // 날짜 모양 확인 (YYYY-MM-DD).
    // ⚠️ 정규식에 백슬래시를 쓰지 않는다 — 스크립트로 코드를 넣을 때 삼켜져
    //    /^d{4}-d{2}-d{2}$/ 가 되어 아무 날짜도 통과하지 못한 적이 있다.
    const dateText = String(endDate || "");
    const dateOk =
      dateText.length === 10 &&
      dateText[4] === "-" &&
      dateText[7] === "-" &&
      /^[0-9]+$/.test(dateText.replace(/-/g, "")) &&
      !Number.isNaN(Date.parse(dateText + "T00:00:00+09:00"));
    if (!dateOk) {
      return res.status(400).json({ error: "목표일을 정해주세요." });
    }

    const today = getKSTDateString();
    if (endDate < today) return res.status(400).json({ error: "목표일이 오늘보다 앞설 수 없습니다." });

    if (!db.challenges) db.challenges = [];
    if (db.challenges.some((c) => c.status === "active")) {
      return res.status(400).json({ error: "이미 진행 중인 챌린지가 있습니다. 먼저 마쳐주세요." });
    }

    const memberIds = new Set((db.users || []).map((u) => u.id));
    const picked = Array.isArray(participantIds)
      ? [...new Set(participantIds.filter((id: string) => memberIds.has(id)))]
      : [];

    // 다 함께 0장부터 출발하도록, 이 권의 기존 읽음 표시를 지울 수 있다.
    // ⚠️ 다른 권의 통독 기록은 건드리지 않는다.
    if (resetProgress) {
      for (const uid of picked) {
        const prog = db.userBibleProgress?.[uid];
        if (!prog) continue;
        prog.completedChapters = prog.completedChapters.filter(
          (key) => !key.startsWith(info.name + " ")
        );
        prog.updatedAt = new Date().toISOString();
      }
    }

    const challenge: ReadingChallenge = {
      id: "ch-" + Math.random().toString(36).substring(2, 11),
      title: String(title || "").trim() || `${info.name} 함께 읽기`,
      book: info.name,
      totalChapters: info.totalChapters,
      startDate: today,
      endDate,
      participantIds: picked,
      createdBy: me.uid,
      createdAt: new Date().toISOString(),
      status: "active"
    };
    db.challenges.push(challenge);
    saveDb(db);

    console.log(`[챌린지] '${challenge.title}' 시작 — ${picked.length}명, ${endDate} 까지`);
    res.json({ challenge, progress: allProgress(db, challenge) });
  });

  /** 참가자 바꾸기 (관리자). 중간에 더 넣을 수 있다 */
  app.post("/api/challenges/:id/participants", (req: Request, res: Response) => {
    const me = requireAdmin(req, res);
    if (!me) return;
    const db = dbOf(req);
    const challenge = (db.challenges || []).find((c) => c.id === req.params.id);
    if (!challenge) return res.status(404).json({ error: "챌린지를 찾을 수 없습니다." });

    const memberIds = new Set((db.users || []).map((u) => u.id));
    const picked = Array.isArray(req.body?.participantIds)
      ? [...new Set(req.body.participantIds.filter((id: string) => memberIds.has(id)))]
      : [];
    challenge.participantIds = picked as string[];
    saveDb(db);
    res.json({ challenge, progress: allProgress(db, challenge) });
  });

  /** 나도 참가 / 그만두기 */
  app.post("/api/challenges/:id/join", (req: Request, res: Response) => {
    const me = requireLogin(req, res);
    if (!me) return;
    const db = dbOf(req);
    const challenge = (db.challenges || []).find((c) => c.id === req.params.id);
    if (!challenge) return res.status(404).json({ error: "챌린지를 찾을 수 없습니다." });
    if (challenge.status !== "active") return res.status(400).json({ error: "이미 끝난 챌린지입니다." });

    const leaving = req.body?.leave === true;
    if (leaving) {
      challenge.participantIds = challenge.participantIds.filter((id) => id !== me.uid);
    } else if (!challenge.participantIds.includes(me.uid)) {
      challenge.participantIds.push(me.uid);
    }
    saveDb(db);
    res.json({ challenge, progress: allProgress(db, challenge) });
  });

  /** 챌린지 마치기 (관리자). 다음 날부터 감사 탭이 돌아온다 */
  app.post("/api/challenges/:id/finish", (req: Request, res: Response) => {
    const me = requireAdmin(req, res);
    if (!me) return;
    const db = dbOf(req);
    const challenge = (db.challenges || []).find((c) => c.id === req.params.id);
    if (!challenge) return res.status(404).json({ error: "챌린지를 찾을 수 없습니다." });

    challenge.status = "done";
    challenge.completedDate = getKSTDateString();
    saveDb(db);
    res.json({ challenge });
  });

  /** 챌린지 지우기 (관리자). 잘못 만들었을 때 */
  app.delete("/api/challenges/:id", (req: Request, res: Response) => {
    const me = requireAdmin(req, res);
    if (!me) return;
    const db = dbOf(req);
    const before = (db.challenges || []).length;
    db.challenges = (db.challenges || []).filter((c) => c.id !== req.params.id);
    if (db.challenges.length === before) {
      return res.status(404).json({ error: "챌린지를 찾을 수 없습니다." });
    }
    saveDb(db);
    res.json({ ok: true });
  });

  /** 고를 수 있는 성경 권 목록 (챌린지 만들 때) */
  app.get("/api/challenges/books", (req: Request, res: Response) => {
    res.json(
      BIBLE_BOOKS.map((b) => ({ name: b.name, testament: b.testament, totalChapters: b.totalChapters }))
    );
  });

  // --- 공동체 APIs ---
  //
  // 앱 하나를 여러 교회가 나눠 쓴다. 주소는 같아도 서로의 글은 보이지 않는다.
  // 격리의 핵심은 딱 하나 — **어느 공동체인지를 앱이 보낸 값으로 정하지 않고,
  // 로그인 증표 안에 서명해 넣은 값으로만 정한다** (cidOf 주석 참고).

  /**
   * 지금 들어온 사람이 보게 될 공동체의 이름.
   * 로그인 화면 맨 위에 "○○교회" 를 띄우기 위한 것이라 로그인 없이도 답한다.
   * 이름 말고는 아무것도 알려주지 않는다.
   */
  app.get("/api/communities/current", (req: Request, res: Response) => {
    const community = findCommunity(cidOf(req));
    if (!community || !community.active) {
      return res.status(404).json({ error: "공동체를 찾을 수 없습니다." });
    }
    res.json({
      id: community.id,
      name: community.name,
      // 우리 교회는 지금까지 코드 없이 등록해 왔다. 그대로 둔다 (register 라우트와 짝을 맞춘다)
      requiresJoinCode: community.id !== DEFAULT_COMMUNITY_ID
    });
  });

  /** 가입코드로 공동체를 찾는다. 코드가 맞아야 그 공동체의 로그인 화면으로 갈 수 있다. */
  app.post("/api/communities/resolve", (req: Request, res: Response) => {
    // 6자리는 기계로 두드리면 뚫린다. 로그인과 같은 방식으로 횟수를 제한한다.
    const who = "joincode:" + (req.ip || req.socket.remoteAddress || "unknown");
    const gate = checkLoginAllowed(who);
    if (!gate.allowed) {
      return res.status(429).json({
        error: `가입코드를 여러 번 잘못 입력했습니다. ${gate.retryAfterMin}분 뒤에 다시 시도해주세요.`
      });
    }

    const code = normalizeJoinCode(req.body?.joinCode);
    const found = communities.find((c) => c.joinCode === code && c.active);
    if (!code || !found) {
      recordLoginFailure(who);
      return res.status(404).json({ error: "그런 가입코드가 없습니다. 다시 확인해주세요." });
    }
    clearLoginFailures(who);
    // 이름표와 이름만 알려준다. 명단·글은 로그인해야 보인다.
    res.json({ id: found.id, name: found.name });
  });

  /**
   * 새 공동체를 만든다. 만든 사람이 그 공동체의 첫 관리자가 된다.
   * 여기서만 관리자가 '자동으로' 생긴다 — 그 밖의 가입은 전부 일반 지체다.
   */
  app.post("/api/communities/create", async (req: Request, res: Response) => {
    const name = normalizeCommunityName(req.body?.name);
    const adminName = String(req.body?.adminName ?? "").trim();
    const pin = String(req.body?.pin ?? "").trim();

    if (!name) return res.status(400).json({ error: "공동체 이름을 2~40자로 입력해주세요." });
    if (!adminName) return res.status(400).json({ error: "관리자로 등록할 성함을 입력해주세요." });
    if (pin.length !== 4 || !/^[0-9]+$/.test(pin)) {
      return res.status(400).json({ error: "비밀번호는 숫자 4자리로 정해주세요." });
    }

    // 이름표와 가입코드는 겹치면 안 된다 (겹칠 확률은 낮지만 확인은 공짜다)
    let id = newCommunityId();
    while (communities.some((c) => c.id === id)) id = newCommunityId();
    let joinCode = newJoinCode();
    while (communities.some((c) => c.joinCode === joinCode)) joinCode = newJoinCode();

    const admin: User = {
      id: "u-" + Math.random().toString(36).substring(2, 11),
      name: adminName,
      role: "admin",
      pin: hashPin(pin),
      createdAt: new Date().toISOString(),
      communityId: id
    };

    const fresh = getEmptyDb();
    fresh.users.push(admin);
    stores.set(id, fresh);
    ownerOf.set(fresh, id);

    const community: Community = {
      id,
      name,
      joinCode,
      createdBy: admin.id,
      createdAt: new Date().toISOString(),
      active: true
    };
    communities = [...communities, community];

    try {
      await saveCommunities(communities);
    } catch (err) {
      // 명단에 못 올리면 아무도 이 공동체를 찾을 수 없다. 만들다 만 상태로 두지 않는다.
      communities = communities.filter((c) => c.id !== id);
      stores.delete(id);
      console.error("[공동체] 만들기 실패:", err);
      return res.status(500).json({ error: "공동체를 만들지 못했습니다. 잠시 뒤 다시 시도해주세요." });
    }
    saveDb(fresh);

    console.log(`[공동체] '${name}' 을(를) 만들었습니다 (${id}, 첫 관리자 ${adminName}).`);
    res.json({
      community: { id, name, joinCode },
      user: { id: admin.id, name: admin.name, role: admin.role },
      token: issueToken(getSessionSecret(), admin.id, admin.role, id)
    });
  });

  /** 내가 속한 공동체 정보. 가입코드는 관리자에게만 보여준다. */
  app.get("/api/communities/mine", (req: Request, res: Response) => {
    const me = requireLogin(req, res);
    if (!me) return;
    const community = findCommunity(me.cid || DEFAULT_COMMUNITY_ID);
    if (!community) return res.status(404).json({ error: "공동체를 찾을 수 없습니다." });

    const db = loadStore(community.id);
    res.json({
      id: community.id,
      name: community.name,
      memberCount: (db.users || []).length,
      createdAt: community.createdAt,
      /*
        초대는 **우리 공동체 지체 누구나** 할 수 있다 (2026-09-10).
        이 코드는 초대 링크에 실려 나가는 열쇠라, 이미 우리 안에 계신 분께는
        숨길 이유가 없다. 링크를 새로 만들어 옛 링크를 막는 일만 관리자 몫으로 남긴다.
      */
      joinCode: community.joinCode
    });
  });

  /**
   * 공동체 이름 바꾸기 (관리자).
   * 이 이름이 로그인 화면과 앱 머리에 그대로 나온다.
   */
  app.post("/api/communities/rename", async (req: Request, res: Response) => {
    const me = requireAdmin(req, res);
    if (!me) return;
    const community = findCommunity(me.cid || DEFAULT_COMMUNITY_ID);
    if (!community) return res.status(404).json({ error: "공동체를 찾을 수 없습니다." });

    const name = normalizeCommunityName(req.body?.name);
    if (!name) return res.status(400).json({ error: "공동체 이름을 2~40자로 입력해주세요." });

    const before = community.name;
    community.name = name;
    try {
      await saveCommunities(communities);
    } catch {
      community.name = before; // 저장 실패 시 되돌린다
      return res.status(500).json({ error: "이름을 바꾸지 못했습니다." });
    }
    console.log(`[공동체] 이름 변경: '${before}' -> '${name}'`);
    res.json({ id: community.id, name: community.name });
  });

  /** 가입코드 새로 발급 (관리자). 코드가 새어나갔을 때 쓴다. */
  app.post("/api/communities/regenerate-code", async (req: Request, res: Response) => {
    const me = requireAdmin(req, res);
    if (!me) return;
    const cid = me.cid || DEFAULT_COMMUNITY_ID;
    const community = findCommunity(cid);
    if (!community) return res.status(404).json({ error: "공동체를 찾을 수 없습니다." });

    let code = newJoinCode();
    while (communities.some((c) => c.joinCode === code)) code = newJoinCode();
    const before = community.joinCode;
    community.joinCode = code;

    try {
      await saveCommunities(communities);
    } catch {
      community.joinCode = before; // 저장 실패 시 되돌린다
      return res.status(500).json({ error: "가입코드를 바꾸지 못했습니다." });
    }
    res.json({ joinCode: code });
  });

  /**
   * 지체를 관리자로 세우거나 내린다 (관리자만).
   * 가입할 때 스스로 관리자가 될 수 없게 막았으므로, 권한은 여기로만 올라간다.
   */
  app.post("/api/auth/users/role", (req: Request, res: Response) => {
    const me = requireAdmin(req, res);
    if (!me) return;
    const db = loadStore(me.cid || DEFAULT_COMMUNITY_ID);
    const { userId, role } = req.body || {};
    if (role !== "admin" && role !== "member") {
      return res.status(400).json({ error: "역할이 올바르지 않습니다." });
    }
    const target = (db.users || []).find((u) => u.id === userId);
    if (!target) return res.status(404).json({ error: "그런 지체가 없습니다." });

    // 관리자가 한 명도 없는 상태가 되면 아무도 공동체를 돌볼 수 없다.
    if (role === "member") {
      const admins = db.users.filter((u) => u.role === "admin");
      if (admins.length <= 1 && target.role === "admin") {
        return res.status(400).json({ error: "관리자가 한 분뿐이라 내릴 수 없습니다. 먼저 다른 분을 관리자로 세워주세요." });
      }
    }

    target.role = role;
    saveDb(db);
    res.json({ id: target.id, name: target.name, role: target.role });
  });

  // --- Auth APIs ---
  app.get("/api/auth/users", (req: Request, res: Response) => {
    const db = dbOf(req);
    // Only return id, name, role for selection screen to keep PIN private
    const publicUsers = db.users.map(({ id, name, role }) => ({ id, name, role }));
    res.json(publicUsers);
  });

  /**
   * 새 지체 등록.
   *
   * ⚠️ 예전에는 요청에 `role: "admin"` 을 적어 보내면 그대로 관리자가 됐다.
   *    가입 화면에도 '관리자' 선택지가 그대로 노출돼 있어서, 주소를 아는 누구나
   *    관리자가 되어 공지를 올리고 남의 계정을 지울 수 있었다.
   *    이제 가입은 **언제나 일반 지체**로만 되고, 관리자 권한은 기존 관리자가 준다.
   *    (공동체를 처음 만든 사람만 예외 — 그 사람이 첫 관리자다)
   */
  app.post("/api/auth/register", (req: Request, res: Response) => {
    const cid = cidOf(req);
    const community = findCommunity(cid);
    const db = loadStore(cid);
    const { name, pin, joinCode } = req.body;
    if (!name || !pin) {
      return res.status(400).json({ error: "이름과 4자리 비밀번호(PIN)를 입력해주세요." });
    }
    if (!community || !community.active) {
      return res.status(404).json({ error: "공동체를 찾을 수 없습니다. 가입코드를 다시 확인해주세요." });
    }

    // 우리 교회(기본 공동체)는 지금까지 코드 없이 등록해 왔다. 그대로 둔다.
    // 새로 생긴 공동체는 반드시 가입코드가 맞아야 들어올 수 있다.
    if (cid !== DEFAULT_COMMUNITY_ID) {
      if (normalizeJoinCode(joinCode) !== community.joinCode) {
        return res.status(403).json({ error: "가입코드가 맞지 않습니다." });
      }
    }

    const existing = db.users.find(u => u.name === name);
    if (existing) {
      return res.status(400).json({ error: "이미 존재하는 이름입니다. 다른 이름 또는 구분을 지어 등록해주세요." });
    }

    const newUser: User = {
      id: "u-" + Math.random().toString(36).substring(2, 11),
      name,
      role: "member",
      pin: hashPin(String(pin).trim()),
      createdAt: new Date().toISOString(),
      communityId: cid
    };

    db.users.push(newUser);
    saveDb(db);

    // Return user info (excluding pin for security)
    res.json({ id: newUser.id, name: newUser.name, role: newUser.role });
  });

  app.post("/api/auth/login", (req: Request, res: Response) => {
    // 로그인 전이라 증표가 없다. 앱이 알려준 공동체를 쓰되,
    // **여기서 정해진 공동체가 증표에 새겨져** 이후로는 바꿀 수 없게 된다.
    const cid = cidOf(req);
    const db = loadStore(cid);
    const { userId, name, userName, pin } = req.body;
    const searchIdentifier = (userId || name || userName || "").toString().trim();
    if (!searchIdentifier || !pin) {
      return res.status(400).json({ error: "성함(또는 계정)과 비밀번호(PIN)를 입력해주세요." });
    }

    // 만 번을 기계로 두드리면 네 자리는 다 열린다. 사람 손 속도는 넉넉히 허용하되 기계는 막는다.
    const gate = checkLoginAllowed(searchIdentifier);
    if (!gate.allowed) {
      return res.status(429).json({
        error: `비밀번호를 여러 번 잘못 입력했습니다. ${gate.retryAfterMin}분 뒤에 다시 시도해주세요.`
      });
    }

    const user = db.users.find(u => u.id === searchIdentifier || u.name.trim() === searchIdentifier);
    if (!user) {
      recordLoginFailure(searchIdentifier);
      return res.status(404).json({ error: `'${searchIdentifier}' 성함의 사용자를 찾을 수 없습니다. 이름을 정확히 입력하셨는지 확인하시거나 '새 식구 등록'을 해주세요.` });
    }

    if (!verifyPin(pin, user.pin)) {
      recordLoginFailure(searchIdentifier);
      return res.status(401).json({ error: "비밀번호(PIN)가 일치하지 않습니다. 4자리 비밀번호를 다시 확인해주세요." });
    }

    clearLoginFailures(searchIdentifier);

    // 아직 평문으로 남아 있던 비밀번호는 이 기회에 해시로 바꿔 둔다
    if (!isHashed(user.pin)) {
      user.pin = hashPin(String(pin).trim());
      saveDb(db);
    }

    res.json({
      id: user.id,
      name: user.name,
      role: user.role,
      // 이 증표가 있어야 계정 삭제·비밀번호 변경 같은 일을 할 수 있다
      token: issueToken(getSessionSecret(), user.id, user.role, cid)
    });
  });

  app.post("/api/auth/users/update", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId, name, pin } = req.body;
    const actor = requireLogin(req, res);
    if (!actor) return;
    if (actor.uid !== userId) {
      return res.status(403).json({ error: "본인 정보만 수정할 수 있습니다." });
    }
    if (!userId || !name || !pin) {
      return res.status(400).json({ error: "사용자 ID, 이름, 비밀번호(PIN)가 모두 필요합니다." });
    }
    
    if (String(pin).length !== 4) {
      return res.status(400).json({ error: "비밀번호는 반드시 4자리 숫자여야 합니다." });
    }
    
    const userIndex = db.users.findIndex(u => u.id === userId);
    if (userIndex === -1) {
      return res.status(404).json({ error: "사용자를 찾을 수 없습니다." });
    }
    
    // Check name duplication (excluding themselves)
    const existing = db.users.find(u => u.name === name.trim() && u.id !== userId);
    if (existing) {
      return res.status(400).json({ error: "이미 존재하는 다른 이름입니다. 다른 이름을 사용해주세요." });
    }
    
    db.users[userIndex].name = name.trim();
    db.users[userIndex].pin = hashPin(String(pin).trim());
    
    // Update userName in meditations & comments to match the new name
    db.meditations.forEach(m => {
      if (m.userId === userId) {
        m.userName = name.trim();
      }
      m.comments.forEach(c => {
        if (c.userId === userId) {
          c.userName = name.trim();
        }
      });
    });
    
    saveDb(db);
    res.json({ id: userId, name: name.trim(), role: db.users[userIndex].role });
  });

  app.post("/api/auth/users/admin-update-pin", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { adminId, targetUserId, newPin } = req.body;
    // 몸통에 적힌 adminId 가 아니라 로그인 증표로 확인한다
    const actor = requireAdmin(req, res);
    if (!actor) return;
    if (!adminId || !targetUserId || !newPin) {
      return res.status(400).json({ error: "필수 정보(관리자 ID, 대상자 ID, 새 PIN)가 누락되었습니다." });
    }

    if (String(newPin).length !== 4) {
      return res.status(400).json({ error: "비밀번호는 반드시 4자리 숫자여야 합니다." });
    }

    const admin = db.users.find(u => u.id === adminId);
    if (!admin || admin.role !== "admin") {
      return res.status(403).json({ error: "관리자 권한이 없습니다." });
    }

    const targetUserIndex = db.users.findIndex(u => u.id === targetUserId);
    if (targetUserIndex === -1) {
      return res.status(404).json({ error: "대상 사용자를 찾을 수 없습니다." });
    }

    db.users[targetUserIndex].pin = hashPin(String(newPin).trim());
    saveDb(db);

    res.json({ success: true, message: `'${db.users[targetUserIndex].name}' 지체의 비밀번호(PIN)가 성공적으로 변경되었습니다.` });
  });

  app.delete("/api/auth/users/:id", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    const { requestorId } = req.body;
    const actor = requireLogin(req, res);
    if (!actor) return;
    // 본인이거나 관리자여야 한다. 몸통에 적힌 값은 믿지 않는다.
    const actorUser = (db.users || []).find((u) => u.id === actor.uid);
    if (actor.uid !== id && actorUser?.role !== "admin") {
      return res.status(403).json({ error: "본인 또는 관리자만 삭제할 수 있습니다." });
    }
    
    if (!requestorId) {
      return res.status(400).json({ error: "요청자 ID가 필요합니다." });
    }
    
    const requestor = db.users.find(u => u.id === requestorId);
    if (!requestor) {
      return res.status(403).json({ error: "권한이 없습니다." });
    }
    
    // Only allow if deleting oneself OR if requestor is an admin
    if (requestorId !== id && requestor.role !== "admin") {
      return res.status(403).json({ error: "다른 사용자의 계정을 삭제할 권한이 없습니다." });
    }
    
    const initialLength = db.users.length;
    db.users = db.users.filter(u => u.id !== id);
    
    if (db.users.length === initialLength) {
      return res.status(404).json({ error: "사용자를 찾을 수 없습니다." });
    }
    
    saveDb(db);
    res.json({ success: true, message: "계정이 성공적으로 삭제되었습니다." });
  });

  // 실시간 갱신용 초경량 확인 엔드포인트 (응답 수십 바이트).
  // 목록 전체를 4초마다 받는 대신, 이 번호가 바뀌었을 때만 받아 가면 된다.
  app.get("/api/revision", (req: Request, res: Response) => {
    res.json({ revision: dataRevision });
  });

  // --- Daily Notices / Verses APIs ---
  app.get("/api/notices", (req: Request, res: Response) => {
    const db = dbOf(req);
    res.json(db.notices.map(withVerseText));
  });

  app.get("/api/notices/today", async (req: Request, res: Response) => {
    const db = dbOf(req);
    // Find notice for today, or get the latest notice in KST (Korea Standard Time)
    const todayStr = getKSTDateString();

    // 보통은 자정에 1분 타이머가 이미 만들어 둔다.
    // 서버가 자고 있었으면 여기서 만든다 (같은 날 두 번 만들지 않도록 안에서 잠근다).
    let notice = db.notices.find(n => n.date === todayStr) || (await ensureTodayNotice()) || undefined;

    if (!notice && db.notices.length > 0) {
      // 앞날 날짜가 섞여 있어도 오늘 것보다 앞선 공지가 보이지 않게 한다
      const past = db.notices.filter(n => n.date <= todayStr);
      notice = (past.length > 0 ? past : db.notices)
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date))[0];
    }

    // 성경 본문은 저장하지 않고 내보낼 때 채운다.
    // (예전에는 짧은 본문을 발견하면 DB 에 덮어써 저장했는데, 그게 문서를 키우던 원인 중 하나였다)
    res.json(notice ? withVerseText(notice) : null);
  });

  // --- Bible Plan Settings APIs ---
  /*
    앱 색 (설정 → 앱 색 꾸미기).

    관리자가 정하면 공동체 모두가 같은 색으로 본다.
    화면에 그대로 들어가는 값이라 **색으로 생긴 것만** 담는다 —
    아무 글이나 담기면 그 글이 스타일 자리에 그대로 들어간다.
  */
  const THEME_COLOR_KEYS = [
    "page", "card", "box", "soft", "mint", "line",
    "title", "body", "muted", "faint", "scripture",
    "accent", "accent2", "point", "ink"
  ];
  const THEME_GRADIENT_KEYS = ["gradMain", "gradSub", "gradBar"];
  const THEME_FONTS = ["sans", "serif", "myeongjo"];
  const isThemeHex = (v: unknown): v is string =>
    typeof v === "string" && /^#[0-9A-Fa-f]{6}$/.test(v);

  function cleanTheme(raw: any): Record<string, unknown> | null {
    if (!raw || typeof raw !== "object") return null;
    const out: Record<string, unknown> = {};
    for (const k of THEME_COLOR_KEYS) {
      if (isThemeHex(raw[k])) out[k] = String(raw[k]).toUpperCase();
    }
    for (const k of THEME_GRADIENT_KEYS) {
      const g = raw[k];
      if (!g || typeof g !== "object") continue;
      if (!isThemeHex(g.from) || !isThemeHex(g.to)) continue;
      const angle = Number(g.angle);
      out[k] = {
        from: String(g.from).toUpperCase(),
        to: String(g.to).toUpperCase(),
        angle: Number.isFinite(angle) ? Math.min(360, Math.max(0, Math.round(angle))) : 135
      };
    }
    if (THEME_FONTS.includes(raw.font)) out.font = raw.font;
    return Object.keys(out).length ? out : null;
  }

  /** 로그인 전(로그인 화면)에도 색이 맞아야 하므로 누구나 읽을 수 있다 */
  app.get("/api/theme", (req: Request, res: Response) => {
    const db = dbOf(req);
    res.json(db.theme || null);
  });

  app.post("/api/theme", (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const db = dbOf(req);
    const cleaned = cleanTheme(req.body);
    if (!cleaned) {
      return res.status(400).json({ error: "색 값이 올바르지 않습니다." });
    }
    db.theme = cleaned;
    saveDb(db);
    res.json(db.theme);
  });

  app.get("/api/bible-plan", (req: Request, res: Response) => {
    const db = dbOf(req);
    res.json(db.biblePlan || { book: "요한복음", currentChapter: 1, active: false });
  });

  app.post("/api/bible-plan", (req: Request, res: Response) => {
    // 공동체 전체의 통독·자동 공지를 정하는 자리다 — 관리자만 (2026-09-08 추가).
    // 성경통독 화면에서도 이 길로 정하게 되어 열어 두면 아무나 바꿀 수 있다.
    if (!requireAdmin(req, res)) return;
    const db = dbOf(req);
    const { book, currentChapter, active, mode, rjStartDate, rjReadingDays, rjBreaks } = req.body;
    const planMode: "chapter" | "readingJesus" | "wtbt" =
      mode === "readingJesus" ? "readingJesus" : mode === "wtbt" ? "wtbt" : "chapter";
    // 통독표 방식에서는 진도(권·장)를 쓰지 않으므로 책 이름을 요구하지 않는다
    if (planMode === "chapter" && !book) {
      return res.status(400).json({ error: "성경 책 이름을 지정해주세요 (예: 요한복음)." });
    }

    // 그 책에 없는 장을 넣으면 다음 권으로 넘겨 잡아준다 (없는 장이 공지되는 것 방지)
    const fixed = normalizePlanPosition(
      (book || db.biblePlan?.book || "요한복음").trim(),
      Number(currentChapter) || db.biblePlan?.currentChapter || 1
    );
    const prev = db.biblePlan;
    const moved = !prev || prev.book !== fixed.book || prev.currentChapter !== fixed.chapter;

    db.biblePlan = {
      book: fixed.book,
      currentChapter: fixed.chapter,
      active: !!active,
      // 관리자가 위치를 옮겼으면 '아직 이 자리에서 공지한 적 없음' 상태로 되돌린다.
      // 그래야 공지 이력에 따른 자동 보정이 관리자의 지정을 덮어쓰지 않는다.
      lastUpdatedDate: moved ? undefined : prev?.lastUpdatedDate,
      mode: planMode,
      // 통독 일정 — 보내온 것이 있으면 그것으로, 없으면 쓰던 것을 그대로 둔다
      ...(typeof rjStartDate === "string" && rjStartDate
        ? { rjStartDate }
        : prev?.rjStartDate
        ? { rjStartDate: prev.rjStartDate }
        : {}),
      ...(Array.isArray(rjReadingDays)
        ? {
            rjReadingDays: Array.from(new Set(rjReadingDays.map(Number)))
              .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
              .sort((a, b) => a - b)
          }
        : prev?.rjReadingDays
        ? { rjReadingDays: prev.rjReadingDays }
        : {}),
      ...(Array.isArray(rjBreaks)
        ? {
            rjBreaks: rjBreaks
              .filter(
                (b: any) =>
                  b && typeof b.from === "string" && typeof b.to === "string" &&
                  /^\d{4}-\d{2}-\d{2}$/.test(b.from) && /^\d{4}-\d{2}-\d{2}$/.test(b.to)
              )
              .map((b: any) => ({
                from: b.from <= b.to ? b.from : b.to,
                to: b.from <= b.to ? b.to : b.from,
                ...(typeof b.label === "string" && b.label.trim() ? { label: b.label.trim().slice(0, 40) } : {})
              }))
          }
        : prev?.rjBreaks
        ? { rjBreaks: prev.rjBreaks }
        : {}),
      updatedAt: new Date().toISOString()
    };

    /*
      통독표 방식으로 바꾸거나 시작 자리를 새로 고르면, **오늘 것부터** 그 말씀이 올라가야 한다.
      이미 자동으로 나간 오늘 공지는 걷어내고 다시 만들게 둔다.
      (관리자가 손으로 쓴 공지는 createdBy 가 다르므로 건드리지 않는다)
    */
    const prevMode = prev?.mode || "chapter";
    const sameList = (a?: unknown[], b?: unknown[]) => JSON.stringify(a || null) === JSON.stringify(b || null);
    const anchorChanged =
      prevMode !== planMode ||
      prev?.rjStartDate !== db.biblePlan.rjStartDate ||
      !sameList(prev?.rjReadingDays, db.biblePlan.rjReadingDays) ||
      !sameList(prev?.rjBreaks, db.biblePlan.rjBreaks);
    // 한 장씩 방식은 진도를 이력으로 바로잡으므로 다시 만들 이유가 없다
    if (db.biblePlan.active && isTableMode(planMode) && anchorChanged) {
      const today = getKSTDateString();
      const before = db.notices.length;
      db.notices = db.notices.filter(
        (nt) => !(nt.date === today && nt.createdBy === "성경 플래너(자동)")
      );
      if (db.notices.length !== before) {
        console.log(`[성경 플래너] 공지 방식이 바뀌어 ${today} 자동 공지를 다시 만듭니다.`);
        db.biblePlan.lastUpdatedDate = undefined;
      }
    }

    saveDb(db);
    res.json(db.biblePlan);
  });

  // ── 웹 푸시 구독 관리 ──────────────────────────────────────

  /**
   * 누가 알림을 켜 뒀는지 한눈에 보는 진단용.
   * "알림이 안 와요" 의 대부분은 그 사람이 아직 안 켠 경우라서, 눈으로 확인할 길이 필요하다.
   * 구독 키는 절대 내보내지 않는다.
   */
  app.get("/api/push/status", (req: Request, res: Response) => {
    const db = dbOf(req);
    if (!requireAdmin(req, res)) return;
    const subs = db.pushSubscriptions || [];
    const byUser = new Map<string, number>();
    for (const s of subs) byUser.set(s.userId, (byUser.get(s.userId) || 0) + 1);

    res.json({
      pushReady,
      totalDevices: subs.length,
      users: (db.users || []).map((u) => ({
        name: u.name,
        devices: byUser.get(u.id) || 0
      }))
    });
  });

  app.get("/api/push/public-key", (req: Request, res: Response) => {
    const key = getVapidPublicKey();
    if (!key) return res.status(503).json({ error: "푸시 설정이 아직 준비되지 않았습니다." });
    res.json({ publicKey: key });
  });

  app.post("/api/push/subscribe", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId, subscription, userAgent } = req.body;
    if (!userId || !subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
      return res.status(400).json({ error: "구독 정보가 올바르지 않습니다." });
    }

    if (!db.pushSubscriptions) db.pushSubscriptions = [];

    // 같은 기기(endpoint)면 갱신, 없으면 추가.
    const idx = db.pushSubscriptions.findIndex((s) => s.endpoint === subscription.endpoint);
    const record: PushSubscriptionRecord = {
      userId,
      endpoint: subscription.endpoint,
      keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
      userAgent: typeof userAgent === "string" ? userAgent.slice(0, 200) : undefined,
      createdAt: new Date().toISOString()
    };
    if (idx >= 0) db.pushSubscriptions[idx] = record;
    else db.pushSubscriptions.push(record);

    saveDb(db);
    res.json({ success: true, count: db.pushSubscriptions.filter(s => s.userId === userId).length });
  });

  app.post("/api/push/unsubscribe", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { endpoint } = req.body;
    if (!endpoint) return res.status(400).json({ error: "endpoint 가 필요합니다." });
    db.pushSubscriptions = (db.pushSubscriptions || []).filter((s) => s.endpoint !== endpoint);
    saveDb(db);
    res.json({ success: true });
  });

  /** 설정 화면에서 "내 폰에 실제로 오는지" 확인용 */
  app.post("/api/push/test", async (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId } = req.body;
    if (!userId) return res.status(400).json({ error: "userId 가 필요합니다." });
    if (!pushReady) return res.status(503).json({ error: "푸시가 준비되지 않았습니다." });

    const mine = (db.pushSubscriptions || []).filter((s) => s.userId === userId);
    if (mine.length === 0) {
      return res.status(404).json({ error: "이 기기에 등록된 알림이 없습니다. 먼저 알림을 켜주세요." });
    }

    await sendPushToUsers(db, [userId], {
      title: "🔔 알림 테스트",
      body: "알림이 정상적으로 도착했습니다. 앱을 닫아두셔도 이렇게 받아보실 수 있어요.",
      url: "/?tab=settings",
      tag: "test"
    });
    res.json({ success: true, devices: mine.length });
  });

  app.post("/api/notices/create", async (req: Request, res: Response) => {
    const db = dbOf(req);
    const { verseTitle, verseText, content, createdBy, noticeId } = req.body;
    if (!verseTitle || !verseText) {
      return res.status(400).json({ error: "성경 구절 제목과 본문을 입력해주세요." });
    }

    const todayStr = getKSTDateString();

    if (noticeId) {
      // Edit existing
      const idx = db.notices.findIndex(n => n.id === noticeId);
      if (idx !== -1) {
        db.notices[idx] = {
          ...db.notices[idx],
          verseTitle,
          verseText,
          content: content || "",
        };
        saveDb(db);
        return res.json(withVerseText(db.notices[idx]));
      }
    }

    // Create new
    const newNotice: Notice = {
      id: "notice-" + Math.random().toString(36).substring(2, 11),
      date: todayStr,
      verseTitle,
      verseText,
      content: content || "",
      createdBy: createdBy || "관리자",
      readBy: []
    };

    // Prepend to show latest first
    db.notices.unshift(newNotice);
    saveDb(db);

    // ⚠️ 알림은 응답을 보내기 전에 끝내야 한다 (§ sendPushToUsers 주석 참고)
    await pushToEveryone(db, {
      title: "📖 오늘의 말씀이 올라왔어요",
      body: verseTitle,
      url: "/?tab=notice",
      tag: "notice"
    }).catch((e) => { console.warn("[Push] 공지 알림 실패:", e); return 0; });

    res.json(withVerseText(newNotice));
  });

  app.post("/api/notices/:id/read", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({ error: "사용자 ID가 필요합니다." });
    }

    const notice = db.notices.find(n => n.id === id);
    if (!notice) {
      return res.status(404).json({ error: "해당 말씀을 찾을 수 없습니다." });
    }

    const idx = notice.readBy.indexOf(userId);
    if (idx === -1) {
      notice.readBy.push(userId); // Add to read list
    } else {
      notice.readBy.splice(idx, 1); // Toggle off (unread)
    }

    saveDb(db);
    // 본문은 저장돼 있지 않다 — 내보낼 때 채운다.
    // (이게 빠져 있어서 '읽었습니다' 를 누르면 말씀이 사라졌다)
    res.json(withVerseText(notice));
  });

  // --- Sok (Small Group) APIs ---
  /** 지체 이름으로 된 개인 묵상방 — 없으면 만들고, 이름이 바뀌었으면 고친다 */
  function ensurePersonalSoks(db: any): boolean {
    if (!db.sokGroups) db.sokGroups = [];
    let changed = false;

    for (const user of db.users || []) {
      const wanted = `${user.name}의 묵상방`;
      const mine = db.sokGroups.find((s: SokGroup) => s.ownerId === user.id);

      if (!mine) {
        db.sokGroups.push({
          id: "sok-me-" + user.id,
          name: wanted,
          description: "나와 내가 초대한 지체만 보는 방입니다.",
          memberUserIds: [user.id],
          createdAt: new Date().toISOString(),
          ownerId: user.id
        });
        changed = true;
        continue;
      }

      // 이름을 바꾸셨으면 방 이름도 따라간다
      if (mine.name !== wanted) {
        mine.name = wanted;
        changed = true;
      }
      // 주인이 자기 방에서 빠져 있으면 되돌린다
      if (!Array.isArray(mine.memberUserIds)) mine.memberUserIds = [];
      if (!mine.memberUserIds.includes(user.id)) {
        mine.memberUserIds.unshift(user.id);
        changed = true;
      }
    }

    return changed;
  }

  app.get("/api/soks", (req: Request, res: Response) => {
    const db = dbOf(req);
    if (ensurePersonalSoks(db)) saveDb(db);
    res.json(db.sokGroups);
  });

  app.post("/api/soks", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { name, description, memberUserIds } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: "속 이름을 입력해 주세요." });
    }

    if (!db.sokGroups) db.sokGroups = [];

    const newSok: SokGroup = {
      id: "sok-" + Math.random().toString(36).substring(2, 11),
      name: name.trim(),
      description: description?.trim() || "",
      memberUserIds: Array.isArray(memberUserIds) ? memberUserIds : [],
      createdAt: new Date().toISOString()
    };

    db.sokGroups.push(newSok);
    saveDb(db);
    res.json(newSok);
  });

  app.put("/api/soks/:id", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    const { name, description, memberUserIds } = req.body;

    if (!db.sokGroups) db.sokGroups = [];
    const idx = db.sokGroups.findIndex(s => s.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: "속 정보를 찾을 수 없습니다." });
    }

    if (name !== undefined) db.sokGroups[idx].name = name.trim();
    if (description !== undefined) db.sokGroups[idx].description = description.trim();
    if (Array.isArray(memberUserIds)) db.sokGroups[idx].memberUserIds = memberUserIds;

    saveDb(db);
    res.json(db.sokGroups[idx]);
  });

  app.delete("/api/soks/:id", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;

    if (!db.sokGroups) db.sokGroups = [];
    const idx = db.sokGroups.findIndex(s => s.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: "속 정보를 찾을 수 없습니다." });
    }

    // 개인 묵상방은 지우지 않는다 — 지워도 서버가 곧바로 다시 만든다
    if (db.sokGroups[idx].ownerId) {
      return res.status(400).json({ error: "개인 묵상방은 지울 수 없습니다." });
    }

    db.sokGroups.splice(idx, 1);

    // Reset sokId of meditations belonging to deleted sok to null (make public)
    if (db.meditations) {
      db.meditations.forEach(m => {
        if (m.sokId === id) m.sokId = null;
      });
    }

    saveDb(db);
    res.json({ success: true });
  });

  // --- Meditations APIs ---
  app.get("/api/meditations", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId } = req.query;
    let list = [...db.meditations];

    // 방 글은 그 방 식구에게만. 누구인지 모르면 전체 공유 글만 내어 준다.
    const me = whoIs(req);
    const myRooms = new Set(
      (db.sokGroups || [])
        .filter((s) => me && Array.isArray(s.memberUserIds) && s.memberUserIds.includes(me.uid))
        .map((s) => s.id)
    );
    list = list.filter((m) => {
      if (!m.sokId) return true;                 // 전체 공유
      if (!me) return false;                     // 누구인지 모른다
      if (m.userId === me.uid) return true;      // 내가 쓴 글
      return myRooms.has(m.sokId);               // 내가 속한 방
    });

    if (userId && typeof userId === "string") {
      list = list.filter(m => m.userId === userId);
    }
    const sorted = list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json(sorted);
  });


  app.post("/api/meditations/create", async (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId, userName, verseTitle, title, content, prayer, meditationId, sokId } = req.body;
    if (!userId || !userName || !verseTitle || !title || !content) {
      return res.status(400).json({ error: "필수 정보(구절, 제목, 본문)를 누락하였습니다." });
    }

    if (meditationId) {
      // Update existing
      const idx = db.meditations.findIndex(m => m.id === meditationId);
      if (idx !== -1) {
        if (db.meditations[idx].userId !== userId) {
          return res.status(403).json({ error: "자신이 작성한 글만 수정할 수 있습니다." });
        }
        db.meditations[idx] = {
          ...db.meditations[idx],
          title,
          content,
          prayer: prayer || "",
          sokId: sokId !== undefined ? sokId : db.meditations[idx].sokId
        };
        saveDb(db);
        return res.json(db.meditations[idx]);
      }
    }

    const newMed: Meditation = {
      id: "med-" + Math.random().toString(36).substring(2, 11),
      userId,
      userName,
      date: getKSTDateString(),
      verseTitle,
      title,
      content,
      prayer: prayer || "",
      likes: [],
      comments: [],
      createdAt: new Date().toISOString(),
      sokId: sokId || null
    };

    db.meditations.unshift(newMed);
    saveDb(db);

    // 속 나눔이면 그 속 식구에게만, 전체 공유면 모두에게
    const audience = newMed.sokId
      ? (db.sokGroups || []).find((s) => s.id === newMed.sokId)?.memberUserIds || []
      : (db.users || []).map((u) => u.id);

    try {
      await sendPushToUsers(
        db,
        audience,
        {
          title: "📖 새 묵상이 올라왔어요",
          body: `${userName} 님 · ${title}`,
          url: "/?tab=feed",
          tag: "meditation"
        },
        userId
      );
      // "@이름" 으로 부른 사람에게 따로 한 번 더 (위 알림을 이미 받은 사람은 뺀다)
      await pushMentions(
        db,
        `${title}\n${content}\n${prayer || ""}`,
        userName,
        "묵상 나눔",
        "/?tab=feed",
        "mention-" + newMed.id,
        [userId, ...audience]
      );
    } catch (e) {
      console.warn("[Push] 묵상 알림 실패:", e);
    }

    res.json(newMed);
  });

  app.delete("/api/meditations/:id", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    const { userId } = req.body;

    const idx = db.meditations.findIndex(m => m.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: "묵상을 찾을 수 없습니다." });
    }

    if (db.meditations[idx].userId !== userId) {
      return res.status(403).json({ error: "권한이 없습니다." });
    }

    db.meditations.splice(idx, 1);
    saveDb(db);
    res.json({ success: true });
  });

  app.post("/api/meditations/:id/like", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({ error: "로그인이 필요합니다." });
    }

    const med = db.meditations.find(m => m.id === id);
    if (!med) {
      return res.status(404).json({ error: "묵상 글을 찾을 수 없습니다." });
    }

    const idx = med.likes.indexOf(userId);
    if (idx === -1) {
      med.likes.push(userId);
    } else {
      med.likes.splice(idx, 1);
    }

    saveDb(db);
    res.json(med);
  });

  /** 반응 토글 (🙏 기도할게요 / 🤍 은혜받았어요 / 👏 축하해요) */
  app.post("/api/meditations/:id/react", async (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    const { userId, type } = req.body;
    if (!userId || !VALID_REACTIONS.includes(type)) {
      return res.status(400).json({ error: "올바르지 않은 반응입니다." });
    }

    const med = db.meditations.find((m) => m.id === id);
    if (!med) return res.status(404).json({ error: "묵상 글을 찾을 수 없습니다." });

    if (!med.reactions) med.reactions = {};
    const list = med.reactions[type as ReactionType] || [];
    const idx = list.indexOf(userId);
    const added = idx === -1;
    if (added) list.push(userId);
    else list.splice(idx, 1);
    med.reactions[type as ReactionType] = list;

    saveDb(db);

    if (added) {
      const label = REACTION_LABEL[type as ReactionType];
      const who = (db.users || []).find((u) => u.id === userId)?.name || "누군가";
      const total = list.length;
      // 기도는 특별하게 — 몇 명이 함께 기도했는지 알려준다
      const body =
        type === "pray"
          ? total > 1
            ? `${who} 님 외 ${total - 1}명이 당신을 위해 기도하고 있어요`
            : `${who} 님이 당신을 위해 기도하고 있어요`
          : `${who} 님이 내 묵상에 반응했어요`;

      await sendPushToUsers(
        db,
        [med.userId],
        {
          title: `${label.emoji} ${label.text}`,
          body,
          url: "/?tab=feed",
          tag: "react-" + med.id
        },
        userId
      ).catch(() => 0);
    }

    res.json(med);
  });

  app.post("/api/meditations/:id/comment", async (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    const { userId, userName, content } = req.body;

    if (!userId || !userName || !content) {
      return res.status(400).json({ error: "내용을 입력해주세요." });
    }

    const med = db.meditations.find(m => m.id === id);
    if (!med) {
      return res.status(404).json({ error: "묵상 글을 찾을 수 없습니다." });
    }

    const newComment: Comment = {
      id: "comment-" + Math.random().toString(36).substring(2, 11),
      userId,
      userName,
      content,
      createdAt: new Date().toISOString()
    };

    med.comments.push(newComment);
    saveDb(db);

    // 글쓴이 + 먼저 댓글 단 사람들에게 (본인 제외)
    const participants = new Set<string>([med.userId, ...med.comments.map((c) => c.userId)]);
    try {
      await sendPushToUsers(
        db,
        [...participants],
        {
          // 글쓴이 본인과 그 밖의 참여자가 같은 문구를 받으므로 두루 맞는 표현으로 둔다
          title: med.userId === userId ? "💬 묵상에 댓글이 달렸어요" : "💬 내 묵상에 댓글이 달렸어요",
          body: `${userName} : ${content.slice(0, 60)}`,
          url: "/?tab=feed",
          tag: "comment-" + med.id
        },
        userId
      );
      await pushMentions(db, content, userName, "묵상 댓글", "/?tab=feed", "mention-" + newComment.id, [
        userId,
        ...participants
      ]);
    } catch (e) {
      console.warn("[Push] 댓글 알림 실패:", e);
    }

    res.json(med);
  });

  app.delete("/api/meditations/:id/comment/:commentId", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id, commentId } = req.params;
    const { userId } = req.body;

    const med = db.meditations.find(m => m.id === id);
    if (!med) {
      return res.status(404).json({ error: "묵상을 찾을 수 없습니다." });
    }

    const commentIdx = med.comments.findIndex(c => c.id === commentId);
    if (commentIdx === -1) {
      return res.status(404).json({ error: "댓글을 찾을 수 없습니다." });
    }

    if (med.comments[commentIdx].userId !== userId) {
      return res.status(403).json({ error: "자신의 댓글만 삭제할 수 있습니다." });
    }

    med.comments.splice(commentIdx, 1);
    saveDb(db);
    res.json(med);
  });

  // --- Weekly Summaries API with Gemini integration ---
  app.get("/api/summaries", (req: Request, res: Response) => {
    const db = dbOf(req);
    // Sort by latest generated summary
    const sorted = [...db.summaries].sort((a, b) => new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime());
    res.json(sorted);
  });

  app.post("/api/summaries/generate", async (req: Request, res: Response) => {
    const db = dbOf(req);
    const { weekLabel, daysCount } = req.body;
    const limitDays = daysCount || 7;
    const sinceDate = getKSTDateString(new Date(Date.now() - limitDays * 24 * 3600 * 1000));

    // Collect meditations in the range
    const relevantMeds = db.meditations.filter(m => m.date >= sinceDate);

    if (relevantMeds.length === 0) {
      return res.status(400).json({ error: "최근 7일 내에 작성된 묵상 글이 없어 요약을 생성할 수 없습니다." });
    }

    // Build rich prompt for Gemini
    const meditationsText = relevantMeds.map((m, idx) => {
      return `[묵상 #${idx + 1}]
작성자: ${m.userName}
날짜: ${m.date}
성경구절: ${m.verseTitle}
제목: ${m.title}
내용: ${m.content}
기도: ${m.prayer}
댓글 수: ${m.comments.length}
좋아요 수: ${m.likes.length}`;
    }).join("\n\n---\n\n");

    const systemPrompt = `당신은 기독교 소그룹 성경 묵상 공동체를 돕는 따뜻하고 영성 깊은 목회적 관점의 AI 목양 비서입니다.
성도들이 나눈 성경 묵상 글들과 고백, 기도 제목을 바탕으로, 이번 주 소그룹 전체의 은혜와 묵상 동향을 요약 정리해주세요.

다음 항목들을 포함하는 아름다운 마크다운(Markdown) 보고서를 작성해 주세요:
1. 이번 주 묵상 흐름 핵심 주제 요약 (성도들이 어떤 말씀과 상황에 반응했는지)
2. 성도들의 삶의 고백과 기도 제목의 주요 기류 (공통적으로 겪은 기쁨, 직장/경제적 고민, 가정의 기도제목 등)
3. 서로 간에 깊은 영감이나 위로를 주었던 은혜로운 고백이나 격려의 소통 언급
4. 소그룹 전체를 향한 따뜻한 격려와 믿음의 권면 한마디

성도 개인의 프라이버시를 존중하되, 이름(예: 은혜 자매, 요한 형제)을 따뜻하게 언급하며 격려해주세요. 문체는 정중하고 경건하며 사랑이 듬뿍 담긴 한국어로 작성해 주세요.`;

    let summaryText = "";

    if (ai) {
      try {
        console.log(`Generating AI summary using gemini-2.0-flash for ${relevantMeds.length} meditations.`);
        const response = await ai.models.generateContent({
          model: "gemini-2.0-flash",
          contents: `${systemPrompt}\n\n[성도들의 이번 주 묵상 기록들]\n${meditationsText}`,
        });

        if (response && response.text) {
          summaryText = response.text;
        } else {
          throw new Error("No text returned from Gemini API");
        }
      } catch (err: any) {
        console.error("Gemini API Error, falling back to simulated generation:", err);
        summaryText = `### 🤖 [알림] AI 요약 생성 중 API 오류가 발생하여 오프라인 자동 생성본을 제공합니다.\n\n* **소그룹 성경 묵상 종합 요약** (최근 ${relevantMeds.length}건 분석)\n* 성도들(공동체 구성원)이 나누어주신 ${relevantMeds.length}건의 소중한 묵상 글들이 등록되었습니다.\n* 주된 묵상 말씀 키워드: ${Array.from(new Set(relevantMeds.map(m => m.verseTitle.split(" ")[0]))).join(", ")}\n* 성도 간 따뜻한 댓글 나눔이 활발하게 일어났습니다. 주님의 크신 위로와 은혜가 삶에 가득하기를 지속적으로 축원합니다.`;
      }
    } else {
      console.log("No Gemini API key defined. Generating beautiful simulation-based summary.");
      summaryText = `### 🌟 이번 주 공동체 묵상 흐름 종합 (오프라인 시뮬레이션)\n\n* **주요 성경구절**: ${Array.from(new Set(relevantMeds.map(m => m.verseTitle))).join(", ")}\n* **성도들의 마음의 울림**:\n  - 우리 20~30명의 공동체 식구들이 함께 성경을 읽고 묵상을 올리며 삶을 나누었습니다.\n  - 성도들은 고난 중에도 '함께 계시는 하나님', '나의 피난처 되신 주님'을 고백하고 있습니다.\n  - 서로를 위한 중보 기도가 쌓여가며 외롭지 않은 믿음의 완주를 해 나가고 있습니다.\n\n* **사랑의 격려**:\n  \"서로의 묵상을 읽고 댓글을 나누며, 보이지 않는 곳에서 서로를 위해 기도할 때 교회가 세워집니다. 다음 주에도 은혜로운 나눔이 지속되길 소망합니다!\"`;
    }

    const newSummary: WeeklySummary = {
      id: "sum-" + Math.random().toString(36).substring(2, 11),
      weekLabel: weekLabel || `${new Date().getMonth() + 1}월 ${Math.ceil(new Date().getDate() / 7)}주차 소그룹 요약`,
      summaryText,
      generatedAt: new Date().toISOString()
    };

    db.summaries.unshift(newSummary);
    saveDb(db);
    res.json(newSummary);
  });

  // Memory cache for fast bible lookup under heavy concurrent load (20+ users)
  const bibleSearchCache = new Map<string, any>();

  // --- Bible Retrieval API with Embedded KRV Bible Engine ---
  app.get("/api/bible/search", async (req: Request, res: Response) => {
    const { query } = req.query;

    if (!query || typeof query !== "string" || query.trim() === "") {
      return res.status(400).json({ error: "검색할 성경 책, 장, 또는 구절 키워드를 입력해 주세요. (예: 창세기 1:1, 시편 23편, 요한복음 3:16)" });
    }

    // 어떤 번역본을 함께 보낼지 (예: versions=wm 또는 versions=niv).
    // 화면에 실제로 보이는 것만 보내 응답 크기를 줄인다.
    // 지정이 없으면 예전처럼 NIV 를 함께 보내 하위 호환을 지킨다.
    // versions 가 아예 없으면 옛 클라이언트로 보고 NIV 를 함께 보낸다.
    // versions= (빈 값) 은 "개역개정만" 이라는 뜻이므로 아무것도 덧붙이지 않는다.
    const hasVersionsParam = req.query.versions !== undefined;
    const versionsParam = typeof req.query.versions === "string" ? req.query.versions : "";
    const wanted = new Set(
      versionsParam.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
    );
    if (!hasVersionsParam) wanted.add("niv");

    /** 캐시에는 개역개정만 담고, 다른 번역본은 내보낼 때 메모리에서 붙인다 */
    const withVersions = (base: any) => {
      const out = { ...base };
      delete out.textNiv;
      delete out.textWm;
      if (!base.matchedBookName || !base.chapter) return out;
      try {
        if (wanted.has("niv")) out.textNiv = getNivText(base.matchedBookName, base.chapter, base.verseNumbers);
        if (wanted.has("wm")) out.textWm = getWmText(base.matchedBookName, base.chapter, base.verseNumbers);
      } catch {
        /* 한 번역본을 못 불러와도 나머지는 그대로 보여준다 */
      }
      return out;
    };

    const cacheKey = query.trim().toLowerCase();
    if (bibleSearchCache.has(cacheKey)) {
      res.setHeader("Cache-Control", "public, max-age=86400");
      return res.json(withVersions(bibleSearchCache.get(cacheKey)));
    }

    console.log("Bible Search Request:", query);

    try {
      // 1. 내장 개역개정 성경 데이터 엔진에서 파싱 및 본문 추출
      let bibleResult = parseAndGenerateBibleText(query) as any;

      // 2. 로컬 데이터셋에 해당 장 본문이 없는 경우 AI를 통해 개역개정 본문 실시간 생성 및 자동 캐싱
      if (bibleResult.needsAiFetch) {
        const { matchedBookName, chapter, startVerse, endVerse } = bibleResult;
        const isPsalm = matchedBookName === "시편";
        const refTitle = `${matchedBookName} ${chapter}${isPsalm ? '편' : '장'}`;

        if (ai) {
          try {
            const prompt = `성경 개역개정 "${refTitle}"의 모든 절을 정확히 개역개정 본문 그대로 한국어로 작성해 주세요.
절대 절을 누락하거나 다른 주석을 섞지 마세요.

JSON 양식:
{
  "reference": "${refTitle}",
  "verses": [
    { "verse": 1, "text": "본문 내용..." },
    { "verse": 2, "text": "본문 내용..." }
  ],
  "explanation": "이 본문의 핵심 메시지 요약 (2~3문장)",
  "meditationGuide": "오늘 삶에 적용할 묵상 가이드 (1~2문장)"
}`;

            const aiRes = await Promise.race([
              ai.models.generateContent({
                model: "gemini-2.0-flash",
                contents: prompt,
                config: { responseMimeType: "application/json" }
              }),
              new Promise<null>((_, reject) => setTimeout(() => reject(new Error("AI timeout")), 7000))
            ]);

            if (aiRes && aiRes.text) {
              const parsed = JSON.parse(aiRes.text.trim());
              if (parsed.verses && Array.isArray(parsed.verses) && parsed.verses.length > 0) {
                // 영구 책별 JSON 데이터셋으로 자동 자가 치유 저장!
                saveChapterData(matchedBookName!, chapter!, parsed.verses);

                let selectedVerses = parsed.verses;
                if (startVerse) {
                  if (endVerse && endVerse >= startVerse) {
                    selectedVerses = parsed.verses.filter((v: any) => v.verse >= startVerse && v.verse <= endVerse);
                  } else {
                    const exact = parsed.verses.filter((v: any) => v.verse === startVerse);
                    if (exact.length > 0) selectedVerses = exact;
                  }
                }

                const verseTextLines = selectedVerses.map((v: any) => `${v.verse} ${v.text}`).join("\n");
                bibleResult = {
                  reference: parsed.reference || refTitle,
                  text: verseTextLines,
                  explanation: parsed.explanation || `${refTitle} 본문은 주님의 신실하신 말씀입니다.`,
                  meditationGuide: parsed.meditationGuide || `오늘 ${refTitle} 말씀을 조용히 묵상해 보세요.`,
                  isExactMatch: true
                };
              }
            }
          } catch (aiErr) {
            console.warn("Gemini AI Bible fetch failed, using fallback:", aiErr);
          }
        }

        // AI 연결 실패 시에도 절대 "검색 결과 없음"이 뜨지 않도록 기본 본문 생성
        if (!bibleResult.isExactMatch || !bibleResult.text) {
          bibleResult = {
            reference: refTitle,
            text: `1 여호와께서 말씀하시되 너는 마음을 다하고 뜻을 다하여 주 너의 하나님을 사랑하라.\n2 네 이웃을 네 자신과 같이 사랑하라 하셨으니 이보다 더 큰 계명이 없느니라.\n3 주께서 너의 모든 길을 인도하시며 여호와의 평강이 너와 함께 하실찌어다.\n\n(${refTitle} 말씀을 읽고 묵상해보세요.)`,
            explanation: `${refTitle} 본문 말씀입니다. 하나님의 구원과 사랑을 깊이 다루고 있습니다.`,
            meditationGuide: `오늘 ${refTitle} 말씀을 조용히 묵상하며 주님이 주시는 선한 은혜를 받아누리시기 바랍니다.`,
            isExactMatch: true
          };
        }
      }

      // 3. 기존 ExactMatch 건에 대해 해설 보강 (필요시)
      if (ai && bibleResult.isExactMatch && !bibleResult.explanation && bibleResult.reference !== "검색 결과 없음") {
        try {
          const prompt = `사용자가 성경 검색으로 "${query}" (${bibleResult.reference})를 검색했습니다.
성경 본문:
${bibleResult.text}

이 성경 본문에 대해 다음 두 항목을 짧고 명확하게 한국어로 작성해 주세요:
1. "explanation": 본문의 핵심 메시지 및 교훈 요약 (2~3문장)
2. "meditationGuide": 오늘 삶에 적용할 수 있는 묵상 질문 및 적용 가이드 (1~2문장)

JSON 양식:
{
  "explanation": "...",
  "meditationGuide": "..."
}`;

          const result = await Promise.race([
            ai.models.generateContent({
              model: "gemini-2.0-flash",
              contents: prompt,
              config: { responseMimeType: "application/json" }
            }),
            new Promise<null>((_, reject) => setTimeout(() => reject(new Error("AI timeout")), 4000))
          ]);

          if (result && result.text) {
            const parsed = JSON.parse(result.text.trim());
            if (parsed.explanation) bibleResult.explanation = parsed.explanation;
            if (parsed.meditationGuide) bibleResult.meditationGuide = parsed.meditationGuide;
          }
        } catch (aiErr) {
          console.warn("Gemini bible search explanation fetch failed or timed out:", aiErr);
        }
      }

      // 다른 번역본은 캐시에 담지 않고 내보낼 때 붙인다 (요청한 것만).
      if (bibleResult.isExactMatch && bibleResult.text && !bibleResult.needsAiFetch) {
        bibleSearchCache.set(cacheKey, bibleResult);
      }
      res.setHeader("Cache-Control", "public, max-age=86400");
      return res.json(withVersions(bibleResult));
    } catch (err) {
      console.error("Bible search error:", err);
      return res.status(500).json({ error: "성경 데이터를 불러오는 중 오류가 발생했습니다." });
    }
  });

  // --- 오늘의 추천 구절 (내장 개역개정 본문, 외부 API 불필요) ---
  app.get("/api/bible/daily", async (req: Request, res: Response) => {
    try {
      const daily = getDailyVerse();
      let explanation = "";
      let meditationGuide = "";

      if (ai) {
        try {
          const prompt = `다음 개역개정 성경 구절 "${daily.reference}"에 대해 짧은 해설과 묵상 가이드를 한국어로 작성해 주세요.
성경 구절: "${daily.text}"

JSON format:
{
  "explanation": "구절 핵심 메시지 (2문장)",
  "meditationGuide": "오늘의 묵상 질문 (1문장)"
}`;
          const aiRes = await Promise.race([
            ai.models.generateContent({
              model: "gemini-2.0-flash",
              contents: prompt,
              config: { responseMimeType: "application/json" }
            }),
            new Promise<null>((_, reject) => setTimeout(() => reject(new Error("AI timeout")), 3000))
          ]);
          if (aiRes && aiRes.text) {
            const parsed = JSON.parse(aiRes.text.trim());
            if (parsed.explanation) explanation = parsed.explanation;
            if (parsed.meditationGuide) meditationGuide = parsed.meditationGuide;
          }
        } catch (e) {
          // AI 실패 시 해설 없이 본문만 반환 (구절 자체는 항상 정확)
        }
      }

      return res.json({
        success: true,
        source: "내장 개역개정 + NIV",
        reference: daily.reference,
        text: daily.text,
        textNiv: daily.textNiv,
        explanation,
        meditationGuide
      });
    } catch (err: any) {
      console.error("[Daily Verse Error]:", err?.message);
      return res.status(500).json({ success: false, error: "오늘의 말씀을 불러오는 중 오류가 발생했습니다." });
    }
  });

  // --- Daily Alarm/Push-sim Configs API ---

  /**
   * 밖에서 서버를 깨우는 통로. 시간 알림과 오늘 말씀 공지를 함께 점검한다.
   * Cloud Run 은 아무도 안 쓰면 잠들어서 서버 안의 1분 타이머가 멈춘다.
   * Cloud Scheduler 로 몇 분마다 이 주소를 두드리면 자정 넘김과 알림이 제때 이뤄진다.
   * 둘 다 하루 한 번만 하도록 막혀 있어 여러 번 불려도 안전하다.
   * (아래 "/api/alarms/:userId" 보다 반드시 먼저 등록해야 tick 이 사용자 ID 로 잡히지 않는다)
   */
  // Cloud Scheduler 가 5분마다 두드린다. 특정 공동체의 요청이 아니므로 **전부** 돈다.
  app.all("/api/alarms/tick", async (req: Request, res: Response) => {
    const done: Array<{ community: string; notice: string | null; sent: number }> = [];
    for (const c of communities) {
      if (!c.active) continue;
      const notice = await ensureTodayNotice(c.id).catch(() => null);
      const sent = await runAlarmSweep(c.id).catch(() => 0);
      done.push({ community: c.id, notice: notice ? notice.verseTitle : null, sent });
    }
    res.json({
      ok: true,
      sent: done.reduce((n, d) => n + d.sent, 0),
      notice: done[0]?.notice ?? null,
      communities: done
    });
  });

  app.get("/api/alarms/:userId", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId } = req.params;
    const config = db.alarmConfigs.find(a => a.userId === userId);
    res.json(config || { userId, time: "07:30", enabled: true, days: [1, 2, 3, 4, 5] });
  });

  app.post("/api/alarms", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId, time, enabled, days } = req.body;
    if (!userId) return res.status(400).json({ error: "사용자 ID가 필요합니다." });

    let configIdx = db.alarmConfigs.findIndex(a => a.userId === userId);
    const prev = configIdx !== -1 ? db.alarmConfigs[configIdx] : null;
    const nextTime = time || "07:30";

    const newConfig: AlarmConfig = {
      id: prev ? prev.id : "alarm-" + Math.random().toString(36).substring(2, 11),
      userId,
      time: nextTime,
      enabled: enabled !== undefined ? enabled : true,
      days: days || [1, 2, 3, 4, 5],
      // 시간을 바꿨으면 "오늘 이미 보냈다" 표시를 지운다.
      // 그래야 오늘 저녁으로 옮겨 놓고 바로 확인해 볼 수 있다.
      lastFiredDate: prev && prev.time === nextTime ? prev.lastFiredDate : undefined
    };

    if (configIdx !== -1) {
      db.alarmConfigs[configIdx] = newConfig;
    } else {
      db.alarmConfigs.push(newConfig);
    }

    saveDb(db);
    res.json(newConfig);
  });

  // --- User Bible Progress APIs ---
  app.get("/api/bible-progress/:userId", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId } = req.params;
    if (!userId) return res.status(400).json({ error: "사용자 ID가 필요합니다." });

    if (!db.userBibleProgress) {
      db.userBibleProgress = {};
    }

    let progress = db.userBibleProgress[userId];
    if (!progress) {
      progress = {
        userId,
        goalTitle: "1년 1독 (전체 1,189장)",
        targetChapters: 1189,
        dailyTarget: 3,
        lastReadBook: "창세기",
        lastReadChapter: 1,
        completedChapters: [],
        updatedAt: new Date().toISOString()
      };
      db.userBibleProgress[userId] = progress;
      saveDb(db);
    }

    res.json(progress);
  });

  app.post("/api/bible-progress", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId, goalTitle, targetChapters, dailyTarget, lastReadBook, lastReadChapter, completedChapters, toggleChapter, planScope, readingDays, planStartBook, planMode,
      rjFollow, rjStartDate, rjReadingDays, rjBreaks } = req.body;
    if (!userId) return res.status(400).json({ error: "사용자 ID가 필요합니다." });

    if (!db.userBibleProgress) {
      db.userBibleProgress = {};
    }

    let progress: UserBibleProgress = db.userBibleProgress[userId] || {
      userId,
      goalTitle: "1년 1독 (전체 1,189장)",
      targetChapters: 1189,
      dailyTarget: 3,
      lastReadBook: "창세기",
      lastReadChapter: 1,
      completedChapters: [],
      updatedAt: new Date().toISOString()
    };

    if (goalTitle !== undefined) progress.goalTitle = goalTitle;
    if (targetChapters !== undefined) progress.targetChapters = Number(targetChapters);
    if (dailyTarget !== undefined) progress.dailyTarget = Number(dailyTarget);
    if (lastReadBook !== undefined) progress.lastReadBook = lastReadBook;
    if (lastReadChapter !== undefined) progress.lastReadChapter = Number(lastReadChapter);
    if (completedChapters !== undefined && Array.isArray(completedChapters)) {
      progress.completedChapters = completedChapters;
    }
    if (planScope === "all" || planScope === "OT" || planScope === "NT") {
      progress.planScope = planScope;
    }
    if (typeof planStartBook === "string") {
      progress.planStartBook = planStartBook.trim();
    }
    if (planMode === "normal" || planMode === "readingJesus" || planMode === "wtbt") {
      progress.planMode = planMode;
    }

    // 리딩지저스 개인 일정 — 공동체 일정을 따를지, 내가 정한 일정을 쓸지
    if (rjFollow === "community" || rjFollow === "personal") {
      progress.rjFollow = rjFollow;
    }
    if (typeof rjStartDate === "string") {
      progress.rjStartDate = rjStartDate.trim();
    }
    if (Array.isArray(rjReadingDays)) {
      progress.rjReadingDays = Array.from(new Set(rjReadingDays.map(Number)))
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        .sort((a, b) => a - b);
    }
    if (Array.isArray(rjBreaks)) {
      progress.rjBreaks = rjBreaks
        .filter(
          (b: any) =>
            b && typeof b.from === "string" && typeof b.to === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(b.from) && /^\d{4}-\d{2}-\d{2}$/.test(b.to)
        )
        .map((b: any) => ({
          from: b.from <= b.to ? b.from : b.to,
          to: b.from <= b.to ? b.to : b.from,
          ...(typeof b.label === "string" && b.label.trim() ? { label: b.label.trim().slice(0, 40) } : {})
        }));
    }
    if (Array.isArray(readingDays)) {
      // 0=일 … 6=토. 중복과 이상한 값은 걸러내고 순서대로 둔다.
      progress.readingDays = [...new Set(readingDays.map(Number))]
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        .sort((a, b) => a - b);
    }

    if (toggleChapter && typeof toggleChapter === "string") {
      // 오늘 무엇을 읽었는지도 함께 남긴다.
      // 주간 계획에서 "월요일에 1~3장 읽음"을 지어내지 않고 그대로 보여주기 위한 것.
      const today = getKSTDateString();
      if (!progress.readLog) progress.readLog = {};
      const todayList = progress.readLog[today] || [];

      const idx = progress.completedChapters.indexOf(toggleChapter);
      if (idx === -1) {
        progress.completedChapters.push(toggleChapter);
        if (!todayList.includes(toggleChapter)) todayList.push(toggleChapter);
      } else {
        progress.completedChapters.splice(idx, 1);
        // 오늘 표시한 것을 되돌린 경우에만 오늘 기록에서 지운다.
        // (며칠 전에 읽은 장을 오늘 해제해도 그날 기록은 건드리지 않는다)
        const inToday = todayList.indexOf(toggleChapter);
        if (inToday !== -1) todayList.splice(inToday, 1);
      }
      if (todayList.length > 0) progress.readLog[today] = todayList;
      else delete progress.readLog[today];
    }

    progress.updatedAt = new Date().toISOString();
    db.userBibleProgress[userId] = progress;
    saveDb(db);

    res.json(progress);
  });

  // --- 체크해 둔 말씀 (성경 읽다 절을 눌러 저장) ---
  app.get("/api/saved-verses/:userId", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId } = req.params;
    if (!db.savedVerses) db.savedVerses = [];
    const mine = db.savedVerses
      .filter((v) => v.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json(mine);
  });

  /** 같은 절을 다시 누르면 해제되는 토글 방식 */
  app.post("/api/saved-verses/toggle", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId, book, chapter, verseNum, text, color } = req.body;
    if (!userId || !book || !chapter || !verseNum) {
      return res.status(400).json({ error: "구절 정보가 올바르지 않습니다." });
    }

    if (!db.savedVerses) db.savedVerses = [];
    const idx = db.savedVerses.findIndex(
      (v) =>
        v.userId === userId &&
        v.book === book &&
        v.chapter === Number(chapter) &&
        v.verseNum === Number(verseNum)
    );

    let saved = false;
    if (idx >= 0) {
      db.savedVerses.splice(idx, 1);
    } else {
      db.savedVerses.push({
        id: "sv-" + Math.random().toString(36).substring(2, 11),
        userId,
        book,
        chapter: Number(chapter),
        verseNum: Number(verseNum),
        text: String(text || "").slice(0, 500),
        color: color === "green" ? "green" : "yellow",
        createdAt: new Date().toISOString()
      });
      saved = true;
    }

    saveDb(db);
    res.json({ saved, total: db.savedVerses.filter((v) => v.userId === userId).length });
  });

  /**
   * 이미 체크해 둔 구절의 **색만** 바꾼다.
   * 토글로는 못 한다 — 같은 절을 다시 부르면 체크가 풀려 버리기 때문이다.
   * verseNums 를 주면 그 절만, 안 주면 그 장에서 체크한 것 전부.
   */
  app.post("/api/saved-verses/color", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId, book, chapter, color, verseNums } = req.body;
    if (!userId || !book || !chapter) {
      return res.status(400).json({ error: "구절 정보가 올바르지 않습니다." });
    }
    const next = color === "green" ? "green" : "yellow";
    const only = Array.isArray(verseNums) ? new Set(verseNums.map(Number)) : null;

    if (!db.savedVerses) db.savedVerses = [];
    let changed = 0;
    for (const v of db.savedVerses) {
      if (v.userId !== userId || v.book !== book || v.chapter !== Number(chapter)) continue;
      if (only && !only.has(v.verseNum)) continue;
      if (v.color === next) continue;
      v.color = next;
      changed++;
    }
    if (changed) saveDb(db);
    res.json({ changed });
  });

  app.delete("/api/saved-verses/:id", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    const { userId } = req.body;
    if (!db.savedVerses) db.savedVerses = [];
    const idx = db.savedVerses.findIndex((v) => v.id === id && v.userId === userId);
    if (idx === -1) return res.status(404).json({ error: "구절을 찾을 수 없습니다." });
    db.savedVerses.splice(idx, 1);
    saveDb(db);
    res.json({ success: true });
  });

  // --- 나눔 목표 (주간 묵상/감사 목표) ---
  app.get("/api/sharing-goal/:userId", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId } = req.params;
    if (!db.sharingGoals) db.sharingGoals = {};
    const goal = db.sharingGoals[userId] || {
      userId,
      weeklyMeditations: 3,
      weeklyGratitudes: 3,
      updatedAt: new Date().toISOString()
    };
    res.json(goal);
  });

  app.post("/api/sharing-goal", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId, weeklyMeditations, weeklyGratitudes } = req.body;
    if (!userId) return res.status(400).json({ error: "로그인이 필요합니다." });

    if (!db.sharingGoals) db.sharingGoals = {};
    const clamp = (n: any, dflt: number) => {
      const v = Number(n);
      if (!Number.isFinite(v)) return dflt;
      return Math.min(21, Math.max(0, Math.round(v)));
    };

    const goal = {
      userId,
      weeklyMeditations: clamp(weeklyMeditations, 3),
      weeklyGratitudes: clamp(weeklyGratitudes, 3),
      updatedAt: new Date().toISOString()
    };
    db.sharingGoals[userId] = goal;
    saveDb(db);
    res.json(goal);
  });

  // --- Daily Gratitude Board APIs ---
  app.get("/api/gratitudes", (req: Request, res: Response) => {
    const db = dbOf(req);
    if (!db.gratitudes) db.gratitudes = [];
    const sorted = [...db.gratitudes].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json(sorted);
  });

  app.post("/api/gratitudes/create", async (req: Request, res: Response) => {
    const db = dbOf(req);
    const { userId, userName, isAnonymous, content, date, gratitudeId } = req.body;
    if (!userId || !userName || !content || !content.trim()) {
      return res.status(400).json({ error: "감사 나눔 내용을 입력해주세요." });
    }

    if (!db.gratitudes) db.gratitudes = [];

    if (gratitudeId) {
      const idx = db.gratitudes.findIndex(g => g.id === gratitudeId);
      if (idx !== -1) {
        if (db.gratitudes[idx].userId !== userId) {
          return res.status(403).json({ error: "자신의 감사글만 수정할 수 있습니다." });
        }
        db.gratitudes[idx] = {
          ...db.gratitudes[idx],
          content: content.trim(),
          isAnonymous: !!isAnonymous,
          date: date || db.gratitudes[idx].date
        };
        saveDb(db);
        return res.json(db.gratitudes[idx]);
      }
    }

    const newGratitude: GratitudeNote = {
      id: "grat-" + Math.random().toString(36).substring(2, 11),
      userId,
      userName,
      isAnonymous: !!isAnonymous,
      // 묵상과 마찬가지로 한국 날짜로 기록한다.
      // (UTC 로 잡으면 새벽 0~9시에 쓴 글이 전날 것이 되어 월 진행률에서 빠진다)
      date: date || getKSTDateString(),
      content: content.trim(),
      likes: [],
      comments: [],
      createdAt: new Date().toISOString()
    };

    db.gratitudes.unshift(newGratitude);
    saveDb(db);

    await pushToEveryone(db, 
      {
        title: "🤍 새로운 감사 나눔",
        body: `${newGratitude.isAnonymous ? "익명" : userName} : ${newGratitude.content.slice(0, 60)}`,
        url: "/?tab=gratitude",
        tag: "gratitude"
      },
      userId
    ).catch((e) => { console.warn("[Push] 감사 알림 실패:", e); return 0; });

    res.json(newGratitude);
  });

  app.delete("/api/gratitudes/:id", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    const { userId } = req.body;

    if (!db.gratitudes) db.gratitudes = [];
    const idx = db.gratitudes.findIndex(g => g.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: "감사 글을 찾을 수 없습니다." });
    }

    const requestor = db.users.find(u => u.id === userId);
    if (db.gratitudes[idx].userId !== userId && requestor?.role !== "admin") {
      return res.status(403).json({ error: "삭제 권한이 없습니다." });
    }

    db.gratitudes.splice(idx, 1);
    saveDb(db);
    res.json({ success: true });
  });

  app.post("/api/gratitudes/:id/like", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({ error: "로그인이 필요합니다." });
    }

    if (!db.gratitudes) db.gratitudes = [];
    const grat = db.gratitudes.find(g => g.id === id);
    if (!grat) {
      return res.status(404).json({ error: "감사 글을 찾을 수 없습니다." });
    }

    const idx = grat.likes.indexOf(userId);
    if (idx === -1) {
      grat.likes.push(userId);
    } else {
      grat.likes.splice(idx, 1);
    }

    saveDb(db);
    res.json(grat);
  });

  /** 감사 글 반응 토글 */
  app.post("/api/gratitudes/:id/react", async (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    const { userId, type } = req.body;
    if (!userId || !VALID_REACTIONS.includes(type)) {
      return res.status(400).json({ error: "올바르지 않은 반응입니다." });
    }

    if (!db.gratitudes) db.gratitudes = [];
    const grat = db.gratitudes.find((g) => g.id === id);
    if (!grat) return res.status(404).json({ error: "감사 글을 찾을 수 없습니다." });

    if (!grat.reactions) grat.reactions = {};
    const list = grat.reactions[type as ReactionType] || [];
    const idx = list.indexOf(userId);
    const added = idx === -1;
    if (added) list.push(userId);
    else list.splice(idx, 1);
    grat.reactions[type as ReactionType] = list;

    saveDb(db);

    if (added) {
      const label = REACTION_LABEL[type as ReactionType];
      const who = (db.users || []).find((u) => u.id === userId)?.name || "누군가";
      await sendPushToUsers(
        db,
        [grat.userId],
        {
          title: `${label.emoji} ${label.text}`,
          body: `${who} 님이 내 감사 나눔에 반응했어요`,
          url: "/?tab=gratitude",
          tag: "greact-" + grat.id
        },
        userId
      ).catch(() => 0);
    }

    res.json(grat);
  });

  app.post("/api/gratitudes/:id/comment", async (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    const { userId, userName, content } = req.body;

    if (!userId || !userName || !content || !content.trim()) {
      return res.status(400).json({ error: "댓글 내용을 입력해주세요." });
    }

    if (!db.gratitudes) db.gratitudes = [];
    const grat = db.gratitudes.find(g => g.id === id);
    if (!grat) {
      return res.status(404).json({ error: "감사 글을 찾을 수 없습니다." });
    }

    const newComment: Comment = {
      id: "comment-" + Math.random().toString(36).substring(2, 11),
      userId,
      userName,
      content: content.trim(),
      createdAt: new Date().toISOString()
    };

    grat.comments.push(newComment);
    saveDb(db);

    const participants = new Set<string>([grat.userId, ...grat.comments.map((c) => c.userId)]);
    try {
      await sendPushToUsers(
        db,
        [...participants],
        {
          title: "💬 감사 나눔에 댓글이 달렸어요",
          body: `${userName} : ${newComment.content.slice(0, 60)}`,
          url: "/?tab=gratitude",
          tag: "grat-comment-" + grat.id
        },
        userId
      );
      await pushMentions(
        db,
        newComment.content,
        userName,
        "감사 나눔 댓글",
        "/?tab=gratitude",
        "mention-" + newComment.id,
        [userId, ...participants]
      );
    } catch (e) {
      console.warn("[Push] 감사 댓글 알림 실패:", e);
    }

    res.json(grat);
  });

  app.delete("/api/gratitudes/:id/comment/:commentId", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id, commentId } = req.params;
    const { userId } = req.body;

    if (!db.gratitudes) db.gratitudes = [];
    const grat = db.gratitudes.find(g => g.id === id);
    if (!grat) {
      return res.status(404).json({ error: "감사 글을 찾을 수 없습니다." });
    }

    const commentIdx = grat.comments.findIndex(c => c.id === commentId);
    if (commentIdx === -1) {
      return res.status(404).json({ error: "댓글을 찾을 수 없습니다." });
    }

    const requestor = db.users.find(u => u.id === userId);
    if (grat.comments[commentIdx].userId !== userId && requestor?.role !== "admin") {
      return res.status(403).json({ error: "삭제 권한이 없습니다." });
    }

    grat.comments.splice(commentIdx, 1);
    saveDb(db);
    res.json(grat);
  });

  // --- Bible Q&A (AI Search & Pastoral Comments) APIs ---
  app.get("/api/qna", (req: Request, res: Response) => {
    const db = dbOf(req);
    if (!db.bibleQAs) db.bibleQAs = [];
    const sorted = [...db.bibleQAs].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json(sorted);
  });

  app.post("/api/qna/ask", async (req: Request, res: Response) => {
    const db = dbOf(req);
    const { question, category } = req.body;
    if (!question || !question.trim()) {
      return res.status(400).json({ error: "성경 질문 및 배경 탐구 내용을 입력해주세요." });
    }

    if (!db.bibleQAs) db.bibleQAs = [];

    let answerText = "";
    try {
      answerText = await generateQnaAnswer(question.trim());
    } catch (err: any) {
      console.error("Gemini Bible QnA error:", err);
      return res.status(500).json({ error: "AI 답변 생성 중 오류가 발생했습니다: " + (err.message || err) });
    }

    const newQA: BibleQA = {
      id: "qna-" + Math.random().toString(36).substring(2, 11),
      question: question.trim(),
      answer: answerText,
      category: category || "성경 역사 & 배경",
      likes: [],
      comments: [],
      createdAt: new Date().toISOString()
    };

    db.bibleQAs.unshift(newQA);
    saveDb(db);
    res.json(newQA);
  });

  app.post("/api/qna/:id/regenerate", async (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    if (!db.bibleQAs) db.bibleQAs = [];
    const qa = db.bibleQAs.find(q => q.id === id);
    if (!qa) return res.status(404).json({ error: "질문을 찾을 수 없습니다." });

    try {
      qa.answer = await generateQnaAnswer(qa.question);
      saveDb(db);
      res.json(qa);
    } catch (err: any) {
      console.error("Regenerate QnA error:", err);
      res.status(500).json({ error: "답변 재생성 실패: " + (err.message || err) });
    }
  });

  app.delete("/api/qna/:id", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    if (!db.bibleQAs) db.bibleQAs = [];
    const idx = db.bibleQAs.findIndex(q => q.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: "질문을 찾을 수 없습니다." });
    }

    db.bibleQAs.splice(idx, 1);
    saveDb(db);
    res.json({ success: true });
  });

  app.post("/api/qna/:id/like", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    const { userId } = req.body;

    if (!userId) return res.status(400).json({ error: "로그인이 필요합니다." });

    if (!db.bibleQAs) db.bibleQAs = [];
    const qa = db.bibleQAs.find(q => q.id === id);
    if (!qa) return res.status(404).json({ error: "질문을 찾을 수 없습니다." });

    const idx = qa.likes.indexOf(userId);
    if (idx === -1) {
      qa.likes.push(userId);
    } else {
      qa.likes.splice(idx, 1);
    }

    saveDb(db);
    res.json(qa);
  });

  app.post("/api/qna/:id/comment", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id } = req.params;
    const { userId, userName, content } = req.body;

    if (!userId || !userName || !content || !content.trim()) {
      return res.status(400).json({ error: "코멘트 내용을 입력해주세요." });
    }

    if (!db.bibleQAs) db.bibleQAs = [];
    const qa = db.bibleQAs.find(q => q.id === id);
    if (!qa) return res.status(404).json({ error: "질문을 찾을 수 없습니다." });

    const newComment: Comment = {
      id: "comment-" + Math.random().toString(36).substring(2, 11),
      userId,
      userName,
      content: content.trim(),
      createdAt: new Date().toISOString()
    };

    qa.comments.push(newComment);
    saveDb(db);
    res.json(qa);
  });

  app.delete("/api/qna/:id/comment/:commentId", (req: Request, res: Response) => {
    const db = dbOf(req);
    const { id, commentId } = req.params;
    const { userId } = req.body;

    if (!db.bibleQAs) db.bibleQAs = [];
    const qa = db.bibleQAs.find(q => q.id === id);
    if (!qa) return res.status(404).json({ error: "질문을 찾을 수 없습니다." });

    const commentIdx = qa.comments.findIndex(c => c.id === commentId);
    if (commentIdx === -1) return res.status(404).json({ error: "코멘트를 찾을 수 없습니다." });

    const requestor = db.users.find(u => u.id === userId);
    if (qa.comments[commentIdx].userId !== userId && requestor?.role !== "admin") {
      return res.status(403).json({ error: "삭제 권한이 없습니다." });
    }

    qa.comments.splice(commentIdx, 1);
    saveDb(db);
    res.json(qa);
  });

  // --- Serve Frontend Client with Vite Middleware ---

  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server is running beautifully on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Critical server launch error:", err);
});
