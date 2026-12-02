(() => {
  // Chỉ đọc trạng thái hiển thị; không đọc/điền/gửi thông tin đăng nhập.
  let lastStatus = "";
  const normalize = s => (s || "").replace(/\\s+/g, " ").trim().toLocaleLowerCase("vi");
  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect(), st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.display !== "none" && st.visibility !== "hidden" && Number(st.opacity) !== 0;
  }
  function scan() {
    if (!location.hostname.endsWith("kientuong.lienquan.garena.vn")) return;
    const candidates = Array.from(document.querySelectorAll("body *"))
      .filter(el => isVisible(el) && el.children.length === 0)
      .map(el => normalize(el.textContent));
    let found = "";
    if (candidates.some(t => t === "bị khóa" || t.includes("trạng thái") && t.includes("bị khóa"))) found = "BỊ KHÓA";
    else if (candidates.some(t => t === "bình thường" || t.includes("trạng thái") && t.includes("bình thường"))) found = "BÌNH THƯỜNG";
    if (!found || found === lastStatus) return;
    lastStatus = found;
    chrome.runtime.sendMessage({ type: "LQ_ACCOUNT_STATUS", status: found, pageUrl: location.href });
  }
  chrome.runtime.onMessage.addListener(m => {
    if (m?.type === "LQ_SCAN_ACCOUNT_STATUS") { lastStatus = ""; scan(); }
  });
  scan();
  new MutationObserver(scan).observe(document.documentElement, {subtree:true, childList:true, characterData:true});
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") scan(); });
})();