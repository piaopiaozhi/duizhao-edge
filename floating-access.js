export const floatingOrigins = ['https://*/*', 'http://*/*'];
const registrationId = 'duizhao-floating';
const contentFiles = ['floating.js', 'content.js'];
let pendingSync = Promise.resolve();

export async function getFloatingStatus() {
  const {floatingEnabled} = await chrome.storage.local.get('floatingEnabled');
  const enabled = floatingEnabled === true && await chrome.permissions.contains({origins: floatingOrigins});
  return {enabled};
}

async function notifyTabs(enabled) {
  const tabs = await chrome.tabs.query(enabled ? {url: floatingOrigins} : {});
  await Promise.allSettled(tabs.filter(tab => tab.id != null).map(async ({id}) => {
    if (enabled) {
      await chrome.scripting.executeScript({target: {tabId: id}, files: contentFiles});
    }
    await chrome.tabs.sendMessage(id, {type: enabled ? 'floatingEnable' : 'floatingDisable'});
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
        runAt: 'document_idle',
        persistAcrossSessions: true,
      }]);
    } else if (!enabled && registration) {
      await chrome.scripting.unregisterContentScripts({ids});
    }
    if (applyToOpenTabs) await notifyTabs(enabled);
    return {enabled};
  });
  pendingSync = next;
  return next;
}
