import {apiEndpoint, formatLatency, modelPresets, presets, readProfileStore, readSettings, targets} from './settings.js';
import {floatingOrigins, getFloatingStatus} from './floating-access.js';
import './local-translation.js';

const form = document.querySelector('#settingsForm');
const fields = Object.fromEntries(['provider', 'target', 'baseUrl', 'apiKey', 'model', 'imageModel', 'jsonMode']
  .map(key => [key, document.querySelector(`#${key}`)]));
fields.name = document.querySelector('#profileName');
const status = document.querySelector('#status');
const urlHelp = document.querySelector('#urlHelp');
const modelPreset = document.querySelector('#modelPreset');
const modelPresetField = document.querySelector('#modelPresetField');
const profileSelect = document.querySelector('#profileSelect');
const newProfile = document.querySelector('#newProfile');
const duplicateProfile = document.querySelector('#duplicateProfile');
const activateProfile = document.querySelector('#activateProfile');
const deleteProfile = document.querySelector('#deleteProfile');
const buttons = [...form.querySelectorAll('button[type="submit"]')];
const floatingCheckbox = document.querySelector('#floatingEnabled');
const floatingStatus = document.querySelector('#floating-status');
const engineForm = document.querySelector('#textEngineForm');
const textEngine = document.querySelector('#textEngine');
const engineHelp = document.querySelector('#text-engine-help');
const engineStatus = document.querySelector('#text-engine-status');
const microsoftFields = document.querySelector('#microsoftFields');
const microsoftKey = document.querySelector('#microsoftKey');
const microsoftRegion = document.querySelector('#microsoftRegion');
const [saveEngineButton, testEngineButton] = engineForm.querySelectorAll('button');
const microsoftOrigin = 'https://api.cognitive.microsofttranslator.com/*';
const engineDescriptions = {
  ai: '普通翻译使用下方当前启用的大模型配置。',
  microsoft: '普通翻译使用微软的文本翻译服务。用量计入你的 Azure Translator 资源。',
  local: '普通翻译在支持的浏览器中本地完成。第一次使用时需要下载对应的语言包。',
};
const connectionFields = ['name', 'provider', 'baseUrl', 'apiKey'];
let settingsBusy = false;
let engineBusy = true;
let engineState;
let pendingProfileSync = false;
let profileStore;
let editingProfileId = '';
let editorBaseline;
let credentialOrigin;

async function applyFloatingAccess() {
  const response = await chrome.runtime.sendMessage({type: 'syncFloatingAccess'});
  if (!response?.ok) throw new Error(response?.error || '无法更新网页悬浮控件。');
  return response.enabled;
}

function showFloatingStatus(text, state = '') {
  floatingStatus.textContent = text;
  floatingStatus.dataset.state = state;
  floatingStatus.hidden = !text;
}

async function restoreApiPermission(settings) {
  if (!settings.apiKey && !settings.baseUrl.startsWith('http:')) return true;
  let origins;
  try {
    origins = [apiEndpoint(settings.baseUrl).permission];
  } catch {
    return true;
  }
  try {
    return await chrome.permissions.contains({origins});
  } catch {
    return false;
  }
}

floatingCheckbox.addEventListener('change', async () => {
  const enable = floatingCheckbox.checked;
  floatingCheckbox.disabled = true;
  showFloatingStatus(enable ? '正在开启…' : '正在关闭…');
  try {
    if (enable && !await chrome.permissions.request({origins: floatingOrigins})) {
      throw new Error('尚未获得 Edge 的网页访问权限。');
    }
    await chrome.storage.local.set({floatingEnabled: enable});
    const enabled = await applyFloatingAccess();
    if (enable) {
      if (!enabled) throw new Error('Edge 尚未授予网页访问权限。');
      showFloatingStatus('已开启。', 'success');
      return;
    }
    const settings = await readSettings();
    await chrome.permissions.remove({origins: floatingOrigins});
    const apiAvailable = await restoreApiPermission(settings);
    showFloatingStatus(apiAvailable ? '已关闭。' : '已关闭。请保存配置以重新授权 API 域名。',
      apiAvailable ? 'success' : 'error');
  } catch (error) {
    try {
      floatingCheckbox.checked = (await getFloatingStatus()).enabled;
    } catch {
      floatingCheckbox.checked = false;
    }
    showFloatingStatus(error.message, 'error');
  } finally {
    floatingCheckbox.disabled = false;
  }
});

function showStatus(text, state = '') {
  status.textContent = text;
  status.dataset.state = state;
}

function updateHelp() {
  urlHelp.textContent = fields.provider.value === 'qwen'
    ? '请填写百炼控制台中与密钥同地域的工作空间 Base URL。'
    : '可填 Base URL，也可填完整的 /chat/completions 地址。';
}

function formSettings() {
  return Object.fromEntries(Object.entries(fields).map(([key, element]) =>
    [key, element.type === 'checkbox' ? element.checked : element.value.trim()]));
}

function currentPresets() {
  const provider = fields.provider.value;
  return Object.hasOwn(modelPresets, provider) ? modelPresets[provider] : [];
}

function isDirty() {
  return !editorBaseline || Object.entries(formSettings()).some(([key, value]) => editorBaseline[key] !== value);
}

function discardDraft() {
  return !isDirty() || window.confirm('放弃当前配置中未保存的更改？');
}

function renderProfileActions() {
  const saved = profileStore?.profiles.some(profile => profile.id === editingProfileId);
  profileSelect.disabled = settingsBusy || !profileStore?.profiles.length;
  newProfile.disabled = settingsBusy;
  duplicateProfile.disabled = settingsBusy || !saved;
  activateProfile.disabled = settingsBusy || !saved || isDirty() || editingProfileId === profileStore.activeProfileId;
  deleteProfile.disabled = settingsBusy || !saved;
}

function renderProfileList() {
  const profiles = profileStore?.profiles || [];
  profileSelect.replaceChildren(new Option('新配置', ''),
    ...profiles.map(profile => new Option(
      profile.name + (profile.id === profileStore.activeProfileId ? '（使用中）' : ''), profile.id,
    )));
  profileSelect.value = editingProfileId;
  renderProfileActions();
}

function setSettingsBusy(busy) {
  settingsBusy = busy;
  Object.values(fields).forEach(field => { field.disabled = busy; });
  modelPreset.disabled = busy || !currentPresets().length;
  buttons.forEach(button => { button.disabled = busy; });
  renderProfileActions();
  if (!busy && pendingProfileSync) {
    pendingProfileSync = false;
    void syncProfileList();
  }
}

function showMatchingPreset() {
  const {model, imageModel, jsonMode} = formSettings();
  const preset = currentPresets().find(item => item.id === model &&
    item.imageModel === imageModel && item.jsonMode === jsonMode);
  modelPreset.value = preset?.id || '';
}

function restoreForm(settings) {
  for (const [key, element] of Object.entries(fields)) {
    if (element.type === 'checkbox') element.checked = settings[key];
    else if (key in settings) element.value = settings[key];
  }
  updateHelp();
  const available = currentPresets();
  modelPreset.replaceChildren(new Option('手动填写模型', ''),
    ...available.map(item => new Option(item.label, item.id)));
  modelPresetField.hidden = !available.length;
  modelPreset.disabled = settingsBusy || !available.length;
  showMatchingPreset();
}

function originFor(baseUrl) {
  try {
    return new URL(baseUrl).origin;
  } catch {
    return '';
  }
}

function openEditor(values, id = '', duplicate = false) {
  editingProfileId = id;
  restoreForm(values);
  credentialOrigin = values.apiKey ? originFor(values.baseUrl) : '';
  editorBaseline = duplicate ? null : formSettings();
  renderProfileList();
}

function openSavedProfile(id) {
  const {profiles, target} = profileStore;
  const profile = profiles.find(item => item.id === id);
  if (profile) openEditor({...profile, target}, profile.id);
  else openEditor({...presets.openai, provider: 'openai', name: '', apiKey: '', target});
}

async function loadProfiles(id) {
  profileStore = await readProfileStore();
  openSavedProfile(id ?? profileStore.activeProfileId);
}

async function send(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || '扩展后台未响应。');
  return response;
}

function showEngineStatus(text, state = '') {
  engineStatus.textContent = text;
  engineStatus.dataset.state = state;
  engineStatus.hidden = !text;
}

function renderTextEngine() {
  const engine = textEngine.value;
  engineHelp.textContent = engineDescriptions[engine];
  textEngine.disabled = saveEngineButton.disabled = testEngineButton.disabled = engineBusy;
  testEngineButton.hidden = engine === 'ai';
  microsoftFields.hidden = engine !== 'microsoft';
  microsoftFields.disabled = engineBusy || microsoftFields.hidden;
  microsoftKey.required = engine === 'microsoft' && !engineState?.microsoft?.hasKey;
  microsoftKey.placeholder = engineState?.microsoft?.hasKey ? '已保存，留空使用现有密钥' : '粘贴 Key 1 或 Key 2';
}

async function loadTextEngine() {
  engineState = await send({type: 'getTextEngineStatus'});
  textEngine.value = Object.hasOwn(engineDescriptions, engineState.engine) ? engineState.engine : 'ai';
  microsoftKey.value = '';
  microsoftRegion.value = engineState.microsoft?.region || '';
  renderTextEngine();
}

textEngine.addEventListener('change', () => {
  showEngineStatus('');
  renderTextEngine();
});

engineForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (engineBusy) return;
  const engine = textEngine.value;
  const wantsTest = event.submitter === testEngineButton;
  const credentials = engine === 'microsoft' ? {key: microsoftKey.value.trim(), region: microsoftRegion.value.trim()} : undefined;
  const browserTranslator = globalThis.duizhaoLocalTranslation;
  const browserTarget = engineState?.target === 'zh-TW' ? 'zh-TW' : 'zh-CN';
  let saved = false;
  engineBusy = true;
  renderTextEngine();
  try {
    if (engine === 'microsoft') {
      showEngineStatus('正在保存…');
      if (!await chrome.permissions.request({origins: [microsoftOrigin]})) {
        throw new Error('尚未获得连接微软翻译的权限。');
      }
    }
    if (engine === 'local') {
      showEngineStatus('正在准备英文到中文的语言包…');
      await browserTranslator.prepare('en', browserTarget, {monitor(monitor) {
        monitor.addEventListener('downloadprogress', event => {
          if (!Number.isFinite(event.loaded)) return;
          const progress = event.total > 0 ? event.loaded / event.total : event.loaded;
          showEngineStatus(`正在下载语言包 ${Math.min(100, Math.round(progress * 100))}%`);
        });
      }});
    }
    await send({type: 'saveTextEngine', engine, microsoft: credentials});
    saved = true;
    await loadTextEngine();
    if (!wantsTest || engine === 'ai') {
      showEngineStatus('普通翻译引擎已保存。', 'success');
      return;
    }
    showEngineStatus('正在翻译一条测试文本…');
    const started = performance.now();
    const response = engine === 'local'
      ? await browserTranslator.translate(['Good morning.'], {source: 'en', target: browserTarget})
      : await send({type: 'testTextEngine'});
    const translations = Array.isArray(response) ? response : response.translations;
    const elapsed = response.latencyMs ?? performance.now() - started;
    showEngineStatus(['翻译成功', formatLatency(elapsed), translations?.[0]].filter(Boolean).join(' · '), 'success');
  } catch (error) {
    showEngineStatus(saved ? `引擎已保存。测试失败。${error.message}` : error.message, 'error');
  } finally {
    engineBusy = false;
    renderTextEngine();
  }
});

void loadTextEngine().catch(error => showEngineStatus(error.message, 'error')).finally(() => {
  engineBusy = false;
  renderTextEngine();
});

for (const [code, label] of Object.entries(targets)) fields.target.append(new Option(label, code));

profileSelect.addEventListener('change', () => {
  if (discardDraft()) {
    openSavedProfile(profileSelect.value);
    showStatus('');
  } else {
    profileSelect.value = editingProfileId;
  }
});

newProfile.addEventListener('click', () => {
  if (!discardDraft()) return;
  const provider = fields.provider.value;
  openEditor({...presets[provider], provider, name: '', apiKey: '', target: profileStore?.target || 'zh-CN'});
  showStatus('');
  fields.name.focus();
});

duplicateProfile.addEventListener('click', () => {
  const current = formSettings();
  const copiedOrigin = credentialOrigin;
  openEditor({...current, name: `${current.name.slice(0, 57)} 副本`}, '', true);
  credentialOrigin = copiedOrigin;
  showStatus('副本已填入。确认模型后保存并使用。');
  fields.name.select();
});

activateProfile.addEventListener('click', async () => {
  if (settingsBusy || !editingProfileId || isDirty()) return;
  setSettingsBusy(true);
  try {
    await send({type: 'switchProfile', id: editingProfileId});
    await loadProfiles(editingProfileId);
    showStatus('已切换配置。', 'success');
  } catch (error) {
    showStatus(error.message, 'error');
  } finally {
    setSettingsBusy(false);
  }
});

deleteProfile.addEventListener('click', async () => {
  if (settingsBusy || !editingProfileId) return;
  const saved = profileStore.profiles.find(profile => profile.id === editingProfileId);
  if (!saved) return;
  const prompt = `删除「${saved.name}」？${isDirty() ? '未保存的更改也会丢失。' : ''}`;
  if (!window.confirm(prompt)) return;
  setSettingsBusy(true);
  try {
    await send({type: 'deleteProfile', id: editingProfileId});
    await loadProfiles();
    showStatus('配置已删除。', 'success');
  } catch (error) {
    showStatus(error.message, 'error');
  } finally {
    setSettingsBusy(false);
  }
});

fields.provider.addEventListener('change', () => {
  restoreForm({...presets[fields.provider.value], apiKey: ''});
  credentialOrigin = '';
  showStatus('');
  renderProfileActions();
});

for (const key of ['model', 'imageModel', 'jsonMode']) fields[key].addEventListener('input', showMatchingPreset);
for (const field of Object.values(fields)) field.addEventListener('input', renderProfileActions);
fields.apiKey.addEventListener('input', () => { credentialOrigin = originFor(fields.baseUrl.value.trim()); });

modelPreset.addEventListener('change', async () => {
  if (settingsBusy) return;
  const preset = currentPresets().find(item => item.id === modelPreset.value);
  if (!preset) {
    fields.model.focus();
    return;
  }
  fields.model.value = preset.id;
  fields.imageModel.value = preset.imageModel;
  fields.jsonMode.checked = preset.jsonMode;
  const draft = formSettings();
  const pending = `已填入 ${preset.id}。点击「保存并使用」应用当前设置。`;
  setSettingsBusy(true);
  try {
    const latest = await readProfileStore();
    const saved = latest.profiles.find(profile => profile.id === editingProfileId);
    if (!saved || saved.id !== latest.activeProfileId || draft.target !== latest.target ||
        !connectionFields.every(key => saved[key] === draft[key]) || !saved.baseUrl) {
      showStatus(pending);
      return;
    }
    const endpoint = apiEndpoint(saved.baseUrl);
    const authorized = (saved.apiKey || endpoint.loopback) &&
      await chrome.permissions.contains({origins: [endpoint.permission]});
    if (!authorized) {
      showStatus(pending);
      return;
    }
    const response = await send({type: 'setModelPreset', provider: draft.provider, id: preset.id, profileId: saved.id});
    await loadProfiles(saved.id);
    showStatus(`已切换到 ${response.model || preset.id}。`, 'success');
  } catch (error) {
    showStatus(error.message, 'error');
  } finally {
    setSettingsBusy(false);
  }
});

async function syncProfileList() {
  if (!profileStore) return;
  if (settingsBusy) {
    pendingProfileSync = true;
    return;
  }
  try {
    const latest = await readProfileStore();
    if (settingsBusy) {
      pendingProfileSync = true;
      return;
    }
    const followsActive = editingProfileId === profileStore.activeProfileId;
    profileStore = latest;
    if (editingProfileId && !isDirty()) {
      openSavedProfile(followsActive ? latest.activeProfileId : editingProfileId);
    } else {
      if (!latest.profiles.some(profile => profile.id === editingProfileId)) editingProfileId = '';
      renderProfileList();
    }
  } catch (error) {
    showStatus(error.message, 'error');
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) void syncProfileList();
});

window.addEventListener('beforeunload', event => {
  if (!profileStore || settingsBusy || !isDirty()) return;
  event.preventDefault();
  event.returnValue = '';
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (settingsBusy) return;
  const {target, ...profile} = formSettings();
  let saved;
  setSettingsBusy(true);
  try {
    const endpoint = apiEndpoint(profile.baseUrl);
    if (!profile.name) throw new Error('请填写配置名称。');
    if (!profile.model) throw new Error('请填写文本模型。');
    if (profile.apiKey && credentialOrigin && credentialOrigin !== originFor(profile.baseUrl)) {
      fields.apiKey.value = '';
      credentialOrigin = '';
      throw new Error('API 域名或端口已更改，请重新输入对应的密钥。');
    }
    if (!profile.apiKey && !endpoint.loopback) throw new Error('请填写 API 密钥。');
    showStatus('正在保存…');
    const granted = await chrome.permissions.request({origins: [endpoint.permission]});
    if (!granted) throw new Error('未获准连接这个 API 域名。');
    saved = await send({type: 'saveProfile', id: editingProfileId, profile, target});
    await loadProfiles(saved.id);
    if (event.submitter?.value !== 'test') {
      showStatus('配置已保存并启用。', 'success');
      return;
    }
    showStatus('配置已保存，正在发送一条短文本测速…');
    const response = await send({type: 'testApi', profileId: saved.id});
    showStatus(['连接成功', response.model || profile.model, formatLatency(response.latencyMs), response.translations[0]]
      .filter(Boolean).join(' · '), 'success');
  } catch (error) {
    showStatus(saved ? `配置已保存。测速失败。 ${error.message}` : error.message, 'error');
  } finally {
    setSettingsBusy(false);
  }
});

setSettingsBusy(true);
try {
  await loadProfiles();
} catch (error) {
  showStatus(error.message, 'error');
} finally {
  setSettingsBusy(false);
}

try {
  floatingCheckbox.checked = (await getFloatingStatus()).enabled;
} catch (error) {
  showFloatingStatus(error.message, 'error');
} finally {
  floatingCheckbox.disabled = false;
}
