import {formatLatency, modelPresets, targets} from './settings.js';
import {runPageCommand} from './floating-access.js';

const connection = document.querySelector('#connection');
const setup = document.querySelector('#setup');
const setupCopy = document.querySelector('#setupCopy');
const startSetup = document.querySelector('#startSetup');
const feedback = document.querySelector('#feedback');
const pageActions = document.querySelector('#pageActions');
const pageButtons = [...document.querySelectorAll('[data-command]')];
const actionFeatures = {pageTranslate: 'webpage', pageSelection: 'selection', videoToggle: 'video'};
const engineNames = {microsoft: '微软翻译', local: '浏览器本地翻译', ai: '大模型'};
const modelControls = document.querySelector('#modelControls');
const quickProfileField = document.querySelector('#quickProfileField');
const quickProfile = document.querySelector('#quickProfile');
const modelActions = document.querySelector('#modelActions');
const quickModel = document.querySelector('#quickModel');
const measureModel = document.querySelector('#measureModel');
const modelSpeed = document.querySelector('#modelSpeed');
let configuredModel;
let controlsBusy = false;

function showModelStatus(text, state = '') {
  modelSpeed.textContent = text;
  modelSpeed.dataset.state = state;
  modelSpeed.hidden = !text;
}

function renderModelControls(response) {
  configuredModel = response;
  const profiles = response.profiles || [];
  quickProfile.replaceChildren(...profiles.map(profile => {
    const label = profile.name === profile.model ? profile.name : `${profile.name} · ${profile.model}`;
    return new Option(label, profile.id);
  }));
  quickProfile.value = response.profileId || '';
  quickProfileField.hidden = !profiles.length;
  modelControls.hidden = !response.configured && !profiles.length;
  modelActions.hidden = !response.configured;
  const choices = modelPresets[response.provider] || [];
  quickModel.hidden = !choices.length;
  quickModel.replaceChildren(...choices.map(preset => new Option(preset.label, preset.id)));
  if (response.model && !choices.some(preset => preset.id === response.model)) {
    quickModel.prepend(new Option(response.model, response.model));
  }
  quickModel.value = response.model;
  const engineName = response.engine !== 'ai' && engineNames[response.engine];
  const independentRoutes = Object.values(response.routeStatuses || {}).some(route =>
    route.engine !== response.engine || route.profileKey !== response.profileKey || route.routeError !== response.routeError);
  if (independentRoutes) {
    connection.textContent = '各功能使用所选的翻译通道';
  } else if (engineName) {
    connection.textContent = response.textConfigured ? `${engineName} · ${targets[response.target] || response.target}` : `${engineName}未就绪`;
  } else if (response.configured) {
    connection.textContent = `${response.model} · ${targets[response.target] || response.target}`;
  } else {
    connection.textContent = profiles.length ? '当前 API 配置不可用' : 'API 尚未配置';
  }
  setupCopy.textContent = '到设置为各功能选择浏览器本地翻译、微软翻译或大模型。';
  startSetup.textContent = '配置翻译通道';
}

function renderPageActions(response) {
  const statuses = response.routeStatuses || {};
  const available = Object.values(actionFeatures).some(feature => (statuses[feature] || response).textConfigured);
  setup.hidden = available || Object.values(statuses).some(status => status.textConfigured);
  pageActions.hidden = !available;
  for (const button of pageButtons) {
    const feature = actionFeatures[button.dataset.command];
    const status = feature && (statuses[feature] || response);
    button.disabled = Boolean(status && !status.textConfigured);
    if (!status) continue;
    button.title = status.textConfigured ? status.effectiveModel || engineNames[status.engine] || '' :
      status.routeError || '请先在设置中配置此功能的翻译通道。';
  }
}

function setModelControlsBusy(busy) {
  controlsBusy = busy;
  quickProfile.disabled = quickModel.disabled = measureModel.disabled = busy;
}

function showError(text) {
  feedback.hidden = false;
  feedback.dataset.state = 'error';
  feedback.textContent = text;
}

async function showConnection() {
  try {
    const response = await chrome.runtime.sendMessage({type: 'getStatus'});
    if (!response?.ok) throw new Error(response?.error || '扩展后台未响应。');
    renderModelControls(response);
    renderPageActions(response);
    feedback.hidden = true;
    return response;
  } catch (error) {
    configuredModel = undefined;
    connection.textContent = '无法读取配置';
    pageActions.hidden = true;
    modelControls.hidden = true;
    showError(error.message);
  }
}

quickProfile.addEventListener('change', async () => {
  const id = quickProfile.value;
  if (controlsBusy || !id || id === configuredModel?.profileId) return;
  feedback.hidden = true;
  setModelControlsBusy(true);
  showModelStatus('正在切换配置…');
  try {
    const response = await chrome.runtime.sendMessage({type: 'switchProfile', id});
    if (!response?.ok) throw new Error(response?.error || '暂时无法切换配置。');
    if (await showConnection()) showModelStatus(`已切换到 ${response.name}。`);
  } catch (error) {
    await showConnection();
    showModelStatus(error.message, 'error');
  } finally {
    setModelControlsBusy(false);
  }
});

quickModel.addEventListener('change', async () => {
  if (controlsBusy || !configuredModel?.configured) return;
  const current = configuredModel;
  feedback.hidden = true;
  setModelControlsBusy(true);
  showModelStatus('正在切换…');
  try {
    const response = await chrome.runtime.sendMessage({type: 'setModelPreset', provider: current.provider,
      id: quickModel.value, profileId: current.profileId});
    if (!response?.ok) throw new Error(response?.error || '扩展后台未响应。');
    if (await showConnection()) showModelStatus(`已切换到 ${quickModel.selectedOptions[0]?.textContent || response.model}。`);
  } catch (error) {
    await showConnection();
    showModelStatus(error.message, 'error');
  } finally {
    setModelControlsBusy(false);
  }
});

measureModel.addEventListener('click', async () => {
  if (controlsBusy || !configuredModel?.configured) return;
  feedback.hidden = true;
  setModelControlsBusy(true);
  showModelStatus('正在发送短文本测速…');
  try {
    const response = await chrome.runtime.sendMessage({type: 'testApi', profileId: configuredModel.profileId});
    if (!response?.ok) throw new Error(response?.error || '扩展后台未响应。');
    showModelStatus(`${response.model} · ${formatLatency(response.latencyMs)}`, 'success');
  } catch (error) {
    showModelStatus(error.message, 'error');
  } finally {
    setModelControlsBusy(false);
  }
});

async function runOnPage(command) {
  pageButtons.forEach(button => { button.disabled = true; });
  feedback.hidden = true;
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!tab?.id || !/^https?:/i.test(tab.url || '')) throw new Error('当前标签页无法注入译文。请打开普通网页再试。');
    const response = await runPageCommand(tab.id, command);
    if (!response?.ok) throw new Error('网页未收到翻译指令。请刷新网页后重试。');
    window.close();
  } catch (error) {
    const restricted = /cannot access|cannot be scripted|extension gallery|missing host permission/i.test(error.message);
    showError(restricted ? '当前网页受 Edge 保护。请打开普通网页，或把 PDF 下载后使用文件入口。' : error.message);
    if (configuredModel) renderPageActions(configuredModel);
  }
}

for (const button of pageButtons) button.addEventListener('click', () => void runOnPage(button.dataset.command));
for (const button of document.querySelectorAll('[data-tool]')) {
  button.addEventListener('click', async () => {
    await chrome.tabs.create({url: chrome.runtime.getURL(button.dataset.tool)});
    window.close();
  });
}
for (const button of [document.querySelector('#settings'), startSetup]) {
  button.addEventListener('click', () => void chrome.runtime.openOptionsPage());
}
pageActions.hidden = true;
void showConnection();
