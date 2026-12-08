// HANU TKB Preview - Background Service Worker
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type === 'UPDATE_BADGE' && sender.tab?.id != null) {
    const text = msg.count > 0 ? String(msg.count) : '';
    const color = msg.filterActive ? '#40a02b' : '#07689F';
    chrome.action.setBadgeText({ text, tabId: sender.tab.id });
    chrome.action.setBadgeBackgroundColor({ color, tabId: sender.tab.id });
  }
});
