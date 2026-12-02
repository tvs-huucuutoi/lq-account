(() => {
  let lastUid = "";
  let lastText = "";

  function scanUid(force = false) {
    const element = document.querySelector(".header__user strong");
    if (!element) return;
    const text = (element.textContent || "").trim();
    const match = text.match(/^\d{4,20}$/);
    if (!match || (!force && match[0] === lastUid && text === lastText)) return;

    lastUid = match[0];
    lastText = text;
    chrome.runtime.sendMessage({ type: "LQ_UID_DETECTED", uid: lastUid });
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (!message) return;
    if (message.type === "LQ_SCAN_UID") scanUid(true);
    if (message.type === "LQ_LOGOUT_CURRENT_ACCOUNT") {
      const candidates = Array.from(document.querySelectorAll("a,button,[role=button]"));
      const logout = candidates.find((el) => {
        const label = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
        const href = (el.getAttribute("href") || "").toLowerCase();
        return /^(đăng xuất|thoát|log out|logout|sign out)$/.test(label) || /logout|signout|sign-out/.test(href);
      });
      if (logout) {
        logout.click();
        chrome.runtime.sendMessage({ type: "LQ_LOGOUT_RESULT", success: true });
      } else {
        chrome.runtime.sendMessage({ type: "LQ_LOGOUT_RESULT", success: false });
      }
    }
  });

  scanUid();
  const observer = new MutationObserver(() => scanUid());
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") scanUid();
  });
})();
