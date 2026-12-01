chrome.runtime.onMessage.addListener(message => {
  if (!message || message.type !== "LQ_UID_RECEIVED" || !/^\\d{8,22}$/.test(String(message.uid || ""))) return;
  window.postMessage({source:"lq-uid-bridge", type:"UID_FOUND", uid:String(message.uid)}, location.origin);
});
