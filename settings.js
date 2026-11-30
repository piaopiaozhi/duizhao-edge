export const targets = {
  'zh-CN': '简体中文', 'zh-TW': '繁體中文', en: 'English', ja: '日本語', ko: '한국어',
  fr: 'Français', de: 'Deutsch', es: 'Español', pt: 'Português', ru: 'Русский',
  it: 'Italiano', ar: 'العربية', vi: 'Tiếng Việt', th: 'ไทย', id: 'Bahasa Indonesia',
};

export const presets = {
  openai: {baseUrl: 'https://api.openai.com/v1', model: 'gpt-6-luna', imageModel: 'gpt-6-luna', jsonMode: true},
  deepseek: {baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', imageModel: 'deepseek-flash', jsonMode: true},
  qwen: {baseUrl: '', model: 'qwen3.8-flash', imageModel: 'qwen3.8-flash', jsonMode: false},
  custom: {baseUrl: '', model: '', imageModel: '', jsonMode: false},
};

export const defaultSettings = {provider: 'openai', apiKey: '', target: 'zh-CN', ...presets.openai};

export function apiEndpoint(baseUrl) {
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error('请输入完整的 API 地址，包括 https://。');
  }
  const loopback = ['localhost', '127.0.0.1'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error('API 地址须为 HTTPS 或本地回环 HTTP，且不能包含凭据、查询参数或片段。');
  }
  const basePath = url.pathname.replace(/\/+$/, '');
  url.pathname = basePath.endsWith('/chat/completions') ? basePath : `${basePath}/chat/completions`;
  return {url: url.href, permission: `${url.protocol}//${url.hostname}/*`, loopback};
}

export async function readSettings() {
  const {settings} = await chrome.storage.local.get('settings');
  return {...defaultSettings, ...settings};
}
