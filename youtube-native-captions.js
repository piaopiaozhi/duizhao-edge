(() => {
  if (globalThis.duizhaoNativeCaptionTracks || location.origin !== 'https://www.youtube.com') return;

  const sizeLimit = 10_000_000;
  const clipParameters = ['sq', 'seq', 'begin', 'end', 'start', 'offset'];
  let videoId = '';
  let captures = [];
  let pendingReads = 0;
  const waiters = new Set();
  const nativeXhrOpen = XMLHttpRequest.prototype.open;
  const nativeFetch = globalThis.fetch;
  const xhrListeners = new WeakMap();

  function watchId() {
    const id = location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : '';
    return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : '';
  }

  function refreshVideo() {
    const next = watchId();
    if (next === videoId) return videoId;
    videoId = next;
    captures = [];
    waiters.forEach(settle => settle());
    return next;
  }

  function captionRequest(value, expectedId) {
    if (typeof value !== 'string' || !value.includes('api/timedtext') || value.length > 16000) return null;
    try {
      const url = new URL(value, location.href);
      const params = url.searchParams;
      if (!expectedId || url.origin !== location.origin || url.pathname !== '/api/timedtext' ||
          url.username || url.password || url.hash || params.getAll('v').length !== 1 ||
          params.get('v') !== expectedId || params.has('tlang') || clipParameters.some(key => params.has(key))) return null;
      const language = params.get('lang');
      if (!/^[a-z]{2,8}(?:-[a-z\d]{1,8})*$/i.test(language || '') || language.length > 44) return null;
      return {id: expectedId, language, kind: params.get('kind') === 'asr' ? 'asr' : ''};
    } catch {
      return null;
    }
  }

  function save(track, body) {
    if (refreshVideo() !== track.id || typeof body !== 'string' || !body || body.length > sizeLimit) return;
    const text = body.trimStart().replace(/^\)\]\}'\r?\n/, '');
    if (!/^(?:\{|WEBVTT(?:\s|$)|<(?:\?xml|transcript\b|timedtext\b|tt\b))/i.test(text)) return;
    captures = [{language: track.language, kind: track.kind, text}, ...captures.filter(capture =>
      capture.language !== track.language || capture.kind !== track.kind)].slice(0, 2);
    if (captures[1] && text.length + captures[1].text.length > sizeLimit) captures.pop();
    waiters.forEach(settle => settle());
  }

  async function readFetch(response, request) {
    const track = captionRequest(response.url, request.id);
    if (!response.ok || response.redirected || !track || !response.body ||
        pendingReads >= 2 || Number(response.headers.get('content-length')) > sizeLimit || refreshVideo() !== track.id) return;
    const reader = response.clone().body.getReader();
    const decoder = new TextDecoder();
    const chunks = [];
    let size = 0;
    pendingReads += 1;
    try {
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > sizeLimit || refreshVideo() !== track.id) {
          void reader.cancel().catch(() => {});
          return;
        }
        chunks.push(decoder.decode(value, {stream: true}));
      }
      chunks.push(decoder.decode());
      save(track, chunks.join(''));
    } finally {
      pendingReads -= 1;
      reader.releaseLock();
    }
  }

  globalThis.fetch = function fetch(input) {
    const result = Reflect.apply(nativeFetch, this, arguments);
    try {
      const value = typeof input === 'string' ? input : input instanceof Request ? input.url : input instanceof URL ? input.href : '';
      const init = arguments[1];
      if (value.includes('api/timedtext') && String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase() === 'GET') {
        const request = captionRequest(value, refreshVideo());
        if (request) void result.then(response => readFetch(response, request)).catch(() => {});
      }
    } catch {
      // The player's request keeps its original result even if capture fails.
    }
    return result;
  };

  XMLHttpRequest.prototype.open = function open(method, url) {
    const result = Reflect.apply(nativeXhrOpen, this, arguments);
    const previous = xhrListeners.get(this);
    if (previous) {
      this.removeEventListener('loadend', previous);
      xhrListeners.delete(this);
    }
    const value = url instanceof URL ? url.href : url;
    if (typeof method !== 'string' || method.toUpperCase() !== 'GET' ||
        typeof value !== 'string' || !value.includes('api/timedtext')) return result;
    const request = captionRequest(value, refreshVideo());
    if (!request) return result;
    const done = () => {
      xhrListeners.delete(this);
      if (this.status < 200 || this.status >= 300 || !this.responseURL ||
          Number(this.getResponseHeader('content-length')) > sizeLimit) return;
      const track = captionRequest(this.responseURL, request.id);
      if (!track || refreshVideo() !== track.id) return;
      if (this.responseType === '' || this.responseType === 'text') save(track, this.responseText);
      else if (this.responseType === 'json' && Array.isArray(this.response?.events) && this.response.events.length <= 100_000) {
        save(track, JSON.stringify(this.response));
      }
      else if (this.responseType === 'arraybuffer' && this.response?.byteLength <= sizeLimit) {
        save(track, new TextDecoder().decode(this.response));
      }
    };
    xhrListeners.set(this, done);
    this.addEventListener('loadend', done, {once: true});
    return result;
  };

  function read(id) {
    return refreshVideo() === id ? captures.map(capture => ({...capture})) : [];
  }

  function wait(id, milliseconds) {
    const existing = read(id);
    if (existing.length || id !== videoId) return Promise.resolve(existing);
    return new Promise(resolve => {
      function settle() {
        clearTimeout(timer);
        waiters.delete(settle);
        resolve(read(id));
      }
      const timer = setTimeout(settle, milliseconds);
      waiters.add(settle);
    });
  }

  addEventListener('yt-navigate-finish', refreshVideo);
  Object.defineProperty(globalThis, 'duizhaoNativeCaptionTracks', {value: Object.freeze({read, wait})});
})();
