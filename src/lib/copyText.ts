/**
 * 글을 복사판에 담는다.
 *
 * `navigator.clipboard` 는 안전한 자리(https)에서만 열린다. 카카오톡 안에서 연 창이나
 * 오래된 기기에서는 막혀 있을 수 있어서, 막히면 **옛날 방식**(화면 밖에 글 상자를
 * 하나 놓고 골라서 복사)으로 한 번 더 해 본다.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 막혔으면 아래 옛날 방식으로 간다
  }

  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    // 화면 밖에 두되 읽을 수는 있게 — display:none 이면 선택이 안 된다
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length); // iOS 는 이게 있어야 전체가 잡힌다
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
