chrome.runtime.onMessage.addListener((message) => {
  if (!message || message.type !== "LQ_UID_DETECTED") return;
  const uid = String(message.uid || "");
  if (!/^\\d{4,20}$/.test(uid)) return;

  chrome.tabs.query({ url: "https://lq-account-tool.onrender.com/garena-check*" }, (tabs) => {
    for (const tab of tabs) {
      if (!tab.id) continue;
      chrome.tabs.sendMessage(tab.id, { type: "LQ_FORWARD_UID", uid }).catch(() => {});
    }
  });
});
