import {formatLatency, modelPresets, targets} from './settings.js';
import {runPageCommand} from './floating-access.js';

const connection = document.querySelector('#connection');
const setup = document.querySelector('#setup');
const feedback = document.querySelector('#feedback');
const pageActions = document.querySelector('#pageActions');
const pageButtons = [...document.querySelectorAll('[data-command]')];
const modelControls = document.querySelector('#modelControls');
const quickModel = document.querySelector('#quickModel');
const measureModel = document.querySelector('#measureModel');
const modelSpeed = document.querySelector('#modelSpeed');
let configuredModel;

function showModelStatus(text, state = '') {
  modelSpeed.textContent = text;
  modelSpeed.dataset.state = state;
  modelSpeed.hidden = !text;
}

function renderModelControls(response) {
  configuredModel = response;
  modelControls.hidden = !response.configured;
  const choices = modelPresets[response.provider] || [];
  quickModel.hidden = !choices.length;
  quickModel.replaceChildren(...choices.map(preset => new Option(preset.label, preset.id)));
  if (!choices.some(preset => preset.id === response.model)) quickModel.prepend(new Option(response.model, response.model));
  quickModel.value = response.model;
  connection.textContent = response.configured ? `${response.model} · ${targets[response.target] || response.target}` : 'API 尚未配置';
}

function setModelControlsBusy(busy) {
  quickModel.disabled = measureModel.disabled = busy;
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
    setup.hidden = response.configured;
    pageActions.hidden = !response.configured;
  } catch (error) {
    connection.textContent = '无法读取配置';
    pageActions.hidden = true;
    modelControls.hidden = true;
    showError(error.message);
  }
}

quickModel.addEventListener('change', async () => {
  if (!configuredModel?.configured) return;
  const current = configuredModel;
  setModelControlsBusy(true);
  showModelStatus('正在切换…');
  try {
    const response = await chrome.runtime.sendMessage({type: 'setModelPreset', provider: current.provider, id: quickModel.value});
    if (!response?.ok) throw new Error(response?.error || '扩展后台未响应。');
    renderModelControls({...current, ...response});
    showModelStatus(`已切换到 ${quickModel.selectedOptions[0]?.textContent || response.model}。`);
  } catch (error) {
    await showConnection();
    showModelStatus(error.message, 'error');
  } finally {
    setModelControlsBusy(false);
  }
});

measureModel.addEventListener('click', async () => {
  setModelControlsBusy(true);
  showModelStatus('正在发送短文本测速…');
  try {
    const response = await chrome.runtime.sendMessage({type: 'testApi'});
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
    pageButtons.forEach(button => { button.disabled = false; });
  }
}

for (const button of pageButtons) button.addEventListener('click', () => void runOnPage(button.dataset.command));
for (const button of document.querySelectorAll('[data-tool]')) {
  button.addEventListener('click', async () => {
    await chrome.tabs.create({url: chrome.runtime.getURL(button.dataset.tool)});
    window.close();
  });
}
for (const button of [document.querySelector('#settings'), document.querySelector('#startSetup')]) {
  button.addEventListener('click', () => void chrome.runtime.openOptionsPage());
}
pageActions.hidden = true;
void showConnection();
