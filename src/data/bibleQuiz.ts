/**
 * 은혜교회 전교인 성경퀴즈대회 문제.
 *
 * 교회에서 받은 문제지 두 장(HTML)을 **그대로 옮긴 것**이다 — 손으로 다시 치면
 * 126 문항에서 오타가 안 날 수 없어 파일에서 긁어 왔다.
 * 대회 전 '힌트찾기' 16장은 빼 달라고 하셔서 넣지 않았다.
 *
 * ⚠️ 옮기면서 **개역개정 본문과 한 절씩 대조해 오류를 고쳤다.**
 *    고친 자리는 `fixed` 에 적어 두었다 — 원래 문제지와 달라 보이면 그 때문이다.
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

export const QUIZ_SECTIONS: QuizSection[] = [
  {
    id: "team",
    title: "단체전 기본",
    sub: "OX · 객관식 · 단답형",
    questions: [
      {
        id: "team-1",
        prompt: "에베소서 2장에 따르면 우리는 행위로 구원을 받는다.",
        answer: "X",
        kind: "ox"
      },
      {
        id: "team-2",
        prompt: "바울은 빌립보서에서 “항상 기뻐하라”고 권면한다.",
        answer: "O",
        kind: "ox"
      },
      {
        id: "team-3",
        prompt: "골로새서에서 그리스도는 교회의 머리라고 표현된다.",
        answer: "O",
        kind: "ox"
      },
      {
        id: "team-4",
        prompt: "빌레몬서의 중심 인물 중 하나는 오네시모이다.",
        answer: "O",
        kind: "ox"
      },
      {
        id: "team-5",
        prompt: "에베소서 2장에서 구원은 무엇으로 말미암는다고 합니까?",
        choices: ["행위","은혜와 믿음","지식","율법"],
        answer: "은혜와 믿음",
        kind: "choice"
      },
      {
        id: "team-6",
        prompt: "빌립보서에서 “내게 사는 것이 그리스도니 죽는 것도 유익함이라”라고 말한 사람은?",
        choices: ["베드로","바울","디모데","에바브로디도"],
        answer: "바울",
        kind: "choice"
      },
      {
        id: "team-7",
        prompt: "골로새서에서 “모든 것 위에” 입으라고 하는 것은?",
        choices: ["지식","사랑","능력","지혜"],
        answer: "사랑",
        kind: "choice"
      },
      {
        id: "team-8",
        prompt: "빌레몬서에서 오네시모와 관련하여 바울이 부탁한 것은?",
        choices: ["그를 감옥에 보내라","그를 형제로 받아 주라","그를 예루살렘으로 보내라","그를 바울에게 보내라"],
        answer: "그를 형제로 받아 주라",
        kind: "choice"
      },
      {
        id: "team-9",
        prompt: "에베소서에서 교회를 그리스도의 무엇이라고 표현합니까?",
        answer: "몸",
        kind: "short"
      },
      {
        id: "team-10",
        prompt: "빌립보서 4장에서 “아무 것도 염려하지 말고” 대신 무엇을 하라고 합니까?",
        answer: "기도와 간구 / 감사함으로 하나님께 아뢰라",
        kind: "short"
      },
      {
        id: "team-11",
        prompt: "골로새서에서 “위의 것을 생각하고 땅의 것을 생각하지 말라”고 합니다. 여기서 위의 것은 누구와 관련되어 있습니까?",
        answer: "그리스도 / 하나님",
        kind: "short"
      },
      {
        id: "team-12",
        prompt: "빌레몬서에서 바울이 오네시모의 빚을 자신에게 청구하라고 말한 이유는 무엇입니까?",
        answer: "자신이 대신 갚겠다고 했기 때문",
        kind: "short"
      },
      {
        id: "team-13",
        prompt: "에베소서 6장에서 성도가 가져야 할 방어용 무기 중 하나로 나오는 것은?",
        answer: "믿음의 방패 / 의의 흉배 / 구원의 투구 등",
        kind: "short"
      },
      {
        id: "team-14",
        prompt: "빌립보서에서 바울은 자신의 과거의 유익을 그리스도를 위하여 무엇으로 여겼습니까?",
        answer: "해로 여김",
        kind: "short"
      },
      {
        id: "team-15",
        prompt: "골로새서에서 바울과 함께 편지를 시작하는 사람은 누구입니까?",
        answer: "디모데",
        kind: "short"
      },
      {
        id: "team-16",
        prompt: "빌레몬서에서 바울은 오네시모를 무엇이라고 부릅니까? (갇힌 중에서 낳은 …)",
        answer: "아들",
        kind: "short",
        fixed: "본문에 바울을 ‘아버지’ 라 한 말은 없다. “갇힌 중에서 낳은 아들 오네시모”(1:10)"
      },
    ]
  },
  {
    id: "chosung",
    title: "초성 퀴즈",
    sub: "자음만 보고 맞히기",
    questions: [
      {
        id: "chosung-1",
        prompt: "ㅇㄴㅅㅁ (빌레몬서에 등장하는 인물)",
        answer: "오네시모",
        kind: "chosung"
      },
      {
        id: "chosung-2",
        prompt: "ㅇㅂㅂㄹ (골로새 교회의 일꾼이며 바울이 칭찬한 인물)",
        answer: "에바브라",
        kind: "chosung"
      },
      {
        id: "chosung-3",
        prompt: "ㅇㅋㅂ (골로새서에서 직분을 삼가 이루라고 권면받은 사람)",
        answer: "아킵보",
        kind: "chosung"
      },
      {
        id: "chosung-4",
        prompt: "ㅇㅍㄹㄷㄷ (빌립보 교회에서 바울을 섬긴 사람)",
        answer: "에바브로디도",
        kind: "chosung"
      },
      {
        id: "chosung-5",
        prompt: "ㄷㅁㄷ (바울과 함께 빌립보서·골로새서 서두에 등장)",
        answer: "디모데",
        kind: "chosung"
      },
      {
        id: "chosung-6",
        prompt: "ㄷㄱㄱ (골로새서에서 바울이 보내는 사랑받는 형제)",
        answer: "두기고",
        kind: "chosung"
      },
      {
        id: "chosung-7",
        prompt: "ㅂㅇ (에베소서·빌립보서·골로새서·빌레몬서의 주요 저자)",
        answer: "바울",
        kind: "chosung"
      },
      {
        id: "chosung-8",
        prompt: "ㅂㄹㅁ (오네시모의 주인이며 바울이 편지를 보낸 사람)",
        answer: "빌레몬",
        kind: "chosung"
      },
      {
        id: "chosung-9",
        prompt: "ㅇㅎ (에베소서 2장에서 하나님이 우리를 무엇으로 구원하셨다고 합니까?)",
        answer: "은혜",
        kind: "chosung"
      },
      {
        id: "chosung-10",
        prompt: "ㅁㅇ (에베소서 2장 8절에서 은혜와 함께 등장하는 것)",
        answer: "믿음",
        kind: "chosung"
      },
      {
        id: "chosung-11",
        prompt: "ㅅㄹ (골로새서 3장에서 모든 것 위에 입으라고 하는 것)",
        answer: "사랑",
        kind: "chosung"
      },
      {
        id: "chosung-12",
        prompt: "ㅎㅍ (그리스도께서 십자가로 이루신 것과 관련된 단어)",
        answer: "화평",
        kind: "chosung"
      },
      {
        id: "chosung-13",
        prompt: "ㅂㄱ (그리스도인이 전해야 할 것)",
        answer: "복음",
        kind: "chosung"
      },
      {
        id: "chosung-14",
        prompt: "ㄱㄷ (에베소서 6장 18절에서 항상 힘쓰라고 하는 것)",
        answer: "기도",
        kind: "chosung"
      },
      {
        id: "chosung-15",
        prompt: "ㅅㅅㄹㅁ (그리스도인이 벗어버려야 할 옛 사람과 대비되는 것)",
        answer: "새 사람",
        kind: "chosung"
      },
      {
        id: "chosung-16",
        prompt: "ㄱㅎ (그리스도 안에서 하나가 되어야 하는 공동체)",
        answer: "교회",
        kind: "chosung"
      },
    ]
  },
  {
    id: "memory",
    title: "성경 암송",
    sub: "빈칸 채우기",
    questions: [
      {
        id: "memory-1",
        prompt: "(에베소서 2:8) “너희는 그 은혜에 의하여 믿음으로 말미암아 (　　　　)을 받았으니”",
        answer: "구원",
        kind: "short"
      },
      {
        id: "memory-2",
        prompt: "(에베소서 2:8) “이것은 너희에게서 난 것이 아니요 하나님의 (　　　　)이라”",
        answer: "선물",
        kind: "short"
      },
      {
        id: "memory-3",
        prompt: "(에베소서 4:32) “서로 친절하게 하며 불쌍히 여기며 서로 (　　　　)하기를”",
        answer: "용서",
        kind: "short"
      },
      {
        id: "memory-4",
        prompt: "(에베소서 5:2) “그리스도께서 너희를 사랑하신 것 같이 너희도 (　　　　) 가운데서 행하라”",
        answer: "사랑",
        kind: "short"
      },
      {
        id: "memory-5",
        prompt: "(빌립보서 1:6) “너희 안에서 착한 일을 시작하신 이가 그리스도 예수의 날까지 이루실 줄을 우리는 (　　　　)하노라”",
        answer: "확신",
        kind: "short"
      },
      {
        id: "memory-6",
        prompt: "(빌립보서 1:21) “이는 내게 사는 것이 (　　　　)니 죽는 것도 유익함이라”",
        answer: "그리스도",
        kind: "short"
      },
      {
        id: "memory-7",
        prompt: "(빌립보서 2:14) “모든 일을 원망과 (　　　　)가 없이 하라”",
        answer: "시비",
        kind: "fill",
        fixed: "본문은 “원망과 시비가 없이” — 빈칸 뒤 조사를 ‘이’에서 ‘가’로 고쳤다"
      },
      {
        id: "memory-8",
        prompt: "(빌립보서 4:4) “주 안에서 항상 (　　　　)하라 내가 다시 말하노니 기뻐하라”",
        answer: "기뻐",
        kind: "short"
      },
      {
        id: "memory-9",
        prompt: "(골로새서 3:2) “위의 것을 생각하고 (　　　　)의 것을 생각하지 말라”",
        answer: "땅",
        kind: "short"
      },
      {
        id: "memory-10",
        prompt: "(골로새서 3:14) “이 모든 것 위에 (　　　　)을 더하라 이는 온전하게 매는 띠니라”",
        answer: "사랑",
        kind: "short"
      },
      {
        id: "memory-11",
        prompt: "(골로새서 3:17) “또 무엇을 하든지 말에나 일에나 다 주 예수의 (　　　　)으로 하고”",
        answer: "이름",
        kind: "short"
      },
      {
        id: "memory-12",
        prompt: "(골로새서 4:2) “기도를 계속하고 기도에 (　　　　)함으로 깨어 있으라”",
        answer: "감사",
        kind: "short"
      },
      {
        id: "memory-13",
        prompt: "(빌레몬서 1:6) “이로써 네 믿음의 교제가 우리 가운데 있는 선을 알게 하고 그리스도께 이르도록 역사하느니라”에서 강조되는 것은?",
        answer: "믿음의 교제",
        kind: "short",
        fixed: "본문은 “이로써” 로 시작한다"
      },
      {
        id: "memory-14",
        prompt: "(빌레몬서 1:11) “그가 전에는 네게 (　　　　)하였으나 이제는 나와 네게 유익하므로”",
        answer: "무익",
        kind: "fill",
        fixed: "“무익하지 아니하였으나” 로 채워져 뜻이 정반대였다 → “무익하였으나”"
      },
      {
        id: "memory-15",
        prompt: "(빌레몬서 1:16) “이후로는 종과 같이 대하지 아니하고 종 이상으로 곧 사랑 받는 (　　　　)로 둘 자라”",
        answer: "형제",
        kind: "short"
      },
      {
        id: "memory-16",
        prompt: "(에베소서 6:11) “마귀의 (　　　　)를 능히 대적하기 위하여 하나님의 전신 갑주를 입으라”",
        answer: "간계",
        kind: "short"
      },
    ]
  },
  {
    id: "soloA",
    title: "개인전 A",
    sub: "대표 릴레이",
    questions: [
      {
        id: "soloA-1",
        prompt: "에베소서 2장에서 구원은 무엇으로 말미암습니까?",
        answer: "은혜와 믿음",
        kind: "short"
      },
      {
        id: "soloA-2",
        prompt: "빌립보서에서 “내게 사는 것이 그리스도”라고 고백한 사람은?",
        answer: "바울",
        kind: "short"
      },
      {
        id: "soloA-3",
        prompt: "골로새서에서 그리스도를 교회의 무엇이라고 합니까?",
        answer: "머리",
        kind: "short"
      },
      {
        id: "soloA-4",
        prompt: "빌레몬서에서 바울이 아들이라고 표현한 사람은?",
        answer: "오네시모",
        kind: "short"
      },
      {
        id: "soloA-5",
        prompt: "에베소서 6장에서 성령의 검은 무엇입니까?",
        answer: "하나님의 말씀",
        kind: "short"
      },
      {
        id: "soloA-6",
        prompt: "빌립보서에서 “항상 기뻐하라”고 한 대상은 누구입니까?",
        answer: "주 안에서 / 성도들",
        kind: "short"
      },
      {
        id: "soloA-7",
        prompt: "골로새서에서 “위의 것을 생각하라”고 했을 때 대비되는 것은?",
        answer: "땅의 것",
        kind: "short"
      },
      {
        id: "soloA-8",
        prompt: "빌레몬서에서 바울은 오네시모의 빚을 어떻게 하겠다고 했습니까?",
        answer: "자신이 갚겠다고 함",
        kind: "short"
      },
      {
        id: "soloA-9",
        prompt: "에베소서 4장에서 교회를 세우기 위해 주신 직분 가운데 하나가 아닌 것은?",
        choices: ["사도","선지자","전도자","왕"],
        answer: "왕",
        kind: "choice"
      },
      {
        id: "soloA-10",
        prompt: "빌립보서 3장에서 바울은 자신의 의를 어디에서 얻으려고 하지 않았습니까?",
        answer: "율법에서",
        kind: "short"
      },
      {
        id: "soloA-11",
        prompt: "골로새서 4장에서 아킵보에게 주어진 권면은 무엇입니까?",
        answer: "주 안에서 받은 직분을 삼가 이루라",
        kind: "short"
      },
      {
        id: "soloA-12",
        prompt: "빌레몬서에서 오네시모는 과거에는 유익하지 않았지만 이제는 어떻게 되었습니까?",
        answer: "유익한 사람",
        kind: "short"
      },
      {
        id: "soloA-13",
        prompt: "에베소서에서 “그리스도의 몸”이라고 표현된 것은?",
        answer: "교회",
        kind: "short"
      },
      {
        id: "soloA-14",
        prompt: "빌립보서에서 바울이 모든 상황에서 배웠다고 한 것은 무엇입니까?",
        answer: "자족",
        kind: "short"
      },
      {
        id: "soloA-15",
        prompt: "골로새서에서 말이나 일이나 무엇의 이름으로 하라고 합니까?",
        answer: "주 예수의 이름",
        kind: "short"
      },
      {
        id: "soloA-16",
        prompt: "빌레몬서에서 바울은 빌레몬에게 오네시모를 어떤 관계로 받아들이라고 합니까?",
        answer: "사랑받는 형제",
        kind: "short"
      },
    ]
  },
  {
    id: "soloB",
    title: "개인전 B",
    sub: "대표 최강전 · 고난도",
    questions: [
      {
        id: "soloB-1",
        prompt: "에베소서 4:11에 기록된 다섯 가지 직분을 모두 말하시오.",
        answer: "사도, 선지자, 복음 전하는 자, 목사와 교사",
        kind: "short"
      },
      {
        id: "soloB-2",
        prompt: "에베소서 6장에서 성령의 검은 무엇을 의미합니까?",
        answer: "하나님의 말씀",
        kind: "short"
      },
      {
        id: "soloB-3",
        prompt: "에베소서 2장에서 그리스도께서 허물어뜨리신 것은 무엇입니까?",
        answer: "중간에 막힌 담 / 원수 된 것",
        kind: "short"
      },
      {
        id: "soloB-4",
        prompt: "에베소서 1장에서 그리스도는 교회의 무엇이라고 표현됩니까?",
        answer: "머리",
        kind: "short"
      },
      {
        id: "soloB-5",
        prompt: "바울은 자신의 과거에 유익했던 것들을 그리스도를 위하여 어떻게 여겼습니까?",
        answer: "해로 여김",
        kind: "short"
      },
      {
        id: "soloB-6",
        prompt: "빌립보서 3장에서 바울은 푯대를 향하여 무엇을 좇아간다고 합니까?",
        answer: "그리스도 예수 안에서 하나님이 위에서 부르신 부름의 상",
        kind: "short"
      },
      {
        id: "soloB-7",
        prompt: "빌립보서 4장에서 어떤 상황에서도 자족하기를 배웠다고 합니다. 그 비결은 누구에게서 얻습니까?",
        answer: "자기를 능하게 하시는 그리스도",
        kind: "short"
      },
      {
        id: "soloB-8",
        prompt: "빌립보서에서 바울과 함께 편지를 시작하는 사람은?",
        answer: "디모데",
        kind: "short"
      },
      {
        id: "soloB-9",
        prompt: "골로새서 1:15에서 그리스도를 어떻게 표현합니까?",
        answer: "보이지 아니하는 하나님의 형상 / 모든 피조물보다 먼저 나신 이",
        kind: "short"
      },
      {
        id: "soloB-10",
        prompt: "골로새서 2:9에서 그리스도 안에 무엇이 육체로 거하신다고 합니까?",
        answer: "신성의 모든 충만",
        kind: "short"
      },
      {
        id: "soloB-11",
        prompt: "골로새서 4:17에서 아킵보에게 맡겨진 것은 무엇입니까?",
        answer: "주 안에서 받은 직분",
        kind: "short"
      },
      {
        id: "soloB-12",
        prompt: "골로새서 4장에서 오네시모를 어떤 사람이라고 소개합니까?",
        answer: "신실하고 사랑받는 형제",
        kind: "short"
      },
      {
        id: "soloB-13",
        prompt: "빌레몬서에서 바울은 오네시모를 왜 다시 빌레몬에게 돌려보냅니까?",
        answer: "빌레몬의 승낙 없이 억지로 하지 않고 자발적으로 선을 행하게 하려 함",
        kind: "short"
      },
      {
        id: "soloB-14",
        prompt: "바울은 오네시모가 빌레몬에게 무엇을 빚졌다면 누구에게 청구하라고 합니까?",
        answer: "바울 자신에게",
        kind: "short"
      },
      {
        id: "soloB-15",
        prompt: "바울은 오네시모를 더 이상 무엇과 같이 대하지 말라고 합니까?",
        answer: "종",
        kind: "short"
      },
      {
        id: "soloB-16",
        prompt: "빌레몬서에서 오네시모를 받아들이는 관계를 단계적으로 말하면 어떻게 표현됩니까?",
        answer: "종이 아니라 종 이상, 곧 사랑받는 형제",
        kind: "short"
      },
    ]
  },
  {
    id: "final",
    title: "최종전",
    sub: "고난도 변별",
    questions: [
      {
        id: "final-1",
        prompt: "에베소서 6장의 하나님의 전신갑주를 순서대로 말하시오.",
        answer: "진리의 허리띠 → 의의 호심경 → 평안의 복음이 준비한 신 → 믿음의 방패 → 구원의 투구 → 성령의 검",
        kind: "short"
      },
      {
        id: "final-2",
        prompt: "에베소서에서 “옛 사람”과 반대되는 표현은?",
        answer: "새 사람",
        kind: "short"
      },
      {
        id: "final-3",
        prompt: "에베소서 5장에서 남편과 아내의 관계를 그리스도와 무엇의 관계에 비유합니까?",
        answer: "교회",
        kind: "short"
      },
      {
        id: "final-4",
        prompt: "에베소서 6장에서 전신갑주를 입은 후 특별히 계속 힘쓰라고 하는 것은?",
        answer: "기도",
        kind: "short"
      },
      {
        id: "final-5",
        prompt: "빌립보서 2장에서 그리스도의 낮아지심 이후 하나님께서 그를 어떻게 하셨습니까?",
        answer: "지극히 높여 모든 이름 위에 뛰어난 이름을 주심",
        kind: "short"
      },
      {
        id: "final-6",
        prompt: "빌립보서에서 바울이 “그리스도 예수 안에서 하나님이 위에서 부르신 부름의 상”을 향해 무엇을 한다고 합니까?",
        answer: "달려감 / 좇아감",
        kind: "short"
      },
      {
        id: "final-7",
        prompt: "빌립보서 4:8에서 생각해야 할 것들을 세 가지 이상 말하시오.",
        answer: "참되며, 경건하며, 옳으며, 정결하며, 사랑 받을 만하며, 칭찬 받을 만하며 등",
        kind: "short"
      },
      {
        id: "final-8",
        prompt: "빌립보서에서 바울에게 보내져 섬겼으며 병이 들었다가 회복된 사람은?",
        answer: "에바브로디도",
        kind: "short"
      },
      {
        id: "final-9",
        prompt: "골로새서 1장에서 만물이 누구로 말미암아 창조되었다고 합니까?",
        answer: "그리스도 / 그로 말미암아",
        kind: "short"
      },
      {
        id: "final-10",
        prompt: "골로새서 3장에서 위의 것을 생각하라고 권면한 이유는 성도들이 누구와 함께 다시 살리심을 받았기 때문입니까?",
        answer: "그리스도",
        kind: "short"
      },
      {
        id: "final-11",
        prompt: "골로새서 3장에서 “모든 것 위에” 입어야 할 것은?",
        answer: "사랑",
        kind: "short"
      },
      {
        id: "final-12",
        prompt: "골로새서 4장에서 기도할 때 어떤 태도로 깨어 있으라고 합니까?",
        answer: "감사함으로",
        kind: "short"
      },
      {
        id: "final-13",
        prompt: "빌레몬서에서 오네시모가 과거에는 어떤 사람이었고 현재는 어떤 사람이 되었습니까?",
        answer: "전에는 무익했으나 이제는 유익함",
        kind: "short"
      },
      {
        id: "final-14",
        prompt: "바울은 빌레몬에게 오네시모를 자신을 대하는 것처럼 대하라고 말하면서 어떤 표현을 사용합니까?",
        answer: "나를 동역자로 알진대 그를 영접하기를 내게 하듯 하고",
        kind: "short"
      },
      {
        id: "final-15",
        prompt: "빌레몬서에서 바울은 자신이 친필로 무엇을 기록했다고 말합니까?",
        answer: "“내가 갚으려니와” (빌레몬서 1:19)",
        kind: "short",
        fixed: "본문은 “내가 갚으려니와”(1:19)"
      },
      {
        id: "final-16",
        prompt: "에베소서·빌립보서·골로새서·빌레몬서 네 권에 공통적으로 흐르는 핵심 주제를 하나로 정리한다면?",
        answer: "그리스도 안에서의 믿음과 삶 / 복음 안에서의 사랑과 공동체의 삶",
        kind: "short"
      },
    ]
  },
  {
    id: "verses",
    title: "말씀 빈칸 30",
    sub: "에베소서 · 빌립보서 · 골로새서 · 빌레몬서",
    questions: [
      {
        id: "verses-1",
        prompt: "우리는 그리스도 안에서 그의 은혜의 풍성함을 따라 그의 피로 말미암아 속량 곧 (　　　　)을 받았느니라.",
        answer: "죄 사함",
        ref: "에베소서 1:7",
        kind: "fill"
      },
      {
        id: "verses-2",
        prompt: "우리는 그리스도 예수 안에서 무엇을 위하여 지으심을 받았습니까?",
        answer: "선한 일",
        ref: "에베소서 2:10",
        kind: "fill"
      },
      {
        id: "verses-3",
        prompt: "그러므로 이제부터 너희는 외인도 아니요 나그네도 아니요 오직 성도들과 동일한 (　　　　)이요 하나님의 권속이라.",
        answer: "시민",
        ref: "에베소서 2:19",
        kind: "fill"
      },
      {
        id: "verses-4",
        prompt: "믿음으로 말미암아 그리스도께서 너희 마음에 (　　　　) 하시옵고.",
        answer: "계시게",
        ref: "에베소서 3:17",
        kind: "fill"
      },
      {
        id: "verses-5",
        prompt: "분을 내어도 (　　　　) 말며 해가 지도록 분을 품지 말고.",
        choices: ["죄를 지어도","죄를 짓지","크게","오래"],
        answer: "죄를 짓지",
        ref: "에베소서 4:26",
        kind: "choice"
      },
      {
        id: "verses-6",
        prompt: "하나님의 성령을 (　　　　)하게 하지 말라 그 안에서 너희가 구원의 날까지 인치심을 받았느니라.",
        answer: "근심",
        ref: "에베소서 4:30",
        kind: "fill"
      },
      {
        id: "verses-7",
        prompt: "술 취하지 말라 이는 (　　　　)한 것이니 오직 성령으로 충만함을 받으라.",
        answer: "방탕",
        ref: "에베소서 5:18",
        kind: "fill"
      },
      {
        id: "verses-8",
        prompt: "또 아비들아 너희 자녀를 노엽게 하지 말고 오직 주의 교훈과 (　　　　)로 양육하라.",
        answer: "훈계",
        ref: "에베소서 6:4",
        kind: "fill",
        fixed: "“훈계으로” 가 되어 조사가 틀렸다 → “훈계로”"
      },
      {
        id: "verses-9",
        prompt: "내가 너희를 생각할 때마다 나의 (　　　　)께 감사하며.",
        answer: "하나님",
        ref: "빌립보서 1:3",
        kind: "fill"
      },
      {
        id: "verses-10",
        prompt: "오직 너희는 그리스도의 복음에 합당하게 (　　　　).",
        answer: "생활하라",
        ref: "빌립보서 1:27",
        kind: "fill"
      },
      {
        id: "verses-11",
        prompt: "아무 일에든지 다툼이나 허영으로 하지 말고 오직 (　　　　) 마음으로 각각 자기보다 남을 낫게 여기고.",
        choices: ["교만한","겸손한","열심인","거룩한"],
        answer: "겸손한",
        ref: "빌립보서 2:3",
        kind: "choice"
      },
      {
        id: "verses-12",
        prompt: "너희 안에 이 마음을 품으라 곧 그리스도 예수의 (　　　　)이니.",
        answer: "마음",
        ref: "빌립보서 2:5",
        kind: "fill"
      },
      {
        id: "verses-13",
        prompt: "항상 복종하여 두렵고 떨림으로 너희 (　　　　)을 이루라.",
        answer: "구원",
        ref: "빌립보서 2:12",
        kind: "fill"
      },
      {
        id: "verses-14",
        prompt: "뒤에 있는 것은 잊어버리고 앞에 있는 것을 잡으려고 (　　　　)을 향하여 그리스도 예수 안에서 하나님이 위에서 부르신 부름의 상을 위하여 달려가노라.",
        answer: "푯대",
        ref: "빌립보서 3:13-14",
        kind: "fill"
      },
      {
        id: "verses-15",
        prompt: "아무 것도 염려하지 말고 다만 모든 일에 (　　　　)와 간구로, 너희 구할 것을 감사함으로 하나님께 아뢰라.",
        choices: ["기도","찬양","헌신","금식"],
        answer: "기도",
        ref: "빌립보서 4:6",
        kind: "choice"
      },
      {
        id: "verses-16",
        prompt: "내게 능력 주시는 자 안에서 내가 모든 것을 (　　　　).",
        answer: "할 수 있느니라",
        ref: "빌립보서 4:13",
        kind: "fill"
      },
      {
        id: "verses-17",
        prompt: "그가 우리를 흑암의 권세에서 건져내사 그의 사랑의 (　　　　)로 옮기셨으니.",
        answer: "아들의 나라",
        ref: "골로새서 1:13",
        kind: "fill"
      },
      {
        id: "verses-18",
        prompt: "이 비밀은 너희 안에 계신 (　　　　)시니 곧 영광의 소망이니라.",
        answer: "그리스도",
        ref: "골로새서 1:27",
        kind: "fill"
      },
      {
        id: "verses-19",
        prompt: "그러므로 너희가 그리스도 예수를 주로 받았으니 그 안에서 행하되 그 안에 (　　　　)을 박으며 세움을 받아.",
        choices: ["뿌리","열매","가지","꽃"],
        answer: "뿌리",
        ref: "골로새서 2:6-7",
        kind: "choice"
      },
      {
        id: "verses-20",
        prompt: "누가 철학과 헛된 (　　　　)로 너희를 사로잡을까 주의하라 이것은 사람의 전통과 세상의 초등학문을 따름이요 그리스도를 따름이 아니니라.",
        answer: "속임수",
        ref: "골로새서 2:8",
        kind: "fill"
      },
      {
        id: "verses-21",
        prompt: "그러므로 너희가 (　　　　)와 함께 다시 살리심을 받았으면 위의 것을 찾으라.",
        answer: "그리스도",
        ref: "골로새서 3:1",
        kind: "fill"
      },
      {
        id: "verses-22",
        prompt: "너희가 서로 거짓말을 하지 말라 (　　　　)와 그 행위를 벗어 버리고.",
        answer: "옛 사람",
        ref: "골로새서 3:9",
        kind: "fill"
      },
      {
        id: "verses-23",
        prompt: "그리스도의 (　　　　)이 너희 마음을 주장하게 하라 너희는 평강을 위하여 한 몸으로 부르심을 받았나니 너희는 또한 감사하는 자가 되라.",
        answer: "평강",
        ref: "골로새서 3:15",
        kind: "fill",
        fixed: "본문은 “주장하게”, 그리고 “너희는 또한 감사하는 자가 되라”"
      },
      {
        id: "verses-24",
        prompt: "외인에게 대해서는 지혜로 행하여 (　　　　)을 아끼라.",
        answer: "세월",
        ref: "골로새서 4:5",
        kind: "fill"
      },
      {
        id: "verses-25",
        prompt: "너희 말을 항상 은혜 가운데서 소금으로 맛을 냄과 같이 하라 그리하면 각 사람에게 마땅히 대답할 것을 (　　　　).",
        choices: ["알게 되리라","깨닫게 하리라","알리라","들으리라"],
        answer: "알리라",
        ref: "골로새서 4:6",
        kind: "choice"
      },
      {
        id: "verses-26",
        prompt: "내가 항상 내 하나님께 감사하고 기도할 때에 너를 (　　　　).",
        answer: "말함은",
        ref: "빌레몬서 1:4",
        kind: "fill"
      },
      {
        id: "verses-27",
        prompt: "형제여 성도들의 마음이 너로 말미암아 (　　　　)을 얻었으니 내가 너의 사랑으로 많은 기쁨과 위로를 받았노라.",
        answer: "평안함",
        ref: "빌레몬서 1:7",
        kind: "fill"
      },
      {
        id: "verses-28",
        prompt: "아마 그가 잠시 떠나게 된 것은 너로 하여금 그를 (　　　　) 두게 함이리니.",
        answer: "영원히",
        ref: "빌레몬서 1:15",
        kind: "fill",
        fixed: "본문은 “아마 그가 … 너로 하여금 … 함이리니”"
      },
      {
        id: "verses-29",
        prompt: "그가 만일 네게 불의를 하였거나 네게 빚진 것이 있으면 그것을 (　　　　) 계산하라.",
        choices: ["내 앞으로","오네시모에게","빌레몬에게","하나님께"],
        answer: "내 앞으로",
        ref: "빌레몬서 1:18",
        kind: "choice",
        fixed: "본문은 “불의를 하였거나 … 그것을 내 앞으로”"
      },
      {
        id: "verses-30",
        prompt: "오직 너는 나를 위하여 (　　　　)를 마련하라 너희 기도로 내가 너희에게 나아갈 수 있기를 바라노라.",
        answer: "숙소",
        ref: "빌레몬서 1:22",
        kind: "fill",
        fixed: "개역개정은 “숙소를 마련하라 … 나아갈 수 있기를” (‘처소를 예비하라’ 는 개역한글)"
      },
    ]
  }
];

/** 전체 문항 수 */
export const QUIZ_TOTAL = QUIZ_SECTIONS.reduce((n, s) => n + s.questions.length, 0);
