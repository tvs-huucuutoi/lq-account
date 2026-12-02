chrome.runtime.onMessage.addListener(message => {
  if (!message) return;
  if (message.type === "LQ_FORWARD_ACCOUNT_STATUS") {
    window.postMessage({type:"lq-account-status",source:"lq-garena-extension",status:message.status,pageUrl:message.pageUrl||""}, window.location.origin);
    return;
  }
  if (message.type === "LQ_LOGOUT_RESULT") {
    window.postMessage({type:"lq-account-logout-result",source:"lq-garena-extension",success:!!message.success},window.location.origin);
    return;
  }
  if (message.type !== "LQ_FORWARD_UID") return;
  const uid=String(message.uid||"");
  if (/^\\d{4,20}$/.test(uid)) window.postMessage({type:"lq-account-uid",source:"lq-garena-extension",uid},window.location.origin);
});
window.addEventListener("message",event=>{
  if(event.source!==window||event.origin!==window.location.origin||event.data?.source!=="lq-account-page")return;
  if(event.data?.type==="lq-request-uid")chrome.runtime.sendMessage({type:"LQ_REQUEST_UID"});
  if(event.data?.type==="lq-logout-current-account")chrome.runtime.sendMessage({type:"LQ_LOGOUT_REQUEST"});
  if(event.data?.type==="lq-request-account-status"){
    chrome.tabs.query({url:"https://kientuong.lienquan.garena.vn/*"},tabs=>{
      for(const tab of tabs)if(tab.id)chrome.tabs.sendMessage(tab.id,{type:"LQ_SCAN_ACCOUNT_STATUS"}).catch(()=>{});
    });
  }
});