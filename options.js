import {apiEndpoint, formatLatency, modelPresets, presets, readSettings, targets} from './settings.js';
import {floatingOrigins, getFloatingStatus} from './floating-access.js';

const form = document.querySelector('#settingsForm');
const fields = Object.fromEntries(['provider', 'target', 'baseUrl', 'apiKey', 'model', 'imageModel', 'jsonMode']
  .map(key => [key, document.querySelector(`#${key}`)]));
const status = document.querySelector('#status');
const urlHelp = document.querySelector('#urlHelp');
const modelPreset = document.querySelector('#modelPreset');
const modelPresetField = document.querySelector('#modelPresetField');
const buttons = [...form.querySelectorAll('button[type="submit"]')];
const floatingCheckbox = document.querySelector('#floatingEnabled');
const floatingStatus = document.querySelector('#floating-status');
const connectionFields = ['provider', 'target', 'baseUrl', 'apiKey'];
let settingsBusy = false;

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
    return (await chrome.permissions.contains({origins})) || await chrome.permissions.request({origins});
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
    showFloatingStatus(apiAvailable ? '已关闭。' : '已关闭。请点击上方「保存」以重新授权 API 域名。',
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
  return modelPresets[fields.provider.value] || [];
}

function setSettingsBusy(busy) {
  settingsBusy = busy;
  modelPreset.disabled = busy || !currentPresets().length;
  buttons.forEach(button => { button.disabled = busy; });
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

for (const [code, label] of Object.entries(targets)) fields.target.append(new Option(label, code));
fields.provider.addEventListener('change', () => {
  restoreForm({...presets[fields.provider.value], apiKey: ''});
  showStatus('');
});

for (const key of ['model', 'imageModel', 'jsonMode']) fields[key].addEventListener('input', showMatchingPreset);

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
  const pending = `已填入 ${preset.id}。点击「保存」应用当前设置。`;
  const isCurrent = () => Object.entries(formSettings()).every(([key, value]) => value === draft[key]);
  setSettingsBusy(true);
  try {
    const saved = await readSettings();
    if (!isCurrent()) return;
    if (!connectionFields.every(key => saved[key] === draft[key]) || !saved.baseUrl) {
      showStatus(pending);
      return;
    }
    const endpoint = apiEndpoint(saved.baseUrl);
    const authorized = (saved.apiKey || endpoint.loopback) &&
      await chrome.permissions.contains({origins: [endpoint.permission]});
    if (!isCurrent()) return;
    if (!authorized) {
      showStatus(pending);
      return;
    }
    const response = await chrome.runtime.sendMessage({type: 'setModelPreset', provider: draft.provider, id: preset.id});
    if (!isCurrent()) return;
    if (!response?.ok) throw new Error(response?.error || '暂时无法切换模型。');
    showStatus(`已切换到 ${response.model || preset.id}。`, 'success');
  } catch (error) {
    if (isCurrent()) showStatus(error.message, 'error');
  } finally {
    setSettingsBusy(false);
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  const {oldValue, newValue} = changes.settings || {};
  if (area !== 'local' || !oldValue || !newValue) return;
  if (Object.entries(formSettings()).every(([key, value]) => oldValue[key] === value)) restoreForm(newValue);
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (settingsBusy) return;
  const settings = formSettings();
  setSettingsBusy(true);
  try {
    const endpoint = apiEndpoint(settings.baseUrl);
    if (!settings.model) throw new Error('请填写文本模型。');
    if (!settings.apiKey && !endpoint.loopback) throw new Error('请填写 API 密钥。');
    showStatus('正在保存…');
    const granted = await chrome.permissions.request({origins: [endpoint.permission]});
    if (!granted) throw new Error('未获准连接这个 API 域名。');
    const previous = await readSettings();
    await chrome.storage.local.set({settings});
    try {
      const oldPermission = apiEndpoint(previous.baseUrl).permission;
      const {origins = []} = await chrome.permissions.getAll();
      if (oldPermission !== endpoint.permission && origins.includes(oldPermission)) {
        await chrome.permissions.remove({origins: [oldPermission]});
      }
    } catch {
      // There may not be a previously configured domain.
    }
    if (event.submitter?.value !== 'test') {
      showStatus('设置已保存。', 'success');
      return;
    }
    showStatus('设置已保存，正在发送一条短文本测速…');
    const response = await chrome.runtime.sendMessage({type: 'testApi'});
    if (!response?.ok) throw new Error(response?.error || '扩展后台未响应。');
    showStatus(['连接成功', response.model || settings.model, formatLatency(response.latencyMs), response.translations[0]]
      .filter(Boolean).join(' · '), 'success');
  } catch (error) {
    showStatus(error.message, 'error');
  } finally {
    setSettingsBusy(false);
  }
});

try {
  restoreForm(await readSettings());
} catch (error) {
  showStatus(error.message, 'error');
}

try {
  floatingCheckbox.checked = (await getFloatingStatus()).enabled;
} catch (error) {
  showFloatingStatus(error.message, 'error');
} finally {
  floatingCheckbox.disabled = false;
}
