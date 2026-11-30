(() => {
  if (globalThis.duizhaoFloating) return;

  const grammarLimit = 3500;
  const wordSegmenter = new Intl.Segmenter(undefined, {granularity: 'word'});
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
    .panel[data-grammar] { width: min(460px, calc(100vw - 20px)); max-height: min(66vh, 560px); }
    .panel:focus { outline: none; }
    header { display: flex; gap: 10px; align-items: flex-start; justify-content: space-between; }
    h2, h3, h4, p, ol, ul { margin: 0; }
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
    .grammar-action { margin-top: 10px; padding: 4px 9px; border: 1px solid #cbd9ce; border-radius: 7px;
      color: #245140; background: #ebf1e9; font-size: 12px; font-weight: 650; }
    .grammar-action:hover:not(:disabled) { background: #dcebe0; }
    .grammar-action:disabled { cursor: wait; opacity: .65; }
    .grammar { display: grid; gap: 8px; border-top: 1px solid #dbe3d9; margin-top: 12px; padding-top: 10px; }
    .grammar h3 { font-size: 15px; }
    .grammar h4 { color: #245140; font-size: 12px; }
    .grammar .main-clause { padding: 8px 9px; border-radius: 7px; background: #e7efe5; }
    .grammar .main-clause p { white-space: pre-wrap; margin-top: 3px; }
    .grammar :is(ol, ul) { padding-inline-start: 20px; display: grid; gap: 8px; }
    .grammar strong { color: #245140; font-size: 12px; }
    .grammar .quote { margin: 3px 0; padding-inline-start: 7px; border-inline-start: 2px solid #9ebdad;
      color: #435c51; font-size: 13px; white-space: pre-wrap; }
    .grammar-status:not(:empty) { margin-top: 8px; }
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
        [...wordSegmenter.segment(value)].filter(item => item.isWordLike).length > 1) return '';
    return value;
  }

  function isComplexSentence(text) {
    let words = 0;
    for (const part of wordSegmenter.segment(text)) {
      if (part.isWordLike && ++words >= 18) return true;
    }
    return words >= 9 && (/[,，;；:：—–]/u.test(text) ||
      /\b(?:although|because|though|unless|whereas|whether|which|whose|whom|who|that|even if)\b/iu.test(text));
  }

  async function analyzeGrammar(text, includeTranslation) {
    const result = await chrome.runtime.sendMessage({type: 'analyzeGrammar', text, includeTranslation});
    if (!result?.ok) throw new Error(result?.error || '暂时无法解析语法，请重试。');
    return result;
  }

  function renderGrammar(result) {
    const section = createElement('section', 'grammar');
    section.lang = 'zh-CN';
    const main = createElement('div', 'main-clause');
    main.append(createElement('h4', '', '句子主干'), createElement('p', '', result.mainClause));
    section.append(createElement('h3', '', '语法解析'), main);
    for (const {label, tag, items} of [
      {label: '分句与修饰', tag: 'ol', items: result.structure},
      {label: '语法难点', tag: 'ul', items: result.notes},
    ]) {
      if (!items.length) continue;
      const list = createElement(tag);
      for (const item of items) {
        const line = createElement('li');
        if (item.role) line.append(createElement('strong', '', item.role));
        if (item.quote) {
          const quote = createElement('p', 'quote', item.quote);
          quote.dir = 'auto';
          line.append(quote);
        }
        line.append(createElement('p', '', item.explanation));
        list.append(line);
      }
      section.append(createElement('h4', '', label), list);
    }
    return section;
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
    // The fixed controls use the viewport. Keep their transparent container from covering embedded pages.
    Object.assign(host.style, {position: 'fixed', top: '0', left: '0', width: '0', height: '0',
      overflow: 'visible', zIndex: '2147483647', pointerEvents: 'none'});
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
    panel.lang = 'zh-CN';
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

    function showTranslation(text, translation) {
      const source = createElement('p', 'source', text);
      const translated = createElement('p', '', translation);
      source.dir = translated.dir = 'auto';
      details.replaceChildren(source, translated);
    }

    function addGrammarAction(text, current) {
      const button = createElement('button', 'grammar-action', '解析语法');
      const status = createElement('p', 'grammar-status');
      button.type = 'button';
      details.append(button, status);
      button.addEventListener('click', async () => {
        button.disabled = true;
        status.classList.remove('error');
        status.textContent = '正在解析语法…';
        place();
        try {
          const result = await analyzeGrammar(text, false);
          if (current !== run) return;
          const section = renderGrammar(result);
          section.tabIndex = -1;
          panel.setAttribute('data-grammar', '');
          status.replaceWith(section);
          button.remove();
          place();
          section.focus({preventScroll: true});
        } catch (error) {
          if (current !== run) return;
          status.classList.add('error');
          status.textContent = error.message;
          button.disabled = false;
          place();
        }
      });
    }

    function showGrammarError(error, text, current) {
      const fallback = createElement('button', 'grammar-action', '仅翻译');
      const status = createElement('p', 'error', error.message);
      fallback.type = 'button';
      details.replaceChildren(status, fallback);
      fallback.addEventListener('click', async () => {
        fallback.disabled = true;
        status.textContent = '正在翻译…';
        status.classList.remove('error');
        try {
          const result = await request(splitText(text));
          if (current !== run) return;
          panel.removeAttribute('data-grammar');
          showTranslation(text, result.translations.join('\n'));
          addGrammarAction(text, current);
          place();
        } catch (error) {
          if (current !== run) return;
          status.textContent = error.message;
          status.classList.add('error');
          fallback.disabled = false;
          place();
        }
      });
    }

    async function openSelection(picked = captureSelection()) {
      if (!picked) return false;
      mount();
      const current = ++run;
      activeSelection = picked;
      const {text, range} = picked;
      const word = selectedWord(text);
      const canAnalyze = !word && text.length <= grammarLimit && /\p{L}/u.test(text);
      const explain = canAnalyze && isComplexSentence(text);
      title.textContent = word || '划词翻译';
      pronunciation.textContent = '';
      details.replaceChildren(createElement('p', '', explain ? '正在翻译并解析语法…' : '正在查询…'));
      panel.toggleAttribute('data-grammar', explain);
      dot.hidden = true;
      panel.hidden = false;
      panel.scrollTop = 0;
      place();
      panel.focus({preventScroll: true});
      try {
        if (text.length > 6000) throw new Error('单次最多支持 6,000 个字符，请缩小选区。');
        const result = word
          ? await chrome.runtime.sendMessage({type: 'lookupWord', word, context: wordContext(range)})
          : explain ? await analyzeGrammar(text, true) : await request(splitText(text));
        if (current !== run) return true;
        if (!result?.ok) throw new Error(result?.error || '翻译服务暂时不可用。');
        if (word) {
          details.replaceChildren();
          renderDictionary(result);
        } else {
          showTranslation(text, explain ? result.translation : result.translations.join('\n'));
          if (explain) details.append(renderGrammar(result));
          else if (canAnalyze) addGrammarAction(text, current);
        }
      } catch (error) {
        if (current !== run) return true;
        if (explain) showGrammarError(error, text, current);
        else details.replaceChildren(createElement('p', 'error', error.message));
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
      progress.textContent = total ? `已处理 ${completed} / ${total} 处文字` : '正在读取页面…';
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
