(() => {
  let lastUid = "";
  let lastText = "";

  function scanUid(force = false) {
    const element = document.querySelector(".header__user strong");
    if (!element) return;
    const text = (element.textContent || "").trim();
    const match = text.match(/^\\d{4,20}$/);
    if (!match || (!force && match[0] === lastUid && text === lastText)) return;

    lastUid = match[0];
    lastText = text;
    chrome.runtime.sendMessage({ type: "LQ_UID_DETECTED", uid: lastUid });
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.type === "LQ_SCAN_UID") scanUid(true);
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
