import React, { useState, useEffect } from "react";
import { BookOpen, Calendar, Bell, LogOut, MessageSquare, BookMarked, HeartHandshake, HelpCircle, Cross, Trophy, Settings, ChevronLeft, ChevronRight, Heart, User, Lock, UserCog, Palette, Users, Trash2 } from "lucide-react";
import BibleIcon from "./components/BibleIcon";
import IchthysMark from "./components/IchthysMark";
import { motion, AnimatePresence } from "motion/react";
import LoginScreen from "./components/LoginScreen";
import DailyNotice from "./components/DailyNotice";
import BibleReader from "./components/BibleReader";
import MeditationFeed from "./components/MeditationFeed";
import DailyGratitude from "./components/DailyGratitude";
import BibleQnA from "./components/BibleQnA";
import NotificationSettings from "./components/NotificationSettings";
import MyMeditations from "./components/MyMeditations";
import PWAInstallPrompt from "./components/PWAInstallPrompt";
import InAppBrowserNotice from "./components/InAppBrowserNotice";
import TodayVerseIntro from "./components/TodayVerseIntro";
import CommunitySettings from "./components/CommunitySettings";
import AccountModals from "./components/AccountModals";
import ProfileModal from "./components/ProfileModal";
import { SectionLabel, RowGroup, Row, Switch } from "./components/SettingsUI";
import ChallengeTab from "./components/ChallengeTab";
import AppGuide, { guideSeen } from "./components/AppGuide";
import FirstRunSetup, { firstRunSetupDone } from "./components/FirstRunSetup";
import BibleQuizTab from "./components/BibleQuizTab";
import ThemeStudio from "./components/ThemeStudio";
import ScreenModeSetting from "./components/ScreenModeSetting";
import {
  APP_DEFAULT_THEME,
  AppTheme,
  ThemeMode,
  applyTheme,
  cachedTheme,
  resetOldThemeOnceForB,
  effectiveTheme,
  isDarkNow,
  saveMode,
  savedMode
} from "./lib/theme";
import { authFetch, clearToken, getCommunity, saveCommunity } from "./lib/session";
import { useSwipe, isTypingTarget } from "./lib/useSwipe";
import { journalOn, setJournalOn } from "./lib/journalPref";

interface UserProfile {
  id: string;
  name: string;
  role: 'admin' | 'member';
  /** 가입한 때 — 로그인할 때 서버가 알려 준다 (그 전부터 로그인해 계신 분은 없다) */
  createdAt?: string;
}

/**
 * 앱 사용법은 **새로 가입하신 분께만** 보여 드린다 (2026-12-19).
 * 가입하고 이 기간 안에 처음 로그인하시면 뜬다. 기존 지체께는 다시 뜨지 않는다.
 * 가입일을 모르는 계정(오래전 가입 · 예전에 로그인해 둔 기기)은 기존 지체로 본다.
 */
const NEW_MEMBER_DAYS = 7;

function isNewMember(createdAt?: string): boolean {
  if (!createdAt) return false;
  const t = Date.parse(createdAt);
  if (Number.isNaN(t)) return false;
  return Date.now() - t < NEW_MEMBER_DAYS * 24 * 60 * 60 * 1000;
}

type TabType = 'notice' | 'feed' | 'gratitude' | 'challenge' | 'bible' | 'my' | 'qna' | 'quiz' | 'settings';

const TAB_KEYS: TabType[] = ['notice', 'feed', 'gratitude', 'challenge', 'bible', 'my', 'qna', 'quiz', 'settings'];

/**
 * 탭 한 곳 정의. PC 탭 바와 모바일 하단 바가 **같은 목록**을 보고 그린다.
 * 예전에는 두 바에 버튼을 각각 손으로 써 두어, 하나만 고치면 서로 어긋났다.
 */
type TabIcon = React.ComponentType<{ size?: number; className?: string }>;

const TAB_DEFS: Record<TabType, { label: string; short: string; icon: TabIcon }> = {
  notice:    { label: "오늘 말씀",   short: "오늘말씀", icon: BookOpen },
  gratitude: { label: "감사칭찬",    short: "감사칭찬", icon: Heart },
  challenge: { label: "챌린지",      short: "챌린지",   icon: Trophy },
  feed:      { label: "묵상 일기",   short: "묵상일기", icon: MessageSquare },
  bible:     { label: "성경 읽기방", short: "성경통독", icon: BibleIcon },
  my:        { label: "나의 기록",   short: "나의기록", icon: User },
  qna:       { label: "성경 Q&A",    short: "성경Q&A",  icon: HelpCircle },
  quiz:      { label: "성경퀴즈",     short: "성경퀴즈", icon: Trophy },
  settings:  { label: "알림 설정",   short: "알림설정", icon: Bell }
};

function isTabKey(value: unknown): value is TabType {
  return typeof value === "string" && (TAB_KEYS as string[]).includes(value);
}

/**
 * 휴대폰 알림을 눌러 들어왔을 때 열어야 할 화면.
 * 서버가 보내는 알림에 `/?tab=gratitude` 같은 주소가 붙어 있어서,
 * 알림을 누르면 그 글이 있는 탭이 바로 열린다.
 */
function tabFromUrl(): TabType | null {
  try {
    const tab = new URLSearchParams(window.location.search).get("tab");
    return isTabKey(tab) ? tab : null;
  } catch {
    return null;
  }
}

/**
 * 성경 Q&A 탭 노출 여부.
 * 지금은 잠시 숨겨둔 상태 — 다시 열려면 true 로만 바꾸면 된다.
 * (기능·코드는 그대로 살아 있음)
 */
const SHOW_QNA_TAB = false;

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem("bible_med_user");
    return saved ? JSON.parse(saved) : null;
  });

  const [allUsers, setAllUsers] = useState<{ id: string; name: string; role: string }[]>([]);
  /**
   * 앱 머리에 뜨는 공동체 이름.
   * 기기에 기억해 둔 이름을 먼저 보여주고(깜빡임 없음), 서버 값으로 맞춘다.
   */
  const [communityName, setCommunityName] = useState<string>(() => getCommunity()?.name || "목장 나눔");
  /**
   * 머리말에 적는 문구 — 등록된 이름 뒤에 '공동체'를 붙인다.
   * 이미 '공동체'로 끝나는 이름이면 그대로 둔다 (두 번 붙지 않게).
   */
  const brandTitle = communityName.trim().endsWith("공동체")
    ? communityName
    : `${communityName} 공동체`;
  /**
   * 성경읽기 챌린지가 도는 중인지.
   * 도는 동안에는 감사·칭찬 탭 자리에 챌린지 탭이 들어선다.
   * 챌린지가 끝나면 그 다음 날 감사 탭이 돌아온다 (서버가 날짜로 판정한다).
   */
  const [challengeOn, setChallengeOn] = useState<boolean>(false);
  /** 성경퀴즈대회 탭이 열려 있는가 (관리자가 설정에서 켠다) */
  const [quizOn, setQuizOn] = useState<boolean>(false);
  /** 처음 들어오신 분께 보여드리는 앱 사용 안내 */
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  /** 앱 사용법 바로 다음에 딱 한 번 — 글씨 크기·알림 맞추기 */
  const [setupOpen, setSetupOpen] = useState<boolean>(false);
  /** 하루 첫 접속 때 뜨는 '오늘 함께 읽을 말씀' 화면이 떠 있는가 */
  const [introOpen, setIntroOpen] = useState<boolean>(false);
  /** 설정에서 '오늘 첫 화면 다시 보기' 를 누른 횟수 (바뀔 때마다 한 번 더 뜬다) */
  const [introReplay, setIntroReplay] = useState<number>(0);
  /** 영성일기(나만 보는 일기)를 쓰시겠다고 켜 두셨는가 — 이 기기에서만 */
  const [journalEnabled, setJournalEnabled] = useState<boolean>(() => journalOn());

  /**
   * 앱 색 — **이 기기에서만** 쓰는 내 색이다.
   * 내가 고른 색은 내 휴대폰에만 남고, 다른 지체나 다른 공동체에는 영향이 없다.
   * 고른 적이 없으면 기본색으로 본다.
   */
  const [theme, setTheme] = useState<AppTheme>(() => {
    // 옛 청록이 저절로 저장돼 있던 기기를 한 번만 비운다 (레이아웃 B, theme.ts 설명 참고)
    resetOldThemeOnceForB();
    return cachedTheme() || APP_DEFAULT_THEME;
  });
  const [mode, setMode] = useState<ThemeMode>(() => savedMode());
  const [themeOpen, setThemeOpen] = useState<boolean>(false);

  // 색이나 화면 모드가 바뀌면 앱 전체에 다시 입힌다
  useEffect(() => {
    applyTheme(effectiveTheme(theme, mode), isDarkNow(mode));
  }, [theme, mode]);

  // '기기 설정 따름' 일 때는 기기가 밤 모드로 바뀌는 것도 따라간다
  useEffect(() => {
    if (mode !== "system") return;
    let mq: MediaQueryList;
    try {
      mq = window.matchMedia("(prefers-color-scheme: dark)");
    } catch {
      return;
    }
    const onChange = () => applyTheme(effectiveTheme(theme, mode), isDarkNow(mode));
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [mode, theme]);

  const changeMode = (m: ThemeMode) => {
    saveMode(m);
    setMode(m);
  };

  const refreshChallenge = React.useCallback(() => {
    fetch("/api/quiz")
      .then((r) => (r.ok ? r.json() : null))
      .then((q) => setQuizOn(!!q?.active))
      .catch(() => {});
    fetch("/api/challenges/current")
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => setChallengeOn(!!c?.challenge))
      .catch(() => {});
  }, []);
  // 주소에 실려 온 ?tab= 은 한 번만 읽는다 (아래에서 지워지기 전에 값을 잡아 둔다).
  const urlTabRef = React.useRef<TabType | null>(tabFromUrl());
  const [activeTab, setActiveTab] = useState<TabType>(() => {
    const t = urlTabRef.current;
    return t && t !== 'settings' ? t : 'notice';
  });
  /**
   * 설정 화면은 이제 탭이 아니라 머리말 톱니바퀴로 들어가는 별도 화면이다.
   * (하단 탭에서 빼서 '나의 기록'과 분리 — 실제 화면 목적이 다르다)
   */
  const [showSettings, setShowSettings] = useState<boolean>(() => urlTabRef.current === 'settings');
  /** 머리말 오른쪽 이름 단추를 누르면 열리는 작은 차림표 */
  const [showAccountMenu, setShowAccountMenu] = useState<boolean>(false);
  /** 내 프로필 · 비밀번호 창 (차림표에서 연다) */
  const [profileMode, setProfileMode] = useState<"profile" | "pin" | null>(null);
  /* 계정 차림표에서 여는 팝업 — 관리자의 지체 관리, 지체의 탈퇴 */
  const [accountModal, setAccountModal] = useState<"members" | "leave" | null>(null);

  // Prefilled Bible Verse state for writing meditation
  const [prefilledVerse, setPrefilledVerse] = useState<{ title: string; text: string } | null>(null);
  // 성경통독에서 열어야 할 구절 (오늘 말씀에서 넘어올 때 사용)
  const [bibleQuery, setBibleQuery] = useState<{ query: string; nonce: number }>({ query: "", nonce: 0 });

  useEffect(() => {
    if (!currentUser) return;
    fetchAllUsers();
    refreshChallenge();
    // 새로 가입하신 분께만, 한 번. 다 보시면 바로 글씨 크기·알림을 맞춰 드린다.
    if (isNewMember(currentUser.createdAt) && !guideSeen()) setGuideOpen(true);
    fetch("/api/communities/mine")
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => {
        if (!c?.name) return;
        setCommunityName(c.name);
        saveCommunity({ id: c.id, name: c.name });
      })
      .catch(() => {});
  }, [currentUser]);

  /**
   * 지금 보여줄 탭 순서.
   * 오늘 말씀 → 성경통독 → 묵상일기 순서다. 아침에 말씀을 받고, 이어서 통독하고,
   * 그러고 나서 묵상을 적는 하루 흐름을 그대로 따랐다.
   * 감사칭찬은 그 다음, 나의기록 앞에 둔다. 챌린지가 돌면 그 감사 자리에 들어선다.
   */
  const visibleTabs: TabType[] = React.useMemo(() => {
    const tabs: TabType[] = ["notice", "bible", "feed", challengeOn ? "challenge" : "gratitude", "my"];
    // 퀴즈대회는 한철 행사다 — 켜 둔 동안만 탭이 선다
    if (quizOn) tabs.push("quiz");
    if (SHOW_QNA_TAB) tabs.push("qna");
    return tabs;
  }, [challengeOn, quizOn]);

  /**
   * 탭이 바뀔 때 새 화면이 어느 쪽에서 들어올지.
   * 1 = 오른쪽에서(다음 탭), -1 = 왼쪽에서(이전 탭), 0 = 눌러서 곧장 (그 자리에서 살짝만)
   */
  const [tabDir, setTabDir] = useState<1 | -1 | 0>(0);

  const openTab = (tab: TabType, dir: 1 | -1 | 0 = 0) => {
    setTabDir(dir);
    setActiveTab(tab);
    setPrefilledVerse(null);
    setShowSettings(false); // 설정 화면에서 다른 탭으로 넘어가면 설정은 닫는다
    window.scrollTo({ top: 0 });
  };

  /**
   * 탭이 넘어갈 때의 움직임 — 위아래로 튀지 않고 옆으로만 미끄러진다.
   * 예전에는 y 로 15px 씩 오르내려서, 넘길 때마다 화면이 출렁였다.
   * will-change 는 일부러 걸지 않는다 — 걸어 두면 이 안에서 여는 팝업의 기준이
   * 화면이 아니라 이 상자로 바뀌어, 뒤를 덮는 검은 막이 탭 크기만큼만 덮인다.
   */
  const tabMotion = {
    initial: { opacity: 0, x: tabDir === 0 ? 0 : tabDir * 34 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: tabDir === 0 ? 0 : tabDir * -26 },
    transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] }
  };

  /**
   * 화면을 좌우로 밀어 옆 탭으로 넘어간다 (성경 본문을 밀어 장을 넘기는 것과 같은 동작).
   *
   * ⚠️ 성경통독의 본문 상자는 **스스로** 좌우 밀기를 쓴다(장 넘기기).
   *    거기서 시작한 손짓까지 여기서 받으면 장도 넘어가고 탭도 넘어간다.
   *    그래서 data-no-tab-swipe 가 붙은 곳에서 시작한 손짓은 흘려보낸다.
   */
  const tabIndex = visibleTabs.indexOf(activeTab);
  const skipSwipe = React.useRef(false);
  /** 좌우 밀기를 받는 영역. 팝업이 이 안쪽인지 바깥인지 가리는 데 쓴다 */
  const viewPortalRef = React.useRef<HTMLDivElement>(null);
  const rawTabSwipe = useSwipe({
    onSwipeLeft: () => {
      if (tabIndex >= 0 && tabIndex < visibleTabs.length - 1) openTab(visibleTabs[tabIndex + 1], 1);
    },
    onSwipeRight: () => {
      if (tabIndex > 0) openTab(visibleTabs[tabIndex - 1], -1);
    },
    canSwipeLeft: tabIndex >= 0 && tabIndex < visibleTabs.length - 1,
    canSwipeRight: tabIndex > 0
  });

  const tabSwipeHandlers = {
    onTouchStart: (e: React.TouchEvent) => {
      const el = e.target as HTMLElement | null;
      /*
        팝업은 화면(body) 밑에 그려진다. React 로는 이 안쪽이라 손짓이 여기까지 올라오지만,
        DOM 으로는 바깥이다. 그대로 두면 팝업 안에서 달 목록을 옆으로 넘길 때
        탭까지 같이 넘어가면서 팝업이 닫힌다 — 그래서 바깥에서 온 손짓은 흘려보낸다.
      */
      const fromPopup = !!el && !!viewPortalRef.current && !viewPortalRef.current.contains(el);
      /*
        글을 쓰는 중이면 화면을 넘기지 않는다.
        묵상·감사를 쓰다가 손이 옆으로 스치면 쓰던 화면이 넘어가 버렸다.
        (칸 안에서 시작한 손짓은 useSwipe 가 따로 막고, 여기서는 '쓰는 중' 전체를 막는다)
      */
      const typing = isTypingTarget(el) || isTypingTarget(document.activeElement);
      skipSwipe.current = fromPopup || typing || !!el?.closest?.("[data-no-tab-swipe]");
      if (skipSwipe.current) return;
      rawTabSwipe.swipeHandlers.onTouchStart(e);
    },
    onTouchMove: (e: React.TouchEvent) => {
      if (skipSwipe.current) return;
      rawTabSwipe.swipeHandlers.onTouchMove(e);
    },
    onTouchEnd: (e: React.TouchEvent) => {
      if (skipSwipe.current) {
        skipSwipe.current = false;
        return;
      }
      rawTabSwipe.swipeHandlers.onTouchEnd(e);
    }
  };

  // 지금 안 보이는 탭에 머물러 있으면 (챌린지가 시작/종료된 순간) 첫 탭으로 옮긴다.
  // 다만 관리자는 챌린지가 없을 때도 그 화면에 들어갈 수 있다 — 거기서 시작하기 때문.
  useEffect(() => {
    const allowed = activeTab === "challenge" && currentUser?.role === "admin";
    if (!visibleTabs.includes(activeTab) && !allowed) setActiveTab("notice");
  }, [visibleTabs, activeTab, currentUser]);

  // 퀴즈를 끈 뒤에도 활성 탭이 quiz 로 남아 빈 화면이 되는 것 방지
  useEffect(() => {
    if (!quizOn && activeTab === "quiz") setActiveTab("notice");
  }, [quizOn, activeTab]);

  // Q&A 를 숨긴 상태에서 이전 세션의 활성 탭이 qna 로 남아 빈 화면이 되는 것 방지
  useEffect(() => {
    if (!SHOW_QNA_TAB && activeTab === 'qna') setActiveTab('notice');
  }, [activeTab]);

  // 알림을 눌러 들어온 경우
  useEffect(() => {
    // ① 주소에 남은 ?tab= 은 한 번 쓰고 지운다.
    //    (안 지우면 나중에 새로고침할 때마다 그 탭으로 되돌아간다)
    if (tabFromUrl()) {
      window.history.replaceState({}, "", window.location.pathname);
    }

    // ② 앱이 이미 열려 있던 경우엔 새로고침 대신 서비스워커가 탭만 알려준다.
    if (!("serviceWorker" in navigator)) return;
    const handleMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === "open-tab" && isTabKey(e.data.tab)) {
        if (e.data.tab === 'settings') {
          setShowSettings(true);
        } else {
          setActiveTab(e.data.tab);
          setShowSettings(false);
        }
        window.scrollTo({ top: 0 });
        // 잘 받았다고 알려줘야 서비스워커가 새로고침을 생략한다
        e.ports?.[0]?.postMessage({ ok: true });
      }
    };
    navigator.serviceWorker.addEventListener("message", handleMessage);
    return () => navigator.serviceWorker.removeEventListener("message", handleMessage);
  }, []);

  const fetchAllUsers = async () => {
    try {
      const res = await fetch("/api/auth/users");
      if (res.ok) {
        const data: { id: string; name: string; role: 'admin' | 'member' }[] = await res.json();
        setAllUsers(data);

        // Auto-sync current user profile if name or role changed by user or admin
        if (currentUser) {
          const updatedSelf = data.find(u => u.id === currentUser.id);
          if (updatedSelf) {
            if (updatedSelf.name !== currentUser.name || updatedSelf.role !== currentUser.role) {
              const syncedUser: UserProfile = { ...currentUser, id: updatedSelf.id, name: updatedSelf.name, role: updatedSelf.role };
              setCurrentUser(syncedUser);
              localStorage.setItem("bible_med_user", JSON.stringify(syncedUser));
            }
          } else {
            // Account was deleted, clear session
            setCurrentUser(null);
            localStorage.removeItem("bible_med_user");
          }
        }
      }
    } catch (err) {
      console.error("Failed to fetch all users:", err);
    }
  };

  const handleLoginSuccess = (user: UserProfile) => {
    setCurrentUser(user);
    localStorage.setItem("bible_med_user", JSON.stringify(user));
  };

  const handleLogout = () => {
    if (confirm("로그아웃 하시겠습니까?")) {
      clearToken();
      setCurrentUser(null);
      localStorage.removeItem("bible_med_user");
      // 공동체는 기억해 둔다. 다시 들어올 때 코드를 또 넣지 않아도 되도록.
      // (다른 공동체로 옮기려면 로그인 화면 아래의 '다른 공동체로 들어가기')
    }
  };

  /**
   * 다른 이름으로 로그인.
   * 한 기기를 부부가 함께 쓰시는 경우가 있어, 로그아웃과 따로 둔다
   * (같은 동작이지만 "나간다"가 아니라 "바꾼다"로 읽히도록).
   */
  const handleSwitchAccount = () => {
    if (confirm("다른 이름으로 로그인하시겠습니까?")) {
      clearToken();
      setCurrentUser(null);
      localStorage.removeItem("bible_med_user");
    }
  };

  const handleUserUpdated = (updated: UserProfile) => {
    setCurrentUser(updated);
    localStorage.setItem("bible_med_user", JSON.stringify(updated));
  };

  const handleSelectVerseForMeditation = (verseTitle: string, verseText: string) => {
    setPrefilledVerse({ title: verseTitle, text: verseText });
    setActiveTab('feed'); // Transition back to meditation feed/form
  };

  const handleVerseFromNotice = (verseTitle: string) => {
    // 오늘 말씀의 그 장을 성경통독에서 바로 펼친다 (이어서 다음 장으로 넘길 수 있게).
    // 같은 구절을 다시 눌러도 열리도록 번호를 함께 올린다.
    setPrefilledVerse(null);
    setBibleQuery((prev) => ({ query: verseTitle, nonce: prev.nonce + 1 }));
    setActiveTab('bible');
  };

  if (!currentUser) {
    return (
      <>
        <LoginScreen onLoginSuccess={handleLoginSuccess} />
        <InAppBrowserNotice />
        <PWAInstallPrompt />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-white text-[#14261E] pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-10 font-sans">
      <PWAInstallPrompt />
      <InAppBrowserNotice />
      {/* 처음 오신 분께 탭을 하나씩 소개한다 (건너뛸 수 있다) */}
      {guideOpen && (
        <AppGuide
          onClose={() => {
            setGuideOpen(false);
            // 사용법을 막 보신 그 자리에서 이어 붙인다 — 설정까지 들어가는 분은 거의 없다
            if (!firstRunSetupDone()) setSetupOpen(true);
          }}
        />
      )}
      {setupOpen && (
        <FirstRunSetup currentUser={currentUser} onClose={() => setSetupOpen(false)} />
      )}
      {/* 앱 색 꾸미기 — 뒤로 앱이 보이는 채로 색을 고른다 */}
      <ThemeStudio
        open={themeOpen}
        saved={theme}
        dark={isDarkNow(mode)}
        onClose={() => setThemeOpen(false)}
        onSaved={setTheme}
      />

      {/*
        하루에 처음 여실 때, 다른 것보다 먼저 오늘 함께 읽을 말씀을 알려 드린다.
        누르면 그대로 오늘말씀 화면으로 들어간다. (튜토리얼이 떠 있으면 미룬다)
      */}
      <TodayVerseIntro
        currentUser={currentUser}
        enabled={!guideOpen && !setupOpen}
        onEnter={(tab) => openTab(tab)}
        onOpenChange={setIntroOpen}
        replay={introReplay}
      />

      {/*
        하루 한 번 뜨던 '우리 목표 진행률' 팝업은 뺐다 (2026-09-11).
        앱을 열면 첫 화면이 이미 오늘 말씀을 알려 주는데, 그 뒤에 숫자가 또 뜨니
        들어오자마자 두 번 닫아야 했다. 진행률은 나의 기록에서 언제든 보실 수 있다.
      */}
      {/* Dynamic Header — 공동체 이름만 담백하게, 계정 관련은 톱니(설정)로 옮겼다.
          시안처럼 아래 흰 시트가 이 머리말 위로 겹쳐 올라와야 하므로 sticky 를 쓰지 않는다
          (sticky + z-40 이면 머리말이 시트 위에 그려져 겹침이 안 보인다) */}
      {/* 2026-12-20 레이아웃 B — 흰 머리말: 왼쪽 물고기 표, 가운데 공동체 이름(자간 넓게), 오른쪽 톱니·이름.
          (예전엔 짙은 초록 머리말 위로 흰 시트가 겹쳐 올라왔다) */}
      <header className="relative z-0 bg-white text-[#0C3B2E]">
        {/* 위 여백 — 아이폰·갤럭시처럼 위쪽이 가려지는 기기에서는 그 높이(env)만큼
            자동으로 더 준다. 기종마다 값이 달라서 숫자를 못박지 않는다. */}
        <div className="relative z-10 max-w-4xl mx-auto px-[18px] pt-[calc(env(safe-area-inset-top)+1rem)] pb-7 flex items-center justify-between gap-2">
          {/* 물고기 + 공동체 이름을 왼쪽에 붙여서 (2026-12-20 사용자 요청) */}
          <div className="flex items-center gap-2 min-w-0">
            <IchthysMark size={26} className="shrink-0" />
            <h1 className="text-sm font-extrabold tracking-[0.04em] truncate">
              {brandTitle}
            </h1>
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowAccountMenu(false);
                setShowSettings(true);
              }}
              className="w-9 h-9 rounded-full bg-[#F5F5F5] hover:bg-[#F0F0F0] flex items-center justify-center transition cursor-pointer shrink-0"
              title="설정"
            >
              <Settings size={17} />
            </button>

            {/* 이름 단추 — 누르면 계정 차림표가 열린다.
                차림표 자체는 머리말 밖(아래)에 그린다 — 머리말은 넘치는 부분을 잘라내므로
                여기 안에 두면 차림표가 잘려 보이지 않는다. */}
            <button
              type="button"
              onClick={() => setShowAccountMenu((v) => !v)}
              // 포인트색(레드) 동그라미에 흰 글씨
              className="w-9 h-9 rounded-full bg-[#FFBA00] text-white font-bold text-sm flex items-center justify-center cursor-pointer hover:brightness-105 transition shrink-0"
              title={`${currentUser.name} 계정`}
              aria-haspopup="menu"
              aria-expanded={showAccountMenu}
            >
              {currentUser.name.slice(0, 1)}
            </button>
          </div>
        </div>
      </header>

      {/* 계정 차림표 — 머리말 오른쪽 이름 단추 바로 아래에 뜬다 */}
      <AnimatePresence>
        {showAccountMenu && (
          <>
            {/* 바깥을 누르면 닫힌다 */}
            <div className="fixed inset-0 z-[60]" onClick={() => setShowAccountMenu(false)} />
            <div className="fixed left-0 right-0 z-[61] top-[calc(env(safe-area-inset-top)+3.75rem)] pointer-events-none">
              <div className="max-w-4xl mx-auto px-[18px] flex justify-end">
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={{ duration: 0.14 }}
                  className="pointer-events-auto w-60 bg-white rounded-[20px] shadow-2xl overflow-hidden py-1.5"
                  role="menu"
                >
                  <div className="px-4 py-2.5">
                    <p className="text-sm font-bold text-[#14261E] truncate">{currentUser.name}</p>
                    <p className="text-2xs text-[#6F8377] mt-0.5 truncate">
                      {currentUser.role === "admin" ? "관리자" : "성도님"} · {communityName}
                    </p>
                  </div>

                  {[
                    {
                      key: "profile",
                      icon: <User size={16} />,
                      label: "내 프로필",
                      danger: false,
                      run: () => setProfileMode("profile")
                    },
                    {
                      key: "pin",
                      icon: <Lock size={16} />,
                      label: "비밀번호 변경",
                      danger: false,
                      run: () => setProfileMode("pin")
                    },
                    currentUser.role === "admin"
                      ? {
                          key: "members",
                          icon: <Users size={16} />,
                          label: "지체 계정 관리",
                          danger: false,
                          run: () => setAccountModal("members")
                        }
                      : {
                          key: "leave",
                          icon: <Trash2 size={16} />,
                          label: "계정 탈퇴",
                          danger: true,
                          run: () => setAccountModal("leave")
                        },
                    {
                      key: "switch",
                      icon: <UserCog size={16} />,
                      label: "다른 이름으로 로그인",
                      danger: false,
                      run: handleSwitchAccount
                    },
                    {
                      key: "logout",
                      icon: <LogOut size={16} />,
                      label: "로그아웃",
                      danger: false,
                      run: handleLogout
                    }
                  ].map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowAccountMenu(false);
                        item.run();
                      }}
                      className={`w-full flex items-center gap-2.5 px-4 py-3 text-left text-sm font-semibold hover:bg-[#F9F9F9] transition cursor-pointer border-t border-[#F2F2F2] ${
                        item.danger ? "text-[#B3261E]" : "text-[#14261E]"
                      }`}
                    >
                      <span className={`shrink-0 ${item.danger ? "text-[#B3261E]" : "text-[#4A6B57]"}`}>{item.icon}</span>
                      {item.label}
                    </button>
                  ))}
                </motion.div>
              </div>
            </div>
          </>
        )}
      </AnimatePresence>

      {/* 이름 단추에서 여는 내 프로필 · 비밀번호 창 */}
      <ProfileModal
        open={profileMode !== null}
        mode={profileMode || "profile"}
        onClose={() => setProfileMode(null)}
        currentUser={currentUser}
        onUserUpdate={handleUserUpdated}
      />

      {/* 이름 단추에서 여는 지체 계정 관리 · 탈퇴 창 */}
      <AccountModals
        currentUser={currentUser}
        mode={accountModal}
        onClose={() => setAccountModal(null)}
        onAccountDeleted={() => {
          setAccountModal(null);
          setCurrentUser(null);
          localStorage.removeItem("bible_med_user");
        }}
      />

      {/* Main Container — 머리말 위로 살짝 겹쳐 올라오는 흰 시트 (시안의 .sheet).
          안쪽 여백은 시안 값 그대로(22px 18px 30px) — 이 하나로 모든 글의 왼쪽 선을 맞춘다.
          각 화면이 따로 좌우 여백을 더하지 않아야 제목·본문·버튼이 같은 선에서 시작한다. */}
      {/* z-index 를 일부러 주지 않는다.
          숫자를 주면 이 안에서 여는 팝업이 아무리 높은 값을 써도 이 층을 넘지 못해
          하단 탭 바(z-50) 아래에 깔린다. 겹침(머리말 위로 올라오는 것)은 DOM 순서만으로도 된다. */}
      <main className="relative -mt-[18px] bg-white rounded-t-[22px] max-w-4xl mx-auto px-[18px] pt-[22px] pb-[30px]">
        {showSettings ? (
          <div className="space-y-4 sm:space-y-5">
            {/* 2026-12-20 레이아웃 B — 돌아가기 단추 + 작은 줄 + 큰 두 줄 (다른 탭과 같은 꼴) */}
            <div className="px-0.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  className="w-8 h-8 -ml-1 rounded-full bg-[#F5F5F5] hover:bg-[#F0F0F0] flex items-center justify-center text-[#14261E] transition cursor-pointer shrink-0"
                  aria-label="나의 기록으로 돌아가기"
                >
                  <ChevronLeft size={17} />
                </button>
                <p className="text-xs font-semibold text-[#8C8799] truncate">설정 · 화면 · 글씨 · 알림 · 공동체</p>
              </div>
              <h2 className="mt-2 text-2xl font-extrabold text-[#0C3B2E] leading-snug break-keep">
                나에게 맞게
                <br />
                앱을 맞춰요
              </h2>
            </div>

            <ScreenModeSetting mode={mode} onChange={changeMode} />

            <NotificationSettings currentUser={currentUser} />

            <CommunitySettings currentUser={currentUser} onRenamed={setCommunityName} />

            {/*
              묵상 · 꾸미기 · 행사 — 한 줄짜리 묶음이 셋이라 상자 하나로 모았다 (2026-12-20 레이아웃 B).
              줄마다 하는 일은 그대로다.
            */}
            <div>
              <SectionLabel>묵상 · 꾸미기</SectionLabel>
              <RowGroup>
                {/* 영성일기 — 쓰시는 분만 켜 둔다 (기본은 없다) */}
                <Row
                  icon={<Lock size={17} />}
                  title="영성일기 쓰기"
                  sub="나만 보는 일기장을 묵상일기 화면에 둡니다 · 내 기기에서만"
                  right={
                    <Switch
                      checked={journalEnabled}
                      onChange={() => {
                        const next = !journalEnabled;
                        setJournalEnabled(next);
                        setJournalOn(next);
                      }}
                      label="영성일기 쓰기"
                    />
                  }
                />
                {/* 꾸미기 — 각자 자기 기기에서 고른다 (다른 분께는 영향이 없다) */}
                <Row
                  icon={<Palette size={17} />}
                  title="앱 색 꾸미기"
                  sub="상자 · 글씨 · 그라데이션 색을 직접 고릅니다 · 내 기기에서만"
                  onClick={() => setThemeOpen(true)}
                />
                {/* 성경퀴즈대회 — 관리자가 켜면 모든 지체에게 탭이 선다 */}
                {currentUser.role === "admin" && (
                  <Row
                    icon={<Trophy size={17} />}
                    title="성경퀴즈대회 열기"
                    sub="문제를 풀어 보는 탭이 모든 지체에게 생깁니다"
                    right={
                      <Switch
                        checked={quizOn}
                        onChange={async () => {
                          const next = !quizOn;
                          setQuizOn(next); // 눌렀을 때 바로 바뀌게 (저장은 뒤따라간다)
                          try {
                            await authFetch("/api/quiz", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ active: next })
                            });
                          } catch (err) {
                            console.error("퀴즈대회 설정 저장 실패:", err);
                          }
                        }}
                        label="성경퀴즈대회 열기"
                      />
                    }
                  />
                )}
              </RowGroup>
            </div>

            {/* 안내 */}
            <div>
              <SectionLabel>안내</SectionLabel>
              <RowGroup>
                <Row
                  icon={<BookOpen size={17} />}
                  title="오늘 첫 화면 다시 보기"
                  sub="하루에 한 번 뜨는 '오늘 함께 읽을 말씀' 화면을 지금 봅니다"
                  onClick={() => {
                    setShowSettings(false);
                    setIntroReplay((v) => v + 1);
                  }}
                />
                <Row
                  icon={<HelpCircle size={17} />}
                  title="앱 사용법 다시 보기"
                  sub="탭마다 무엇을 하는 곳인지 알려 드립니다"
                  onClick={() => {
                    setShowSettings(false);
                    setGuideOpen(true);
                  }}
                />
                {currentUser.role === "admin" && !challengeOn && (
                  <Row
                    icon={<Trophy size={16} />}
                    title="성경읽기 챌린지 시작하기"
                    sub="시작하면 탭이 하나 생기고 감사·칭찬은 잠시 접힙니다"
                    badge="관리자"
                    onClick={() => openTab('challenge')}
                  />
                )}
              </RowGroup>
            </div>

            {/* 앱 버전 — 휴대폰에 옛 화면이 남아 있는지 확인할 때 쓴다 */}
            <p className="text-2xs text-[#A8B3A9] text-center pt-1">앱 버전 {__BUILD_TIME__}</p>
          </div>
        ) : (
        <>
        {/* PC 탭 — 아래 모바일 바와 같은 목록(visibleTabs)에서 그린다 */}
        <div
          className="hidden md:grid gap-1.5 bg-[#F9F9F9] p-1 rounded-3xl"
          style={{ gridTemplateColumns: `repeat(${visibleTabs.length}, minmax(0, 1fr))` }}
        >
          {visibleTabs.map((key) => {
            const t = TAB_DEFS[key];
            const on = activeTab === key;
            return (
              <button
                key={key}
                onClick={() => openTab(key)}
                className={`flex items-center justify-center gap-1.5 py-2.5 rounded-3xl text-xs font-bold transition cursor-pointer ${
                  on ? "grad-forest text-white" : "text-[#6F8377] hover:text-[#0C3B2E]"
                }`}
              >
                <t.icon size={15} />
                {t.label}
              </button>
            );
          })}
        </div>


        {/* Selected View Window */}
        <div
          id="view-portal"
          ref={viewPortalRef}
          // 좌우(·모바일은 위) 여백을 이 상자의 '안쪽 여백' 으로 옮겼다 — 보이는 자리는 그대로다.
          // overflow-x-hidden 은 안쪽 여백까지는 자르지 않으므로, 성경통독처럼
          // 바탕색을 화면 끝까지(시트 머리까지) 깔고 싶은 탭이 -mx/-mt 로 펼칠 수 있다 (2026-12-20)
          className="min-h-[50vh] overflow-x-hidden -mx-[18px] px-[18px] -mt-[22px] pt-[22px] md:mt-0 md:pt-0"
          style={{ touchAction: "pan-y" }}
          {...tabSwipeHandlers}
        >
          <div ref={rawTabSwipe.dragRef}>
          <AnimatePresence mode="wait">
            {activeTab === 'notice' && (
              <motion.div
                key="notice-tab"
                {...tabMotion}
              >
                <DailyNotice 
                  currentUser={currentUser} 
                  allUsers={allUsers} 
                  onVerseSelect={handleVerseFromNotice}
                  onSelectVerseForMeditation={handleSelectVerseForMeditation} 
                />
              </motion.div>
            )}

            {activeTab === 'feed' && (
              <motion.div
                key="feed-tab"
                {...tabMotion}
              >
                <MeditationFeed 
                  currentUser={currentUser} 
                  allUsers={allUsers}
                  journalEnabled={journalEnabled}
                  prefilledVerse={prefilledVerse}
                  onClearPrefilledVerse={() => setPrefilledVerse(null)}
                />
              </motion.div>
            )}

            {activeTab === 'gratitude' && (
              <motion.div
                key="gratitude-tab"
                {...tabMotion}
              >
                <DailyGratitude currentUser={currentUser} allUsers={allUsers} />
              </motion.div>
            )}

            {activeTab === 'challenge' && (
              <motion.div
                key="challenge-tab"
                {...tabMotion}
              >
                <ChallengeTab
                  currentUser={currentUser}
                  onOpenBible={(query) => {
                    // 챌린지에서 "○장 읽으러 가기" 를 누르면 통독 탭이 그 장을 펴 준다
                    setBibleQuery({ query, nonce: Date.now() });
                    setActiveTab('bible');
                    window.scrollTo({ top: 0 });
                  }}
                  onChanged={refreshChallenge}
                />
              </motion.div>
            )}

            {activeTab === 'bible' && (
              <motion.div
                key="bible-tab"
                {...tabMotion}
              >
                <BibleReader
                  currentUser={currentUser}
                  onSelectVerseForMeditation={handleSelectVerseForMeditation}
                  initialQuery={bibleQuery.query}
                  queryNonce={bibleQuery.nonce}
                />
              </motion.div>
            )}


            {activeTab === 'my' && (
              <motion.div
                key="my-tab"
                {...tabMotion}
              >
                <MyMeditations currentUser={currentUser} />
              </motion.div>
            )}

            {activeTab === 'quiz' && (
              <motion.div
                key="quiz-tab"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
              >
                <BibleQuizTab />
              </motion.div>
            )}

            {SHOW_QNA_TAB && activeTab === 'qna' && (
              <motion.div
                key="qna-tab"
                {...tabMotion}
              >
                <BibleQnA currentUser={currentUser} />
              </motion.div>
            )}

          </AnimatePresence>
          </div>
        </div>
        </>
        )}
      </main>

      {/* 모바일 하단 바 — 위 PC 탭과 같은 목록에서 그린다. 설정 화면에서는 숨긴다(탭이 아니므로) */}
      {/*
        2026-12-20 레이아웃 B — 짙은 막대 + 지금 탭은 민트 동그라미로 막대 위로 떠오른다.
        짙은 막대는 맨 위 20px 를 비워 두고 깐다 — 그 빈 자리로 동그라미가 솟는다.
        (가로 스크롤 상자는 넘치는 위쪽을 잘라내므로, 동그라미가 상자 '안' 의 빈 자리에 서게 했다)
        빈 자리가 아래 화면의 누름을 막지 않도록 단추만 누를 수 있게 둔다.
      */}
      {!showSettings && (
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 pointer-events-none">
          <div className="absolute inset-x-0 bottom-0 top-5 bg-[#231E32] rounded-t-[26px] shadow-[0_-6px_20px_rgba(35,30,50,0.18)]" />
          <div className="relative flex items-stretch overflow-x-auto px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            {visibleTabs.map((key) => {
              const t = TAB_DEFS[key];
              const on = activeTab === key;
              return (
                <button
                  key={key}
                  onClick={() => openTab(key)}
                  className="pointer-events-auto flex-1 flex flex-col items-center px-0.5 pt-0 pb-1 cursor-pointer min-w-[56px]"
                >
                  {on ? (
                    <span
                      className="w-[50px] h-[50px] rounded-full bg-[#6DCCB0] text-white flex items-center justify-center border-[5px] shadow-[0_8px_16px_-6px_rgba(35,30,50,0.45)] transition-transform"
                      style={{ borderColor: "var(--u-page-bg, #FFFFFF)" }}
                    >
                      <t.icon size={20} />
                    </span>
                  ) : (
                    <span className="h-[50px] flex items-end justify-center pb-1.5 text-[#9C97AB]">
                      <t.icon size={20} />
                    </span>
                  )}
                  <span className={`text-2xs font-semibold mt-1 ${on ? "text-white" : "text-[#9C97AB]"}`}>{t.short}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
