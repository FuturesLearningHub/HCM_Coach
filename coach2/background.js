// Clicking the toolbar icon, or the keyboard shortcut (Alt+Shift+H; change it at chrome://extensions/shortcuts),
// opens the side panel.
//
// Screen guide (2.0, off until the person turns it on): when Chrome has granted the Oracle site, the background
// registers oracle.js to run on that one site. When the person turns it off, or removes the site's access in
// Chrome, the script is unregistered. Nothing else here touches any page.
const ORACLE = chrome.runtime.getManifest().optional_host_permissions ?? [];
const SCRIPT_ID = "hcm-coach-oracle";

async function syncScreenGuide() {
  const granted = ORACLE.length > 0 && await chrome.permissions.contains({ origins: ORACLE });
  const { screenGuide = false } = await chrome.storage.local.get("screenGuide");
  const on = granted && screenGuide;
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
  if (on && !existing.length) {
    await chrome.scripting.registerContentScripts([{ id: SCRIPT_ID, matches: ORACLE, js: ["oracle.js"], allFrames: true, runAt: "document_idle", persistAcrossSessions: true }]);
    // Pages already open on the Oracle site get the script now, so there's no need to reload them.
    const tabs = await chrome.tabs.query({ url: ORACLE }).catch(() => []);
    for (const t of tabs) chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ["oracle.js"] }).catch(() => {});
  } else if (!on && existing.length) {
    await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
  }
  return on;
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  syncScreenGuide();
});
chrome.runtime.onStartup.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  syncScreenGuide();
});
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "open-coach" && tab?.windowId !== undefined) chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
});
chrome.permissions.onAdded.addListener(() => syncScreenGuide());
chrome.permissions.onRemoved.addListener(() => syncScreenGuide());
chrome.storage.onChanged.addListener((changes, area) => { if (area === "local" && changes.screenGuide) syncScreenGuide(); });
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === "screen-guide-sync" && !sender.tab) { syncScreenGuide().then(reply, () => reply(false)); return true; }
});
