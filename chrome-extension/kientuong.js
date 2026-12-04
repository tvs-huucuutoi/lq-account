(() => {
  // Chỉ đọc trạng thái đang hiển thị trên trang; không đọc hay gửi thông tin đăng nhập.
  let lastStatus = "";
  const normalize = s => (s || "").replace(/[\u00a0\u2007\u202f]/g, " ").replace(/\s+/g, " ").trim().toLocaleLowerCase("vi");
  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect(), st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.display !== "none" && st.visibility !== "hidden" && Number(st.opacity) !== 0;
  }
  function detectStatus() {
    // Theo DOM người dùng cung cấp: .account-info .info-line,
    // nhãn span[data-text="Trạng thái tài khoản:"] và giá trị trong em.
    for (const row of document.querySelectorAll(".account-info .info-line")) {
      if (!isVisible(row)) continue;
      const label = row.querySelector('span[data-text*="Trạng thái tài khoản"], span');
      if (!label || !normalize(label.textContent).includes("trạng thái tài khoản")) continue;
      const value = normalize(row.textContent);
      if (value.includes("bị khóa")) return "BỊ KHÓA";
      if (value.includes("bình thường")) return "BÌNH THƯỜNG";
    }
    // Dự phòng nếu cấu trúc hàng thay đổi nhẹ.
    const accountText = normalize(document.querySelector(".account-info")?.textContent);
    if (accountText.includes("trạng thái tài khoản") && accountText.includes("bị khóa")) return "BỊ KHÓA";
    if (accountText.includes("trạng thái tài khoản") && accountText.includes("bình thường")) return "BÌNH THƯỜNG";
    return "";
  }
  function scan() {
    if (location.hostname !== "kientuong.lienquan.garena.vn") return;
    const found = detectStatus();
    if (!found || found === lastStatus) return;
    lastStatus = found;
    chrome.runtime.sendMessage({type:"LQ_ACCOUNT_STATUS", status:found, pageUrl:location.href});
  }
  chrome.runtime.onMessage.addListener(message => {
    if (message?.type === "LQ_SCAN_ACCOUNT_STATUS") { lastStatus = ""; scan(); }
  });
  scan();
  new MutationObserver(scan).observe(document.documentElement, {subtree:true, childList:true, characterData:true, attributes:true});
  setInterval(scan, 1500);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") scan(); });
})();