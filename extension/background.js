chrome.runtime.onMessage.addListener(message => {
  if (!message || message.type !== "LQ_UID_FOUND" || !/^\\d{8,22}$/.test(String(message.uid || ""))) return;
  chrome.tabs.query({url: "https://lq-account-tool.onrender.com/uid-check*"}, tabs => {
    for (const tab of tabs || []) {
      if (tab.id != null) {
        chrome.tabs.sendMessage(tab.id, {type: "LQ_UID_RECEIVED", uid: String(message.uid)}).catch(() => {});
      }
    }
  });
});
