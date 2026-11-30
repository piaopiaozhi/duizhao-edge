import {apiEndpoint, formatLatency, modelPresets, presets, providerNames, readProfileStore, readSettings, targets} from './settings.js';
import {floatingOrigins, getFloatingStatus} from './floating-access.js';
import './local-translation.js';

const form = document.querySelector('#settingsForm');
const navigationLinks = [...document.querySelectorAll('.settings-nav a')];
const navigationPanels = navigationLinks.map(link => document.querySelector(link.hash));

function updateSectionNavigation() {
  const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
  const current = atEnd ? navigationPanels.length - 1 :
    Math.max(0, navigationPanels.findLastIndex(panel => panel.getBoundingClientRect().top <= 32));
  navigationLinks.forEach((link, index) => {
    if (index === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}

window.addEventListener('scroll', updateSectionNavigation, {passive: true});
new ResizeObserver(updateSectionNavigation).observe(document.querySelector('.options'));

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
const toggleMicrosoftFields = document.querySelector('#toggleMicrosoftFields');
const [saveEngineButton, testEngineButton] = engineForm.querySelectorAll('button[type="submit"]');
const routeForm = document.querySelector('#textRoutesForm');
const routeList = document.querySelector('#text-route-list');
const routesStatus = document.querySelector('#text-routes-status');
const saveRoutesButton = document.querySelector('#saveTextRoutes');
const microsoftOrigin = 'https://api.cognitive.microsofttranslator.com/*';
const featureLabels = {
  webpage: '网页', selection: '划词', pdf: 'PDF 文本', video: '视频字幕', subtitles: '字幕文件',
};
const engineLabels = {
  default: '跟随默认', local: '浏览器本地翻译', microsoft: '微软翻译', ai: '大模型',
};
const customModelOption = '__custom';
const routeRows = new Map();
const runningRouteTests = new Set();
const engineDescriptions = {
  ai: '普通翻译使用下方当前启用的大模型配置。',
  microsoft: '普通翻译使用微软的文本翻译服务。用量计入你的 Azure Translator 资源。',
  local: '普通翻译在支持的浏览器中本地完成。第一次使用时需要下载对应的语言包。',
};
const connectionFields = ['name', 'provider', 'baseUrl', 'apiKey'];
let settingsBusy = false;
let engineBusy = true;
let routesBusy = true;
let microsoftConfigOpen = false;
let routeMetadataVersion = 0;
let engineState;
let savedRoutes = {};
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
  renderStatus(engineStatus, text, state);
}

function renderStatus(element, text, state = '') {
  element.textContent = text;
  element.dataset.state = state;
  element.hidden = !text;
}

function normalizedRoute(route = {}) {
  const engine = Object.hasOwn(engineLabels, route.engine) ? route.engine : 'default';
  const profileId = engine === 'ai' ? route.profileId || '' : '';
  return {engine, profileId, model: profileId ? route.model || '' : ''};
}

function rowDraft(row) {
  return normalizedRoute({engine: row.engine.value, profileId: row.profile.value,
    model: row.model.value === customModelOption ? row.customModel.value.trim() : row.model.value});
}

function isRouteDirty(row) {
  const draft = rowDraft(row);
  const saved = normalizedRoute(savedRoutes[row.feature]);
  return draft.engine !== saved.engine || draft.profileId !== saved.profileId || draft.model !== saved.model;
}

function selectedProfile(id) {
  return engineState?.profiles?.find(profile => profile.id === id);
}

function describeProfile(profile) {
  return `${profile.name} · ${providerNames[profile.provider] || profile.provider} · ${profile.model}`;
}

function fillRouteModels(row, model = '') {
  const profile = selectedProfile(row.profile.value);
  const available = modelPresets[profile?.provider] || [];
  row.model.replaceChildren(new Option(profile ? `配置默认 · ${profile.model}` : '配置默认', ''),
    ...available.map(item => new Option(item.label, item.id)), new Option('自定义模型 ID', customModelOption));
  const custom = model && !available.some(item => item.id === model);
  row.model.value = custom ? customModelOption : model;
  row.customModel.value = custom ? model : '';
}

function fillRoute(row, route) {
  const active = selectedProfile(engineState?.activeProfileId);
  row.engine.value = route.engine;
  row.profile.replaceChildren(new Option(active ? `当前启用 · ${describeProfile(active)}` : '当前启用的大模型配置', ''),
    ...(engineState?.profiles || []).map(profile => new Option(describeProfile(profile), profile.id)));
  if (route.profileId && !selectedProfile(route.profileId)) row.profile.add(new Option('已删除的配置', route.profileId));
  row.profile.value = route.profileId;
  fillRouteModels(row, route.model);
}

function resolveRoute(row) {
  const {engine, profileId, model} = rowDraft(row);
  const channel = engine === 'default' ? engineState?.engine || 'ai' : engine;
  const profile = channel === 'ai' ? selectedProfile(profileId || engineState?.activeProfileId) : undefined;
  return {engine, channel, profile, profileId, model};
}

function renderRoute(row) {
  const {engine, channel, profile, profileId, model} = resolveRoute(row);
  const testing = runningRouteTests.has(row.feature);
  const pinned = engine === 'ai' && profileId && profile;
  const custom = Boolean(pinned && row.model.value === customModelOption);
  row.engine.disabled = routesBusy || testing;
  row.detail.hidden = engine !== 'ai';
  row.profile.disabled = row.engine.disabled || row.detail.hidden;
  row.modelField.hidden = !pinned;
  row.model.disabled = row.engine.disabled || row.modelField.hidden;
  row.customField.hidden = !custom;
  row.customModel.disabled = row.engine.disabled || !custom;
  row.customModel.required = custom;

  let note = '';
  let warning = false;
  if (engineState) {
    if (channel === 'ai' && !profile) {
      note = profileId ? '原配置已删除，请重新选择。' : '请在下方新增或启用大模型配置。';
      warning = true;
    } else if (channel === 'microsoft' && !engineState.microsoft?.hasKey) {
      note = '请先配置微软密钥。';
      warning = true;
    }
  }
  const testReason = note;
  if (engine === 'default') note = '';
  row.summary.textContent = note;
  row.summary.hidden = !note;
  row.summary.dataset.state = warning ? 'error' : '';
  const dirty = isRouteDirty(row);
  row.test.disabled = row.engine.disabled || !engineState || warning || dirty || (custom && !model);
  row.test.title = dirty ? '请先保存通道分配' : testReason;
}

function renderRoutes() {
  routeRows.forEach(renderRoute);
  saveRoutesButton.disabled = routesBusy || ![...routeRows.values()].some(isRouteDirty);
}

function syncRoutes(response, resetDraft = false) {
  routeMetadataVersion += 1;
  const drafts = new Map([...routeRows.values()].filter(isRouteDirty).map(row => [row.feature, rowDraft(row)]));
  engineState = response;
  savedRoutes = response.routes || {};
  for (const row of routeRows.values()) {
    const route = (!resetDraft && drafts.get(row.feature)) || normalizedRoute(savedRoutes[row.feature]);
    fillRoute(row, route);
  }
  renderRoutes();
}

async function refreshRouteMetadata() {
  const version = ++routeMetadataVersion;
  try {
    const response = await send({type: 'getTextEngineStatus'});
    if (version !== routeMetadataVersion) return;
    const defaultUnedited = textEngine.value === engineState?.engine;
    const azureUnedited = !microsoftKey.value && microsoftRegion.value === (engineState?.microsoft?.region || '');
    syncRoutes(response);
    if (!engineBusy && defaultUnedited) textEngine.value = response.engine;
    if (!engineBusy && azureUnedited) microsoftRegion.value = response.microsoft?.region || '';
    renderTextEngine();
  } catch (error) {
    if (version === routeMetadataVersion) renderStatus(routesStatus, error.message, 'error');
  }
}

function routeNode(tag, className, text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

function routeField(label, input) {
  const field = routeNode('label', '', label);
  field.append(input);
  return field;
}

function createRouteRow(feature, name) {
  const group = routeNode('div', 'route-row');
  group.dataset.textFeature = feature;
  const title = routeNode('span', 'route-feature', name);
  const engine = document.createElement('select');
  engine.dataset.routeEngine = '';
  engine.setAttribute('aria-label', `${name}通道`);
  engine.replaceChildren(...Object.entries(engineLabels).map(([value, label]) => new Option(label, value)));
  const test = routeNode('button', '', '测试');
  test.type = 'button';
  test.dataset.routeTest = '';
  test.setAttribute('aria-label', `测试${name}通道`);
  const detail = routeNode('div', 'route-detail');
  const profile = document.createElement('select');
  profile.dataset.routeProfile = '';
  const model = document.createElement('select');
  model.dataset.routeModel = '';
  const modelField = routeField('文本型号', model);
  const customModel = document.createElement('input');
  customModel.dataset.routeCustomModel = '';
  customModel.maxLength = 200;
  customModel.spellcheck = false;
  const customField = routeField('自定义模型 ID', customModel);
  detail.append(routeField('大模型配置', profile), modelField, customField);
  const summary = routeNode('small', 'route-summary');
  const result = routeNode('p', 'status route-result');
  result.dataset.routeResult = '';
  result.setAttribute('role', 'status');
  result.hidden = true;
  group.append(title, engine, test, detail, summary, result);
  const row = {feature, engine, test, detail, profile, model, modelField, customModel, customField, summary, result};
  function draftChanged() {
    renderStatus(result, '');
    renderStatus(routesStatus, '');
    renderRoutes();
  }
  engine.addEventListener('change', () => {
    if (engine.value === 'microsoft' && !engineState?.microsoft?.hasKey) {
      microsoftConfigOpen = true;
      renderTextEngine();
    }
    draftChanged();
  });
  profile.addEventListener('change', () => { fillRouteModels(row); draftChanged(); });
  model.addEventListener('change', draftChanged);
  customModel.addEventListener('input', draftChanged);
  test.addEventListener('click', () => void testTextRoute(row));
  routeRows.set(feature, row);
  routeList.append(group);
}

async function testTextRoute(row) {
  if (row.test.disabled) return;
  runningRouteTests.add(row.feature);
  renderRoute(row);
  try {
    const {channel, profile, model} = resolveRoute(row);
    const started = performance.now();
    let response;
    if (channel === 'local') {
      const target = row.feature === 'webpage' || engineState.target === 'en'
        ? (engineState.target === 'zh-TW' ? 'zh-TW' : 'zh-CN') : engineState.target || 'zh-CN';
      const translator = globalThis.duizhaoLocalTranslation;
      renderStatus(row.result, '正在准备语言包并测试…');
      await translator.prepare('en', target);
      response = {translations: await translator.translate(['Good morning.'], {source: 'en', target})};
    } else {
      renderStatus(row.result, '正在测试…');
      const saved = await send({type: 'getStatus', feature: row.feature});
      if (saved.engine !== channel || (channel === 'ai' &&
          (saved.effectiveProfileId !== profile?.id || saved.effectiveModel !== (model || profile?.model)))) {
        await refreshRouteMetadata();
        throw new Error('此通道已更新，请确认新的配置后重新测试。');
      }
      response = await send({type: 'testTextEngine', feature: row.feature, profileKey: saved.profileKey});
    }
    const elapsed = response.latencyMs ?? performance.now() - started;
    renderStatus(row.result, ['通过', response.model, formatLatency(elapsed), response.translations?.[0]].filter(Boolean).join(' · '), 'success');
  } catch (error) {
    renderStatus(row.result, error.message, 'error');
  } finally {
    runningRouteTests.delete(row.feature);
    renderRoute(row);
  }
}

for (const [feature, label] of Object.entries(featureLabels)) createRouteRow(feature, label);
renderRoutes();

routeForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (saveRoutesButton.disabled) return;
  const routes = Object.fromEntries([...routeRows.values()].filter(isRouteDirty).map(row => [row.feature, rowDraft(row)]));
  routesBusy = true;
  renderRoutes();
  renderStatus(routesStatus, '正在保存…');
  try {
    const response = await send({type: 'saveTextRoutes', routes});
    syncRoutes(response, true);
    renderStatus(routesStatus, '已保存通道分配。', 'success');
  } catch (error) {
    renderStatus(routesStatus, error.message, 'error');
  } finally {
    routesBusy = false;
    renderRoutes();
  }
});

function renderTextEngine() {
  const engine = textEngine.value;
  const active = selectedProfile(engineState?.activeProfileId);
  engineHelp.textContent = engine === 'ai' && active ? `当前启用 ${describeProfile(active)}` : engineDescriptions[engine];
  if (engineState && engine === 'ai' && !active) engineHelp.textContent = '请在下方新增并启用大模型配置。';
  textEngine.disabled = saveEngineButton.disabled = testEngineButton.disabled = engineBusy;
  toggleMicrosoftFields.disabled = engineBusy;
  toggleMicrosoftFields.hidden = engine === 'microsoft';
  testEngineButton.hidden = engine === 'ai';
  testEngineButton.textContent = engine === 'local' ? '准备并测试本地翻译' : '保存并测试';
  microsoftFields.hidden = engine !== 'microsoft' && !microsoftConfigOpen;
  microsoftFields.disabled = engineBusy || microsoftFields.hidden;
  toggleMicrosoftFields.textContent = microsoftConfigOpen ? '收起微软密钥' : '配置微软密钥';
  toggleMicrosoftFields.setAttribute('aria-expanded', String(!microsoftFields.hidden));
  microsoftKey.required = engine === 'microsoft' && !engineState?.microsoft?.hasKey;
  microsoftKey.placeholder = engineState?.microsoft?.hasKey ? '已保存，留空使用现有密钥' : '粘贴 Key 1 或 Key 2';
}

async function loadTextEngine() {
  syncRoutes(await send({type: 'getTextEngineStatus'}));
  textEngine.value = Object.hasOwn(engineDescriptions, engineState.engine) ? engineState.engine : 'ai';
  microsoftKey.value = '';
  microsoftRegion.value = engineState.microsoft?.region || '';
  renderTextEngine();
}

textEngine.addEventListener('change', () => {
  showEngineStatus('');
  renderTextEngine();
});

toggleMicrosoftFields.addEventListener('click', () => {
  microsoftConfigOpen = !microsoftConfigOpen;
  renderTextEngine();
  if (microsoftConfigOpen) microsoftKey.focus();
});

engineForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (engineBusy) return;
  const engine = textEngine.value;
  const wantsTest = event.submitter === testEngineButton;
  const key = microsoftKey.value.trim();
  const configureMicrosoft = engine === 'microsoft' || (!wantsTest && microsoftConfigOpen && (key || engineState?.microsoft?.hasKey));
  const credentials = configureMicrosoft ? {key, region: microsoftRegion.value.trim()} : undefined;
  const browserTranslator = globalThis.duizhaoLocalTranslation;
  const browserTarget = engineState?.target === 'zh-TW' ? 'zh-TW' : 'zh-CN';
  let saved = false;
  engineBusy = true;
  renderTextEngine();
  try {
    if (configureMicrosoft) {
      showEngineStatus('正在保存…');
      if (!await chrome.permissions.request({origins: [microsoftOrigin]})) {
        throw new Error('尚未获得连接微软翻译的权限。');
      }
    }
    if (engine === 'local' && (wantsTest || engineState?.engine !== 'local')) {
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
      showEngineStatus(configureMicrosoft ? '已保存默认通道和微软翻译设置。' : '默认通道已保存。', 'success');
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

void loadTextEngine().catch(error => {
  showEngineStatus(error.message, 'error');
  renderStatus(routesStatus, error.message, 'error');
}).finally(() => {
  engineBusy = false;
  routesBusy = false;
  renderTextEngine();
  renderRoutes();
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
  if (area !== 'local') return;
  if (changes.settings) void syncProfileList();
  if (changes.settings || changes.textEngine || changes.textRoutes) void refreshRouteMetadata();
});

window.addEventListener('beforeunload', event => {
  const profileDraft = profileStore && !settingsBusy && isDirty();
  const routeDraft = !routesBusy && [...routeRows.values()].some(isRouteDirty);
  if (!profileDraft && !routeDraft) return;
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
