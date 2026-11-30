(() => {
  if (globalThis.duizhaoLocalTranslation) return;

  const sessions = new Map();
  const translations = new Map();
  const statusValues = new Set(['available', 'unavailable', 'downloadable', 'downloading']);
  const termTools = () => globalThis.duizhaoWebTerms;

  function languageCode(value) {
    if (typeof value !== 'string' || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,3}$/i.test(value)) return '';
    try {
      const {language, script, region} = new Intl.Locale(value);
      if (language === 'und') return '';
      if (language === 'zh') return script === 'Hant' || (!script && ['TW', 'HK', 'MO'].includes(region)) ? 'zh-Hant' : 'zh';
      return script ? `${language}-${script}` : language;
    } catch {
      return '';
    }
  }

  function browserTranslator() {
    const api = globalThis.Translator;
    if (typeof api?.create !== 'function' || typeof api?.availability !== 'function') return null;
    return api;
  }

  function sessionKey(source, target) {
    return `${source}:${target}`;
  }

  async function availability(from, to) {
    const sourceLanguage = languageCode(from);
    const targetLanguage = languageCode(to);
    if (!sourceLanguage || !targetLanguage) return 'unavailable';
    if (sourceLanguage === targetLanguage) return 'available';
    const api = browserTranslator();
    if (!api) return 'unavailable';
    const existing = sessions.get(sessionKey(sourceLanguage, targetLanguage));
    if (existing?.translator) return 'available';
    try {
      const status = await api.availability({sourceLanguage, targetLanguage});
      return statusValues.has(status) ? status : 'unavailable';
    } catch {
      return 'unavailable';
    }
  }

  function explainError(error, signal) {
    signal?.throwIfAborted();
    if (error?.name === 'AbortError') throw error;
    if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') {
      throw new Error('此页面暂时无法启动浏览器本地翻译。请尝试在页面内点击翻译按钮，或在扩展设置中先准备语言包。');
    }
    if (error?.name === 'NotSupportedError') throw new Error('浏览器本地翻译暂不支持这个语言组合。');
    if (error?.name === 'QuotaExceededError') throw new Error('这段文字超过浏览器本地翻译的长度限制，请缩短选区后重试。');
    throw new Error('浏览器本地翻译暂不可用，请检查语言包下载或稍后重试。');
  }

  function trimSessions() {
    if (sessions.size <= 4) return;
    for (const [key, entry] of sessions) {
      if (entry.users || !entry.translator) continue;
      sessions.delete(key);
      entry.translator.destroy?.();
      if (sessions.size <= 4) break;
    }
  }

  function acquire(sourceLanguage, targetLanguage, monitor) {
    const api = browserTranslator();
    if (!api) throw new Error('此浏览器或页面暂不支持本地翻译。可在扩展设置中切换到微软翻译。');
    const key = sessionKey(sourceLanguage, targetLanguage);
    let entry = sessions.get(key);
    if (entry) sessions.delete(key);
    else {
      entry = {users: 0, translator: null};
      // Call create directly so a first-time download can use the current click's activation.
      const options = {sourceLanguage, targetLanguage};
      if (typeof monitor === 'function') options.monitor = monitor;
      entry.ready = Promise.resolve(api.create(options)).then(translator => {
        entry.translator = translator;
        trimSessions();
        return translator;
      }, error => {
        sessions.delete(key);
        throw error;
      });
    }
    sessions.set(key, entry);
    entry.users += 1;
    return entry;
  }

  function withAbort(promise, signal) {
    if (!signal) return promise;
    return new Promise((resolve, reject) => {
      const cancel = () => reject(signal.reason);
      if (signal.aborted) cancel();
      else signal.addEventListener('abort', cancel, {once: true});
      promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel));
    });
  }

  async function useTranslator(source, target, {monitor, signal}, run) {
    let entry;
    try {
      signal?.throwIfAborted();
      entry = acquire(source, target, monitor);
      const translator = await withAbort(entry.ready, signal);
      signal?.throwIfAborted();
      return await run(translator);
    } catch (error) {
      if (error?.name === 'InvalidStateError' && entry && sessions.get(sessionKey(source, target)) === entry) {
        sessions.delete(sessionKey(source, target));
      }
      if (!entry && !browserTranslator()) throw error;
      explainError(error, signal);
    } finally {
      if (entry) {
        entry.users -= 1;
        trimSessions();
      }
    }
  }

  async function prepare(from, to, options = {}) {
    options.signal?.throwIfAborted();
    const source = languageCode(from);
    const target = languageCode(to);
    if (!source || !target) throw new Error('请选择有效的本地翻译语言。');
    if (source === target) return 'available';
    return useTranslator(source, target, options, () => 'available');
  }

  const scriptDefaults = [
    [/\p{Script=Hiragana}|\p{Script=Katakana}/u, 'ja'], [/\p{Script=Hangul}/u, 'ko'],
    [/\p{Script=Han}/u, 'zh'], [/\p{Script=Cyrillic}/u, 'ru'], [/\p{Script=Arabic}/u, 'ar'],
    [/\p{Script=Thai}/u, 'th'], [/\p{Script=Devanagari}/u, 'hi'], [/\p{Script=Greek}/u, 'el'],
    [/\p{Script=Hebrew}/u, 'he'], [/\p{Script=Latin}/u, 'en'],
  ];

  async function detect(text) {
    if (typeof globalThis.chrome?.i18n?.detectLanguage !== 'function') return null;
    try {
      return await chrome.i18n.detectLanguage(text.slice(0, 768));
    } catch {
      return null;
    }
  }

  async function sourceFor(text) {
    const result = await detect(text);
    const top = result?.languages?.[0];
    const detected = languageCode(top?.language);
    if (detected && (result.isReliable || (text.trim().length >= 20 && top.percentage >= 85))) return detected;
    return scriptDefaults.find(([pattern]) => pattern.test(text))?.[1] || '';
  }

  async function translateProtected(translator, text, terms, signal) {
    const result = (await translator.translate(text, {signal})).trim();
    if (!result) throw new Error('empty translation');
    if (!terms.length) return result;
    const remaining = termTools().spans(result).map(part => part.text);
    const retained = terms.every(term => {
      const index = remaining.indexOf(term.text);
      if (index < 0) return false;
      remaining.splice(index, 1);
      return true;
    });
    if (retained) return result;

    async function ordinaryPart(fragment) {
      const trimmed = fragment.trim();
      if (!/\p{L}/u.test(trimmed)) return fragment;
      const translated = (await translator.translate(trimmed, {signal})).trim();
      return fragment.slice(0, fragment.indexOf(trimmed)) + (translated || trimmed) + fragment.slice(fragment.lastIndexOf(trimmed) + trimmed.length);
    }
    let offset = 0;
    let restored = '';
    for (const {text: term, start, end} of terms) {
      restored += await ordinaryPart(text.slice(offset, start)) + term;
      offset = end;
    }
    const tail = await ordinaryPart(text.slice(offset));
    return restored + tail;
  }

  async function translate(texts, {source, target = 'zh-CN', signal, preserveTerms = false} = {}) {
    const to = languageCode(target);
    const explicit = languageCode(source);
    if (!to) throw new Error('该目标语言暂不可用于浏览器本地翻译。');
    if (!Array.isArray(texts) || !texts.length || texts.length > 20 ||
        texts.some(text => typeof text !== 'string' || text.length > 6000) ||
        texts.reduce((total, text) => total + text.length, 0) > 24000) {
      throw new Error('翻译请求超过批次限制，请减少本次发送的内容。');
    }
    const results = [];
    for (const text of texts) {
      signal?.throwIfAborted();
      if (!/\p{L}/u.test(text)) {
        results.push(text);
        continue;
      }
      const from = explicit || await sourceFor(text);
      signal?.throwIfAborted();
      const key = JSON.stringify([from, to, preserveTerms, text]);
      let value = translations.get(key);
      if (value === undefined) {
        const allowed = preserveTerms ? await termTools()?.isEnglishWebText?.(text) : true;
        if (from === to || allowed === false) value = text;
        else {
          if (!from) throw new Error('无法判断原文语言，请选取更完整的文字后重试。');
          const terms = preserveTerms ? termTools()?.spans(text) || [] : [];
          value = await useTranslator(from, to, {signal}, translator => translateProtected(translator, text, terms, signal));
        }
        signal?.throwIfAborted();
      }
      translations.delete(key);
      translations.set(key, value);
      if (translations.size > 200) translations.delete(translations.keys().next().value);
      results.push(value);
    }
    return results;
  }

  globalThis.duizhaoLocalTranslation = {availability, prepare, translate};
})();
