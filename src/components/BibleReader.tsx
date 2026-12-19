import React, { useState, useEffect, useRef } from "react";
import { BookOpen, Send, Loader, CheckCircle2, Target, ListChecks, ChevronRight, X, RefreshCw, Settings, Check, Play, CalendarDays, Video, Users, ChevronLeft } from "lucide-react";
import { SettingModal } from "./SettingsUI";
import ReadingJesusScheduleForm from "./ReadingJesusScheduleForm";
import ModalPortal from "./ModalPortal";
import { motion, AnimatePresence } from "motion/react";
import FormattedBibleText from "./FormattedBibleText";
import DualBibleText from "./DualBibleText";
import CoachMark from "./CoachMark";
import PickedVerseBar from "./PickedVerseBar";
import {
  HighlightColor,
  defaultHighlight,
  setDefaultHighlight,
  isHighlightColor
} from "../lib/verseHighlight";
import BibleVersionPicker from "./BibleVersionPicker";
import RjJourney from "./RjJourney";
import RjIntro, { rjIntroSeen } from "./RjIntro";
import { volumeOfBook, volumeColor } from "../data/readingJesusVolumes";
import { BibleVersionKey, loadSelectedVersions, saveSelectedVersions, versionsQueryParam, BIBLE_VERSIONS } from "../lib/bibleVersions";
import { buildVerseReference } from "../lib/verseRef";
import { copyText } from "../lib/copyText";
import { useSwipe } from "../lib/useSwipe";
import { useFillHeight } from "../lib/useFillHeight";
import { useKeepAwake } from "../lib/keepAwake";
import { BIBLE_BOOKS, TOTAL_BIBLE_CHAPTERS, BibleBookInfo } from "../data/bibleBooks";
import { UserBibleProgress } from "../types";
import {
  buildWeeklyPlan,
  planSequence,
  rangeLabel,
  readingDaysOf,
  scopeOf,
  startBookOf,
  DAY_LABELS,
  PlanScope
} from "../lib/readingPlan";
import {
  rjDateKey,
  rjDayOn,
  rjFinishDate,
  rjNormalizeSettings,
  rjRangeLabel,
  rjRestText,
  rjShortDate,
  rjWeekBlocks,
  rjWeekRows,
  RJBreak,
  RJChapter,
  RJSettings,
  RJ_DAY_LABELS,
  RJ_DEFAULT_READING_DAYS
} from "../lib/readingJesus";
import {
  buildTableSchedule,
  READING_TABLE_LIST,
  ReadingTableId,
  readingTable,
  tableDayLabel,
  tableIdOf,
  tableProgressLabel
} from "../lib/readingTables";

interface BibleReaderProps {
  currentUser?: { id: string; name: string; role: 'admin' | 'member' };
  onSelectVerseForMeditation?: (verseTitle: string, verseText: string) => void;
  initialQuery?: string;
  /** 같은 구절을 다시 눌러도 열리도록 하는 번호 (오늘 말씀에서 넘어올 때 올라간다) */
  queryNonce?: number;
}

interface BibleResult {
  reference: string;
  text: string;
  textNiv?: string;
  textWm?: string;
  explanation: string;
  meditationGuide: string;
}

export default function BibleReader({ currentUser, onSelectVerseForMeditation, initialQuery = "", queryNonce = 0 }: BibleReaderProps) {
  // 성경을 읽는 동안에는 화면이 꺼지지 않는다 (이 탭을 떠나면 바로 풀린다)
  useKeepAwake();

  // Navigation & Selector states
  const [selectedBook, setSelectedBook] = useState<BibleBookInfo>(BIBLE_BOOKS.find(b => b.name === "요한복음") || BIBLE_BOOKS[0]);
  const [selectedChapter, setSelectedChapter] = useState<number>(1);

  // Search & Result states — 검색창은 사용자가 직접 입력할 때만 채워진다(평소엔 안내 문구 노출)
  const [query, setQuery] = useState<string>(initialQuery || "");
  const [result, setResult] = useState<BibleResult | null>(null);
  // 번역본은 최대 두 개까지 (하나면 단독, 두 개면 대조)
  const [bibleVersions, setBibleVersions] = useState<BibleVersionKey[]>(() => loadSelectedVersions());
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");

  // Personal Progress states
  const [userProgress, setUserProgress] = useState<UserBibleProgress | null>(null);
  const [progressLoading, setProgressLoading] = useState<boolean>(false);
  const [showGoalModal, setShowGoalModal] = useState<boolean>(false);
  const [showChecklistModal, setShowChecklistModal] = useState<boolean>(false);
  /** 진행률 · 통독 설정 팝업 (본문 위 상자를 버튼 하나로 줄이고 내용은 여기로 옮겼다) */
  const [showProgressModal, setShowProgressModal] = useState<boolean>(false);

  // Goal Form state
  const [goalTitle, setGoalTitle] = useState<string>("1년 1독 (매일 3장)");
  const [targetChapters, setTargetChapters] = useState<number>(TOTAL_BIBLE_CHAPTERS);
  const [dailyTarget, setDailyTarget] = useState<number>(3);
  const [savingGoal, setSavingGoal] = useState<boolean>(false);
  /** 통독 범위 — 주간 계획에서 다음에 읽을 장을 뽑는 기준 */
  const [planScope, setPlanScope] = useState<PlanScope>("all");
  /** 읽기로 정한 요일 (0=일 … 6=토) */
  const [readingDays, setReadingDays] = useState<number[]>([1, 2, 3, 4, 5]);
  /** 통독을 시작할 권 */
  const [startBook, setStartBook] = useState<string>("창세기");
  const [showStartBookModal, setShowStartBookModal] = useState<boolean>(false);

  /**
   * 통독 방식 — 내가 정한 범위를 하루 n장씩(normal) 이냐,
   * 교회 리딩지저스 통독표를 그대로 따르느냐(readingJesus).
   */
  const [planMode, setPlanMode] = useState<"normal" | "readingJesus" | "wtbt">("normal");
  /** 통독 플랜 고르는 창 */
  const [showPlanPicker, setShowPlanPicker] = useState<boolean>(false);
  const [switchingMode, setSwitchingMode] = useState<boolean>(false);
  /** 공동체가 정한 통독 일정 (오늘의 말씀 설정에서 관리자가 정한다) */
  const [rjCommunity, setRjCommunity] = useState<RJSettings | null>(null);

  /**
   * 내 통독 일정.
   * 공동체 일정을 그대로 따를 수도 있고, 내 사정에 맞춰 따로 정할 수도 있다.
   */
  const [rjFollow, setRjFollow] = useState<"community" | "personal">("community");
  const [rjStartDate, setRjStartDate] = useState<string>("");
  const [rjReadingDays, setRjReadingDays] = useState<number[]>([...RJ_DEFAULT_READING_DAYS]);
  const [rjBreaks, setRjBreaks] = useState<RJBreak[]>([]);
  const [showRjMyPlanModal, setShowRjMyPlanModal] = useState<boolean>(false);
  /** 관리자가 이 일정을 공동체 전체 것으로 정하는 중 */
  const [savingCommunityRj, setSavingCommunityRj] = useState<boolean>(false);
  const [rjAdminMessage, setRjAdminMessage] = useState<string>("");
  const [savingRjPlan, setSavingRjPlan] = useState<boolean>(false);
  const [showRjScheduleModal, setShowRjScheduleModal] = useState<boolean>(false);
  /** 전체 스케줄을 열면 이번 주가 바로 보이도록 */
  const rjCurrentWeekRef = useRef<HTMLDivElement>(null);

  // 원터치 성경 네비게이터 (구약/신약 탭 → 팝업에서 권 → 장 → 절)
  const [showNavModal, setShowNavModal] = useState<boolean>(false);
  const [navTestament, setNavTestament] = useState<'OT' | 'NT'>('OT');
  const [navStep, setNavStep] = useState<'book' | 'chapter' | 'verse'>('book');
  const [navBook, setNavBook] = useState<BibleBookInfo | null>(null);
  const [navChapter, setNavChapter] = useState<number | null>(null);
  const [navVerseCount, setNavVerseCount] = useState<number | null>(null);
  const [navVerseLoading, setNavVerseLoading] = useState<boolean>(false);

  // 본문 영역 스크롤 / 선택한 절 강조
  const readerRef = useRef<HTMLDivElement>(null);
  const verseBoxRef = useRef<HTMLDivElement>(null);
  const [highlightVerse, setHighlightVerse] = useState<number | null>(null);
  const [pendingScroll, setPendingScroll] = useState<boolean>(false);
  // 장이 바뀔 때 본문이 어느 쪽에서 미끄러져 들어올지 (1 = 오른쪽에서, -1 = 왼쪽에서, 0 = 그냥 나타남)
  const [slideDir, setSlideDir] = useState<1 | -1 | 0>(0);

  /**
   * 체크해 둔 구절 **전부** (책|장|절 -> 본문·색).
   *
   * 예전에는 장을 넘기면 지워졌다 — 형광펜으로 칠해 놓고 다음 장에 갔다 오면
   * 칠한 자리가 사라지는 셈이었다. 이제는 서버에 저장해 둔 것을 들고 있다가
   * 그 장에 돌아오면 칠한 색이 그대로 보인다.
   */
  type Mark = { text: string; color: HighlightColor };
  const [savedMarks, setSavedMarks] = useState<Map<string, Mark>>(new Map());
  /** 체크해 둔 구절을 서버에서 다 받아 왔는가 (자동 색 바꾸기가 이걸 기다린다) */
  const [marksLoaded, setMarksLoaded] = useState(false);
  const markKey = (book: string, chapter: number, num: string | number) =>
    `${book}|${chapter}|${num}`;

  /** 지금 칠하는 형광펜 색 (마지막에 고른 색을 기억한다) */
  const [hlColor, setHlColor] = useState<HighlightColor>(() => defaultHighlight());

  /**
   * 아래 막대는 **이 장에서 실제로 뭔가를 눌렀을 때만** 올라오고,
   * **3초쯤 뒤 저절로 사라진다.**
   *
   * 말씀을 체크한다고 다 묵상을 쓰는 것은 아니다. 색만 칠하고 계속 읽는 쪽이
   * 훨씬 많은데, 막대가 계속 떠 있으면 읽는 화면을 내내 가린다.
   * 묵상을 쓰실 분은 본문 아래 '이 말씀으로 내 묵상 쓰기' 단추를 쓰시면 된다.
   */
  const [barOpen, setBarOpen] = useState(false);
  const barTimer = useRef<number | null>(null);
  const showBarAwhile = () => {
    setBarOpen(true);
    if (barTimer.current) window.clearTimeout(barTimer.current);
    barTimer.current = window.setTimeout(() => setBarOpen(false), 3000);
  };
  useEffect(() => () => {
    if (barTimer.current) window.clearTimeout(barTimer.current);
  }, []);

  /** 지금 보고 있는 장에서 체크된 구절 (번호 -> 본문·색) */
  const pickedVerses = React.useMemo(() => {
    const m = new Map<string, Mark>();
    const prefix = `${selectedBook.name}|${selectedChapter}|`;
    for (const [k, v] of savedMarks) {
      if (k.startsWith(prefix)) m.set(k.slice(prefix.length), v);
    }
    return m;
  }, [savedMarks, selectedBook.name, selectedChapter]);

  /** 절마다 무슨 색으로 칠할지 — 본문 그리는 쪽에 넘긴다 */
  const verseColors = React.useMemo(
    () => new Map([...pickedVerses].map(([num, m]) => [num, m.color] as const)),
    [pickedVerses]
  );

  /**
   * **지금 칠하는 색으로** 체크한 구절만.
   *
   * 묵상 쓰기와 복사는 이것만 가져간다. 두 번째로 읽을 때 지난번에 칠해 둔 것까지
   * 딸려 오면 "이번에 받은 말씀" 이 아니게 된다 — 1회독은 노랑, 2회독은 초록처럼
   * **색으로 회차를 가른다.**
   */
  const activeVerses = React.useMemo(() => {
    const m = new Map<string, Mark>();
    for (const [num, mark] of pickedVerses) if (mark.color === hlColor) m.set(num, mark);
    return m;
  }, [pickedVerses, hlColor]);

  /**
   * 이미 칠해 둔 장에 **다시 들어오면 색을 바꿔 준다.**
   * 지난번에 노랑으로 읽었으면 이번에는 초록으로 — 손으로 바꾸게 두면 그냥 덧칠하게 된다.
   * 이미 두 색이 섞여 있으면 어느 쪽이 '이번' 인지 알 수 없으므로 건드리지 않는다.
   */
  const autoColorKey = useRef<string>("");
  useEffect(() => {
    if (!marksLoaded) return;
    const key = `${selectedBook.name}|${selectedChapter}`;
    if (autoColorKey.current === key) return; // 한 장에 한 번만
    autoColorKey.current = key;
    const used = new Set([...pickedVerses.values()].map((m) => m.color));
    if (used.size !== 1) return;
    const was = [...used][0];
    setHlColor(was === "yellow" ? "green" : "yellow");
  }, [marksLoaded, selectedBook.name, selectedChapter, pickedVerses]);

  // 내가 체크해 둔 구절을 한 번 받아 둔다 (장을 옮겨 다녀도 다시 받지 않는다)
  useEffect(() => {
    if (!currentUser?.id) return;
    let alive = true;
    fetch(`/api/saved-verses/${currentUser.id}`)
      .then((r) => (r.ok ? r.json() : []))
      .then(
        (list: { book: string; chapter: number; verseNum: number; text: string; color?: string }[]) => {
          if (!alive || !Array.isArray(list)) return;
          const m = new Map<string, Mark>();
          for (const v of list) {
            m.set(markKey(v.book, v.chapter, v.verseNum), {
              text: v.text || "",
              // 색이 없던 시절에 체크해 둔 것은 노랑으로 본다
              color: isHighlightColor(v.color) ? v.color : "yellow"
            });
          }
          setSavedMarks(m);
          setMarksLoaded(true);
        }
      )
      .catch((e) => {
        console.error("체크한 구절을 불러오지 못했습니다:", e);
        if (alive) setMarksLoaded(true); // 못 받아 왔어도 색 바꾸기는 돌아야 한다
      });
    return () => {
      alive = false;
    };
  }, [currentUser?.id]);

  const togglePickedVerse = (num: string, body: string) => {
    const key = markKey(selectedBook.name, selectedChapter, num);
    const had = savedMarks.has(key);
    setSavedMarks((prev) => {
      const next = new Map(prev);
      if (had) next.delete(key);
      else next.set(key, { text: body, color: hlColor });
      return next;
    });
    showBarAwhile();

    // 눌러서 체크한 구절은 '말씀 체크리스트'에 남도록 서버에도 저장한다.
    if (currentUser?.id) {
      fetch("/api/saved-verses/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUser.id,
          book: selectedBook.name,
          chapter: selectedChapter,
          verseNum: Number(num),
          text: body,
          color: hlColor
        })
      }).catch((e) => console.error("말씀 체크 저장 실패:", e));
    }
  };

  /** 지금 칠하는 색으로 체크한 것을 지운다 (지난 회차에 칠한 것은 그대로 둔다) */
  const clearPickedVerses = () => {
    const entries = [...activeVerses.entries()];
    setSavedMarks((prev) => {
      const next = new Map(prev);
      for (const [num] of entries) next.delete(markKey(selectedBook.name, selectedChapter, num));
      return next;
    });
    setBarOpen(false);
    if (!currentUser?.id) return;
    for (const [num, mark] of entries) {
      fetch("/api/saved-verses/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUser.id,
          book: selectedBook.name,
          chapter: selectedChapter,
          verseNum: Number(num),
          text: mark.text
        })
      }).catch((e) => console.error("말씀 체크 해제 실패:", e));
    }
  };

  /**
   * 형광펜 색을 바꾼다 — **다음에 체크할 구절**부터 그 색이다.
   * 이미 칠해 둔 것은 그대로 둔다. 색이 곧 회차 표시라, 덧칠해 버리면
   * 1회독과 2회독을 가를 수가 없다.
   */
  const changeHighlightColor = (c: HighlightColor) => {
    setHlColor(c);
    setDefaultHighlight(c);
    showBarAwhile(); // 색을 고르는 동안에는 막대가 사라지지 않게 시간을 다시 준다
  };

  /** 고른 구절을 "3 본문..." 형태로, 번호 순서대로 이어붙인다. */
  const buildPickedText = (): string =>
    [...activeVerses.entries()]
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([num, m]) => `${num} ${m.text}`)
      .join("\n");

  // Checklist Modal Filter States
  const [checklistTab, setChecklistTab] = useState<'OT' | 'NT' | 'IN_PROGRESS'>('OT');

  useEffect(() => {
    if (currentUser?.id) {
      fetchUserProgress(currentUser.id);
    }
  }, [currentUser?.id]);

  // 통독 일정은 공동체 전체가 같아야 한다 — 오늘의 말씀 설정에 정해 둔 것을 그대로 쓴다
  useEffect(() => {
    fetch("/api/bible-plan")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setRjCommunity(
          rjNormalizeSettings({
            startDate: d.rjStartDate || "",
            readingDays: d.rjReadingDays,
            breaks: d.rjBreaks
          })
        );
      })
      .catch(() => { /* 못 받아오면 통독표가 아직 안 짜인 것으로 본다 */ });
  }, []);

  useEffect(() => {
    // Perform initial load if query or default is set
    if (initialQuery) {
      setQuery(initialQuery);
      handleSearchQuery(initialQuery);
      setPendingScroll(true); // 넘어오자마자 본문이 보이도록 화면을 내려준다
    } else if (!userProgress?.lastReadBook) {
      handleSearchQuery("요한복음 1장");
    }
  }, [initialQuery, queryNonce]);

  // 장이 바뀌면 본문을 맨 위부터 보여준다.
  // (안 그러면 옆으로 밀어 다음 장으로 넘어갔을 때 읽던 위치 그대로라 중간부터 보인다)
  useEffect(() => {
    if (verseBoxRef.current) verseBoxRef.current.scrollTop = 0;
  }, [result?.reference]);

  // 본문 상자를 화면 높이에 맞춰 늘린다 (번역본을 하나 더 얹으면 위가 두꺼워지므로 다시 잰다)
  useFillHeight(verseBoxRef, readerRef, [result?.reference, bibleVersions.length, loading]);

  // 본문이 로드되면 본문 영역으로 화면을 내리고, 선택한 절이 있으면 그 절 위치까지 맞춰준다.
  useEffect(() => {
    if (!pendingScroll || loading || !result) return;

    const timer = setTimeout(() => {
      readerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

      if (highlightVerse != null) {
        const box = verseBoxRef.current;
        const target = box?.querySelector<HTMLElement>(`[data-verse="${highlightVerse}"]`);
        if (box && target) {
          box.scrollTop += target.getBoundingClientRect().top - box.getBoundingClientRect().top - 16;
        }
      }
      setPendingScroll(false);
    }, 120);

    return () => clearTimeout(timer);
  }, [pendingScroll, loading, result, highlightVerse]);

  const fetchUserProgress = async (userId: string) => {
    setProgressLoading(true);
    try {
      const res = await fetch(`/api/bible-progress/${userId}`);
      if (res.ok) {
        const data: UserBibleProgress = await res.json();
        setUserProgress(data);
        setGoalTitle(data.goalTitle);
        setTargetChapters(data.targetChapters);
        setDailyTarget(data.dailyTarget);
        setPlanScope(scopeOf(data));
        setReadingDays(readingDaysOf(data));
        setStartBook(startBookOf(data));
        setPlanMode(
          data.planMode === "readingJesus" ? "readingJesus" : data.planMode === "wtbt" ? "wtbt" : "normal"
        );
        setRjFollow(data.rjFollow === "personal" ? "personal" : "community");
        setRjStartDate(data.rjStartDate || "");
        setRjReadingDays(
          Array.isArray(data.rjReadingDays) && data.rjReadingDays.length > 0
            ? data.rjReadingDays
            : [...RJ_DEFAULT_READING_DAYS]
        );
        setRjBreaks(Array.isArray(data.rjBreaks) ? data.rjBreaks : []);

        if (!initialQuery && data.lastReadBook && data.lastReadChapter) {
          const matchedBook = BIBLE_BOOKS.find(b => b.name === data.lastReadBook);
          if (matchedBook) {
            setSelectedBook(matchedBook);
            setSelectedChapter(data.lastReadChapter);
            handleSearchQuery(`${data.lastReadBook} ${data.lastReadChapter}장`);
          }
        }
      }
    } catch (err) {
      console.error("Failed to load user Bible progress:", err);
    } finally {
      setProgressLoading(false);
    }
  };

  /** 고른 번역본만 요청한다 — 안 보는 번역본을 받지 않아 응답이 가볍다 */
  const bibleSearchUrl = (q: string, versions: BibleVersionKey[]) => {
    const extra = versionsQueryParam(versions);
    return `/api/bible/search?query=${encodeURIComponent(q)}&versions=${encodeURIComponent(extra)}`;
  };

  const handleVersionsChange = (next: BibleVersionKey[]) => {
    setBibleVersions(next);
    saveSelectedVersions(next);
    // 새로 고른 번역본이 지금 받아둔 본문에 없으면 그때만 다시 받아온다
    const need = next.some(
      (k) => (k === "niv" && !result?.textNiv) || (k === "wm" && !result?.textWm)
    );
    if (need && result?.reference) {
      fetch(bibleSearchUrl(result.reference, next))
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d && d.text) setResult((prev) => (prev ? { ...prev, ...d } : d));
        })
        .catch((e) => console.error("번역본 불러오기 실패:", e));
    }
  };

  /**
   * 불러온 본문에 맞춰 현재 위치(권·장)를 맞춘다.
   * 이걸 해줘야 '이전 장 / 다음 장'이 지금 보고 있는 본문 기준으로 움직인다.
   * (전에는 검색으로 본문을 열면 위치가 북마크에 머물러 엉뚱한 장으로 넘어갔다)
   */
  const syncSelectionFromReference = (reference?: string) => {
    if (!reference) return;
    // '요한1서'처럼 다른 책 이름을 포함할 수 있으니 가장 긴 이름부터 맞춰본다
    const book = [...BIBLE_BOOKS]
      .sort((a, b) => b.name.length - a.name.length)
      .find((b) => reference.startsWith(b.name));
    if (!book) return;
    const m = reference.slice(book.name.length).match(/\d+/);
    if (!m) return;
    const chapter = Math.min(Math.max(1, Number(m[0])), book.chapters);
    setSelectedBook(book);
    setSelectedChapter(chapter);
  };

  /**
   * 새 본문을 불러온다.
   *
   * **보던 본문은 절대 지우지 않는다.** 예전에는 '이어서 읽기'나 장 선택을 누르는 순간
   * 화면의 성경이 통째로 사라졌다가 새로 나타나서, 껐다 켜진 것처럼 보였다.
   * 새 본문이 도착하면 그때 갈아 끼우고, 실패하면 보던 본문을 그대로 둔 채 알림만 띄운다.
   */
  const handleSearchQuery = async (searchStr: string) => {
    if (!searchStr.trim()) return;

    setLoading(true);
    setError("");
    setBarOpen(false); // 본문이 바뀌면 아래 막대는 닫는다 (칠해 둔 색은 그대로 남는다)

    try {
      const res = await fetch(bibleSearchUrl(searchStr.trim(), bibleVersions));
      const data = await res.json();

      if (res.ok) {
        setResult(data);
        syncSelectionFromReference(data.reference);
      } else {
        setError(data.error || "성경 본문을 불러오는데 실패했습니다.");
      }
    } catch (err) {
      setError("서버와의 연결이 원활하지 않습니다.");
    } finally {
      setLoading(false);
    }
  };

  // 특정 장의 절 개수를 서버에서 조회 (verse 그리드 생성용)
  const fetchVerseCount = async (book: BibleBookInfo, chapter: number) => {
    setNavVerseLoading(true);
    setNavVerseCount(null);
    try {
      const res = await fetch(bibleSearchUrl(`${book.name} ${chapter}장`, ["krv"]));
      const data = await res.json();
      if (res.ok) {
        if (Array.isArray(data.verseNumbers) && data.verseNumbers.length > 0) {
          setNavVerseCount(Math.max(...data.verseNumbers));
        } else if (typeof data.text === "string" && data.text.trim()) {
          // verseNumbers가 없을 때 본문에서 절 번호 추출
          const nums = data.text.split("\n")
            .map((l: string) => {
              const m = l.trim().match(/^(\d{1,3})\s/);
              return m ? parseInt(m[1], 10) : 0;
            })
            .filter((n: number) => n > 0);
          setNavVerseCount(nums.length > 0 ? Math.max(...nums) : null);
        }
      }
    } catch (err) {
      console.error("절 개수 조회 실패:", err);
    } finally {
      setNavVerseLoading(false);
    }
  };

  // 구약/신약 탭을 누르면 권·장·절 선택 팝업을 연다
  const openNavModal = (testament: 'OT' | 'NT') => {
    setNavTestament(testament);
    setNavStep('book');
    setNavBook(null);
    setNavChapter(null);
    setNavVerseCount(null);
    setShowNavModal(true);
  };

  // 네비게이터: 권 선택 → 장 선택 단계로
  const handleNavSelectBook = (book: BibleBookInfo) => {
    setNavBook(book);
    setNavChapter(null);
    setNavStep('chapter');
  };

  // 네비게이터: 장 선택 → 절 선택 단계로 (동시에 장 전체 본문을 미리 불러둠)
  const handleNavSelectChapter = (chapter: number) => {
    if (!navBook) return;
    setNavChapter(chapter);
    setNavStep('verse');
    fetchVerseCount(navBook, chapter);
    setHighlightVerse(null);
    handleSelectBookChapter(navBook, chapter);
  };

  // 네비게이터: 절 선택 → 팝업을 닫고, 장 전체 본문에서 그 절 위치로 이동
  const handleNavSelectVerse = (verse: number) => {
    if (!navBook || !navChapter) return;
    setHighlightVerse(verse);
    setShowNavModal(false);
    setPendingScroll(true);
    // 장 전체가 이미 로드된 경우 재조회 없이 스크롤만, 아니면 장 전체를 불러온다
    if (selectedBook.name !== navBook.name || selectedChapter !== navChapter) {
      handleSelectBookChapter(navBook, navChapter);
    }
  };

  const handleSelectBookChapter = (
    book: BibleBookInfo,
    chapter: number,
    verseNum: string = ""
  ) => {
    setSelectedBook(book);
    setSelectedChapter(chapter);
    const searchTarget = verseNum ? `${book.name} ${chapter}:${verseNum}` : `${book.name} ${chapter}장`;
    handleSearchQuery(searchTarget);

    // Save as last read location for current user
    if (currentUser?.id) {
      updateLastReadBookmark(book.name, chapter);
    }
  };

  const updateLastReadBookmark = async (bookName: string, ch: number) => {
    if (!currentUser?.id) return;
    try {
      const res = await fetch("/api/bible-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUser.id,
          lastReadBook: bookName,
          lastReadChapter: ch
        })
      });
      if (res.ok) {
        const updated: UserBibleProgress = await res.json();
        setUserProgress(updated);
      }
    } catch (err) {
      console.error("Failed to update last read bookmark:", err);
    }
  };

  const handleToggleChapterComplete = async (chapterKey: string) => {
    if (!currentUser?.id) return;
    try {
      const res = await fetch("/api/bible-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUser.id,
          toggleChapter: chapterKey
        })
      });

      if (res.ok) {
        const updated: UserBibleProgress = await res.json();
        setUserProgress(updated);
      }
    } catch (err) {
      console.error("Failed to toggle chapter completion:", err);
    }
  };

  /**
   * 통독 플랜 갈아 끼우기 — 일반통독 · 리딩지저스 · 어,성경(120·240).
   *
   * 목표 이름·장 수는 **건드리지 않는다**. 표를 따르는 동안에만 화면에서
   * 그 표 이름으로 보여주므로, 일반통독으로 되돌리면 원래 목표가 그대로 살아 있다.
   * **읽은 기록(completedChapters)도 그대로다** — 표만 바뀐다.
   */
  const switchPlanMode = async (table: ReadingTableId | null) => {
    if (!currentUser?.id) return;
    const next = table === null ? "normal" : table;
    if (next === planMode) return;

    // 눌렀을 때 바로 바뀌게 (저장은 뒤따라간다)
    setPlanMode(next);
    // 리딩지저스는 '왜 이렇게 읽는지' 를 모르면 그냥 남이 정해 준 표로만 보인다.
    // 처음 고른 그때 한 번만 세 장으로 말해 준다.
    if (table === "readingJesus" && !rjIntroSeen()) setShowRjIntro(true);
    setSwitchingMode(true);
    try {
      const res = await fetch("/api/bible-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: currentUser.id, planMode: next })
      });
      if (res.ok) {
        const updated: UserBibleProgress = await res.json();
        setUserProgress(updated);
      }
    } catch (err) {
      console.error("통독 방식 저장 실패:", err);
    } finally {
      setSwitchingMode(false);
    }
  };

  /** 내 통독 일정을 저장한다 (공동체 일정을 따르기로 한 경우에도 그 선택을 남긴다) */
  const saveRjPlan = async (follow: "community" | "personal") => {
    if (!currentUser?.id) return;
    setRjFollow(follow);
    setSavingRjPlan(true);
    try {
      const res = await fetch("/api/bible-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUser.id,
          rjFollow: follow,
          rjStartDate,
          rjReadingDays,
          rjBreaks: rjBreaks.filter((b) => b.from && b.to)
        })
      });
      if (res.ok) {
        const updated: UserBibleProgress = await res.json();
        setUserProgress(updated);
        setShowRjMyPlanModal(false);
      }
    } catch (err) {
      console.error("통독 일정 저장 실패:", err);
    } finally {
      setSavingRjPlan(false);
    }
  };

  /** 지금 공동체 일정을 고치기 화면에 올려 둔다 (관리자가 이어서 고칠 수 있게) */
  const loadCommunityIntoForm = () => {
    if (!rjCommunity) return;
    setRjStartDate(rjCommunity.startDate);
    setRjReadingDays([...rjCommunity.readingDays]);
    setRjBreaks(rjCommunity.breaks.map((b) => ({ ...b })));
  };

  /**
   * 관리자가 이 일정을 **공동체 전체 일정**으로 정한다.
   *
   * 이 하나로 두 가지가 함께 정해진다:
   *  ① 공동체 일정을 따르는 모든 지체의 통독표
   *  ② <오늘의 말씀> 자동 공지 — 그날 읽을 본문 전체가 매일 아침 올라간다
   */
  const saveCommunityRjPlan = async () => {
    if (currentUser?.role !== "admin") return;
    if (!rjStartDate) {
      setRjAdminMessage("시작날을 먼저 정해 주세요.");
      return;
    }
    setSavingCommunityRj(true);
    setRjAdminMessage("");
    try {
      const res = await fetch("/api/bible-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "readingJesus",
          active: true,
          rjStartDate,
          rjReadingDays,
          rjBreaks: rjBreaks.filter((b) => b.from && b.to)
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "저장하지 못했습니다.");
      }
      const plan = await res.json();
      setRjCommunity(
        rjNormalizeSettings({
          startDate: plan.rjStartDate || "",
          readingDays: plan.rjReadingDays,
          breaks: plan.rjBreaks
        })
      );

      // 정한 사람도 공동체 일정을 따르는 것으로 맞춰 둔다
      if (currentUser?.id) {
        const mine = await fetch("/api/bible-progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: currentUser.id, rjFollow: "community" })
        });
        if (mine.ok) setUserProgress(await mine.json());
      }
      setRjFollow("community");
      setRjAdminMessage("공동체 전체 일정으로 정했습니다. 오늘의 말씀도 이 통독표대로 올라갑니다.");
    } catch (e: any) {
      setRjAdminMessage(e?.message || "저장하지 못했습니다.");
    } finally {
      setSavingCommunityRj(false);
    }
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser?.id) return;

    setSavingGoal(true);
    try {
      const res = await fetch("/api/bible-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUser.id,
          goalTitle: goalTitle.trim(),
          targetChapters: Number(targetChapters),
          dailyTarget: Number(dailyTarget),
          planScope,
          readingDays,
          planStartBook: startBook
        })
      });

      if (res.ok) {
        const updated: UserBibleProgress = await res.json();
        setUserProgress(updated);
        setShowGoalModal(false);
      }
    } catch (err) {
      console.error("Failed to save goal:", err);
    } finally {
      setSavingGoal(false);
    }
  };

  // 고른 번역본의 본문을 순서대로 담는다 (없는 번역본은 빼고 안내한다)
  const textOf = (k: BibleVersionKey) =>
    k === "krv" ? result?.text : k === "wm" ? result?.textWm : result?.textNiv;

  const versionPanes = bibleVersions
    .filter((k) => !!textOf(k)?.trim())
    .map((k) => ({ key: k, text: textOf(k) as string }));

  const missingVersions = bibleVersions
    .filter((k) => !textOf(k)?.trim())
    .map((k) => BIBLE_VERSIONS.find((v) => v.key === k)?.label || k);

  // 이전/다음 장 — 책의 처음·끝에서는 앞뒤 권으로 이어진다
  const bookIndex = BIBLE_BOOKS.findIndex((b) => b.id === selectedBook.id);
  const prevTarget =
    selectedChapter > 1
      ? { book: selectedBook, chapter: selectedChapter - 1, isNewBook: false }
      : bookIndex > 0
      ? { book: BIBLE_BOOKS[bookIndex - 1], chapter: BIBLE_BOOKS[bookIndex - 1].chapters, isNewBook: true }
      : null;
  const nextTarget =
    selectedChapter < selectedBook.chapters
      ? { book: selectedBook, chapter: selectedChapter + 1, isNewBook: false }
      : bookIndex >= 0 && bookIndex < BIBLE_BOOKS.length - 1
      ? { book: BIBLE_BOOKS[bookIndex + 1], chapter: 1, isNewBook: true }
      : null;

  // 옆으로 밀어서 장 넘기기 — 버튼을 누르지 않아도 된다.
  // dir: 1 = 다음 장(새 본문이 오른쪽에서 들어옴), -1 = 이전 장
  const goToChapter = (
    target: { book: BibleBookInfo; chapter: number } | null,
    dir: 1 | -1 | 0 = 0
  ) => {
    if (!target) return;
    setHighlightVerse(null);
    setBarOpen(false);
    setSlideDir(dir);
    // 장을 넘기면 '이어서 읽기'를 누른 것처럼 본문을 화면에 맞춰 주고 1절부터 보여준다.
    // (본문 상자의 스크롤은 아래 result.reference 효과가 맨 위로 되돌린다)
    setPendingScroll(true);
    // 새 본문이 도착할 때까지 지금 본문을 그대로 둔다 (화면이 깜빡이지 않게)
    handleSelectBookChapter(target.book, target.chapter);
  };

  /**
   * 이 화면 어디를 누르든 '이어서 읽기'를 누른 것처럼 화면을 성경 본문에 딱 맞춘다.
   *
   * 두 가지는 건드리지 않는다.
   *  ① 버튼·입력칸을 누른 경우 — 그 버튼이 할 일을 방해하지 않는다
   *  ② 팝업(.fixed) 안을 누른 경우 — 뒤쪽 화면이 움직이면 안 된다
   * 이미 맞아 있으면 아무것도 하지 않는다 (절을 고를 때마다 화면이 움직이면 성가시다).
   */
  /** 체크한 구절을 "요한복음 3장 16절" + 본문 꼴로 복사판에 담는다 */
  const copyPicked = async (): Promise<boolean> => {
    if (!result || activeVerses.size === 0) return false;
    const refs = buildVerseReference(result.reference, activeVerses.keys());
    return copyText(`${refs}\n\n${buildPickedText()}`);
  };

  const alignReader = (e?: React.MouseEvent) => {
    const hit = e?.target as HTMLElement | undefined;
    if (hit?.closest?.("button, a, input, select, textarea, label, .fixed")) return;
    // 구절을 고르는 것은 '화면을 맞춰 달라'는 뜻이 아니다 — 읽던 자리에 그대로 둔다
    if (hit?.closest?.("[data-verse]")) return;
    const el = readerRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    if (top >= -6 && top <= 28) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /** 고른 구절(없으면 본문 앞부분)을 묵상 쓰기로 넘긴다 — 아래 단추와 막대가 함께 쓴다 */
  const writeWithPicked = () => {
    if (!result || !onSelectVerseForMeditation) return;
    const picked = buildPickedText();
    // 장까지 함께 남긴다 ("마가복음 1장 3,5절")
    const refs = buildVerseReference(result.reference, activeVerses.keys());
    // 지금 보고 있는 번역본을 그대로 넘긴다
    onSelectVerseForMeditation(refs, picked || (versionPanes[0]?.text || result.text).slice(0, 200));
  };

  const { swipeHandlers, justSwiped, dragRef } = useSwipe({
    onSwipeLeft: () => goToChapter(nextTarget, 1),
    onSwipeRight: () => goToChapter(prevTarget, -1),
    canSwipeLeft: !!nextTarget,
    canSwipeRight: !!prevTarget
  });

  /** 민 동작이었다면 절이 선택되지 않게 한 번 걸러낸다 */
  const handleVerseTap = (num: string, body: string) => {
    if (justSwiped()) return;
    togglePickedVerse(num, body);
  };

  /**
   * 이번 주 계획.
   * 하루 밀리면 다음 칸이 저절로 당겨진다 (자세한 규칙은 lib/readingPlan.ts).
   */
  const weeklyPlan = React.useMemo(() => buildWeeklyPlan(userProgress), [userProgress]);

  /** 지금 따르고 있는 통독표 (일반통독이면 null) */
  const myTable = React.useMemo(() => {
    const id = tableIdOf(planMode === "normal" ? null : planMode);
    return id ? readingTable(id) : null;
  }, [planMode]);
  /** 통독표를 따르는 중인가 */
  const isRJ = !!myTable;
  /** 리딩지저스를 따르는 중인가 — 여섯 걸음 안내는 이 플랜에만 붙는다 */
  const isReadingJesus = myTable?.id === "readingJesus";

  /** 리딩지저스 여정 지도 창 */
  const [showRjJourney, setShowRjJourney] = useState(false);
  /** 리딩지저스를 처음 고른 그때 한 번 뜨는 안내 */
  const [showRjIntro, setShowRjIntro] = useState(false);


  /**
   * 화면 제목 — 따르는 플랜을 제목이 그대로 말해 준다.
   * (색으로 가르는 것보다 글자가 분명하다)
   */
  const readerTitle = !myTable
    ? "성경 통독"
    : myTable.id === "readingJesus"
    ? "리딩 성경 통독"
    : "어성경 통독";


  /** 읽은 장 모음 — 리딩지저스 표에서 완료 표시를 붙이는 데 쓴다 */
  const completedSet = React.useMemo(
    () => new Set(userProgress?.completedChapters || []),
    [userProgress?.completedChapters]
  );

  /** 내가 정한 일정 (다 갖춰지지 않았으면 null) */
  const rjPersonal = React.useMemo(
    () => rjNormalizeSettings({ startDate: rjStartDate, readingDays: rjReadingDays, breaks: rjBreaks }),
    [rjStartDate, rjReadingDays, rjBreaks]
  );

  /**
   * 실제로 쓰는 일정.
   * 고른 쪽이 아직 비어 있으면 다른 쪽으로 메운다 — 화면이 빈 채로 남지 않게.
   */
  const rjSettings = rjFollow === "personal" ? rjPersonal || rjCommunity : rjCommunity || rjPersonal;
  /** 화면에 "지금 무엇을 따르는 중"이라고 적을지 */
  const rjFollowingCommunity = rjSettings !== null && rjSettings === rjCommunity;

  /** 통독표를 달력에 얹은 것 (270일치) */
  const rjSchedule = React.useMemo(
    () => buildTableSchedule(myTable, rjSettings),
    [myTable, rjSettings]
  );
  /** 이번 주 월~일 */
  const rjRows = React.useMemo(
    () => rjWeekRows(rjSchedule, rjSettings, new Date(), completedSet),
    [rjSchedule, rjSettings, completedSet]
  );
  const rjToday = React.useMemo(
    () => rjDayOn(rjSchedule, rjDateKey(new Date())),
    [rjSchedule]
  );
  /**
   * 오늘 읽는 곳이 여섯 걸음 중 몇 권인가.
   * 오늘 읽을 분량의 **첫 책**을 본다. 쉬는 날이라 오늘 분량이 없으면
   * 마지막으로 읽던 곳을 본다 — 쉬는 날에 띠가 사라지면 오히려 이상하다.
   * 둘 다 없으면(일정을 아직 안 정했거나 한 장도 안 읽었으면) 첫 걸음으로 둔다.
   */
  const rjVolume = React.useMemo(() => {
    if (!isReadingJesus) return null;
    const todayBook = rjToday?.entry.ranges[0]?.[0];
    return volumeOfBook(todayBook || userProgress?.lastReadBook || "창세기");
  }, [isReadingJesus, rjToday, userProgress?.lastReadBook]);

  // 전체 스케줄의 주 묶음 — 두 표 모두 '몇째 주' 를 갖고 있어 그대로 묶으면 된다
  const rjBlocks = React.useMemo(() => rjWeekBlocks(rjSchedule), [rjSchedule]);
  const rjFinish = React.useMemo(() => rjFinishDate(rjSchedule), [rjSchedule]);
  /** 이번 주가 몇째 주인지 (전체 스케줄에서 표시하고 그리로 스크롤한다) */
  const rjCurrentWeek = React.useMemo(() => {
    const todayKey = rjDateKey(new Date());
    // 오늘(또는 다음 읽는 날)이 들어 있는 묶음을 찾는다 — 어느 표든 같은 방법으로 센다
    const block = rjBlocks.find((b) => b.days.some((d) => d.dateKey >= todayKey));
    return block?.week ?? 0;
  }, [rjBlocks]);

  // 전체 스케줄을 열면 이번 주가 바로 눈에 들어오게 내려 준다
  useEffect(() => {
    if (!showRjScheduleModal) return;
    const t = setTimeout(() => rjCurrentWeekRef.current?.scrollIntoView({ block: "start" }), 60);
    return () => clearTimeout(t);
  }, [showRjScheduleModal, rjCurrentWeek]);

  const bookInfoOf = (name: string) => BIBLE_BOOKS.find((b) => b.name === name) || null;

  /** 통독표의 한 줄을 눌러 그날 첫 장으로 넘어간다 */
  const startRjRow = (chapters: RJChapter[]) => {
    const first = chapters[0];
    const book = first && bookInfoOf(first.book);
    if (!book) return;
    setShowRjScheduleModal(false);
    setShowProgressModal(false);
    setHighlightVerse(null);
    setPendingScroll(true);
    handleSelectBookChapter(book, first.chapter);
  };

  /** 계획의 한 줄을 눌러 그 본문으로 바로 넘어간다 */
  const startPlanRow = (chapters: { book: BibleBookInfo; chapter: number }[]) => {
    const first = chapters[0];
    if (!first) return;
    setShowProgressModal(false);
    setHighlightVerse(null);
    setPendingScroll(true);
    handleSelectBookChapter(first.book, first.chapter);
  };

  // Calculate current chapter key
  const currentChapterKey = `${selectedBook.name} ${selectedChapter}장`;
  const isCurrentChapterCompleted = userProgress?.completedChapters?.includes(currentChapterKey) || false;

  // Calculate Progress Stats
  const completedCount = userProgress?.completedChapters?.length || 0;
  // 리딩지저스 모드에서는 통독표가 정한 분량이 곧 목표다 (목표 장 수 설정이 필요 없다)
  const targetCount = myTable
    ? myTable.totalChapters
    : userProgress?.targetChapters || TOTAL_BIBLE_CHAPTERS;
  const goalTitleShown = myTable ? myTable.goalTitle : userProgress?.goalTitle || "1년 1독";
  const progressPercent = Math.min(100, Math.round((completedCount / targetCount) * 100));

  return (
    // 화면 어디를 눌러도 성경이 화면에 맞춰진다 (버튼·팝업은 제외 — alignReader 참고)
    <div onClick={alignReader}>
      {/*
        앞·뒤 두 장으로 나뉜 화면 (2026-12-19, 사용자 캡처대로).
        - 뒤 장: 성경통독 — 옅은 바탕색. 진행률·마지막 읽은 곳을 흰 상자 하나에, 구약/신약은 작게.
        - 앞 장: 말씀 — 흰 바탕, 둥근 윗모서리 + 위로 번지는 옅은 그림자로 뒤 장 위에 겹쳐 얹힌다.
        통독 쪽과 말씀 쪽이 한눈에 갈리도록, 그리고 통독 쪽이 자리를 덜 차지하도록.
      */}
      {/* 뒤 장 — 바탕색을 화면 좌우 끝과 흰 시트 머리(모바일)까지 깐다. 둥근 윗모서리는 시트와 같은 22px */}
      <div className="space-y-3">
        {/* 제목 — 작은 줄(무엇을 · 오늘 어디까지) + 큰 두 줄 (2026-12-20 레이아웃 B) */}
        <div className="px-0.5">
          <p className="text-xs font-semibold text-[#8C8799] truncate">
            {/* 표를 따를 때는 큰 제목이 이미 플랜 이름을 말하니 앞머리를 뺀다 */}
            {!myTable && `${readerTitle} · `}
            {myTable
              ? `${myTable.goalTitle} · ${
                  rjToday
                    ? tableDayLabel(myTable, rjToday.index, rjToday.entry)
                    : rjSchedule.length === 0
                    ? "일정이 아직 정해지지 않았습니다"
                    : "오늘은 쉬는 날"
                }`
              : goalTitleShown}
          </p>
          <h2 className="mt-1.5 text-2xl font-extrabold text-[#0C3B2E] leading-snug break-keep">
            {myTable ? `${myTable.short},` : `하루 ${userProgress?.dailyTarget || 3}장,`}
            <br />
            말씀을 삶으로
          </h2>
        </div>

        {/*
          통독 상자 하나 (2026-12-20, 사용자 요청: "한 박스 안에, 굉장히 심플하게, 딱 알기 쉽게").
          위에서부터: 플랜 칩 → 진행률 → (리딩지저스 권 띠) → 이어서 읽기 → 구약/신약.
          누르는 자리와 하는 일은 예전 그대로다:
            칩 → switchPlanMode (예전 플랜 고르기 창과 같은 함수, 읽은 기록 그대로)
            진행률 → 통독 설정 창 / 권 띠 → 여정 지도 / 읽던 장 → 이어서 읽기 / 구약·신약 → 권 고르기
        */}
        <div className="grad-forest text-white rounded-[22px] p-4 space-y-3.5">
          {currentUser && (
            <>
              {/* 플랜 칩 */}
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
                {([
                  { id: null as ReadingTableId | null, label: "일반 통독" },
                  ...READING_TABLE_LIST.map((t) => ({
                    id: t.id as ReadingTableId | null,
                    label: t.short.length > 6 ? t.short.replace(/\s/g, "").slice(0, 3) : t.short
                  }))
                ]).map((opt) => {
                  const on = (myTable?.id || null) === opt.id;
                  return (
                    <button
                      key={opt.id || "normal"}
                      type="button"
                      disabled={switchingMode}
                      onClick={() => switchPlanMode(opt.id)}
                      className={`shrink-0 px-3 py-1 rounded-full text-2xs sm:text-xs font-bold whitespace-nowrap transition cursor-pointer disabled:opacity-60 ${
                        on ? "bg-[#6DCCB0] text-white" : "bg-white/10 text-white/60 hover:bg-white/15"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* 진행률 — 한 줄 */}
              <button
                type="button"
                onClick={() => setShowProgressModal(true)}
                className="w-full flex items-center gap-2.5 text-left cursor-pointer transition hover:opacity-90"
              >
                <span className="text-2xl font-black tabular-nums leading-none shrink-0">{progressPercent}%</span>
                <span className="flex-1 min-w-0">
                  <span className="block bg-white/15 rounded-full h-1.5 overflow-hidden">
                    <span
                      className="block bg-[#6DCCB0] h-full rounded-full transition-all duration-500"
                      style={{ width: `${Math.max(2, progressPercent)}%` }}
                    />
                  </span>
                  <span className="block mt-1 text-2xs font-semibold text-white/50 tabular-nums truncate">
                    {goalTitleShown} · {completedCount} / {targetCount}장
                  </span>
                </span>
                <Settings size={16} className="text-white/50 shrink-0" />
              </button>

              {/* 지금 읽는 곳이 여섯 걸음 중 어디인지 — 리딩지저스에만 붙는다 */}
              {rjVolume && (
                <button
                  type="button"
                  onClick={() => setShowRjJourney(true)}
                  className="w-full flex items-center gap-2.5 text-left cursor-pointer transition hover:opacity-90"
                >
                  <span
                    className="w-[26px] h-[26px] rounded-full flex items-center justify-center text-white text-[10px] font-black shrink-0 leading-none"
                    style={{ background: volumeColor(rjVolume.no) }}
                  >
                    {rjVolume.no}권
                  </span>
                  <span className="flex-1 min-w-0 text-xs font-bold truncate">{rjVolume.title}</span>
                  <ChevronRight size={15} className="text-white/50 shrink-0" />
                </button>
              )}

              {/* 마지막에 읽던 곳 → 이어서 읽기 */}
              <button
                type="button"
                onClick={() => {
                  const book = BIBLE_BOOKS.find(b => b.name === (userProgress?.lastReadBook || "창세기")) || BIBLE_BOOKS[0];
                  setHighlightVerse(null);
                  setPendingScroll(true);
                  handleSelectBookChapter(book, userProgress?.lastReadChapter || 1);
                }}
                className="w-full flex items-center justify-between gap-2 border-t border-white/10 pt-3 text-left cursor-pointer transition hover:opacity-90"
              >
                <strong className="min-w-0 text-sm font-bold truncate">
                  {userProgress?.lastReadBook || "창세기"} {userProgress?.lastReadChapter || 1}장
                </strong>
                <span className="shrink-0 flex items-center gap-0.5 text-xs font-bold text-[#6DCCB0]">
                  이어서 읽기
                  <ChevronRight size={14} />
                </span>
              </button>
            </>
          )}

          {/* 구약 / 신약 — 누르면 권·장·절 선택 팝업이 열린다 */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => openNavModal('OT')}
              className="flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-[#F8F1E4] text-[#231E32] text-xs sm:text-sm font-bold transition cursor-pointer hover:brightness-[0.97]"
            >
              구약 <span className="font-semibold opacity-50">39권</span>
            </button>
            <button
              type="button"
              onClick={() => openNavModal('NT')}
              className="flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-[#CDEFE3] text-[#231E32] text-xs sm:text-sm font-bold transition cursor-pointer hover:brightness-[0.97]"
            >
              신약 <span className="font-semibold opacity-50">27권</span>
            </button>
          </div>
        </div>
      </div>

      {/* 말씀 — 위 통독 영역 바로 아래, 흰 바탕 그대로 (시안 B: 앞·뒤 장 없이 한 장) */}
      <div className="mt-6">
      <div ref={readerRef} className="scroll-mt-4" />
      <AnimatePresence mode="wait">
        {/* 처음 불러올 때만 보여준다. 장을 넘길 때는 보던 본문을 그대로 두어야 깜빡이지 않는다 */}
        {loading && !result && (
          <div className="bg-white rounded-[32px] p-4 sm:p-6 py-12 text-center shadow-sm">
            <Loader className="animate-spin text-[#4A6B57] mx-auto mb-3" size={32} />
            <p className="text-sm font-bold text-[#0C3B2E]">성경 본문을 불러오고 있습니다...</p>
            <p className="text-xs text-[#6F8377] mt-1">1절부터 그 장의 마지막 절까지 전체 구절을 준비 중입니다.</p>
          </div>
        )}

        {!loading && error && (
          <div className="bg-[#FDF3F3] rounded-3xl sm:rounded-[32px] p-4 sm:p-6 text-center text-[#7A1913] text-xs sm:text-sm font-bold space-y-3">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => handleSearchQuery(query || `${selectedBook.name} ${selectedChapter}장`)}
              className="px-4 py-2 bg-[#0C3B2E] text-white rounded-3xl text-xs font-bold hover:bg-[#4A6B57] transition cursor-pointer inline-flex items-center gap-1.5 shadow-sm"
            >
              <RefreshCw size={14} />
              <span>성경 본문 다시 불러오기</span>
            </button>
          </div>
        )}

        {/* 불러오는 중에도 카드를 그대로 둔다. 카드가 사라졌다 나타나면 화면이 껐다 켜진 것처럼 보인다 */}
        {result && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-4"
          >
            {/* Chapter Content — 시안의 .scripture-block: 제목은 상자 밖, 본문은 위 nav-card와
                떨어뜨려 "여기부터는 본문"임을 구별한다. 별도 흰 카드로 감싸지 않는다. */}
            <div className="space-y-2.5 sm:space-y-4 mt-3.5">
              {/* 장 제목 + 번역본 고르기 한 줄 (좁으면 번역본이 아랫줄로 내려간다) */}
              <div className="flex items-center justify-between gap-x-3 gap-y-2 flex-wrap">
                <h3 className="text-base sm:text-xl font-bold whitespace-nowrap text-[#0C3B2E] flex items-center gap-2">
                  {result.reference}
                  {/* 새 장을 받아오는 동안에도 보던 본문은 그대로 두고, 여기서만 알려준다 */}
                  {loading && (
                    <span className="flex items-center gap-1 text-2xs font-bold text-[#6F8377]">
                      <Loader className="animate-spin" size={12} />
                      불러오는 중
                    </span>
                  )}
                </h3>

                {/* 번역본 고르기 — 최대 두 개까지 대조 */}
                <BibleVersionPicker compact selected={bibleVersions} onChange={handleVersionsChange} />
              </div>

              {/* 말씀 본문 — 박스 없이 흰 배경에 그대로 놓인다 */}
              <div
                ref={verseBoxRef}
                // 이 상자는 스스로 좌우 밀기를 쓴다(장 넘기기).
                // 바깥의 탭 넘김이 같이 반응하지 않도록 표시해 둔다.
                data-no-tab-swipe
                {...swipeHandlers}
                // pan-y 로 두면 세로 훑기는 브라우저가 그대로 처리하고,
                // 가로로 미는 동작만 우리가 받아 장을 넘길 수 있다
                style={{ touchAction: "pan-y" }}
                // 높이는 useFillHeight 가 화면에 맞춰 넣어 준다 (숫자를 박지 않는다).
                // 좌우 여백(px-1.5)은 칠한 자리가 상자 밖으로 삐져나가 잘리지 않게 하려는 것.
                className="scripture-font py-2 px-1.5 overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-thumb-slate-200"
              >
                {/* 바깥층: 손가락을 따라 밀린다 (놓으면 제자리로 튕겨 돌아온다) */}
                <div ref={dragRef} style={{ willChange: "transform" }}>
                  {/* 안층: 장이 바뀌면 밀어낸 쪽 반대편에서 미끄러져 들어온다.
                      key 가 바뀌면 새로 그려지므로 사라졌다 나타나는 빈 시간이 없다 */}
                  <motion.div
                    key={result.reference}
                    initial={{ opacity: 0, x: slideDir * 56 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ type: "spring", stiffness: 420, damping: 34, mass: 0.6 }}
                  >
                    <DualBibleText
                      panes={versionPanes}
                      highlightVerse={highlightVerse}
                      selectedVerses={new Set(pickedVerses.keys())}
                      verseColors={verseColors}
                      onToggleVerse={handleVerseTap}
                    />
                    {missingVersions.length > 0 && (
                      <p className="mt-3 text-xs text-[#072A20] bg-[#F5F5F5] rounded-xl p-2">
                        이 본문은 {missingVersions.join(", ")} 데이터가 없어 함께 표시하지 못했습니다.
                      </p>
                    )}
                  </motion.div>
                </div>
              </div>

              {/* 고른 구절이 있는 동안 화면 아래에 떠 있는 막대 */}
              {onSelectVerseForMeditation && (
                <PickedVerseBar
                  count={barOpen ? activeVerses.size : 0}
                  color={hlColor}
                  onColor={changeHighlightColor}
                  onClear={clearPickedVerses}
                  onWrite={writeWithPicked}
                  onCopy={copyPicked}
                />
              )}

              {/* 처음 오신 분께 한 번만 — 옆으로 밀면 장이 넘어간다는 것 */}
              <div className="relative h-0">
                <CoachMark
                  id="bible-swipe"
                  show={!loading && !!result}
                  gesture="swipe"
                  className="absolute bottom-3 left-0 right-0"
                  text={
                    <>
                      손가락으로 <b style={{ color: "#FFD470" }}>옆으로 밀면</b> 다음 장으로
                      넘어갑니다
                    </>
                  }
                />
              </div>

              {/* 고른 구절 안내와 해제는 아래 막대가 맡는다 */}

              {/*
                본문 아래 단추들 — 2026-12-20 레이아웃 B (사용자 요청 "상단과 같이, 조금 달라지게").
                이전/다음은 한 줄 두 칸 알약, 완료 체크·묵상 쓰기는 오늘말씀처럼 카드 두 장.
                누르면 하는 일은 그대로다 (goToChapter / handleToggleChapterComplete / writeWithPicked).
              */}
              <div className="pt-3 border-t border-[#E3E9E2] space-y-3">
                {(prevTarget || nextTarget) && (
                  <div className="grid grid-cols-2 gap-2">
                    {prevTarget ? (
                      <button
                        type="button"
                        onClick={() => goToChapter(prevTarget, -1)}
                        className="min-w-0 flex items-center justify-center gap-1 px-3 py-2.5 rounded-full border-[1.5px] border-[#D9D6E0] text-[#0C3B2E] font-bold text-xs transition cursor-pointer hover:bg-[#F5F5F5] font-sans"
                      >
                        <ChevronLeft size={15} className="shrink-0" />
                        <span className="truncate">
                          {prevTarget.isNewBook
                            ? `이전 권 ${prevTarget.book.name} ${prevTarget.chapter}장`
                            : `이전 장 ${prevTarget.chapter}장`}
                        </span>
                      </button>
                    ) : (
                      <span />
                    )}
                    {nextTarget ? (
                      <button
                        type="button"
                        onClick={() => goToChapter(nextTarget, 1)}
                        className="min-w-0 flex items-center justify-center gap-1 px-3 py-2.5 rounded-full bg-[#231E32] text-white font-bold text-xs transition cursor-pointer hover:brightness-125 font-sans"
                      >
                        <span className="truncate">
                          {nextTarget.isNewBook
                            ? `다음 권 ${nextTarget.book.name} ${nextTarget.chapter}장`
                            : `다음 장 ${nextTarget.chapter}장`}
                        </span>
                        <ChevronRight size={15} className="shrink-0" />
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  {/* 이 장 통독 완료 — 오늘말씀의 '읽음 체크' 카드와 같은 꼴 */}
                  {currentUser && (
                    <button
                      type="button"
                      onClick={() => handleToggleChapterComplete(currentChapterKey)}
                      aria-pressed={isCurrentChapterCompleted}
                      className={`relative text-left rounded-[20px] p-4 min-h-[108px] flex flex-col cursor-pointer transition font-sans ${
                        isCurrentChapterCompleted
                          ? "bg-[#231E32] text-white"
                          : "bg-[#F8F1E4] text-[#231E32] hover:brightness-[0.98]"
                      }`}
                    >
                      <span
                        className={`absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center ${
                          isCurrentChapterCompleted ? "bg-[#6DCCB0] text-white" : "bg-white/80 text-[#BDB8C7]"
                        }`}
                      >
                        <Check size={16} strokeWidth={3} />
                      </span>
                      <span className="mt-auto text-sm font-extrabold break-keep">
                        {isCurrentChapterCompleted ? "이 장 통독 완료!" : "이 장 다 읽었어요"}
                      </span>
                      <span
                        className={`text-xs font-bold mt-0.5 ${
                          isCurrentChapterCompleted ? "text-[#6DCCB0]" : "text-[#8C8799]"
                        }`}
                      >
                        {isCurrentChapterCompleted ? "체크했어요" : "누르면 완료 체크"}
                      </span>
                    </button>
                  )}

                  {/* 이 말씀으로 묵상 쓰기 — 민트 카드 */}
                  {onSelectVerseForMeditation && (
                    <button
                      type="button"
                      onClick={writeWithPicked}
                      className={`relative text-left rounded-[20px] p-4 min-h-[108px] flex flex-col bg-[#E3F5EF] text-[#231E32] cursor-pointer transition hover:brightness-[0.98] font-sans ${
                        currentUser ? "" : "col-span-2"
                      }`}
                    >
                      <span className="absolute top-3 right-3 w-8 h-8 rounded-full bg-[#6DCCB0] text-white flex items-center justify-center">
                        <Send size={14} />
                      </span>
                      <span className="mt-auto text-sm font-extrabold break-keep">
                        {activeVerses.size > 0 ? `체크한 ${activeVerses.size}구절로` : "이 말씀으로"}
                      </span>
                      <span className="text-xs font-bold mt-0.5 text-[#2E9C7D]">묵상 쓰기</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* 본문 아래에는 아무것도 두지 않는다.
                '오늘의 통독 실천 제안'(2026-08-31)에 이어 리딩지저스 '두 질문'도 뺐다
                (2026-09-16) — 읽는 화면에서 말씀 아래에 설명이 붙으면 거슬린다.
                리딩지저스를 어떻게 읽는지는 처음 고를 때 세 장(RjIntro)과
                권 띠를 누르면 열리는 여정 지도(RjJourney)가 이미 말해 준다. */}
          </motion.div>
        )}
      </AnimatePresence>
      </div>

      {/* 리딩지저스 여정 지도 — 권 띠를 누르면 열린다 */}
      {showRjJourney && (
        <RjJourney current={rjVolume} onClose={() => setShowRjJourney(false)} />
      )}
      {/* 리딩지저스를 처음 고른 그때 한 번 */}
      {showRjIntro && <RjIntro onClose={() => setShowRjIntro(false)} />}

      {/* 성경 선택 팝업 (권 → 장 → 절) */}
      {/*
        통독 플랜 고르기.
        표가 늘어도 이 창만 길어질 뿐 화면 머리는 단추 하나로 깔끔하게 남는다.
      */}
      <ModalPortal>
        <AnimatePresence>
          {showPlanPicker && (
            <div
              className="fixed inset-0 bg-black/50 z-[70] flex items-end sm:items-center justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[calc(env(safe-area-inset-top)+1rem)]"
              onClick={() => setShowPlanPicker(false)}
            >
              <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 24 }}
                transition={{ duration: 0.18 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-[28px] w-full max-w-sm p-4 sm:p-5 shadow-2xl max-h-[85vh] overflow-y-auto"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold text-[#0C3B2E]">통독 플랜</h3>
                    <p className="text-2xs text-[#6F8377] mt-0.5 leading-relaxed break-keep">
                      골라도 읽은 기록은 그대로 남습니다. 언제든 되돌리실 수 있습니다.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPlanPicker(false)}
                    className="w-8 h-8 rounded-full bg-[#F9F9F9] text-[#6F8377] flex items-center justify-center shrink-0 cursor-pointer"
                    aria-label="닫기"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="mt-3.5 space-y-2">
                  {([
                    {
                      id: null as ReadingTableId | null,
                      title: "일반 통독 플랜",
                      sub: `내가 정한 범위를 하루 ${userProgress?.dailyTarget || 3}장씩`
                    },
                    ...READING_TABLE_LIST.map((t) => ({
                      id: t.id as ReadingTableId | null,
                      title: `${t.short} 플랜`,
                      sub:
                        t.kind === "weekly"
                          ? `${t.weeks}주 · 한 주 분량을 읽는 날에 나눠 드립니다`
                          : `${t.weeks}주 ${t.entries.length}일 · 교회 통독표대로`
                    }))
                  ]).map((opt) => {
                    const picked = (myTable?.id || null) === opt.id;
                    return (
                      <button
                        key={opt.id || "normal"}
                        type="button"
                        disabled={switchingMode}
                        onClick={() => {
                          switchPlanMode(opt.id);
                          setShowPlanPicker(false);
                        }}
                        className={`w-full flex items-center gap-3 p-3.5 rounded-2xl text-left transition cursor-pointer disabled:opacity-60 ${
                          picked ? "bg-[#EAF2EC] ring-2 ring-[#2F7358]" : "bg-[#F9F9F9] hover:bg-[#F0F0F0]"
                        }`}
                      >
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-bold text-[#14261E]">{opt.title}</span>
                          <span className="block text-2xs text-[#6F8377] mt-0.5 break-keep">{opt.sub}</span>
                        </span>
                        {picked && (
                          <span className="w-6 h-6 rounded-full grad-forest text-white flex items-center justify-center shrink-0">
                            <Check size={14} strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </ModalPortal>

      <ModalPortal>
      <AnimatePresence>
        {showNavModal && (
          <div
            // 다른 팝업과 같게 — 화면 맨 위에 붙는다
            className="fixed inset-0 bg-black/50 z-[60] flex items-start justify-center px-4 pb-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] overflow-y-auto"
            onClick={() => setShowNavModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: -12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: -12 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full sm:max-w-2xl max-h-[calc(100vh-env(safe-area-inset-top)-1.5rem)] rounded-[26px] p-4 sm:p-6 flex flex-col shadow-2xl"
            >
              <div className="flex justify-between items-center border-b border-[#E3E9E2] pb-3">
                <h4 className="font-bold text-[#0C3B2E] text-base sm:text-base flex items-center gap-2">
                  <span
                    className={`inline-flex items-center justify-center w-7 h-7 rounded-3xl shrink-0 ${
                      navTestament === 'OT' ? "bg-[#FFBA00] text-[#0C3B2E]" : "bg-[#0C3B2E] text-white"
                    }`}
                  >
                    <BookOpen size={16} />
                  </span>
                  {navTestament === 'OT' ? '구약' : '신약'} 성경 펼치기
                </h4>
                <button
                  type="button"
                  onClick={() => setShowNavModal(false)}
                  className="text-[#6F8377] hover:text-[#4A6B57] cursor-pointer p-1"
                >
                  <X size={20} />
                </button>
              </div>

              {/* 이동 경로(breadcrumb) */}
              <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#0C3B2E] flex-wrap py-3">
                <button
                  type="button"
                  onClick={() => { setNavStep('book'); setNavBook(null); setNavChapter(null); }}
                  className={`px-2 py-1 rounded-xl transition cursor-pointer ${navStep === 'book' ? "bg-[#F5F5F5]" : "hover:bg-[#F5F5F5]"}`}
                >
                  {navTestament === 'OT' ? '구약' : '신약'}
                </button>
                {navBook && (
                  <>
                    <ChevronRight size={14} className="text-[#AFC0B2]" />
                    <button
                      type="button"
                      onClick={() => { setNavStep('chapter'); setNavChapter(null); }}
                      className={`px-2 py-1 rounded-xl transition cursor-pointer ${navStep === 'chapter' ? "bg-[#F5F5F5]" : "hover:bg-[#F5F5F5]"}`}
                    >
                      {navBook.name}
                    </button>
                  </>
                )}
                {navBook && navChapter && (
                  <>
                    <ChevronRight size={14} className="text-[#AFC0B2]" />
                    <span className="px-2 py-1 rounded-xl bg-[#F5F5F5]">{navChapter}장</span>
                  </>
                )}
              </div>

              <div className="flex-1 overflow-y-auto pr-1 pb-4 scrollbar-thin scrollbar-thumb-slate-200">
                {/* STEP 1: 권(책) 선택 */}
                {navStep === 'book' && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {BIBLE_BOOKS.filter(b => b.testament === navTestament).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => handleNavSelectBook(b)}
                        className="py-3 px-1 bg-[#F5F5F5] rounded-3xl text-[#14261E] font-bold text-sm hover:bg-[#F5F5F5] hover:border-[#0C3B2E] transition cursor-pointer text-center"
                      >
                        {b.name}
                      </button>
                    ))}
                  </div>
                )}

                {/* STEP 2: 장 선택 */}
                {navStep === 'chapter' && navBook && (
                  <div className="grid grid-cols-5 sm:grid-cols-8 gap-2">
                    {Array.from({ length: navBook.chapters }, (_, i) => i + 1).map((ch) => {
                      const key = `${navBook.name} ${ch}장`;
                      const isDone = userProgress?.completedChapters?.includes(key);
                      return (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => handleNavSelectChapter(ch)}
                          className={`py-2.5 rounded-3xl font-bold text-sm transition cursor-pointer relative ${
                            isDone
                              ? "grad-forest text-white"
                              : "bg-[#F0F0F0] text-[#14261E] hover:bg-[#E8E8E8]"
                          }`}
                        >
                          {ch}
                          {isDone && <span className="absolute top-0.5 right-1 text-xs">✓</span>}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* STEP 3: 절 선택 */}
                {navStep === 'verse' && navBook && navChapter && (
                  <div className="space-y-2.5">
                    <p className="text-xs font-medium text-[#6F8377]">
                      절을 누르면 팝업이 닫히고 본문에서 그 절로 이동합니다.
                    </p>
                    {navVerseLoading ? (
                      <div className="py-6 text-center text-xs text-[#6F8377] flex items-center justify-center gap-2">
                        <Loader className="animate-spin" size={16} /> 절 정보를 불러오는 중...
                      </div>
                    ) : navVerseCount ? (
                      <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5">
                        {Array.from({ length: navVerseCount }, (_, i) => i + 1).map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => handleNavSelectVerse(v)}
                            className="py-2 rounded-xl font-bold text-xs bg-[#F0F0F0] text-[#14261E] hover:bg-[#0C3B2E] hover:text-white hover:border-[#0C3B2E] transition cursor-pointer"
                          >
                            {v}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="py-4 text-center text-xs text-[#6F8377] font-medium">절 정보를 표시할 수 없습니다.</p>
                    )}
                  </div>
                )}
              </div>

              {/* 절을 고르지 않고 장 전체만 보고 싶을 때 */}
              {navStep === 'verse' && navBook && navChapter && (
                <div className="pt-3 border-t border-[#E3E9E2] flex justify-end mt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setHighlightVerse(null);
                      setShowNavModal(false);
                      setPendingScroll(true);
                    }}
                    className="px-5 py-2.5 bg-[#0C3B2E] text-white text-xs font-bold rounded-3xl hover:bg-[#072A20] transition cursor-pointer"
                  >
                    {navBook.name} {navChapter}장 처음부터 읽기
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      </ModalPortal>

      {/* 시작할 말씀 고르기 — 목표 설정에서 연다 */}
      <SettingModal
        open={showStartBookModal}
        onClose={() => setShowStartBookModal(false)}
        title="시작할 말씀 선택"
        sub="고른 권의 1장부터 통독을 시작합니다. 목표 장 수도 거기에 맞춰 다시 셉니다."
      >
        <div className="space-y-4">
          {(["OT", "NT"] as const)
            .filter((t) => planScope === "all" || planScope === t)
            .map((testament) => (
              <div key={testament}>
                <p className="text-2xs font-bold text-[#6F8377] tracking-[0.08em] mb-2 ml-1">
                  {testament === "OT" ? "구약 (39권)" : "신약 (27권)"}
                </p>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                  {BIBLE_BOOKS.filter((b) => b.testament === testament).map((b) => {
                    const on = startBook === b.name;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setStartBook(b.name);
                          // 그 권부터 끝까지가 이번 통독 분량이 된다
                          setTargetChapters(planSequence(planScope, b.name).length);
                          setShowStartBookModal(false);
                        }}
                        className={`py-2.5 px-1 rounded-2xl text-sm font-bold transition cursor-pointer ${
                          on ? "grad-forest text-white" : "bg-[#F9F9F9] text-[#14261E] hover:bg-[#F0F0F0]"
                        }`}
                      >
                        {b.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
        </div>
      </SettingModal>

      {/* 진행률 · 통독 설정 팝업 */}
      <SettingModal
        open={showProgressModal}
        onClose={() => setShowProgressModal(false)}
        title={myTable ? `${myTable.short} 통독 진행률` : "통독 진행률"}
        sub={
          isRJ
            ? `${myTable?.goalTitle || ""} · 통독표가 날마다 읽을 분량을 정합니다`
            : userProgress?.goalTitle || "1년 1독 (전체 1,189장)"
        }
      >
        <div className="space-y-4">
          <div className="bg-[#F9F9F9] rounded-2xl p-4">
            <div className="flex justify-between items-end gap-2 mb-2">
              <strong className="text-[#0C3B2E] text-lg">
                {completedCount}장 <span className="text-[#6F8377] text-sm font-bold">/ {targetCount}장</span>
              </strong>
              <span className="text-[#195C50] font-bold text-lg shrink-0">{progressPercent}%</span>
            </div>
            <div className="w-full bg-[#E4E4E4] rounded-full h-2 overflow-hidden">
              <div
                className="bg-gradient-to-r from-[#6D9773] to-[#FFBA00] h-full rounded-full transition-all duration-500"
                style={{ width: `${Math.max(2, progressPercent)}%` }}
              />
            </div>
            <div className="flex justify-between items-center text-2xs text-[#6F8377] mt-2.5 font-medium">
              <span>
                {isRJ
                  ? `오늘 ${rjToday ? rjRangeLabel(rjToday.entry) : "쉬는 날"}`
                  : `하루 권장 ${userProgress?.dailyTarget || 3}장`}
              </span>
              <span>남은 분량 {Math.max(0, targetCount - completedCount)}장</span>
            </div>
          </div>

          {/* 어느 일정을 따르는지 — 눌러서 공동체 일정과 내 일정을 오간다 */}
          {isRJ && (
            <button
              type="button"
              onClick={() => setShowRjMyPlanModal(true)}
              className="w-full flex items-center gap-3 p-3 bg-[#F9F9F9] hover:bg-[#F0F0F0] rounded-2xl transition cursor-pointer text-left"
            >
              <span className="w-9 h-9 rounded-full bg-[#D2DDD3] text-[#4A6B57] flex items-center justify-center shrink-0">
                {rjFollowingCommunity ? <Users size={17} /> : <CalendarDays size={17} />}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-2xs text-[#6F8377]">내 통독 일정</span>
                <span className="block text-sm font-bold text-[#14261E] truncate">
                  {rjSchedule.length === 0
                    ? "아직 정해지지 않음"
                    : rjFollowingCommunity
                    ? "공동체 일정 따르기"
                    : "통독 일정 정하기"}
                </span>
              </span>
              <ChevronRight size={16} className="text-[#6F8377] shrink-0" />
            </button>
          )}

          {/* 이번 주 통독표 — 리딩지저스 모드에서는 여기서 본다.
              줄을 누르면 팝업이 닫히고 그날 말씀으로 바로 넘어간다. */}
          {isRJ && (
            <div>
              <div className="flex items-baseline justify-between gap-2 mb-2 ml-1">
                <p className="text-2xs font-bold text-[#6F8377] tracking-[0.08em]">이번 주 통독표</p>
                <p className="text-2xs text-[#6F8377]">
                  {myTable ? tableProgressLabel(myTable, rjToday?.index ?? -1, rjCurrentWeek) : ""}
                </p>
              </div>

              {rjSchedule.length === 0 ? (
                <p className="text-xs text-[#6F8377] bg-[#F9F9F9] rounded-2xl p-3.5 text-center leading-relaxed">
                  아직 통독 일정이 정해지지 않았습니다.
                  <br />
                  위 <strong>내 통독 일정</strong>에서 시작날을 정해 보세요.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {rjRows.map((row) => (
                    <button
                      key={row.dateKey}
                      type="button"
                      disabled={!row.day}
                      onClick={() => row.day && startRjRow(row.day.chapters)}
                      className={`w-full flex items-center gap-2.5 p-2.5 rounded-2xl text-left transition ${
                        !row.day
                          ? "bg-[#FBFBFB] cursor-default"
                          : "bg-[#F9F9F9] hover:bg-[#F0F0F0] cursor-pointer"
                      } ${row.when === "today" ? "ring-2 ring-[#4A6B57]" : ""}`}
                    >
                      {/* 다 읽은 날은 요일 동그라미에 불이 들어온다 */}
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                          row.done
                            ? "grad-forest text-white"
                            : row.when === "today"
                            ? "bg-[#FFBA00] text-[#4A3600]"
                            : "bg-[#EDEDED] text-[#6F8377]"
                        }`}
                      >
                        {RJ_DAY_LABELS[row.weekday]}
                      </span>

                      <span className="flex-1 min-w-0">
                        {/* 아직 안 읽은 날은 연하게, 읽은 날은 읽은 색으로 */}
                        <span
                          className={`block text-sm font-bold truncate ${
                            !row.day
                              ? "text-[#C7CFC8]"
                              : row.done
                              ? "text-[#195C50]"
                              : "text-[#A8B3A9]"
                          }`}
                        >
                          {row.day ? rjRangeLabel(row.day.entry) : rjRestText(row)}
                        </span>
                        {(row.done || row.when === "today") && (
                          <span
                            className={`block text-2xs mt-px font-bold ${
                              row.done ? "text-[#195C50]" : "text-[#6F8377]"
                            }`}
                          >
                            {row.done ? "완료" : "오늘"}
                          </span>
                        )}
                      </span>

                      {row.done ? (
                        <Check size={17} className="text-[#195C50] stroke-[3px] shrink-0" />
                      ) : row.day ? (
                        <BookOpen size={15} className="text-[#6F8377] shrink-0" />
                      ) : null}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 읽기 계획 — 오늘부터 일주일. 하루 밀리면 다음 칸이 저절로 당겨진다.
              리딩지저스 모드에서는 위 통독표가 그 자리를 대신한다. */}
          <div className={isRJ ? "hidden" : ""}>
            <div className="flex items-baseline justify-between gap-2 mb-2 ml-1">
              <p className="text-2xs font-bold text-[#6F8377] tracking-[0.08em]">앞으로 일주일 계획</p>
              <p className="text-2xs text-[#6F8377]">
                {readingDaysOf(userProgress).map((d) => DAY_LABELS[d]).join("·")} · 하루{" "}
                {userProgress?.dailyTarget || 3}장
              </p>
            </div>

            {weeklyPlan.finished ? (
              <p className="text-xs text-[#0C3B2E] bg-[#E8F0E9] rounded-2xl p-3.5 font-bold text-center">
                통독을 다 마치셨습니다. 수고 많으셨습니다 🎉
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {weeklyPlan.rows.map((row) => {
                  const empty = row.chapters.length === 0;
                  // 줄 전체가 버튼이다 — 요일을 누르든 어디를 누르든 그 본문으로 넘어간다
                  return (
                    <button
                      key={row.dateKey}
                      type="button"
                      disabled={empty}
                      onClick={() => startPlanRow(row.chapters)}
                      title={empty ? undefined : `${rangeLabel(row.chapters)} 읽으러 가기`}
                      className={`w-full flex items-center gap-2.5 p-2.5 rounded-2xl text-left transition ${
                        empty
                          ? "bg-[#FBFBFB] cursor-default"
                          : "bg-[#F9F9F9] hover:bg-[#F0F0F0] cursor-pointer"
                      } ${row.when === "today" ? "ring-2 ring-[#4A6B57]" : ""}`}
                    >
                      {/* 읽은 날은 요일 동그라미에 불이 들어온다 (초록). 아니면 그대로 회색 */}
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                          row.done
                            ? "grad-forest text-white"
                            : row.when === "today"
                            ? "bg-[#FFBA00] text-[#4A3600]"
                            : "bg-[#EDEDED] text-[#6F8377]"
                        }`}
                      >
                        {row.label}
                      </span>

                      <span className="flex-1 min-w-0">
                        {/* 읽은 날은 읽은 색으로 진하게, 아직 안 읽은 날은 연하게 */}
                        <span
                          className={`block text-sm font-bold truncate ${
                            empty
                              ? "text-[#C7CFC8]"
                              : row.done
                              ? "text-[#195C50]"
                              : "text-[#A8B3A9]"
                          }`}
                        >
                          {empty ? "—" : rangeLabel(row.chapters)}
                        </span>
                        {(row.done || row.when === "today") && (
                          <span
                            className={`block text-2xs mt-px font-bold ${
                              row.done ? "text-[#195C50]" : "text-[#6F8377]"
                            }`}
                          >
                            {row.done ? "완료" : "오늘"}
                          </span>
                        )}
                      </span>

                      {row.done && (
                        <Check size={17} className="text-[#195C50] stroke-[3px] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {/* 리딩지저스는 하루 장 수·목표 장 수를 정할 것이 없다 — 그 자리에 전체 스케줄을 둔다 */}
            {isRJ ? (
              <button
                type="button"
                onClick={() => {
                  setShowProgressModal(false);
                  setShowRjScheduleModal(true);
                }}
                className="grad-forest flex items-center justify-center gap-1.5 py-3 rounded-2xl text-white text-sm font-bold transition cursor-pointer hover:brightness-110"
              >
                <CalendarDays size={15} />
                전체 스케줄 확인
              </button>
            ) : (
            <button
              type="button"
              onClick={() => {
                setShowProgressModal(false);
                setShowGoalModal(true);
              }}
              className="grad-forest flex items-center justify-center gap-1.5 py-3 rounded-2xl text-white text-sm font-bold transition cursor-pointer hover:brightness-110"
            >
              <Target size={15} />
              목표 설정
            </button>
            )}
            <button
              type="button"
              onClick={() => {
                setShowProgressModal(false);
                setShowChecklistModal(true);
              }}
              className="grad-teal flex items-center justify-center gap-1.5 py-3 rounded-2xl text-white text-sm font-bold transition cursor-pointer hover:brightness-110"
            >
              <ListChecks size={15} />
              통독 체크리스트
            </button>
          </div>
        </div>
      </SettingModal>

      {/* 내 통독 일정 — 공동체 일정을 따를지, 내가 정할지 */}
      <SettingModal
        open={showRjMyPlanModal}
        onClose={() => setShowRjMyPlanModal(false)}
        title="내 통독 일정"
        sub="공동체와 함께 갈지, 내 사정에 맞춰 따로 갈지 고르세요."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {([
              { key: "community" as const, label: "공동체 일정", sub: "다 함께 같은 날 같은 본문" },
              { key: "personal" as const, label: "내 일정", sub: "내가 정한 날짜대로" }
            ]).map((opt) => {
              const on = rjFollow === opt.key;
              const noCommunity = opt.key === "community" && !rjCommunity;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setRjFollow(opt.key);
                    setRjAdminMessage("");
                    if (opt.key === "community" && currentUser?.role === "admin") loadCommunityIntoForm();
                  }}
                  className={`p-3 rounded-2xl text-left transition cursor-pointer ${
                    on ? "grad-forest text-white" : "bg-[#F9F9F9] text-[#4A6B57] hover:bg-[#F0F0F0]"
                  }`}
                >
                  <span className="block text-sm font-bold">{opt.label}</span>
                  <span
                    className={`block text-2xs mt-0.5 leading-snug ${
                      on ? "text-white/80" : "text-[#6F8377]"
                    }`}
                  >
                    {noCommunity ? "아직 정해지지 않았습니다" : opt.sub}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 관리자는 공동체 일정을 여기서 바로 정한다.
              한 번 정하면 공동체 일정을 따르는 모든 지체와 <오늘의 말씀>이 이 통독표를 쓴다. */}
          {rjFollow === "community" && currentUser?.role === "admin" ? (
            <div className="space-y-3">
              <div className="bg-[#FFF7E0] rounded-2xl px-3.5 py-3">
                <p className="text-xs font-bold text-[#0C3B2E] flex items-center gap-1.5">
                  <Users size={14} /> 공동체 전체 일정
                </p>
                <p className="text-2xs text-[#4A6B57] mt-1 leading-relaxed">
                  여기서 정하면 공동체 일정을 따르는 모든 지체가 같은 날 같은 본문을 읽고,
                  <b> 오늘의 말씀</b>에도 그날 읽을 본문이 매일 아침 저절로 올라갑니다.
                </p>
              </div>

              <ReadingJesusScheduleForm
                startDate={rjStartDate}
                onStartDate={setRjStartDate}
                readingDays={rjReadingDays}
                onReadingDays={setRjReadingDays}
                breaks={rjBreaks}
                onBreaks={setRjBreaks}
                startHint="이 날 1주차 첫 분량(창세기 1~4장)부터 공동체가 함께 시작합니다."
              />

              {rjAdminMessage && (
                <p className="text-2xs font-bold text-[#0F4A39] bg-[#F9F9F9] rounded-xl px-3 py-2 leading-relaxed">
                  {rjAdminMessage}
                </p>
              )}
            </div>
          ) : rjFollow === "community" ? (
            <div className="bg-[#F9F9F9] rounded-2xl px-3.5 py-3 space-y-1">
              {rjCommunity ? (
                <>
                  <p className="text-xs font-bold text-[#14261E]">
                    {rjCommunity.startDate} 시작 ·{" "}
                    {rjCommunity.readingDays.map((d) => RJ_DAY_LABELS[d]).join("·")}요일
                  </p>
                  <p className="text-2xs text-[#6F8377]">
                    쉬는 기간 {rjCommunity.breaks.length}건
                  </p>
                  <p className="text-2xs text-[#6F8377] pt-1">
                    공동체 일정은 관리자가 오늘의 말씀 설정에서 정합니다.
                  </p>
                </>
              ) : (
                <p className="text-xs text-[#6F8377] leading-relaxed">
                  공동체 통독 일정이 아직 정해지지 않았습니다.
                  <br />
                  먼저 <strong>내 일정</strong>으로 시작하셔도 됩니다.
                </p>
              )}
            </div>
          ) : (
            <ReadingJesusScheduleForm
              startDate={rjStartDate}
              onStartDate={setRjStartDate}
              readingDays={rjReadingDays}
              onReadingDays={setRjReadingDays}
              breaks={rjBreaks}
              onBreaks={setRjBreaks}
              startHint="이 날 1주차 첫 분량(창세기 1~4장)부터 시작합니다."
            />
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowRjMyPlanModal(false)}
              className="px-4 py-2.5 text-[#4A6B57] rounded-2xl text-sm font-bold cursor-pointer"
            >
              취소
            </button>
            {rjFollow === "community" && currentUser?.role === "admin" ? (
              <button
                type="button"
                disabled={savingCommunityRj}
                onClick={saveCommunityRjPlan}
                className="grad-forest px-5 py-2.5 text-white text-sm font-bold rounded-2xl transition cursor-pointer hover:brightness-110 disabled:opacity-60"
              >
                {savingCommunityRj ? "정하는 중..." : "공동체 전체 일정으로 정하기"}
              </button>
            ) : (
              <button
                type="button"
                disabled={savingRjPlan}
                onClick={() => saveRjPlan(rjFollow)}
                className="grad-forest px-5 py-2.5 text-white text-sm font-bold rounded-2xl transition cursor-pointer hover:brightness-110 disabled:opacity-60"
              >
                {savingRjPlan ? "저장 중..." : "이 일정으로 하기"}
              </button>
            )}
          </div>
        </div>
      </SettingModal>

      {/* 리딩지저스 전체 스케줄 — 45주 전체를 주별로 본다.
          열면 이번 주로 내려가고, 한 줄을 누르면 그 말씀으로 바로 넘어간다. */}
      <SettingModal
        open={showRjScheduleModal}
        onClose={() => setShowRjScheduleModal(false)}
        title="리딩지저스 전체 스케줄"
        sub={
          rjSchedule.length === 0
            ? "아직 통독 일정이 정해지지 않았습니다"
            : `${myTable?.weeks || rjBlocks.length}주 ${rjSchedule.length}일 · 마치는 날 ${
                rjFinish ? rjShortDate(rjFinish) : "-"
              }`
        }
      >
        <div className="space-y-4">
          {rjBlocks.map((block) => {
            const isThisWeek = block.week === rjCurrentWeek;
            return (
              <div
                key={block.week}
                ref={isThisWeek ? rjCurrentWeekRef : undefined}
                className="scroll-mt-2"
              >
                <div className="flex items-baseline justify-between gap-2 mb-1.5 ml-1">
                  <p
                    className={`text-2xs font-bold tracking-[0.08em] ${
                      isThisWeek ? "text-[#195C50]" : "text-[#6F8377]"
                    }`}
                  >
                    {block.week}주 · {block.section}
                    {isThisWeek && <span className="ml-1.5 text-[#FFBA00]">이번 주</span>}
                  </p>
                  <p className="text-2xs text-[#6F8377] shrink-0">
                    {rjShortDate(block.days[0].date)} ~ {rjShortDate(block.days[block.days.length - 1].date)}
                  </p>
                </div>

                <div className="flex flex-col gap-1.5">
                  {block.days.map((day) => {
                    const done = day.chapters.every((c) => completedSet.has(c.key));
                    const isToday = day.dateKey === rjDateKey(new Date());
                    return (
                      <button
                        key={day.dateKey}
                        type="button"
                        onClick={() => startRjRow(day.chapters)}
                        className={`w-full flex items-center gap-2.5 p-2.5 rounded-2xl text-left transition bg-[#F9F9F9] hover:bg-[#F0F0F0] cursor-pointer ${
                          isToday ? "ring-2 ring-[#4A6B57]" : ""
                        }`}
                      >
                        <span
                          className={`w-14 h-8 rounded-full flex items-center justify-center shrink-0 text-2xs font-bold ${
                            done
                              ? "grad-forest text-white"
                              : isToday
                              ? "bg-[#FFBA00] text-[#4A3600]"
                              : "bg-[#EDEDED] text-[#6F8377]"
                          }`}
                        >
                          {rjShortDate(day.date)}
                        </span>

                        <span className="flex-1 min-w-0">
                          <span
                            className={`block text-sm font-bold truncate ${
                              done ? "text-[#195C50]" : "text-[#A8B3A9]"
                            }`}
                          >
                            {rjRangeLabel(day.entry)}
                          </span>
                          <span className="block text-2xs text-[#6F8377] mt-px">
                            {RJ_DAY_LABELS[day.date.getDay()]}요일
                          </span>
                        </span>

                        {done ? (
                          <Check size={17} className="text-[#195C50] stroke-[3px] shrink-0" />
                        ) : (
                          <BookOpen size={15} className="text-[#6F8377] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {rjSchedule.length === 0 && (
            <p className="text-xs text-[#6F8377] bg-[#F9F9F9] rounded-2xl p-4 text-center leading-relaxed">
              통독 시작날과 읽는 요일을 정하면
              <br />
              여기에 45주 전체 계획이 나옵니다.
            </p>
          )}
        </div>
      </SettingModal>

      {/* Goal Setup Modal */}
      <ModalPortal>
      <AnimatePresence>
        {showGoalModal && (
          <div className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-[32px] max-w-md w-full p-6 space-y-4 shadow-2xl"
            >
              <div className="flex justify-between items-center border-b border-[#E3E9E2] pb-3">
                <h4 className="font-bold text-[#0C3B2E] text-base flex items-center gap-2">
                  <Target className="text-[#4A6B57]" size={18} />
                  내 성경 통독 목표 설정
                </h4>
                <button
                  type="button"
                  onClick={() => setShowGoalModal(false)}
                  className="text-[#6F8377] hover:text-[#4A6B57] cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveGoal} className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-[#0C3B2E] mb-1">통독 목표 이름</label>
                  <input
                    type="text"
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder="예: 1년 1독, 신약 통독, 100일 성경통독"
                    className="w-full p-2.5 bg-[#F5F5F5] rounded-3xl text-[#14261E] font-bold focus:ring-2 focus:ring-[#4A6B57]"
                    required
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#0C3B2E] mb-1">목표 장 수</label>
                  <div className="grid grid-cols-3 gap-2 mb-2">
                    <button
                      type="button"
                      onClick={() => {
                        setGoalTitle("1년 1독 (전체 1,189장)");
                        setTargetChapters(1189);
                        setDailyTarget(3);
                        setPlanScope("all");
                        setStartBook("창세기");
                      }}
                      className={`p-2 rounded-3xl text-xs font-bold border transition cursor-pointer ${
                        targetChapters === 1189 ? "bg-[#0C3B2E] text-white border-[#0C3B2E]" : "bg-[#F5F5F5] text-[#4A6B57] hover:bg-[#D2DDD3]"
                      }`}
                    >
                      성경 전체 (1,189장)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGoalTitle("신약 통독 (260장)");
                        setTargetChapters(260);
                        setDailyTarget(2);
                        setPlanScope("NT");
                        setStartBook("마태복음");
                      }}
                      className={`p-2 rounded-3xl text-xs font-bold border transition cursor-pointer ${
                        targetChapters === 260 ? "bg-[#0C3B2E] text-white border-[#0C3B2E]" : "bg-[#F5F5F5] text-[#4A6B57] hover:bg-[#D2DDD3]"
                      }`}
                    >
                      신약 전체 (260장)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGoalTitle("구약 통독 (929장)");
                        setTargetChapters(929);
                        setDailyTarget(3);
                        setPlanScope("OT");
                        setStartBook("창세기");
                      }}
                      className={`p-2 rounded-3xl text-xs font-bold border transition cursor-pointer ${
                        targetChapters === 929 ? "bg-[#0C3B2E] text-white border-[#0C3B2E]" : "bg-[#F5F5F5] text-[#4A6B57] hover:bg-[#D2DDD3]"
                      }`}
                    >
                      구약 전체 (929장)
                    </button>
                  </div>
                  {/* 어느 권부터 시작할지 — 누르면 팝업에서 고른다 */}
                  <button
                    type="button"
                    onClick={() => setShowStartBookModal(true)}
                    className="w-full flex items-center gap-3 p-3 bg-[#F5F5F5] hover:bg-[#EDEDED] rounded-3xl transition cursor-pointer text-left"
                  >
                    <span className="w-9 h-9 rounded-full bg-[#D2DDD3] text-[#4A6B57] flex items-center justify-center shrink-0">
                      <BookOpen size={17} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-2xs text-[#6F8377]">시작할 말씀</span>
                      <span className="block text-sm font-bold text-[#14261E] truncate">
                        {startBook} 1장부터 · {targetChapters}장
                      </span>
                    </span>
                    <ChevronRight size={17} className="text-[#6F8377] shrink-0" />
                  </button>
                </div>

                <div>
                  <label className="block font-bold text-[#0C3B2E] mb-1">하루 권장 읽기 장 수</label>
                  <input
                    type="number"
                    value={dailyTarget}
                    onChange={(e) => setDailyTarget(Number(e.target.value))}
                    className="w-full p-2.5 bg-[#F5F5F5] rounded-3xl text-[#14261E] font-bold"
                    min={1}
                    max={50}
                    required
                  />
                </div>

                {/* 읽는 요일 — 이 요일들에만 주간 계획이 잡힌다 */}
                <div>
                  <label className="block font-bold text-[#0C3B2E] mb-1">읽는 요일</label>
                  <div className="grid grid-cols-7 gap-1.5 mb-2">
                    {DAY_LABELS.map((label, day) => {
                      const on = readingDays.includes(day);
                      const weekend = day === 0 || day === 6;
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() =>
                            setReadingDays((prev) =>
                              prev.includes(day)
                                ? prev.filter((d) => d !== day)
                                : [...prev, day].sort((a, b) => a - b)
                            )
                          }
                          className={`h-10 rounded-2xl text-sm font-bold transition cursor-pointer ${
                            on
                              ? "grad-forest text-white"
                              : weekend
                              ? "bg-[#F5F5F5] text-[#B3261E] hover:bg-[#EDEDED]"
                              : "bg-[#F5F5F5] text-[#4A6B57] hover:bg-[#EDEDED]"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      { label: "월~금", days: [1, 2, 3, 4, 5] },
                      { label: "월~토", days: [1, 2, 3, 4, 5, 6] },
                      { label: "월~일 (매일)", days: [0, 1, 2, 3, 4, 5, 6] }
                    ] as const).map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setReadingDays([...preset.days])}
                        className="px-3 py-1.5 rounded-full bg-[#F5F5F5] hover:bg-[#D2DDD3] text-2xs font-bold text-[#4A6B57] transition cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  {readingDays.length === 0 && (
                    <p className="text-2xs text-[#8F1E17] mt-1.5">
                      하루도 고르지 않으면 주간 계획이 비어 있게 됩니다.
                    </p>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-[#E3E9E2]">
                  <button
                    type="button"
                    onClick={() => setShowGoalModal(false)}
                    className="px-4 py-2 text-[#4A6B57] rounded-3xl font-bold cursor-pointer"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    disabled={savingGoal}
                    className="px-5 py-2 bg-[#4A6B57] hover:bg-[#072A20] text-white font-bold rounded-3xl transition cursor-pointer"
                  >
                    {savingGoal ? "저장 중..." : "목표 저장하기"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      </ModalPortal>

      {/* Full 66-Book Checklist Modal */}
      <ModalPortal>
      <AnimatePresence>
        {showChecklistModal && (
          <div className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-[32px] max-w-2xl w-full max-h-[85vh] p-6 flex flex-col shadow-2xl"
            >
              <div className="flex justify-between items-center border-b border-[#E3E9E2] pb-3 mb-3">
                <div>
                  <h4 className="font-bold text-[#0C3B2E] text-base">나의 통독 체크리스트</h4>
                  <p className="text-xs text-[#6F8377] font-medium">
                    초록색 체크 항목은 내가 이미 완독한 장입니다. 클릭하면 완독 여부를 언제든지 변경할 수 있습니다.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowChecklistModal(false)}
                  className="text-[#6F8377] hover:text-[#4A6B57] cursor-pointer p-1"
                >
                  <X size={20} />
                </button>
              </div>

              {/* 구약 / 신약 / 통독 진행 중 */}
              <div className="pb-3 border-b border-[#E3E9E2] mb-3">
                <div data-no-tab-swipe className="flex bg-[#F5F5F5] p-1 rounded-3xl text-xs font-bold text-[#4A6B57] overflow-x-auto w-fit">
                  <button
                    type="button"
                    onClick={() => setChecklistTab('OT')}
                    className={`px-3 py-1.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
                      checklistTab === 'OT' ? "bg-[#0C3B2E] text-white" : "hover:text-[#0C3B2E]"
                    }`}
                  >
                    구약 (39권)
                  </button>
                  <button
                    type="button"
                    onClick={() => setChecklistTab('NT')}
                    className={`px-3 py-1.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
                      checklistTab === 'NT' ? "bg-[#0C3B2E] text-white" : "hover:text-[#0C3B2E]"
                    }`}
                  >
                    신약 (27권)
                  </button>
                  <button
                    type="button"
                    onClick={() => setChecklistTab('IN_PROGRESS')}
                    className={`px-3 py-1.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
                      checklistTab === 'IN_PROGRESS' ? "bg-[#0C3B2E] text-white" : "hover:text-[#0C3B2E]"
                    }`}
                  >
                    통독 진행 중
                  </button>
                </div>
              </div>

              {/* Book Chapter Grid */}
              <div className="flex-1 overflow-y-auto space-y-4 pr-1 scrollbar-thin scrollbar-thumb-slate-200 text-xs">
                {BIBLE_BOOKS.filter((b) => {
                  if (checklistTab === 'OT' && b.testament !== 'OT') return false;
                  if (checklistTab === 'NT' && b.testament !== 'NT') return false;

                  const bookCompletedCount = Array.from({ length: b.chapters }, (_, i) => i + 1)
                    .filter(ch => userProgress?.completedChapters?.includes(`${b.name} ${ch}장`)).length;
                  const isLastReadBook = userProgress?.lastReadBook === b.name;

                  if (checklistTab === 'IN_PROGRESS' && bookCompletedCount === 0 && !isLastReadBook) {
                    return false;
                  }

                  return true;
                }).map((b) => {
                  const bookCompletedCount = Array.from({ length: b.chapters }, (_, i) => i + 1)
                    .filter(ch => userProgress?.completedChapters?.includes(`${b.name} ${ch}장`)).length;
                  const isLastReadBook = userProgress?.lastReadBook === b.name;

                  return (
                    <div key={b.id} className={`p-4 rounded-3xl border transition ${
                      isLastReadBook ? "bg-[#FFF4DC]" : "bg-[#F5F5F5]"
                    }`}>
                      <div className="flex justify-between items-center mb-2">
                        <span className="font-bold text-[#0C3B2E] text-sm flex items-center gap-2">
                          {/* 구약/신약 뱃지와 장 수는 뺐다 — 위 탭에서 이미 구약·신약을 고르고,
                              장 수는 바로 오른쪽 "n / m장 완료"에 이미 나온다 */}
                          {b.name}
                          {isLastReadBook && (
                            <span className="text-xs font-bold bg-[#C7D8C9] text-[#0C3B2E] px-2 py-0.5 rounded-full">
                              읽는 중
                            </span>
                          )}
                        </span>
                        <span className="text-xs font-bold text-[#4A6B57]">
                          {bookCompletedCount} / {b.chapters}장 완료 ({Math.round((bookCompletedCount / b.chapters) * 100)}%)
                        </span>
                      </div>

                      {/* Chapter Pill Grid */}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {Array.from({ length: b.chapters }, (_, i) => i + 1).map((ch) => {
                          const key = `${b.name} ${ch}장`;
                          const isDone = userProgress?.completedChapters?.includes(key);
                          const isCurrentReadingLocation = userProgress?.lastReadBook === b.name && userProgress?.lastReadChapter === ch;

                          return (
                            <button
                              key={ch}
                              type="button"
                              onClick={() => handleToggleChapterComplete(key)}
                              // 읽음을 해제하면 안 읽은 장과 완전히 같은 색이어야 한다.
                              // (현재 읽는 위치 표시는 아래 점으로만 남긴다)
                              className={`w-8 h-8 rounded-3xl font-bold text-xs transition cursor-pointer flex items-center justify-center relative ${
                                isDone
                                  ? "bg-[#0C3B2E] text-white shadow-sm"
                                  : "bg-[#F5F5F5] hover:bg-[#D2DDD3] text-[#4A6B57]"
                              }`}
                              title={`${key} ${isDone ? "완독 해제" : "완독 표시"}`}
                            >
                              {ch}
                              {isCurrentReadingLocation && (
                                <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#FFBA00]" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-[#E3E9E2] flex justify-end mt-2">
                <button
                  type="button"
                  onClick={() => setShowChecklistModal(false)}
                  className="px-5 py-2 bg-[#0C3B2E] text-white text-xs font-bold rounded-3xl hover:bg-[#072A20] transition cursor-pointer"
                >
                  닫기
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      </ModalPortal>
    </div>
  );
}
