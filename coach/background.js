// Clicking the toolbar icon, or the keyboard shortcut (Alt+Shift+H; change it at chrome://extensions/shortcuts),
// opens the side panel. That is all the background does.
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});
chrome.runtime.onStartup.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "open-coach" && tab?.windowId !== undefined) chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
});
