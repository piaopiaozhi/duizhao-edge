import './web-terms.js';
import {retryAfterMs} from './webpage-recovery.js';

const baseUrl = 'https://api.cognitive.microsofttranslator.com';
export const microsoftOrigin = 'https://api.cognitive.microsofttranslator.com/*';
const characterLimit = 50_000;
const itemLimit = 1000;
const languageAliases = {
  zh: 'zh-Hans', 'zh-cn': 'zh-Hans', 'zh-sg': 'zh-Hans', 'zh-hans': 'zh-Hans',
  'zh-tw': 'zh-Hant', 'zh-hk': 'zh-Hant', 'zh-mo': 'zh-Hant', 'zh-hant': 'zh-Hant',
  'pt-br': 'pt', 'pt-pt': 'pt-PT', 'sr-latn': 'sr-Latn', 'sr-cyrl': 'sr-Cyrl',
  iw: 'he', in: 'id', no: 'nb', tl: 'fil',
};
const entities = {'&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot', "'": 'apos'};
const characters = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0'};
const partsOfSpeech = {
  ADJ: '形容词', ADV: '副词', CONJ: '连词', DET: '限定词', MODAL: '情态动词', NOUN: '名词',
  PREP: '介词', PRON: '代词', VERB: '动词', OTHER: '其他词义',
};

function languageCode(value) {
  if (typeof value !== 'string' || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,3}$/i.test(value)) return '';
  const normalized = value.toLowerCase();
  const [language, variant] = normalized.split('-');
  return languageAliases[normalized] || languageAliases[`${language}-${variant}`] || languageAliases[language] || language;
}

function escapeMarkup(text) {
  return text.replace(/[&<>"']/g, value => `&${entities[value]};`);
}

function wrapTerms(text, terms) {
  let offset = 0;
  let marked = '<div>';
  for (const term of terms) {
    marked += escapeMarkup(text.slice(offset, term.start)) + `<span class="notranslate">${escapeMarkup(term.text)}</span>`;
    offset = term.end;
  }
  return marked + escapeMarkup(text.slice(offset)) + '</div>';
}

function fromMarkup(marked) {
  return marked.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, value) => {
    if (value[0] !== '#') {
      const name = value.toLowerCase();
      return Object.hasOwn(characters, name) ? characters[name] : entity;
    }
    const hex = value[1].toLowerCase() === 'x';
    const number = Number.parseInt(value.slice(hex ? 2 : 1), hex ? 16 : 10);
    return number > 0 && number <= 0x10ffff && !(number >= 0xd800 && number <= 0xdfff) ? String.fromCodePoint(number) : entity;
  });
}

function retainsTerms(value, terms) {
  if (!terms.length) return true;
  const counts = new Map();
  for (const {text} of globalThis.duizhaoWebTerms.spans(value)) counts.set(text, (counts.get(text) || 0) + 1);
  return terms.every(({text}) => {
    const count = counts.get(text) || 0;
    counts.set(text, count - 1);
    return count > 0;
  });
}

function microsoftError(response) {
  const {status} = response;
  const hints = {
    400: '请检查翻译语言和请求格式。',
    401: '请检查 Azure 密钥和资源区域。',
    403: '请检查资源权限及 F0 免费额度是否用完。',
    408: '请稍后重试。',
    413: '请减少本次翻译的文字。',
    429: '请求过快或额度用完，请稍后重试，或在 Azure 检查用量。',
  };
  return Object.assign(new Error(`微软翻译返回 HTTP ${status}。${hints[status] || '请稍后重试。'}`),
    {status, retryAfterMs: retryAfterMs(response)});
}

function requestConfig(path, {key, region}, source, target) {
  const apiKey = typeof key === 'string' ? key.trim() : '';
  const location = typeof region === 'string' ? region.trim().toLowerCase() : '';
  if (!/^[!-~]{1,512}$/.test(apiKey)) throw new Error('请在设置中填写有效的微软翻译 Azure 密钥。');
  if (location && !/^[a-z][a-z0-9-]{0,63}$/.test(location)) throw new Error('请填写 Azure 资源区域代码，例如 eastus。');
  const headers = {'Content-Type': 'application/json; charset=UTF-8', 'Ocp-Apim-Subscription-Key': apiKey};
  if (location && location !== 'global') headers['Ocp-Apim-Subscription-Region'] = location;
  const url = new URL(path, baseUrl);
  url.searchParams.set('api-version', '3.0');
  url.searchParams.set('to', target);
  if (source) url.searchParams.set('from', source);
  return {url, headers};
}

async function requestMicrosoft(url, headers, input, signal) {
  signal?.throwIfAborted();
  const timeout = AbortSignal.timeout(20_000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let data;
  try {
    const response = await fetch(url, {
      method: 'POST', headers, body: JSON.stringify(input), credentials: 'omit', redirect: 'error',
      cache: 'no-store', signal: requestSignal,
    });
    if (!response.ok) throw microsoftError(response);
    data = await response.json();
  } catch (error) {
    signal?.throwIfAborted();
    if (timeout.aborted || error.name === 'TimeoutError') throw new Error('微软翻译请求超时，请重试。');
    if (error.name === 'SyntaxError') throw new Error('微软翻译返回了无法读取的数据，请重试。');
    if (error instanceof TypeError) throw new Error('无法连接微软翻译，请检查网络后重试。');
    throw error;
  }
  signal?.throwIfAborted();
  if (!Array.isArray(data) || data.length !== input.length) throw new Error('微软翻译返回的译文数量不完整，请重试。');
  return data;
}

async function translateBatch(url, headers, input, target, signal) {
  const data = await requestMicrosoft(url, headers, input, signal);
  return data.map(item => {
    const match = Array.isArray(item?.translations) && item.translations.find(entry =>
      typeof entry?.to === 'string' && entry.to.toLowerCase() === target.toLowerCase());
    if (typeof match?.text !== 'string' || !match.text.trim()) throw new Error('微软翻译返回的译文格式有误，请重试。');
    return match.text;
  });
}

export async function translateMicrosoft(texts, {key, region, source, target, webpage = false, signal} = {}) {
  signal?.throwIfAborted();
  if (!Array.isArray(texts) || !texts.length || texts.length > itemLimit ||
      texts.some(text => typeof text !== 'string' || !text.trim() || text.length > characterLimit) ||
      texts.reduce((size, text) => size + text.length, 0) > characterLimit) {
    throw new Error('微软翻译请求超过批次限制，请缩短内容。');
  }
  const sourceCode = languageCode(source);
  const targetCode = languageCode(target) || 'zh-Hans';
  const {url, headers} = requestConfig('/translate', {key, region}, sourceCode, targetCode);
  if (sourceCode === targetCode) return [...texts];
  const terms = webpage ? texts.map(text => globalThis.duizhaoWebTerms.spans(text)) : texts.map(() => []);
  const html = terms.some(items => items.length);
  if (html) url.searchParams.set('textType', 'html');
  const input = texts.map((text, index) => ({Text: html ? wrapTerms(text, terms[index]) : text}));
  const result = [];
  for (let index = 0; index < input.length;) {
    let size = 0;
    const batch = [];
    while (index < input.length && size + input[index].Text.length <= characterLimit) {
      const next = input[index++];
      size += next.Text.length;
      batch.push(next);
    }
    if (!batch.length) throw new Error('含有许多受保护术语的文字太长，请缩短翻译范围。');
    result.push(...await translateBatch(url, headers, batch, targetCode, signal));
  }
  return result.map((text, index) => {
    const translated = (html ? fromMarkup(text) : text).trim();
    return translated && retainsTerms(translated, terms[index]) ? translated : texts[index];
  });
}

export async function lookupMicrosoftWord(word, {key, region, target, signal} = {}) {
  signal?.throwIfAborted();
  const targetCode = languageCode(target) || 'zh-Hans';
  if (targetCode !== 'zh-Hans' || typeof word !== 'string' || word.length > 100 ||
      !/^[a-z]+(?:['’\-‐‑][a-z]+)*$/i.test(word)) return null;
  const {url, headers} = requestConfig('/dictionary/lookup', {key, region}, 'en', targetCode);
  let data;
  try {
    data = await requestMicrosoft(url, headers, [{Text: word}], signal);
  } catch (error) {
    if (error.status === 400) return null;
    throw error;
  }
  const translations = data[0]?.translations;
  if (!Array.isArray(translations)) throw new Error('微软词典返回的数据格式有误，请重试。');
  const groups = new Map();
  for (const entry of translations) {
    const meaning = typeof entry?.displayTarget === 'string' ? entry.displayTarget.trim().slice(0, 200) : '';
    if (!meaning) continue;
    const tag = Object.hasOwn(partsOfSpeech, entry.posTag) ? partsOfSpeech[entry.posTag] : partsOfSpeech.OTHER;
    if (!groups.has(tag)) groups.set(tag, new Set());
    if (groups.get(tag).size < 7) groups.get(tag).add(meaning);
  }
  if (!groups.size) return null;
  return {word, pronunciation: '', contextMeaning: '', entries: [...groups].slice(0, 8).map(([partOfSpeech, meanings]) =>
    ({partOfSpeech, meanings: [...meanings], example: '', exampleTranslation: ''}))};
}
