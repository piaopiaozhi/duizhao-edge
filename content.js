(() => {
  if (globalThis.duizhaoPage || !globalThis.duizhaoPageText || !globalThis.duizhaoFloating) return;
  globalThis.duizhaoPage = true;

  const topFrame = window.top === window;
  const pageText = globalThis.duizhaoPageText;
  const translations = new Map();
  const translatedText = new Map();
  const pageSheet = new CSSStyleSheet();
  pageSheet.replaceSync(`
    :host { all: initial; color: #153b32; font: 14px/1.5 system-ui, sans-serif; }
    section { background: #fbfaf5; border: 1px solid #c8d9ce; border-radius: 14px; padding: 13px 14px;
      box-shadow: 0 8px 30px #16392c36; display: grid; gap: 7px; overflow: auto; max-height: 55vh; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-weight: 700; }
    button { border: 0; color: #153b32; background: #e2eee5; padding: 3px 8px; border-radius: 6px;
      font: inherit; cursor: pointer; }
    p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  `);
  const translationSheet = new CSSStyleSheet();
  translationSheet.replaceSync(`
    :host { display: inline; font: inherit; color: inherit; letter-spacing: inherit; word-spacing: inherit;
      text-transform: inherit; unicode-bidi: isolate; }
    :host([data-placement='inline']) { margin-inline-start: .4em; }
    :host([data-placement='block']) { display: block; margin-block-start: .3em; }
    :host([data-control]) { pointer-events: none; }
    :host([hidden]) { display: none !important; }
    span { font: inherit; color: inherit; white-space: inherit; overflow-wrap: anywhere; }
    :host([data-placement='block']) span { white-space: pre-wrap; }
  `);
  const videoSheet = new CSSStyleSheet();
  videoSheet.replaceSync(`
    :host { all: initial; display: block; text-align: center; }
    div { display: inline-block; max-width: 100%; box-sizing: border-box; border-radius: 7px;
      color: white; background: #101d19dc; padding: .35em .65em; font: 650 clamp(14px, 1.7vw, 23px)/1.35 system-ui, sans-serif; }
    span { display: block; color: #b6f3dc; white-space: pre-line; overflow-wrap: anywhere; }
  `);

  let pageRun = 0;
  let translatingPage = false;
  let backgroundScan = false;
  let pageVisible = false;
  let pagePaused = false;
  let pageTarget;
  let pageProfileKey;
  let frameRevision = 0;
  let scanTimer;
  let scrollTimer;
  let scanPending = false;
  let notice;
  let noticeTimer;
  let videoInterval;
  let videoOverlay;
  let videoRun = 0;
  let activeCaption = '';
  let pendingCaption;
  let captionBlocked = false;
  let captionTarget;
  const videoCache = new Map();
  const floating = topFrame ? globalThis.duizhaoFloating.create({togglePage, request, splitText}) : null;
  const presentationAttributes = new Set(['class', 'style', 'hidden', 'inert', 'open', 'placeholder', 'selected', 'value', 'label', 'type']);
  const pageObserver = new MutationObserver(records => {
    if (records.some(record => {
      if (pageText.isOwn(record.target)) return false;
      if (record.type === 'childList') return [...record.addedNodes, ...record.removedNodes].some(node => !pageText.isOwn(node));
      if (record.type === 'attributes') {
        const name = record.attributeName;
        return presentationAttributes.has(name) || name.startsWith('aria-') || name.startsWith('data-');
      }
      return true;
    })) {
      queueScan();
    }
  });
  let floatingChanged = false;

  function createHost(tag, sheet) {
    const host = document.createElement(tag);
    host.dataset.duizhao = '';
    const root = host.attachShadow({mode: 'closed'});
    root.adoptedStyleSheets = [sheet];
    return {host, root};
  }

  function showNotice(title, text, autoClose = false) {
    clearTimeout(noticeTimer);
    if (!notice?.host.isConnected) {
      const {host, root} = createHost('div', pageSheet);
      Object.assign(host.style, {position: 'fixed', right: '16px', bottom: '16px', zIndex: '2147483647',
        width: 'min(350px, calc(100vw - 32px))'});
      const section = document.createElement('section');
      const header = document.createElement('header');
      const heading = document.createElement('span');
      const close = document.createElement('button');
      close.type = 'button';
      close.textContent = '关闭';
      close.addEventListener('click', () => host.remove());
      const description = document.createElement('p');
      description.setAttribute('role', 'status');
      header.append(heading, close);
      section.append(header, description);
      root.append(section);
      (document.fullscreenElement || document.documentElement).append(host);
      notice = {host, heading, description};
    }
    notice.heading.textContent = title;
    notice.description.textContent = text;
    if (autoClose) noticeTimer = setTimeout(() => notice?.host.remove(), 5800);
  }

  function splitText(text, limit = 1350) {
    const slices = [];
    while (text.length > limit) {
      const offset = text.lastIndexOf(' ', limit);
      let boundary = offset > limit * 0.65 ? offset : limit;
      if (/[\uD800-\uDBFF]/.test(text[boundary - 1])) boundary -= 1;
      slices.push(text.slice(0, boundary));
      text = text.slice(boundary).trimStart();
    }
    slices.push(text);
    return slices;
  }

  async function request(texts, source, target, purpose, profileKey) {
    const response = await chrome.runtime.sendMessage({type: 'translate', texts, source, target, purpose, profileKey});
    if (!response?.ok) throw new Error(response?.error || '翻译服务暂时不可用，请重试。');
    return response;
  }

  function appendTranslation(item, value) {
    const {key, element, original, mode, after} = item;
    if (!pageText.isCurrent(item)) return;
    let host;
    if (value.replace(/\s+/g, ' ').trim() !== original) {
      const view = createHost('span', translationSheet);
      host = view.host;
      host.dataset.duizhao = 'translation';
      host.dataset.placement = mode;
      host.lang = pageTarget || '';
      host.dir = 'auto';
      if (element.closest('a,button,summary,label,[role="button"],[role="link"],[role^="menuitem"],[role="tab"],[role="option"]')) {
        host.setAttribute('data-control', '');
      }
      if (after === element) {
        const style = getComputedStyle(element);
        for (const property of ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'color']) {
          host.style.setProperty(property, style.getPropertyValue(property));
        }
        if (element.matches(':placeholder-shown')) {
          const placeholder = getComputedStyle(element, '::placeholder');
          host.style.color = placeholder.color;
          host.style.opacity = placeholder.opacity;
        }
      }
      const text = document.createElement('span');
      text.textContent = value;
      view.root.append(text);
      if (after) after.after(host);
      else element.append(host);
    }
    translations.set(key, {original, mode, after, host});
  }

  function publishFrameState(state) {
    if (!topFrame) return;
    chrome.runtime.sendMessage({type: 'syncFramePageState', state, target: pageTarget, profileKey: pageProfileKey,
      revision: ++frameRevision}).catch(() => {});
  }

  function stopPage(state, announce = true) {
    pageRun += 1;
    translatingPage = false;
    pageVisible = state === 'paused';
    pagePaused = pageVisible;
    pageObserver.disconnect();
    clearTimeout(scanTimer);
    clearTimeout(scrollTimer);
    scanTimer = undefined;
    scanPending = false;
    if (!pageVisible) translations.forEach(({host}) => { if (host) host.hidden = true; });
    floating?.updatePage(pagePaused ? 'paused' : 'ready');
    if (topFrame && announce) {
      publishFrameState(state);
      showNotice('对照译', pagePaused ? '已暂停。再次点击悬浮球继续翻译。' : '网页译文已隐藏。', true);
    }
  }

  function queueScan() {
    if (!pageVisible || pagePaused || scanTimer !== undefined) return;
    scanTimer = setTimeout(() => {
      scanTimer = undefined;
      if (translatingPage) scanPending = true;
      else void translatePage({automatic: true, target: pageTarget});
    }, 260);
  }

  function togglePage() {
    if (translatingPage && !backgroundScan) stopPage('paused');
    else if (pageVisible && !pagePaused) stopPage('hidden');
    else void translatePage();
  }

  async function translatePage({automatic = false, target, profileKey} = {}) {
    if (translatingPage) return;
    const run = ++pageRun;
    pageVisible = true;
    pagePaused = false;
    translatingPage = true;
    backgroundScan = automatic;
    if (!automatic) floating?.updatePage('translating');
    try {
      const config = !automatic && profileKey === undefined ? await chrome.runtime.sendMessage({type: 'getPageTarget'}) : null;
      const requestedTarget = target || config?.target || pageTarget;
      const requestedProfileKey = profileKey ?? config?.profileKey ?? pageProfileKey;
      if (run !== pageRun) return;
      if (pageTarget !== requestedTarget || pageProfileKey !== requestedProfileKey) {
        translations.forEach(({host}) => host?.remove());
        translations.clear();
        translatedText.clear();
        pageTarget = requestedTarget;
        pageProfileKey = requestedProfileKey;
      }
      if (!automatic) publishFrameState('active');
      const {items, roots} = pageText.collect();
      pageObserver.disconnect();
      for (const root of roots) {
        pageObserver.observe(root, {subtree: true, childList: true, characterData: true, attributes: true});
      }
      const byKey = new Map(items.map(item => [item.key, item]));
      for (const [key, {original, mode, after, host}] of translations) {
        const item = byKey.get(key);
        const container = item?.after ? item.after.parentNode : item?.element;
        if (!item || item.original !== original || item.mode !== mode || item.after !== after || (host && host.parentNode !== container)) {
          host?.remove();
          translations.delete(key);
        } else if (host) host.hidden = false;
      }
      const visible = [];
      const elsewhere = [];
      for (const item of items) {
        if (translations.has(item.key)) continue;
        if (translatedText.has(item.original)) {
          appendTranslation(item, translatedText.get(item.original));
          continue;
        }
        const {top, bottom, left, right} = item.element.getBoundingClientRect();
        (bottom > 0 && top < innerHeight && right > 0 && left < innerWidth ? visible : elsewhere).push(item);
      }
      const groups = new Map();
      for (const item of visible.concat(elsewhere)) {
        if (!groups.has(item.original)) groups.set(item.original, {items: [], parts: splitText(item.original), values: []});
        groups.get(item.original).items.push(item);
      }
      const total = visible.length + elsewhere.length;
      if (!total) {
        if (topFrame && !automatic) {
          showNotice('对照译', translations.size ? '已显示当前页面译文。' : '暂未找到可翻译的文字。', true);
        }
        return;
      }
      const queue = Array.from(groups.values()).flatMap(group => group.parts.map(text => ({group, text})));
      let complete = 0;
      const progress = () => {
        if (!topFrame || automatic) return;
        floating.updatePage('translating', complete, total);
        if (!floating.enabled) showNotice('正在翻译网页', `已处理 ${complete} / ${total} 处文字`);
      };
      progress();
      for (let offset = 0; offset < queue.length;) {
        const chunk = [];
        let size = 0;
        const maxItems = offset === 0 ? 2 : 8;
        while (offset < queue.length && chunk.length < maxItems && size + queue[offset].text.length <= 4000) {
          const next = queue[offset++];
          size += next.text.length;
          chunk.push(next);
        }
        const response = await request(chunk.map(item => item.text), undefined, pageTarget, 'webpage', pageProfileKey);
        if (run !== pageRun) return;
        chunk.forEach(({group}, part) => {
          group.values.push(response.translations[part]);
          if (group.values.length === group.parts.length) {
            const value = group.values.join(' ');
            translatedText.set(group.items[0].original, value);
            if (translatedText.size > 800) translatedText.delete(translatedText.keys().next().value);
            group.items.forEach(item => appendTranslation(item, value));
            complete += group.items.length;
          }
        });
        progress();
        await new Promise(resolve => setTimeout(resolve, 25));
        if (run !== pageRun) return;
      }
      if (topFrame && !automatic) showNotice('对照译', `已处理 ${complete} 处文字。`, true);
    } catch (error) {
      if (run === pageRun) {
        stopPage('paused', false);
        if (topFrame) {
          publishFrameState('paused');
          showNotice('网页翻译中断', error.message);
        }
      }
    } finally {
      if (run === pageRun) {
        translatingPage = false;
        floating?.updatePage(pagePaused ? 'paused' : pageVisible ? 'shown' : 'ready');
        if (scanPending) {
          scanPending = false;
          queueScan();
        }
      }
    }
  }

  async function translateSelection() {
    floatingChanged = true;
    floating.enable();
    if (!(await floating.openSelection())) {
      showNotice('翻译选中文字', '请先在网页正文里选中文字。', true);
    }
  }

  function renderCaption(video, original, translated) {
    if (!video || !translated || original === translated) {
      if (videoOverlay) videoOverlay.host.style.display = 'none';
      return;
    }
    if (!videoOverlay) {
      const {host, root} = createHost('div', videoSheet);
      Object.assign(host.style, {position: 'fixed', pointerEvents: 'none', zIndex: '2147483646'});
      const container = document.createElement('div');
      const target = document.createElement('span');
      target.dir = 'auto';
      container.append(target);
      root.append(container);
      videoOverlay = {host, target};
    }
    const {host, target} = videoOverlay;
    const parent = document.fullscreenElement || document.documentElement;
    if (host.parentElement !== parent) parent.append(host);
    const rect = video.getBoundingClientRect();
    Object.assign(host.style, {display: 'block', left: `${rect.left + rect.width * .07}px`,
      width: `${rect.width * .86}px`, bottom: `${Math.max(14, innerHeight - rect.bottom + rect.height * .24)}px`});
    if (target.textContent !== translated) target.textContent = translated;
  }

  function sampleVideo() {
    const videos = [...document.querySelectorAll('video')].filter(video => video.getClientRects().length);
    const video = videos.find(video => !video.paused && !video.ended) || videos[0];
    const track = video && [...video.textTracks].find(item => item.mode === 'showing' &&
      (item.kind === 'captions' || item.kind === 'subtitles'));
    const cueText = cue => cue.getCueAsHTML?.().textContent.trim() || '';
    const active = track && [...(track.activeCues || [])].map(cueText).filter(Boolean);
    const youtube = !active?.length && ['www.youtube.com', 'm.youtube.com'].includes(location.hostname)
      ? [...document.querySelectorAll('.html5-video-player .ytp-caption-segment')]
        .filter(element => element.getClientRects().length).map(element => element.textContent.trim()).join(' ') : '';
    const original = (active?.join('\n') || youtube).slice(0, 1300);
    const source = track?.language || '';
    const key = JSON.stringify([source, original]);
    activeCaption = key;
    renderCaption(video, original, videoCache.get(key) || '');
    if (!original || pendingCaption || videoCache.has(key) || captionBlocked) return;
    const next = track ? [...(track.cues || [])].filter(cue =>
      cue.startTime > video.currentTime && cue.startTime <= video.currentTime + 8).slice(0, 3).map(cueText) : [];
    const texts = [...new Set([original, ...next.filter(text => text && text.length <= 1000 &&
      !videoCache.has(JSON.stringify([source, text])))])];
    const run = videoRun;
    const current = request(texts, source, captionTarget);
    pendingCaption = current;
    current.then(({translations: values}) => {
      if (run !== videoRun) return;
      texts.forEach((text, index) => videoCache.set(JSON.stringify([source, text]), values[index]));
      while (videoCache.size > 250) videoCache.delete(videoCache.keys().next().value);
      if (activeCaption === key && video.isConnected) renderCaption(video, original, values[0]);
    }).catch(error => {
      if (run !== videoRun) return;
      captionBlocked = true;
      showNotice('视频字幕翻译暂停', `${error.message} 关闭字幕翻译后重新开启即可重试。`);
    }).finally(() => {
      if (pendingCaption === current) pendingCaption = null;
    });
  }

  async function toggleVideo() {
    if (location.hostname === 'www.youtube.com' && location.pathname === '/watch') {
      if (!globalThis.duizhaoYouTube?.toggle()) showNotice('YouTube 双语字幕', '播放器就绪后，请点击工具栏的「译」。', true);
      return;
    }
    const run = ++videoRun;
    if (videoInterval) {
      clearInterval(videoInterval);
      videoInterval = null;
      pendingCaption = null;
      videoCache.clear();
      videoOverlay?.host.remove();
      showNotice('对照译', '已关闭视频字幕翻译。', true);
      return;
    }
    captionBlocked = false;
    try {
      const settings = await chrome.runtime.sendMessage({type: 'getPageTarget'});
      if (run !== videoRun) return;
      captionTarget = settings?.target;
    } catch (error) {
      showNotice('视频字幕翻译未开启', error.message);
      return;
    }
    sampleVideo();
    videoInterval = setInterval(sampleVideo, 280);
    showNotice('视频字幕翻译已开启', '请在播放器中打开原有字幕。', true);
  }

  let embeddedState;
  let embeddedVisible = false;

  function receiveEmbeddedState({state, target, revision, profileKey}) {
    if (!Number.isSafeInteger(revision) || revision < (embeddedState?.revision ?? -1)) return;
    embeddedState = {state, target, revision, profileKey};
    applyEmbeddedState();
  }

  function applyEmbeddedState() {
    if (!embeddedState) return;
    const {state, target, profileKey} = embeddedState;
    if (state !== 'active') {
      stopPage(state === 'paused' ? 'paused' : 'hidden', false);
      return;
    }
    if (!embeddedVisible || (pageVisible && !pagePaused && (!target || target === pageTarget) &&
        (profileKey === undefined || profileKey === pageProfileKey))) return;
    if (translatingPage) stopPage('hidden', false);
    void translatePage({target, profileKey});
  }

  for (const event of ['input', 'change', 'focusin']) {
    document.addEventListener(event, change => { if (!pageText.isOwn(change.target)) queueScan(); }, true);
  }
  document.addEventListener('pointerover', event => {
    if (!pageVisible || pagePaused || pageText.isOwn(event.target)) return;
    if (event.target.closest?.('a, button, summary, [aria-haspopup], [role="menuitem"]')) queueScan();
  }, true);
  window.addEventListener('resize', queueScan, {passive: true});
  window.addEventListener('scroll', event => {
    if (!pageVisible || pagePaused || pageText.isOwn(event.target)) return;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(queueScan, 230);
  }, {capture: true, passive: true});

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    const {type} = message;
    if (!topFrame) {
      if (type !== 'applyFramePageState') return;
      receiveEmbeddedState(message);
      respond({ok: true});
      return;
    }
    if (type === 'readFramePageState') {
      respond({state: pagePaused ? 'paused' : pageVisible ? 'active' : 'hidden', target: pageTarget,
        revision: frameRevision, profileKey: pageProfileKey});
      return;
    }
    if (type === 'pageTranslate') void translatePage();
    else if (type === 'pageHide') stopPage('hidden');
    else if (type === 'pageToggle') togglePage();
    else if (type === 'pageSelection') void translateSelection();
    else if (type === 'videoToggle') void toggleVideo();
    else if (type === 'floatingEnable' || type === 'floatingDisable') {
      floatingChanged = true;
      if (type === 'floatingEnable') {
        floating.enable();
        if (pageVisible && !pagePaused) publishFrameState('active');
      }
      else {
        floating.disable();
        publishFrameState('hidden');
      }
    }
    else return;
    respond({ok: true});
  });

  if (topFrame) {
    chrome.runtime.sendMessage({type: 'getFloatingStatus'}).then(response => {
      if (!floatingChanged && response?.ok && response.enabled) floating.enable();
    }).catch(() => {});
  } else {
    const trackVisibility = 'isVisible' in IntersectionObserverEntry.prototype;
    const observer = new IntersectionObserver(([entry]) => {
      embeddedVisible = entry.isIntersecting && entry.intersectionRect.width > 0 && entry.intersectionRect.height > 0 &&
        (!trackVisibility || entry.isVisible);
      if (embeddedVisible) applyEmbeddedState();
      else if (pageVisible && !pagePaused) stopPage('paused', false);
    }, trackVisibility ? {trackVisibility: true, delay: 100} : undefined);
    observer.observe(document.documentElement);
    chrome.runtime.sendMessage({type: 'getFramePageState'}).then(response => {
      if (response?.ok) receiveEmbeddedState(response);
    }).catch(() => {});
  }
})();
