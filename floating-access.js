export const floatingOrigins = ['https://*/*', 'http://*/*'];
export const contentFiles = ['web-terms.js', 'local-translation.js', 'text-translation-client.js',
  'page-text.js', 'page-control-label.js', 'grammar-view.js', 'floating.js', 'content.js'];
const registrationId = 'duizhao-floating';
const frameOptions = {allFrames: true, matchOriginAsFallback: true};
let pendingSync = Promise.resolve();

async function injectPageScripts(tabId, includeFrames) {
  if (includeFrames) {
    try {
      await chrome.scripting.executeScript({target: {tabId, allFrames: true}, files: contentFiles});
      return;
    } catch {
      // A blocked embedded page should still let the main page translate.
    }
  }
  await chrome.scripting.executeScript({target: {tabId}, files: contentFiles});
}

export async function runPageCommand(tabId, type) {
  await injectPageScripts(tabId, (await getFloatingStatus()).enabled);
  return chrome.tabs.sendMessage(tabId, {type}, {frameId: 0});
}

export async function broadcastFramePageState(tabId, state, target, revision, profileKey, mode, retry) {
  try {
    await chrome.tabs.sendMessage(tabId, {type: 'applyFramePageState', state, target, revision, profileKey, mode, retry});
  } catch {
    // A tab can have no reachable embedded documents, or close during dispatch.
  }
}

export async function getFloatingStatus() {
  const {floatingEnabled, pageTranslationMode} = await chrome.storage.local.get(['floatingEnabled', 'pageTranslationMode']);
  const enabled = floatingEnabled === true && await chrome.permissions.contains({origins: floatingOrigins});
  return {enabled, mode: pageTranslationMode === 'replacement' ? 'replacement' : 'bilingual'};
}

async function notifyTabs(enabled) {
  const tabs = await chrome.tabs.query(enabled ? {url: floatingOrigins} : {});
  await Promise.allSettled(tabs.filter(tab => tab.id != null).map(async ({id}) => {
    if (enabled) await injectPageScripts(id, true);
    await chrome.tabs.sendMessage(id, {type: enabled ? 'floatingEnable' : 'floatingDisable'}, {frameId: 0});
  }));
}

export function syncFloatingAccess({applyToOpenTabs = false} = {}) {
  const next = pendingSync.catch(() => {}).then(async () => {
    const {enabled} = await getFloatingStatus();
    const ids = [registrationId];
    const [registration] = await chrome.scripting.getRegisteredContentScripts({ids});
    if (enabled && !registration) {
      await chrome.scripting.registerContentScripts([{
        id: registrationId,
        matches: floatingOrigins,
        js: contentFiles,
        ...frameOptions,
        runAt: 'document_idle',
        persistAcrossSessions: true,
      }]);
    } else if (registration) {
      if (!enabled) await chrome.scripting.unregisterContentScripts({ids});
      else if (registration.js?.join('\n') !== contentFiles.join('\n') ||
          !registration.allFrames || !registration.matchOriginAsFallback) {
        await chrome.scripting.updateContentScripts([{id: registrationId, js: contentFiles, ...frameOptions}]);
      }
    }
    if (applyToOpenTabs) await notifyTabs(enabled);
    return {enabled};
  });
  pendingSync = next;
  return next;
}
