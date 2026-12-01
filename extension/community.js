(function () {
  let lastSent = "";
  function readUid() {
    const node = document.querySelector(".header__user p strong");
    const uid = node && node.textContent ? node.textContent.trim() : "";
    if (!/^\\d{8,22}$/.test(uid) || uid === lastSent) return;
    lastSent = uid;
    chrome.runtime.sendMessage({type: "LQ_UID_FOUND", uid});
  }
  readUid();
  const observer = new MutationObserver(readUid);
  observer.observe(document.documentElement, {subtree:true, childList:true, characterData:true});
  setInterval(readUid, 1500);
})();
