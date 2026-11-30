(() => {
  if (globalThis.duizhaoPage || !globalThis.duizhaoPageText || !globalThis.duizhaoFloating || !globalThis.duizhaoWebTerms) return;
  globalThis.duizhaoPage = true;

  const topFrame = window.top === window;
  const pageText = globalThis.duizhaoPageText;
  const controlLabels = globalThis.duizhaoControlLabel;
  const {englishSegments} = globalThis.duizhaoWebTerms;
  const translations = new Map();
  const translatedText = new Map();
  const failedText = new Set();
  const loaders = new Map();
  const webpageRequests = new Set();
  const webpageConcurrency = 4;
  const replacements = new WeakMap();
  const localWrites = new WeakMap();
  const pageSheet = new CSSStyleSheet();
  pageSheet.replaceSync(`
    :host { all: initial; color-scheme: light; color: #23283a; font: 14px/1.6 "Segoe UI", "Noto Sans SC", "Microsoft YaHei UI", system-ui, sans-serif; }
    section { background: white; border: 1px solid #dce0ec; border-radius: 16px; padding: 15px 17px;
      box-shadow: 0 14px 44px -12px #23283a38, 0 3px 10px #23283a0d; display: grid; gap: 8px; overflow: auto; max-height: 55vh; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-weight: 650; }
    button { border: 0; color: #565e73; background: #f2f3f8; padding: 5px 10px; border-radius: 7px;
      font: 600 12px/1.55 "Segoe UI", "Noto Sans SC", "Microsoft YaHei UI", system-ui, sans-serif; cursor: pointer; }
    button:hover { background: #e9ebf5; }
    button:focus-visible { outline: 2px solid #515ab1; outline-offset: 2px; }
    [data-page-retry] { justify-self: start; background: #edf0fb; color: #444d9a; }
    p { margin: 0; color: #565e73; white-space: pre-wrap; overflow-wrap: anywhere; }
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
    .spinner { display: inline-block; box-sizing: border-box; width: .8em; height: .8em;
      vertical-align: -.04em; border: 2px solid currentColor; border-inline-end-color: transparent;
      border-radius: 50%; opacity: .68; animation: spin .72s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }
  `);
  const videoSheet = new CSSStyleSheet();
  videoSheet.replaceSync(`
    :host { all: initial; display: block; text-align: center; }
    div { display: inline-block; max-width: 100%; box-sizing: border-box; border-radius: .55em;
      color: white; background: #151722e8; padding: .38em .8em; font: 600 clamp(14px, 1.7vw, 23px)/1.45 "Segoe UI", "Noto Sans SC", "Microsoft YaHei UI", system-ui, sans-serif; }
    span { display: block; white-space: pre-line; overflow-wrap: anywhere; }
  `);

  let pageRun = 0;
  let pageController;
  let translatingPage = false;
  let backgroundScan = false;
  let pageVisible = false;
  let pagePaused = false;
  let pageTarget;
  let pageProfileKey;
  let pageMode = 'bilingual';
  let modeChanged = false;
  let pageSettingsReady;
  let frameRevision = 0;
  let scanTimer;
  let scrollTimer;
  let scanPending = false;
  let embeddedRetryPending = false;
  let notice;
  let noticeTimer;
  let videoInterval;
  let videoOverlay;
  let videoRun = 0;
  let activeCaption = '';
  let pendingCaption;
  let captionBlocked = false;
  let captionTarget;
  let captionProfileKey;
  const videoCache = new Map();
  const floating = topFrame ? globalThis.duizhaoFloating.create({togglePage, request, splitText, onPageModeChange: choosePageMode}) : null;
  const presentationAttributes = new Set(['class', 'style', 'hidden', 'inert', 'open', 'placeholder', 'selected', 'value', 'label', 'type']);
  const pageObserver = new MutationObserver(records => {
    if (records.some(record => {
      if (pageText.isOwn(record.target)) return false;
      const written = localWrites.get(record.target);
      if (written && written.attribute === record.attributeName &&
          readValue(record.target, written.attribute) === written.value) return false;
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

  function showNotice(title, text, autoClose = false, retry = false) {
    clearTimeout(noticeTimer);
    if (!notice?.host.isConnected) {
      const {host, root} = createHost('div', pageSheet);
      host.dataset.duizhao = 'page-notice';
      Object.assign(host.style, {position: 'fixed', left: '16px', bottom: 'max(16px, env(safe-area-inset-bottom))',
        zIndex: '2147483646', width: 'min(350px, calc(100vw - 88px))'});
      const section = document.createElement('section');
      const header = document.createElement('header');
      const heading = document.createElement('span');
      const close = document.createElement('button');
      close.type = 'button';
      close.textContent = '关闭';
      close.addEventListener('click', () => host.remove());
      const description = document.createElement('p');
      description.setAttribute('role', 'status');
      const retryButton = document.createElement('button');
      retryButton.type = 'button';
      retryButton.setAttribute('data-page-retry', '');
      retryButton.textContent = '重试未完成段落';
      retryButton.addEventListener('click', () => void translatePage());
      header.append(heading, close);
      section.append(header, description, retryButton);
      root.append(section);
      (document.fullscreenElement || document.documentElement).append(host);
      notice = {host, heading, description, retryButton};
    }
    notice.heading.textContent = title;
    notice.description.textContent = text;
    notice.retryButton.hidden = !retry;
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

  async function request(texts, source, target, purpose, profileKey, webpage) {
    const feature = purpose === 'webpage' ? 'webpage' : purpose === 'subtitles' ? 'video' : 'selection';
    const response = await globalThis.duizhaoTextTranslation.translate({texts, source, target, purpose, profileKey, feature,
      ...(webpage && {webpageRequestId: webpage.id})}, webpage?.signal);
    if (!response?.ok) {
      throw Object.assign(new Error(response?.error || '翻译服务暂时不可用，请重试。'), {permanent: response?.permanent === true});
    }
    return response;
  }

  const readValue = (node, attribute) => attribute ? node.getAttribute(attribute) : node.data;
  function originalValue(node, attribute = null) {
    const current = readValue(node, attribute);
    const prior = replacements.get(node);
    return prior?.attribute === attribute && current === prior.value ? prior.original : current;
  }
  const pageSource = {text: node => originalValue(node), attribute: originalValue};

  function writeValue(node, attribute, value) {
    if (readValue(node, attribute) === value) return;
    localWrites.set(node, {attribute, value});
    if (!attribute) node.data = value;
    else if (value === null) node.removeAttribute(attribute);
    else node.setAttribute(attribute, value);
  }

  function restoreRecord(record) {
    if (record.preserveValue) controlLabels?.hide(record.item.element);
    for (const {node} of record.units) {
      const replacement = node && replacements.get(node);
      if (replacement?.record !== record) continue;
      const {attribute, original, value} = replacement;
      replacements.delete(node);
      if (readValue(node, attribute) === value) writeValue(node, attribute, original);
    }
  }

  function showRecord(record) {
    const replace = pageVisible && pageMode === 'replacement';
    const label = record.preserveValue && record.units[0];
    const replacedLabel = replace && label && record.host && readValue(label.node, label.attribute) === label.text &&
      controlLabels?.show(record.item.element, label.value);
    if (record.host) record.host.hidden = !pageVisible || (replace && (!record.preserveValue || replacedLabel));
    if (!replace) {
      restoreRecord(record);
      return;
    }
    if (record.preserveValue) return;
    for (const {node, text, attribute = null, value} of record.units) {
      if (!node?.isConnected || value === text) continue;
      const owned = replacements.get(node);
      const current = readValue(node, attribute);
      if (owned?.record === record || current !== (attribute === 'label' ? record.label : text)) continue;
      replacements.set(node, {record, attribute, original: current, value});
      writeValue(node, attribute, value);
    }
  }

  function removeRecord(record) {
    restoreRecord(record);
    record.host?.remove();
  }

  function pagePlan(item) {
    const parts = [];
    const sources = pageText.sourceUnits(item, pageSource);
    const runs = [];
    for (const source of sources) {
      const previous = runs.at(-1)?.at(-1);
      if (source.node?.nodeType === Node.TEXT_NODE && !source.literal && previous?.node?.nextSibling === source.node && !previous.literal) {
        runs.at(-1).push(source);
      } else {
        runs.push([source]);
      }
    }
    const units = runs.map(run => {
      const {node, literal} = run[0];
      const original = run.map(source => source.text).join('');
      if (literal) return {run, original, slices: [original]};
      const context = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement || item.element;
      const slices = englishSegments(original, context).flatMap(({text, translate}) => {
        if (!translate || !text.trim()) return [text];
        const start = text.match(/^\s*/u)[0];
        const end = text.match(/\s*$/u)[0];
        const segments = splitText(text.trim().replace(/\s+/gu, ' '));
        const offset = parts.length;
        parts.push(...segments);
        return [start, {offset, count: segments.length}, end];
      });
      return {run, original, slices};
    });
    return {item, sources, units, parts, cacheKey: JSON.stringify(parts)};
  }

  function sameUnits(first, second) {
    return first.length === second.length && first.every(({node, text, attribute, preserveValue}, index) => {
      const next = second[index];
      return node === next.node && text === next.text && attribute === next.attribute && preserveValue === next.preserveValue;
    });
  }

  function appendTranslation(plan, values) {
    const {item} = plan;
    const {key, element, mode, after} = item;
    if (!pageText.isCurrent(item, pageSource) || !sameUnits(plan.sources, pageText.sourceUnits(item, pageSource))) return;
    const units = plan.units.flatMap(unit => {
      const value = unit.slices.map(slice => typeof slice === 'string' ? slice :
        values.slice(slice.offset, slice.offset + slice.count).join(' ')).join('');
      return unit.run.map((source, index) => ({...source, value: value === unit.original ? source.text : index ? '' : value}));
    });
    const record = {item, units, preserveValue: units.some(unit => unit.preserveValue),
      label: item.native && units[0]?.attribute === 'label' ? units[0].node.getAttribute('label') : null};
    if (units.some(unit => unit.value !== unit.text)) {
      const view = createHost('span', translationSheet);
      const {host} = view;
      record.host = host;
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
      text.textContent = units.map(unit => unit.value).join('').trim();
      view.root.append(text);
      if (after) after.after(host);
      else element.append(host);
    }
    translations.set(key, record);
    showRecord(record);
  }

  function loadItems(chunk) {
    const entries = [];
    for (const group of new Set(chunk.map(part => part.group))) {
      for (const {item} of group.plans) {
        if (!pageText.isCurrent(item, pageSource)) continue;
        const current = loaders.get(item.key);
        if (current) {
          current.count += 1;
          entries.push(current);
          continue;
        }
        const {host, root} = createHost('span', translationSheet);
        host.dataset.duizhao = 'page-loading';
        host.dataset.placement = 'inline';
        host.setAttribute('aria-label', '正在翻译');
        host.setAttribute('role', 'status');
        const spinner = document.createElement('span');
        spinner.className = 'spinner';
        spinner.setAttribute('aria-hidden', 'true');
        root.append(spinner);
        if (item.after) item.after.after(host);
        else item.element.append(host);
        const entry = {key: item.key, host, count: 1};
        entries.push(entry);
        loaders.set(item.key, entry);
      }
    }
    return () => {
      for (const entry of entries) {
        if (loaders.get(entry.key) !== entry || --entry.count) continue;
        entry.host.remove();
        loaders.delete(entry.key);
      }
    };
  }

  function cancelWebpageRequests() {
    pageController?.abort();
    pageController = undefined;
    for (const id of webpageRequests) {
      chrome.runtime.sendMessage({type: 'cancelWebpageTranslation', webpageRequestId: id}).catch(() => {});
    }
    webpageRequests.clear();
  }

  async function fetchWebpageChunk(chunk, signal) {
    const clearLoaders = loadItems(chunk);
    const texts = chunk.map(part => part.text);
    try {
      for (let attempt = 0; ; attempt += 1) {
        signal.throwIfAborted();
        const id = crypto.randomUUID();
        webpageRequests.add(id);
        try {
          const response = await request(texts, 'en', pageTarget, 'webpage', pageProfileKey, {id, signal});
          return Array.isArray(response.translations) && response.translations.length === texts.length ? response.translations : [];
        } catch (error) {
          if (attempt || error.permanent || signal.aborted ||
              !/message (?:port|channel) closed|receiving end does not exist/i.test(error.message)) throw error;
          chrome.runtime.sendMessage({type: 'cancelWebpageTranslation', webpageRequestId: id}).catch(() => {});
          await new Promise(resolve => setTimeout(resolve, 250));
        } finally {
          webpageRequests.delete(id);
        }
      }
    } finally {
      clearLoaders();
    }
  }

  async function runWebpageBatches(groups, signal, onProgress) {
    const queue = [...groups.values()].flatMap(group => group.parts.map((text, index) => ({group, text, index})));
    let cursor = 0;
    let complete = 0;
    let blockingError;

    function accept(chunk, values) {
      chunk.forEach(({group, index}, part) => {
        const value = values[part];
        group.values[index] = typeof value === 'string' && value.trim() ? value : null;
        group.remaining -= 1;
        if (group.remaining) return;
        if (group.values.includes(null)) {
          failedText.add(group.cacheKey);
          if (failedText.size > 800) failedText.delete(failedText.values().next().value);
          return;
        }
        translatedText.set(group.cacheKey, group.values);
        if (translatedText.size > 800) translatedText.delete(translatedText.keys().next().value);
        group.plans.forEach(plan => appendTranslation(plan, group.values));
        complete += group.plans.length;
      });
      onProgress(complete);
    }

    async function consume() {
      while (cursor < queue.length && !signal.aborted && !blockingError) {
        const chunk = [];
        let size = 0;
        const limit = cursor === 0 ? 2 : 6;
        while (cursor < queue.length && chunk.length < limit && (!chunk.length || size + queue[cursor].text.length <= 4000)) {
          const next = queue[cursor++];
          size += next.text.length;
          chunk.push(next);
        }
        let values;
        try {
          values = await fetchWebpageChunk(chunk, signal);
        } catch (error) {
          if (signal.aborted) return;
          if (error.permanent) {
            blockingError ??= error;
            return;
          }
          values = [];
        }
        if (signal.aborted) return;
        accept(chunk, values);
      }
    }

    await Promise.all(Array.from({length: webpageConcurrency}, consume));
    return {complete, blockingError};
  }

  function applyPageMode(mode) {
    if (!['bilingual', 'replacement'].includes(mode) || pageMode === mode) return;
    pageMode = mode;
    floating?.setPageMode(mode);
    translations.forEach(showRecord);
  }

  function choosePageMode(mode) {
    modeChanged = true;
    applyPageMode(mode);
    chrome.runtime.sendMessage({type: 'setPageTranslationMode', mode: pageMode}).catch(() => {});
    publishFrameState(pagePaused ? 'paused' : pageVisible ? 'active' : 'hidden');
  }

  function publishFrameState(state, retry = false) {
    if (!topFrame) return;
    chrome.runtime.sendMessage({type: 'syncFramePageState', state, target: pageTarget, profileKey: pageProfileKey,
      mode: pageMode, retry, revision: ++frameRevision}).catch(() => {});
  }

  function stopPage(state, announce = true) {
    pageRun += 1;
    cancelWebpageRequests();
    translatingPage = false;
    pageVisible = state === 'paused';
    pagePaused = pageVisible;
    pageObserver.disconnect();
    clearTimeout(scanTimer);
    clearTimeout(scrollTimer);
    scanTimer = undefined;
    scanPending = false;
    embeddedRetryPending = false;
    loaders.forEach(({host}) => host.remove());
    loaders.clear();
    if (!pageVisible) translations.forEach(showRecord);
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
    pageController = new AbortController();
    const {signal} = pageController;
    if (!automatic) {
      failedText.clear();
      if (notice && !notice.retryButton.hidden) notice.host.remove();
    }
    pageVisible = true;
    pagePaused = false;
    translatingPage = true;
    backgroundScan = automatic;
    if (!automatic) floating?.updatePage('translating');
    try {
      const config = !automatic && profileKey === undefined ? await globalThis.duizhaoTextTranslation.getConfig('webpage') : null;
      if (pageSettingsReady) await pageSettingsReady;
      const selectedTarget = target || config?.target || pageTarget;
      const requestedTarget = selectedTarget === 'zh-TW' ? 'zh-TW' : 'zh-CN';
      const requestedProfileKey = profileKey ?? config?.profileKey ?? pageProfileKey;
      if (run !== pageRun) return;
      if (pageTarget !== requestedTarget || pageProfileKey !== requestedProfileKey) {
        translations.forEach(removeRecord);
        translations.clear();
        translatedText.clear();
        failedText.clear();
        pageTarget = requestedTarget;
        pageProfileKey = requestedProfileKey;
      }
      if (!automatic) publishFrameState('active', true);
      const {items, roots} = pageText.collect(pageSource);
      pageObserver.disconnect();
      for (const root of roots) {
        pageObserver.observe(root, {subtree: true, childList: true, characterData: true, attributes: true});
      }
      const byKey = new Map(items.map(item => [item.key, item]));
      for (const [key, record] of translations) {
        const item = byKey.get(key);
        const container = item?.after ? item.after.parentNode : item?.element;
        if (!item || item.original !== record.item.original || item.mode !== record.item.mode || item.after !== record.item.after ||
            (record.host && record.host.parentNode !== container) ||
            record.units.some(unit => unit.node && !unit.node.isConnected) ||
            (item.native && !sameUnits(record.units, pageText.sourceUnits(item, pageSource)))) {
          removeRecord(record);
          translations.delete(key);
        } else showRecord(record);
      }
      const visible = [];
      const elsewhere = [];
      for (const item of items) {
        if (translations.has(item.key)) continue;
        const plan = pagePlan(item);
        if (!plan.parts.length || failedText.has(plan.cacheKey)) continue;
        if (translatedText.has(plan.cacheKey)) {
          appendTranslation(plan, translatedText.get(plan.cacheKey));
          continue;
        }
        const {top, bottom, left, right} = item.element.getBoundingClientRect();
        (bottom > 0 && top < innerHeight && right > 0 && left < innerWidth ? visible : elsewhere).push(plan);
      }
      const groups = new Map();
      for (const plan of visible.concat(elsewhere)) {
        const {cacheKey, parts} = plan;
        if (!groups.has(cacheKey)) groups.set(cacheKey, {cacheKey, plans: [], parts,
          remaining: parts.length, values: new Array(parts.length).fill(null)});
        groups.get(cacheKey).plans.push(plan);
      }
      const total = visible.length + elsewhere.length;
      if (!total) {
        if (topFrame && !automatic) {
          showNotice('对照译', translations.size ? '已显示当前页面译文。' : '暂未找到可翻译的文字。', true);
        }
        return;
      }
      const progress = complete => {
        if (!topFrame || automatic) return;
        floating.updatePage('translating', complete, total);
        if (!floating.enabled) showNotice('正在翻译网页', `已处理 ${complete} / ${total} 处文字`);
      };
      progress(0);
      const {complete, blockingError} = await runWebpageBatches(groups, signal, progress);
      if (run !== pageRun) return;
      if (blockingError) throw blockingError;
      if (topFrame && complete < total) {
        showNotice('部分段落待翻译', `已处理 ${complete} 处，${total - complete} 处自动重试后仍未完成。`, false, true);
      } else if (topFrame && !automatic) showNotice('对照译', `已处理 ${complete} 处文字。`, true);
    } catch (error) {
      if (run === pageRun) {
        stopPage('paused', false);
        if (topFrame) {
          publishFrameState('paused');
          showNotice('网页翻译已暂停', error.message, false, true);
        }
      }
    } finally {
      if (run === pageRun) {
        pageController = undefined;
        translatingPage = false;
        floating?.updatePage(pagePaused ? 'paused' : pageVisible ? 'shown' : 'ready');
        if (embeddedRetryPending && !pagePaused) {
          embeddedRetryPending = false;
          scanPending = false;
          void translatePage({target: pageTarget, profileKey: pageProfileKey});
        } else if (scanPending) {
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
    const current = request(texts, source, captionTarget, 'subtitles', captionProfileKey);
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
      const settings = await globalThis.duizhaoTextTranslation.getConfig('video');
      if (run !== videoRun) return;
      captionTarget = settings?.target;
      captionProfileKey = settings?.profileKey;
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

  function receiveEmbeddedState({state, target, revision, profileKey, mode, retry}) {
    if (!Number.isSafeInteger(revision) || revision <= (embeddedState?.revision ?? -1)) return;
    embeddedState = {state, target, revision, profileKey, retry: retry === true};
    applyPageMode(mode);
    applyEmbeddedState();
  }

  function applyEmbeddedState() {
    if (!embeddedState) return;
    const {state, target, profileKey} = embeddedState;
    if (state !== 'active') {
      stopPage(state === 'paused' ? 'paused' : 'hidden', false);
      return;
    }
    if (!embeddedVisible) return;
    const sameRun = pageVisible && !pagePaused && (!target || target === pageTarget) &&
      (profileKey === undefined || profileKey === pageProfileKey);
    if (sameRun && !embeddedState.retry) return;
    embeddedState.retry = false;
    if (sameRun && translatingPage) {
      embeddedRetryPending = true;
      return;
    }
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
  window.addEventListener('pagehide', () => {
    if (translatingPage) stopPage('paused', false);
  });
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
        revision: frameRevision, profileKey: pageProfileKey, mode: pageMode});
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
    pageSettingsReady = chrome.runtime.sendMessage({type: 'getFloatingStatus'}).then(response => {
      if (!modeChanged && response?.ok) applyPageMode(response.mode);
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
