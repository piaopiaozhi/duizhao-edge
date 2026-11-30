import {apiEndpoint, presets, readSettings, targets} from './settings.js';
import {floatingOrigins, getFloatingStatus} from './floating-access.js';

const form = document.querySelector('#settingsForm');
const fields = Object.fromEntries(['provider', 'target', 'baseUrl', 'apiKey', 'model', 'imageModel', 'jsonMode']
  .map(key => [key, document.querySelector(`#${key}`)]));
const status = document.querySelector('#status');
const urlHelp = document.querySelector('#urlHelp');
const buttons = [...form.querySelectorAll('button[type="submit"]')];
const floatingCheckbox = document.querySelector('#floatingEnabled');
const floatingStatus = document.querySelector('#floating-status');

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

function restoreForm(settings) {
  for (const [key, element] of Object.entries(fields)) {
    if (element.type === 'checkbox') element.checked = settings[key];
    else if (key in settings) element.value = settings[key];
  }
  updateHelp();
}

for (const [code, label] of Object.entries(targets)) fields.target.append(new Option(label, code));
fields.provider.addEventListener('change', () => {
  restoreForm({...presets[fields.provider.value], apiKey: ''});
  showStatus('');
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const settings = Object.fromEntries(Object.entries(fields).map(([key, element]) =>
    [key, element.type === 'checkbox' ? element.checked : element.value.trim()]));
  buttons.forEach(button => { button.disabled = true; });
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
    showStatus('设置已保存，正在发送一条短文本测试…');
    const response = await chrome.runtime.sendMessage({type: 'testApi'});
    if (!response?.ok) throw new Error(response?.error || '扩展后台未响应。');
    showStatus(`连接成功 · ${response.translations[0]}`, 'success');
  } catch (error) {
    showStatus(error.message, 'error');
  } finally {
    buttons.forEach(button => { button.disabled = false; });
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
