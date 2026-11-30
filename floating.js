(() => {
  if (globalThis.duizhaoFloating) return;

  const grammarLimit = 3500;
  const subordinator = /\b(?:although|because|though|unless|if|when|whenever|while|until|before|after|since|whereas|whether|which|whose|whom|who|that|as soon as|as long as)\b/iu;
  const wordSegmenter = new Intl.Segmenter(undefined, {granularity: 'word'});
  const sentenceSegmenter = new Intl.Segmenter(undefined, {granularity: 'sentence'});
  const css = new CSSStyleSheet();
  css.replaceSync(`
    :host {
      all: initial; color-scheme: light;
      --ink: #23283a; --muted: #565e73; --accent: #515ab1; --soft: #edf0fb; --line: #dce0ec;
      --shadow: 0 14px 44px -12px #23283a38, 0 3px 10px #23283a0d;
      color: var(--ink); font: 14px/1.6 "Segoe UI", "Noto Sans SC", "Microsoft YaHei UI", system-ui, sans-serif;
    }
    *, *::before, *::after { box-sizing: border-box; }
    [hidden] { display: none !important; }
    button { font: inherit; cursor: pointer; }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
    .page-dock { position: fixed; inset: auto 16px max(84px, calc(env(safe-area-inset-bottom) + 64px)) auto;
      pointer-events: none; }
    .ball, .page-settings, .page-settings-toggle { pointer-events: auto; }
    .dot, .panel { position: fixed; pointer-events: auto; }
    .ball, .dot { display: grid; place-items: center; padding: 0; border-radius: 50%; color: white;
      border: 1px solid #ffffffb3; background: linear-gradient(155deg, #7079c7, #424b98 92%);
      box-shadow: inset 0 1px 0 #ffffff36, 0 3px 10px #343c792e; line-height: 1; }
    .ball:hover, .dot:hover { background: #454e9d; box-shadow: 0 4px 14px #343c793b; }
    .ball { width: 44px; height: 44px; font-size: 20px; font-weight: 600; }
    .ball[data-state='translating'] { background: #343d83; }
    .page-settings { position: absolute; right: 0; bottom: 100%; padding-bottom: 9px;
      width: min(230px, calc(100vw - 32px)); }
    .page-settings-card { padding: 14px; border: 1px solid var(--line); border-radius: 16px;
      background: white; box-shadow: var(--shadow); }
    .page-settings-header { display: flex; gap: 6px; align-items: baseline;
      justify-content: space-between; margin: 0 2px 11px; }
    .page-settings-header strong { font-size: 14px; font-weight: 650; }
    .page-settings-header span { color: var(--muted); font-size: 11px; }
    .page-modes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px;
      padding: 3px; background: #f1f2f7; border-radius: 10px; }
    .page-mode-choice { position: relative; text-align: center; color: var(--muted); font-size: 12px; font-weight: 600; }
    .page-mode { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
    .page-mode-choice span { display: grid; min-height: 32px; padding: 2px; place-items: center;
      border: 1px solid transparent; border-radius: 7px; }
    .page-mode:hover + span { background: #e8eaf4; }
    .page-mode:checked + span { color: #434b97; border-color: var(--line); background: white; box-shadow: 0 1px 3px #23283a12; }
    .page-mode:focus-visible + span { outline: 2px solid var(--accent); outline-offset: -2px; }
    .page-settings-toggle { display: none; position: absolute; top: calc(100% + 7px); right: 0;
      min-width: 44px; min-height: 35px; border: 1px solid var(--line); border-radius: 10px;
      background: white; color: var(--accent); font-size: 12px; box-shadow: var(--shadow); }
    @media (hover: none), (pointer: coarse) {
      .page-settings-toggle { display: block; }
    }
    .dot { width: 26px; height: 26px; font-size: 12px; font-weight: 650; }
    .progress { position: fixed; inset: auto 70px max(91px, calc(env(safe-area-inset-bottom) + 71px)) auto;
      padding: 6px 12px; max-width: min(72vw, 250px); border: 1px solid var(--line); border-radius: 16px;
      background: white; color: var(--muted); box-shadow: var(--shadow); font-size: 12px; font-variant-numeric: tabular-nums; }
    .panel { margin: 0; width: min(390px, calc(100vw - 20px)); max-height: min(55vh, 460px); overflow: auto;
      background: white; border: 1px solid var(--line); border-radius: 18px; padding: 0 18px 16px;
      box-shadow: var(--shadow); user-select: text; overscroll-behavior: contain; scrollbar-width: thin; }
    .panel[data-grammar] { width: min(576px, calc(100vw - 20px)); max-height: min(80vh, 680px); }
    .panel:focus { outline: none; }
    .panel > header { position: sticky; top: 0; z-index: 1; display: flex; gap: 10px; align-items: center;
      justify-content: space-between; margin: 0 -18px; padding: 14px 18px 10px; background: white; }
    .panel > header > div:first-child { min-width: 0; }
    .panel[data-grammar] > header { border-bottom: 1px solid var(--line); }
    .panel-actions { display: flex; align-items: center; gap: 6px; flex: none; }
    h2, p, ol { margin: 0; }
    h2 { font-size: 17px; font-weight: 650; line-height: 1.3; overflow-wrap: anywhere; }
    .phonetic { color: var(--muted); font-size: 12px; margin-top: 3px; overflow-wrap: anywhere; }
    .phonetic:empty { display: none; }
    .close { flex: none; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 50%;
      color: var(--muted); background: #f2f3f8; font-size: 19px; line-height: 1; }
    .close:hover { color: var(--ink); background: #e8eaf3; }
    .details { margin-top: 5px; overflow-wrap: anywhere; line-height: 1.7; }
    .panel[data-grammar] .details { margin-top: 14px; }
    .details > p { white-space: pre-wrap; }
    .sense { padding: 10px 0; border-top: 1px solid var(--line); }
    .sense:last-child { padding-bottom: 0; }
    .sense strong { color: var(--accent); font-size: 12px; font-weight: 650; }
    .sense ol { padding-inline-start: 22px; margin-top: 3px; }
    .sense li::marker { color: var(--muted); font-size: 12px; }
    .example { color: var(--muted); font-size: 12px; margin-top: 5px; }
    .context { border-radius: 9px; background: var(--soft); padding: 9px 12px; margin-bottom: 10px; }
    .source { color: var(--muted); font: 14px/1.65 Georgia, "Microsoft YaHei UI", serif;
      margin-bottom: 9px; padding-bottom: 9px; border-bottom: 1px solid var(--line); }
    .grammar-action { min-height: 30px; padding: 3px 10px; border: 1px solid #d6dbf5; border-radius: 8px;
      color: #454d9a; background: var(--soft); font-size: 12px; font-weight: 600; }
    .grammar-action:hover { background: #e3e7fa; }
    .error { color: #973947; }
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
    return (words >= 6 && subordinator.test(text)) || (words >= 9 && /[,，;；:：—–]/u.test(text));
  }

  function grammarSentences(text) {
    const sentences = [];
    for (const {segment} of sentenceSegmenter.segment(text)) {
      const previous = sentences.at(-1);
      // Keep common English honorifics with the following name.
      if (previous && /\b(?:Mr|Mrs|Ms|Mx|Dr|Prof|Rev|Capt|Gen|Sgt|Lt)\.[ \t]+$/u.test(previous) && /^\p{Lu}/u.test(segment)) {
        sentences[sentences.length - 1] += segment;
      } else {
        sentences.push(segment);
      }
    }
    return sentences.map(sentence => sentence.trim().replace(/\s+/gu, ' '))
      .filter(sentence => sentence.length <= grammarLimit && /\p{L}/u.test(sentence));
  }

  async function analyzeGrammar(text) {
    const result = await chrome.runtime.sendMessage({type: 'analyzeGrammar', text});
    if (!result?.ok) throw new Error(result?.error || '暂时无法解析语法，请重试。');
    return result;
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

  function create({togglePage, request, splitText, onPageModeChange}) {
    const host = createElement('div');
    host.dataset.duizhao = 'floating';
    // The fixed controls use the viewport. Keep their transparent container from covering embedded pages.
    Object.assign(host.style, {position: 'fixed', top: '0', left: '0', width: '0', height: '0',
      overflow: 'visible', zIndex: '2147483647', pointerEvents: 'none'});
    const root = host.attachShadow({mode: 'closed'});
    root.adoptedStyleSheets = [css];

    const pageDock = createElement('div', 'page-dock');
    const ball = createElement('button', 'ball', '译');
    const pageSettingsToggle = createElement('button', 'page-settings-toggle', '设置');
    const pageSettings = createElement('section', 'page-settings');
    const pageSettingsCard = createElement('div', 'page-settings-card');
    const pageSettingsHeader = createElement('header', 'page-settings-header');
    const pageSettingsTitle = createElement('strong', '', '网页翻译');
    const pageModes = createElement('div', 'page-modes');
    const modeInputs = new Map();
    pageSettings.id = 'page-translation-settings';
    pageSettingsTitle.id = 'page-translation-settings-title';
    pageSettings.setAttribute('aria-labelledby', pageSettingsTitle.id);
    pageSettingsToggle.type = 'button';
    pageSettingsToggle.setAttribute('aria-label', '网页翻译设置');
    pageSettingsToggle.setAttribute('aria-controls', pageSettings.id);
    pageModes.setAttribute('role', 'radiogroup');
    pageModes.setAttribute('aria-label', '显示方式');
    for (const [mode, text] of [['bilingual', '保留原文'], ['replacement', '仅显示中文']]) {
      const label = createElement('label', 'page-mode-choice');
      const input = createElement('input', 'page-mode');
      input.type = 'radio';
      input.name = 'page-translation-mode';
      input.value = mode;
      label.append(input, createElement('span', '', text));
      pageModes.append(label);
      modeInputs.set(mode, input);
    }
    pageSettingsHeader.append(pageSettingsTitle, createElement('span', '', '仅翻译英文'));
    pageSettingsCard.append(pageSettingsHeader, pageModes);
    pageSettings.append(pageSettingsCard);
    pageDock.append(ball, pageSettingsToggle, pageSettings);
    const progress = createElement('span', 'progress');
    const dot = createElement('button', 'dot', '译');
    const panel = createElement('section', 'panel');
    const header = createElement('header');
    const heading = createElement('div');
    const title = createElement('h2');
    const pronunciation = createElement('p', 'phonetic');
    const headerActions = createElement('div', 'panel-actions');
    const grammarAction = createElement('button', 'grammar-action', '解析语法');
    const close = createElement('button', 'close', '×');
    const details = createElement('div', 'details');
    ball.type = dot.type = grammarAction.type = close.type = 'button';
    grammarAction.hidden = true;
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
    headerActions.append(grammarAction, close);
    header.append(heading, headerActions);
    panel.append(header, details);
    root.append(pageDock, progress, dot, panel);
    panel.hidden = dot.hidden = progress.hidden = true;

    let selection;
    let activeSelection;
    let pressedSelection;
    let run = 0;
    let listening;
    let selectionFrame;
    let draggingSelection = false;
    let grammarView;
    let settingsCloseTimer;
    let pointerOverSettings = false;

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
      if (panel.hasAttribute('data-grammar')) {
        panel.style.left = `${Math.max(10, (innerWidth - panel.offsetWidth) / 2)}px`;
        panel.style.top = `${Math.max(12, Math.min(90, innerHeight * .1))}px`;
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
      resetGrammar();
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

    function resetGrammar() {
      grammarView?.destroy();
      grammarView = undefined;
      grammarAction.hidden = true;
      grammarAction.onclick = null;
      details.setAttribute('aria-live', 'polite');
      panel.removeAttribute('data-grammar');
    }

    function addGrammarAction(text, current, translation, target) {
      const sentences = grammarSentences(text);
      if (!sentences.length || !globalThis.duizhaoGrammarView) return;
      const wholeSelection = sentences[0] === text.trim().replace(/\s+/gu, ' ');
      const priorMeaning = wholeSelection && /^zh(?:-|$)/i.test(target || '') ? translation : '';
      const translated = [...details.childNodes];
      let translationPosition = 0;
      grammarAction.hidden = false;
      grammarAction.onclick = () => {
        if (current !== run) return;
        translationPosition = panel.scrollTop;
        grammarAction.hidden = true;
        title.textContent = '语法拆解';
        panel.setAttribute('data-grammar', '');
        details.removeAttribute('aria-live');
        if (!grammarView) {
          grammarView = globalThis.duizhaoGrammarView.create({
            sentences,
            async onAnalyze(sentence) {
              const result = await analyzeGrammar(sentence);
              return result.meaning || !priorMeaning ? result : {...result, meaning: priorMeaning};
            },
            async onLookup(word, sentence, offset = sentence.indexOf(word)) {
              const context = sentence.slice(Math.max(0, offset - 155), Math.max(0, offset) + 240);
              const result = await chrome.runtime.sendMessage({type: 'lookupWord', word, context});
              if (!result?.ok) throw new Error(result?.error || '暂时无法查询词义。');
              return result;
            },
            onBack() {
              if (current !== run) return;
              panel.removeAttribute('data-grammar');
              title.textContent = '划词翻译';
              details.replaceChildren(...translated);
              details.setAttribute('aria-live', 'polite');
              grammarAction.hidden = false;
              panel.scrollTop = translationPosition;
              place();
              grammarAction.focus({preventScroll: true});
            },
            onResize() {
              if (current === run && panel.hasAttribute('data-grammar')) place();
            },
          });
        }
        details.replaceChildren(grammarView.element);
        panel.scrollTop = 0;
        place();
        panel.focus({preventScroll: true});
        grammarView.start();
      };
    }

    async function openSelection(picked = captureSelection()) {
      if (!picked) return false;
      mount();
      const current = ++run;
      activeSelection = picked;
      resetGrammar();
      const {text, range} = picked;
      const word = selectedWord(text);
      title.textContent = word || '划词翻译';
      pronunciation.textContent = '';
      details.replaceChildren(createElement('p', '', word ? '正在查询…' : '正在翻译…'));
      dot.hidden = true;
      panel.hidden = false;
      panel.scrollTop = 0;
      place();
      panel.focus({preventScroll: true});
      try {
        if (text.length > 6000) throw new Error('单次最多支持 6,000 个字符，请缩小选区。');
        let result;
        if (word) {
          const config = await globalThis.duizhaoTextTranslation.getConfig('selection');
          if (current !== run) return true;
          if (config.engine !== 'local') {
            result = await chrome.runtime.sendMessage({type: 'lookupTextWord', feature: 'selection', word, context: wordContext(range),
              profileKey: config.profileKey});
          }
          if (!result || result.fallback) result = await request([word], undefined, undefined, undefined, config.profileKey);
        } else result = await request(splitText(text));
        if (current !== run) return true;
        if (!result?.ok) throw new Error(result?.error || '翻译服务暂时不可用。');
        if (word && Array.isArray(result.entries)) {
          details.replaceChildren();
          renderDictionary(result);
        } else {
          const translation = result.translations.join('\n');
          showTranslation(text, translation);
          if (!word && isComplexSentence(text)) addGrammarAction(text, current, translation, result.target);
        }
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

    function setPageSettingsOpen(open) {
      clearTimeout(settingsCloseTimer);
      pageSettings.hidden = !open;
      pageSettingsToggle.setAttribute('aria-expanded', String(open));
    }

    function setPageMode(mode) {
      (modeInputs.get(mode) || modeInputs.get('bilingual')).checked = true;
    }

    function enable() {
      mount();
      pageDock.hidden = ball.hidden = false;
      progress.hidden = ball.dataset.state !== 'translating';
      if (listening) return;
      listening = new AbortController();
      const opts = {signal: listening.signal};
      document.addEventListener('selectionchange', scheduleSelection, opts);
      document.addEventListener('pointerdown', event => {
        if (event.composedPath().includes(host)) return;
        setPageSettingsOpen(false);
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
      pointerOverSettings = false;
      setPageSettingsOpen(false);
      pageDock.hidden = dot.hidden = ball.hidden = progress.hidden = true;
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

    pageDock.hidden = ball.hidden = true;
    setPageSettingsOpen(false);
    setPageMode('bilingual');
    updatePage('ready');
    ball.addEventListener('click', togglePage);
    pageDock.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch') return;
      pointerOverSettings = true;
      setPageSettingsOpen(true);
    });
    pageDock.addEventListener('pointerleave', event => {
      if (event.pointerType === 'touch') return;
      pointerOverSettings = false;
      if (pageDock.contains(root.activeElement) && root.activeElement.matches(':focus-visible')) return;
      settingsCloseTimer = setTimeout(() => setPageSettingsOpen(false), 150);
    });
    pageDock.addEventListener('focusin', event => {
      if (event.target.matches(':focus-visible')) setPageSettingsOpen(true);
    });
    pageDock.addEventListener('focusout', event => {
      if (!pointerOverSettings && !pageDock.contains(event.relatedTarget)) setPageSettingsOpen(false);
    });
    pageDock.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || pageSettings.hidden) return;
      event.preventDefault();
      event.stopPropagation();
      if (pageSettings.contains(root.activeElement)) ball.focus({preventScroll: true});
      setPageSettingsOpen(false);
    });
    pageSettingsToggle.addEventListener('click', () => setPageSettingsOpen(pageSettings.hidden));
    pageModes.addEventListener('change', event => onPageModeChange?.(event.target.value));
    dot.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      setPageSettingsOpen(false);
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
    return {enable, disable, openSelection, updatePage, setPageMode, get enabled() { return Boolean(listening); }};
  }

  globalThis.duizhaoFloating = {create};
})();
