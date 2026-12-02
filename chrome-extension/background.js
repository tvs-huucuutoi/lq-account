chrome.runtime.onMessage.addListener((message) => {
  if (!message) return;

  if (message.type === "LQ_UID_DETECTED") {
    const uid = String(message.uid || "");
    if (!/^\d{4,20}$/.test(uid)) return;
    chrome.tabs.query({ url: "https://lq-account-tool.onrender.com/garena-check*" }, (tabs) => {
      for (const tab of tabs) {
        if (!tab.id) continue;
        chrome.tabs.sendMessage(tab.id, { type: "LQ_FORWARD_UID", uid }).catch(() => {});
      }
    });
    return;
  }

  if (message.type === "LQ_LOGOUT_REQUEST") {
    chrome.tabs.query({ url: "https://congdong.lienquan.garena.vn/*" }, (tabs) => {
      for (const tab of tabs) {
        if (!tab.id) continue;
        chrome.tabs.sendMessage(tab.id, { type: "LQ_LOGOUT_CURRENT_ACCOUNT" }).catch(() => {});
      }
    });
    return;
  }

  if (message.type === "LQ_LOGOUT_RESULT") {
    chrome.tabs.query({ url: "https://lq-account-tool.onrender.com/garena-check*" }, (tabs) => {
      for (const tab of tabs) {
        if (tab.id) chrome.tabs.sendMessage(tab.id, message).catch(() => {});
      }
    });
  }

  if (message.type === "LQ_REQUEST_UID") {
    chrome.tabs.query({ url: "https://congdong.lienquan.garena.vn/*" }, (tabs) => {
      for (const tab of tabs) {
        if (!tab.id) continue;
        chrome.tabs.sendMessage(tab.id, { type: "LQ_SCAN_UID" }).catch(() => {});
      }
    });
  }
});
