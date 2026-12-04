chrome.runtime.onMessage.addListener(message => {
  if (!message) return;
  if (message.type === "LQ_FORWARD_UID") {
    const uid = String(message.uid || "");
    if (/^\d{4,20}$/.test(uid)) {
      window.postMessage({type:"lq-account-uid",source:"lq-garena-extension",uid}, window.location.origin);
    }
  }
});
window.addEventListener("message", event => {
  if (event.source !== window || event.origin !== window.location.origin || event.data?.source !== "lq-account-page") return;
  if (event.data?.type === "lq-request-uid") chrome.runtime.sendMessage({type:"LQ_REQUEST_UID"});
});