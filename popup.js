import {runPageCommand} from './floating-access.js';

const setup = document.querySelector('#setup');
const startSetup = document.querySelector('#startSetup');
const feedback = document.querySelector('#feedback');
const pageActions = document.querySelector('#pageActions');
const pageButtons = [...document.querySelectorAll('[data-command]')];
const actionFeatures = {pageTranslate: 'webpage', pageSelection: 'selection', videoToggle: 'video'};
const engineNames = {microsoft: '微软翻译', local: '浏览器本地翻译', ai: '大模型'};
let actionStatus;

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

function showError(text) {
  feedback.hidden = false;
  feedback.dataset.state = 'error';
  feedback.textContent = text;
}

async function loadActionStatus() {
  try {
    const response = await chrome.runtime.sendMessage({type: 'getStatus'});
    if (!response?.ok) throw new Error(response?.error || '扩展后台未响应。');
    actionStatus = response;
    renderPageActions(response);
    feedback.hidden = true;
  } catch (error) {
    showError(error.message);
  }
}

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
    if (actionStatus) renderPageActions(actionStatus);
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
void loadActionStatus();
