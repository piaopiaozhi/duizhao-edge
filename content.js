(() => {
  if (globalThis.duizhaoPage) return;
  globalThis.duizhaoPage = true;

  const translations = new Map();
  const blockSelector = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, dt, dd, td, th, [role="paragraph"]';
  const excluded = 'nav, footer, aside, menu, form, button, pre, script, style, noscript, svg, [role="navigation"], ' +
    '[role="complementary"], [role="menu"], [role="dialog"], [aria-hidden="true"], [hidden], ' +
    '[contenteditable]:not([contenteditable="false"]), [data-duizhao]';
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
    :host { display: block; color: inherit; margin: .35em 0 .7em; }
    :host([hidden]) { display: none; }
    span { display: block; border-inline-start: .16em solid #45a68a; padding-inline-start: .65em;
      font: 400 .94em/1.55 system-ui, sans-serif; white-space: pre-wrap; overflow-wrap: anywhere; }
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
  let pageVisible = false;
  let pagePaused = false;
  let pageTarget;
  let pageLocation;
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
  const floating = globalThis.duizhaoFloating.create({togglePage, request, splitText});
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

  function readText(element) {
    const parts = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, node => {
      if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
      if (node.matches(excluded)) return NodeFilter.FILTER_REJECT;
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility !== 'visible') return NodeFilter.FILTER_REJECT;
      return node.tagName === 'BR' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    });
    while (walker.nextNode()) {
      const node = walker.currentNode;
      parts.push(node.nodeType === Node.TEXT_NODE ? node.nodeValue : ' ');
    }
    return parts.join('').replace(/\s+/g, ' ').trim();
  }

  function getBlocks() {
    const regions = Array.from(document.querySelectorAll('main, [role="main"], article'))
      .filter(element => element.getClientRects().length && !element.closest(excluded));
    const primary = regions.reduce((best, region) => {
      const score = region.querySelectorAll(blockSelector).length;
      return score > best.score ? {region, score} : best;
    }, {region: document.body, score: 0}).region;
    const candidates = primary.querySelectorAll(`${blockSelector}, div`);
    return Array.from(candidates).filter(element => {
      if (!element.getClientRects().length || getComputedStyle(element).visibility !== 'visible' || element.closest(excluded)) return false;
      if (element.tagName !== 'DIV' || element.matches('[role="paragraph"]')) return !element.querySelector(blockSelector);
      return !element.parentElement?.closest(blockSelector) && !element.querySelector(`${blockSelector}, div`) &&
        Array.from(element.childNodes).some(node => node.nodeType === Node.TEXT_NODE && node.nodeValue.trim());
    });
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

  async function request(texts, source, target) {
    const response = await chrome.runtime.sendMessage({type: 'translate', texts, source, target});
    if (!response?.ok) throw new Error(response?.error || '翻译服务暂时不可用，请重试。');
    return response;
  }

  function appendTranslation(element, original, value, target) {
    if (!element.isConnected || readText(element) !== original) return;
    let host;
    if (value.replace(/\s+/g, ' ').trim() !== original) {
      const view = createHost('span', translationSheet);
      host = view.host;
      host.lang = target || '';
      host.dir = 'auto';
      const text = document.createElement('span');
      text.textContent = value;
      view.root.append(text);
      if (/^(LI|TD|TH|DT|DD)$/.test(element.tagName)) element.append(host);
      else element.after(host);
    }
    translations.set(element, {original, host});
  }

  function hidePage() {
    pageRun += 1;
    translatingPage = false;
    pageVisible = false;
    pagePaused = false;
    translations.forEach(({host}) => { if (host) host.hidden = true; });
    floating.updatePage('ready');
    showNotice('对照译', '网页译文已隐藏。', true);
  }

  function currentPageLocation() {
    return location.pathname + location.search + (location.hash.startsWith('#/') ? location.hash : '');
  }

  function togglePage() {
    if (pageLocation && pageLocation !== currentPageLocation()) {
      pageRun += 1;
      translatingPage = pageVisible = pagePaused = false;
      translations.forEach(({host}) => host?.remove());
      translations.clear();
    }
    if (translatingPage) {
      pageRun += 1;
      translatingPage = false;
      pagePaused = true;
      floating.updatePage('paused');
      showNotice('对照译', '已暂停。再次点击悬浮球继续翻译。', true);
    } else if (pageVisible && !pagePaused) hidePage();
    else void translatePage();
  }

  async function translatePage() {
    if (translatingPage) return;
    const run = ++pageRun;
    pageLocation = currentPageLocation();
    pageVisible = true;
    pagePaused = false;
    translatingPage = true;
    floating.updatePage('translating');
    try {
      const settings = await chrome.runtime.sendMessage({type: 'getPageTarget'});
      if (run !== pageRun) return;
      if (pageTarget !== settings?.target) {
        translations.forEach(({host}) => host?.remove());
        translations.clear();
        pageTarget = settings?.target;
      }
      for (const [element, {original, host}] of translations) {
        if (!element.isConnected || readText(element) !== original || (host && !host.isConnected)) {
          host?.remove();
          translations.delete(element);
        } else if (host) host.hidden = false;
      }
      const available = getBlocks().filter(element => !translations.has(element));
      const visible = [];
      const elsewhere = [];
      for (const element of available) {
        const original = readText(element);
        if (!/\p{L}/u.test(original)) continue;
        const {top, bottom} = element.getBoundingClientRect();
        (bottom > 0 && top < innerHeight ? visible : elsewhere).push({element, original});
      }
      const blocks = visible.concat(elsewhere);
      if (!blocks.length) {
        pageVisible = translations.size > 0;
        showNotice('对照译', translations.size ? '当前正文译文已全部显示。' : '没有检测到可翻译的正文。可尝试选中一段文字后翻译。', true);
        return;
      }
      const queue = blocks.flatMap((block, index) => {
        block.parts = splitText(block.original);
        block.translated = [];
        return block.parts.map(text => ({index, text}));
      });
      let complete = 0;
      const progress = () => {
        floating.updatePage('translating', complete, blocks.length);
        if (!floating.enabled) showNotice('正在翻译网页', `已完成 ${complete} / ${blocks.length} 段`);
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
        const response = await request(chunk.map(item => item.text), undefined, pageTarget);
        if (run !== pageRun) return;
        chunk.forEach(({index}, part) => {
          const block = blocks[index];
          block.translated.push(response.translations[part]);
          if (block.translated.length === block.parts.length) {
            appendTranslation(block.element, block.original, block.translated.join(' '), response.target);
            complete += 1;
          }
        });
        progress();
        await new Promise(resolve => setTimeout(resolve, 25));
        if (run !== pageRun) return;
      }
      showNotice('对照译', `已处理 ${complete} 段。`, true);
    } catch (error) {
      if (run === pageRun) {
        pagePaused = true;
        showNotice('网页翻译中断', error.message);
      }
    } finally {
      if (run === pageRun) {
        translatingPage = false;
        floating.updatePage(pagePaused ? 'paused' : pageVisible ? 'shown' : 'ready');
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

  chrome.runtime.onMessage.addListener(({type}, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    if (type === 'pageTranslate') void translatePage();
    else if (type === 'pageHide') hidePage();
    else if (type === 'pageToggle') togglePage();
    else if (type === 'pageSelection') void translateSelection();
    else if (type === 'videoToggle') void toggleVideo();
    else if (type === 'floatingEnable' || type === 'floatingDisable') {
      floatingChanged = true;
      if (type === 'floatingEnable') floating.enable();
      else floating.disable();
    }
    else return;
    respond({ok: true});
  });

  chrome.runtime.sendMessage({type: 'getFloatingStatus'}).then(response => {
    if (!floatingChanged && response?.ok && response.enabled) floating.enable();
  }).catch(() => {});
})();
