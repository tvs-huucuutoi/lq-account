chrome.runtime.onMessage.addListener((message) => {
  if (!message || message.type !== "LQ_FORWARD_UID") return;
  const uid = String(message.uid || "");
  if (!/^\\d{4,20}$/.test(uid)) return;

  window.postMessage({
    type: "lq-account-uid",
    source: "lq-garena-extension",
    uid
  }, window.location.origin);
});

window.addEventListener("message", (event) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  if (event.data?.type !== "lq-request-uid" || event.data?.source !== "lq-account-page") return;
  chrome.runtime.sendMessage({ type: "LQ_REQUEST_UID" });
});
