(() => {
  if (globalThis.duizhaoFloating) return;

  const css = new CSSStyleSheet();
  css.replaceSync(`
    :host { all: initial; color: #162e27; font: 14px/1.5 system-ui, "Microsoft YaHei UI", sans-serif; }
    *, *::before, *::after { box-sizing: border-box; }
    [hidden] { display: none !important; }
    button { font: inherit; cursor: pointer; }
    button:focus-visible { outline: 3px solid #79caab; outline-offset: 3px; }
    .ball, .dot, .panel { position: fixed; pointer-events: auto; }
    .ball, .dot { display: grid; place-items: center; padding: 0; border-radius: 999px;
      color: #fff; background: #22664f; border: 1px solid #ecf7ee; box-shadow: 0 4px 15px #10392e44; }
    .ball:hover, .dot:hover { background: #174938; }
    .ball { width: 46px; height: 46px; inset: auto 16px max(84px, calc(env(safe-area-inset-bottom) + 64px)) auto;
      font-size: 21px; font-weight: 750; }
    .ball[data-state='translating'] { background: #173e32; }
    .dot { width: 26px; height: 26px; font-size: 12px; font-weight: 750; }
    .progress { position: fixed; inset: auto 70px max(91px, calc(env(safe-area-inset-bottom) + 71px)) auto;
      padding: 5px 9px; max-width: min(72vw, 250px); border: 1px solid #cbd9ce; border-radius: 8px;
      background: #fbfaf5; color: #245140; box-shadow: 0 4px 14px #10392e26; font-size: 12px; }
    .panel { margin: 0; width: min(360px, calc(100vw - 20px)); max-height: min(52vh, 420px); overflow: auto;
      background: #fbfaf5; border: 1px solid #cbd9ce; border-radius: 13px; padding: 13px 15px;
      box-shadow: 0 10px 38px #10392e39; user-select: text; overscroll-behavior: contain; }
    .panel:focus { outline: none; }
    header { display: flex; gap: 10px; align-items: flex-start; justify-content: space-between; }
    h2, p, ol { margin: 0; }
    h2 { font-size: 17px; line-height: 1.25; overflow-wrap: anywhere; }
    .phonetic { color: #526c61; font-size: 12px; margin-top: 3px; overflow-wrap: anywhere; }
    .close { flex: none; width: 26px; height: 26px; padding: 0; border: 1px solid #d1ddd3; border-radius: 6px;
      color: #245140; background: #ebf1e9; font-size: 18px; line-height: 1; }
    .details { margin-top: 9px; overflow-wrap: anywhere; }
    .details > p { white-space: pre-wrap; }
    .sense { padding: 7px 0; border-top: 1px solid #dbe3d9; }
    .sense strong { color: #245140; font-size: 12px; }
    .sense ol { padding-inline-start: 22px; }
    .example { color: #526c61; font-size: 12px; margin-top: 4px; }
    .context { border-radius: 6px; background: #e7efe5; padding: 6px 8px; margin-bottom: 9px; }
    .source { color: #526c61; font-size: 12px; margin-bottom: 8px; }
    .error { color: #9b3227; }
  `);

  function createElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  function isEditable(node) {
    return (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement)?.closest(
      'textarea, input, select, option, [role="textbox"], [contenteditable]:not([contenteditable="false"]), [data-duizhao]');
  }

  function selectedWord(text) {
    const value = text.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, '');
    if (value.length > 96 || !/^\p{L}[\p{L}\p{M}\p{N}]*(?:['’\p{Pd}][\p{L}\p{M}\p{N}]+)*$/u.test(value)) return '';
    if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Thai}\p{Script=Khmer}\p{Script=Lao}\p{Script=Myanmar}]/u.test(value) &&
        [...new Intl.Segmenter(undefined, {granularity: 'word'}).segment(value)]
          .filter(item => item.isWordLike).length > 1) return '';
    return value;
  }

  function captureSelection() {
    const selection = window.getSelection();
    const text = selection?.toString().trim();
    if (!text || !selection.rangeCount || isEditable(selection.anchorNode) || isEditable(selection.focusNode)) return null;
    const range = selection.getRangeAt(0).cloneRange();
    if (!range.getClientRects().length) return null;
    return {text, range};
  }

  function wordContext(range) {
    const node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE || !node.nodeValue) return '';
    return node.nodeValue.slice(Math.max(0, range.startOffset - 155), range.startOffset + 240).trim();
  }

  function create({togglePage, request, splitText}) {
    const host = createElement('div');
    host.dataset.duizhao = 'floating';
    Object.assign(host.style, {position: 'fixed', inset: '0', zIndex: '2147483647', pointerEvents: 'none'});
    const root = host.attachShadow({mode: 'closed'});
    root.adoptedStyleSheets = [css];

    const ball = createElement('button', 'ball', '译');
    const progress = createElement('span', 'progress');
    const dot = createElement('button', 'dot', '译');
    const panel = createElement('section', 'panel');
    const header = createElement('header');
    const heading = createElement('div');
    const title = createElement('h2');
    const pronunciation = createElement('p', 'phonetic');
    const close = createElement('button', 'close', '×');
    const details = createElement('div', 'details');
    ball.type = dot.type = close.type = 'button';
    dot.title = '翻译选中文字';
    dot.setAttribute('aria-label', dot.title);
    dot.setAttribute('aria-haspopup', 'dialog');
    close.setAttribute('aria-label', '关闭划词翻译');
    title.id = 'selection-title';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', title.id);
    panel.tabIndex = -1;
    details.setAttribute('aria-live', 'polite');
    progress.setAttribute('role', 'status');
    heading.append(title, pronunciation);
    header.append(heading, close);
    panel.append(header, details);
    root.append(ball, progress, dot, panel);
    panel.hidden = dot.hidden = progress.hidden = true;

    let selection;
    let activeSelection;
    let pressedSelection;
    let run = 0;
    let listening;
    let selectionFrame;
    let draggingSelection = false;

    function place() {
      if (draggingSelection && !activeSelection) {
        dot.hidden = true;
        return;
      }
      const range = (activeSelection || selection)?.range;
      if (!range?.commonAncestorContainer.isConnected) {
        dot.hidden = true;
        if (activeSelection) closePanel();
        return;
      }
      const rects = [...range.getClientRects()];
      const rect = rects.at(-1);
      if (!rect || rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) {
        dot.hidden = true;
        if (activeSelection) closePanel();
        return;
      }
      const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));
      if (!activeSelection) {
        dot.hidden = false;
        const {offsetWidth: width, offsetHeight: height} = dot;
        // Keep the trigger clear of the browser's mini menu beside the selection endpoint.
        const below = rect.bottom + 8;
        const top = below + height <= innerHeight - 5 ? below : rect.top - height - 8;
        dot.style.left = `${clamp(rect.right - width - 10, 5, innerWidth - width - 5)}px`;
        dot.style.top = `${clamp(top, 5, innerHeight - height - 5)}px`;
        return;
      }
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      panel.style.left = `${clamp(rect.left, 10, innerWidth - width - 10)}px`;
      const below = rect.bottom + 10;
      const above = rects[0].top - height - 10;
      panel.style.top = `${clamp(below + height > innerHeight && above >= 10 ? above : below, 10, innerHeight - height - 10)}px`;
    }

    function refreshSelection() {
      selectionFrame = undefined;
      if (activeSelection || draggingSelection || pressedSelection) return;
      const picked = captureSelection();
      if (!picked && root.activeElement === dot && selection) return;
      selection = picked;
      place();
    }

    function scheduleSelection() {
      if (!selectionFrame) selectionFrame = requestAnimationFrame(refreshSelection);
    }

    function closePanel(restoreFocus = false) {
      run += 1;
      activeSelection = undefined;
      panel.hidden = true;
      scheduleSelection();
      if (restoreFocus && selection) {
        place();
        if (!dot.hidden) dot.focus({preventScroll: true});
      }
    }

    function renderDictionary(result) {
      title.textContent = result.word;
      pronunciation.textContent = result.pronunciation;
      if (result.contextMeaning) details.append(createElement('p', 'context', `在此语境中：${result.contextMeaning}`));
      for (const entry of result.entries) {
        const section = createElement('section', 'sense');
        const list = createElement('ol');
        section.append(createElement('strong', '', entry.partOfSpeech));
        entry.meanings.forEach(meaning => list.append(createElement('li', '', meaning)));
        section.append(list);
        if (entry.example) section.append(createElement('p', 'example', [entry.example, entry.exampleTranslation].filter(Boolean).join(' · ')));
        details.append(section);
      }
    }

    async function openSelection(picked = captureSelection()) {
      if (!picked) return false;
      mount();
      const current = ++run;
      activeSelection = picked;
      const {text, range} = picked;
      const word = selectedWord(text);
      title.textContent = word || '划词翻译';
      pronunciation.textContent = '';
      details.replaceChildren(createElement('p', '', '正在查询…'));
      dot.hidden = true;
      panel.hidden = false;
      place();
      panel.focus({preventScroll: true});
      try {
        if (text.length > 6000) throw new Error('单次最多支持 6,000 个字符，请缩小选区。');
        const result = word
          ? await chrome.runtime.sendMessage({type: 'lookupWord', word, context: wordContext(range)})
          : await request(splitText(text));
        if (current !== run) return true;
        if (!result?.ok) throw new Error(result?.error || '翻译服务暂时不可用。');
        details.replaceChildren();
        if (word) renderDictionary(result);
        else details.append(createElement('p', 'source', text), createElement('p', '', result.translations.join('\n')));
      } catch (error) {
        if (current !== run) return true;
        details.replaceChildren(createElement('p', 'error', error.message));
      }
      place();
      return true;
    }

    function mount() {
      const parent = document.fullscreenElement || document.documentElement;
      if (host.parentElement !== parent) parent.append(host);
    }

    function enable() {
      mount();
      ball.hidden = false;
      progress.hidden = ball.dataset.state !== 'translating';
      if (listening) return;
      listening = new AbortController();
      const opts = {signal: listening.signal};
      document.addEventListener('selectionchange', scheduleSelection, opts);
      document.addEventListener('pointerdown', event => {
        if (event.composedPath().includes(host)) return;
        pressedSelection = undefined;
        draggingSelection = event.isPrimary && event.button === 0;
        if (activeSelection) closePanel();
        dot.hidden = true;
      }, {...opts, capture: true});
      for (const event of ['pointerup', 'pointercancel']) {
        window.addEventListener(event, pointer => {
          draggingSelection = false;
          if (pointer.type === 'pointercancel' || pointer.target !== host) pressedSelection = undefined;
          scheduleSelection();
        }, opts);
      }
      window.addEventListener('scroll', place, {...opts, capture: true, passive: true});
      window.addEventListener('resize', place, opts);
      document.addEventListener('fullscreenchange', () => { mount(); place(); }, opts);
      scheduleSelection();
    }

    function disable() {
      listening?.abort();
      listening = undefined;
      draggingSelection = false;
      selection = undefined;
      pressedSelection = undefined;
      closePanel();
      dot.hidden = ball.hidden = progress.hidden = true;
      host.remove();
    }

    function updatePage(state, completed = 0, total = 0) {
      const labels = {ready: '翻译网页', translating: '暂停网页翻译', paused: '继续翻译网页', shown: '隐藏网页译文'};
      ball.dataset.state = state;
      ball.title = labels[state];
      ball.setAttribute('aria-label', labels[state]);
      ball.textContent = state === 'translating' ? 'Ⅱ' : '译';
      progress.hidden = ball.hidden || state !== 'translating';
      progress.textContent = total ? `已翻译 ${completed} / ${total} 段` : '正在读取正文…';
    }

    ball.hidden = true;
    updatePage('ready');
    ball.addEventListener('click', togglePage);
    dot.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      pressedSelection = selection;
      event.preventDefault();
    });
    dot.addEventListener('pointerleave', () => {
      if (!pressedSelection) return;
      pressedSelection = undefined;
      scheduleSelection();
    });
    dot.addEventListener('blur', scheduleSelection);
    dot.addEventListener('click', event => {
      const picked = event.detail === 0 ? selection : pressedSelection || selection;
      pressedSelection = undefined;
      if (picked) void openSelection(picked);
    });
    close.addEventListener('click', () => closePanel(true));
    panel.addEventListener('keydown', event => { if (event.key === 'Escape') closePanel(true); });
    return {enable, disable, openSelection, updatePage, get enabled() { return Boolean(listening); }};
  }

  globalThis.duizhaoFloating = {create};
})();
