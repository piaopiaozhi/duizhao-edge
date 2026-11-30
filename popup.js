import {targets} from './settings.js';

const connection = document.querySelector('#connection');
const setup = document.querySelector('#setup');
const feedback = document.querySelector('#feedback');
const pageActions = document.querySelector('#pageActions');
const pageButtons = [...document.querySelectorAll('[data-command]')];

function showError(text) {
  feedback.hidden = false;
  feedback.dataset.state = 'error';
  feedback.textContent = text;
}

async function showConnection() {
  try {
    const response = await chrome.runtime.sendMessage({type: 'getStatus'});
    if (!response?.ok) throw new Error(response?.error || '扩展后台未响应。');
    connection.textContent = response.configured ? `${response.model} · ${targets[response.target] || response.target}` : 'API 尚未配置';
    setup.hidden = response.configured;
    pageActions.hidden = !response.configured;
  } catch (error) {
    connection.textContent = '无法读取配置';
    pageActions.hidden = true;
    showError(error.message);
  }
}

async function runOnPage(command) {
  pageButtons.forEach(button => { button.disabled = true; });
  feedback.hidden = true;
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!tab?.id || !/^https?:/i.test(tab.url || '')) throw new Error('当前标签页无法注入译文。请打开普通网页再试。');
    await chrome.scripting.executeScript({target: {tabId: tab.id}, files: ['floating.js', 'content.js']});
    const response = await chrome.tabs.sendMessage(tab.id, {type: command});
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
