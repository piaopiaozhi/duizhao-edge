(() => {
  if (globalThis.duizhaoGrammarView) return;

  const styles = new CSSStyleSheet();
  styles.replaceSync(`
    :host {
      all: initial;
      display: block;
      color: #1d342b;
      font: 13px/1.5 system-ui, "Microsoft YaHei UI", sans-serif;
      --forest: #236c53;
      --muted: #51675c;
      --line: #dce5db;
      --paper: #fbfaf5;
      --lift: #f1f5ed;
    }
    *, *::before, *::after { box-sizing: border-box; }
    [hidden] { display: none !important; }
    button, select { font: inherit; color: inherit; }
    button { cursor: pointer; }
    button:disabled { cursor: default; }
    button:focus-visible, select:focus-visible, [role="button"]:focus-visible {
      outline: 2px solid #287a60; outline-offset: 2px;
    }
    p, h3, ul, dl, dd { margin: 0; }
    .viewer { display: grid; gap: 12px; }
    .toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 7px; }
    .toolbar button, .toolbar select, .word-mode {
      min-height: 32px; border: 1px solid var(--line); border-radius: 8px;
      background: #f6f8f1; padding: 4px 9px; white-space: nowrap;
    }
    .toolbar button:hover:not(:disabled), .toolbar select:hover, .word-mode:hover {
      border-color: #b9cec1; background: #e9f1e7;
    }
    .back-to-translation { font-weight: 650; color: var(--forest); }
    .sentence-controls {
      display: grid; grid-template-columns: 32px minmax(0, 1fr) 32px;
      gap: 5px; min-width: 0; max-width: 100%;
    }
    .sentence-controls button { width: 32px; padding: 0; font-size: 19px; line-height: 1; }
    .sentence-controls button:disabled { opacity: .42; }
    .sentence-select { max-width: 100%; min-width: 0; text-overflow: ellipsis; }
    .breadcrumbs {
      display: flex; align-items: center; flex-wrap: wrap;
      gap: 3px; min-width: 0; font-size: 12px; color: var(--muted);
    }
    .breadcrumbs > span { padding: 0 2px; color: #698073; }
    .breadcrumbs button {
      border: 0; border-radius: 6px; background: transparent; color: var(--forest);
      padding: 3px 6px; overflow-wrap: anywhere;
    }
    .breadcrumbs button:hover { background: #e9f1e7; }
    .breadcrumbs [aria-current] { background: #e7eee2; color: #1d523e; font-weight: 720; }
    .focus-card {
      padding: 13px 14px; border: 1px solid var(--line); border-radius: 12px;
      background: linear-gradient(157deg, #fcfcf6, #f2f6ee);
      display: grid; gap: 7px; min-width: 0;
    }
    .focus-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .focus-heading h3 { font-size: 12px; font-weight: 730; color: #305c49; overflow-wrap: anywhere; }
    .word-mode { min-height: 27px; padding: 2px 8px; font-size: 11px; color: var(--forest); }
    .word-mode[aria-pressed="true"] { background: #e4efe4; border-color: #bdd1c0; }
    .source-line {
      color: #21362d; font: 500 clamp(16px, 4.5vw, 19px)/1.85 Georgia, "Microsoft YaHei UI", serif;
      white-space: pre-wrap; overflow-wrap: anywhere; min-width: 0; user-select: text;
    }
    .source-line [role="button"] {
      padding: 1px 2px; border-radius: 4px; cursor: pointer;
      -webkit-box-decoration-break: clone; box-decoration-break: clone;
    }
    .part-button {
      background: var(--piece-bg); text-decoration: underline;
      text-decoration-color: var(--piece-color); text-underline-offset: 4px;
      text-decoration-thickness: 1px;
    }
    .part-button:hover, .part-button[data-highlighted] {
      text-decoration-thickness: 2px; background: var(--piece-hover);
    }
    .word-button {
      background: transparent; text-decoration: underline dotted #659681;
      text-underline-offset: 4px;
    }
    .word-button:hover, .word-button[aria-pressed="true"] { background: #d9ece0; }
    .reading-notes {
      display: grid; gap: 7px; padding-top: 8px; margin-top: 3px; border-top: 1px solid #dce6db;
    }
    .note-row { display: grid; grid-template-columns: 6em minmax(0, 1fr); gap: 7px; align-items: baseline; }
    .note-row dt { color: #3c6653; font-size: 11px; font-weight: 700; }
    .meaning { color: #1e3b2e; font-size: 15px; font-weight: 670; overflow-wrap: anywhere; }
    .explanation { color: #455f52; font-size: 13px; overflow-wrap: anywhere; }
    .components { display: grid; gap: 6px; }
    .components h3 { color: #3d5c4e; font-size: 12px; font-weight: 700; }
    .component-list {
      list-style: none; padding: 0; display: grid; gap: 6px;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 136px), 1fr));
    }
    .component-button {
      display: grid; grid-template-columns: minmax(0, 1fr) auto; align-content: start; align-items: start;
      gap: 3px 6px; width: 100%; min-height: 36px; height: 100%; text-align: start;
      border: 1px solid var(--line); border-radius: 8px; padding: 7px 8px;
      background: var(--paper); overflow-wrap: anywhere;
    }
    .component-role {
      display: flex; align-items: baseline; gap: 6px;
      color: #345a49; font-size: 11px; font-weight: 720;
    }
    .component-role::before {
      content: ""; align-self: start; margin-top: 4px;
      border-radius: 50%; width: 7px; height: 7px; flex: none; background: var(--piece-color);
    }
    .component-button:hover, .component-button[data-highlighted] {
      background: var(--piece-bg); border-color: var(--piece-color);
    }
    .component-source { grid-column: 1 / -1; color: #536c5f; font: 13px/1.35 Georgia, 'Microsoft YaHei UI', serif; }
    .component-meaning { grid-column: 1 / -1; color: #234434; font-size: 13px; font-weight: 670; }
    .component-chevron { color: #5a7668; font-size: 15px; line-height: 1; }
    [data-color="main"] { --piece-color: #43876b; --piece-bg: #e1f0e4; --piece-hover: #cfe8d7; }
    [data-color="clause"] { --piece-color: #a26743; --piece-bg: #f5e9d8; --piece-hover: #efdfc7; }
    [data-color="modifier"] { --piece-color: #59818e; --piece-bg: #e4edf0; --piece-hover: #d5e6eb; }
    [data-color="complement"] { --piece-color: #846992; --piece-bg: #efe8f0; --piece-hover: #e6dced; }
    .grammar-status {
      background: var(--lift); border-radius: 8px; padding: 8px 10px; color: var(--muted);
      overflow-wrap: anywhere;
    }
    .grammar-status.error, .word-error { color: #872f25; background: #faede8; }
    .retry-grammar, .retry-word, .close-word {
      border: 1px solid #cddbd0; border-radius: 6px; background: #f9fbf6;
      padding: 3px 8px; color: var(--forest);
    }
    .retry-grammar, .retry-word { margin-top: 6px; }
    .retry-grammar:hover, .retry-word:hover, .close-word:hover { background: #e6f0e5; }
    .word-result {
      padding: 10px 12px; border: 1px solid #ceded2; background: #f1f6ee;
      border-radius: 10px; display: grid; gap: 7px; overflow-wrap: anywhere;
    }
    .word-result.word-error { border-color: #eed8d2; }
    .word-result header { display: flex; justify-content: space-between; align-items: flex-start; gap: 7px; }
    .word-result h3 { color: #1f4c39; font: 700 18px/1.2 Georgia, "Microsoft YaHei UI", serif; }
    .pronunciation { color: var(--muted); font-size: 12px; }
    .close-word { flex: none; font-size: 12px; }
    .context-meaning { color: #315949; padding: 5px 7px; border-left: 2px solid #67a488; background: #e7f0e4; }
    .context-meaning strong, .sense-label { color: #2c5a46; font-size: 11px; }
    .senses { padding: 0; list-style: none; display: grid; gap: 3px; }
    .senses li { display: flex; align-items: baseline; gap: 7px; }
    .sense-label { flex: none; }
    @media (max-width: 380px) {
      .viewer { gap: 9px; }
      .focus-card { padding: 10px 11px; }
      .note-row { grid-template-columns: minmax(0, 1fr); gap: 2px; }
    }
  `);

  const wordSegments = new Intl.Segmenter(undefined, {granularity: 'word'});

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(className, text) {
    const node = element('button', className, text);
    node.type = 'button';
    return node;
  }

  function inlineButton(className, text) {
    const node = element('span', className, text);
    node.setAttribute('role', 'button');
    node.tabIndex = 0;
    node.addEventListener('keydown', event => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      if (event.key === 'Enter' && !event.repeat) node.click();
    });
    node.addEventListener('keyup', event => {
      if (event.key !== ' ') return;
      event.preventDefault();
      node.click();
    });
    return node;
  }

  function colorFor(label) {
    if (/从句|分句|并列|条件|让步/u.test(label)) return 'clause';
    if (/主句|主语|谓语|核心/u.test(label)) return 'main';
    if (/宾语|补语|表语|间接/u.test(label)) return 'complement';
    return 'modifier';
  }

  function memoize(cache, key, read) {
    if (!cache.has(key)) {
      const task = Promise.resolve().then(read);
      cache.set(key, task);
      task.catch(() => cache.delete(key));
    }
    return cache.get(key);
  }

  function create({sentences, onAnalyze, onLookup, onBack, onResize}) {
    const host = element('div');
    host.setAttribute('data-grammar-view', '');
    host.lang = 'zh-CN';
    const shadow = host.attachShadow({mode: 'open'});
    shadow.adoptedStyleSheets = [styles];

    const viewer = element('div', 'viewer');
    const toolbar = element('div', 'toolbar');
    const back = button('back-to-translation', '← 译文');
    back.setAttribute('aria-label', '返回译文');
    back.addEventListener('click', onBack);
    const sentenceControls = element('nav', 'sentence-controls');
    sentenceControls.setAttribute('aria-label', '句子导航');
    sentenceControls.hidden = sentences.length < 2;
    const previous = button('previous-sentence', '‹');
    previous.setAttribute('aria-label', '上一句');
    const next = button('next-sentence', '›');
    next.setAttribute('aria-label', '下一句');
    const select = element('select', 'sentence-select');
    select.setAttribute('aria-label', '选择要解析的句子');
    sentences.forEach((sentence, at) => {
      const option = element('option', '', `第 ${at + 1} / ${sentences.length} 句`);
      option.value = String(at);
      option.title = sentence;
      select.append(option);
    });
    sentenceControls.append(previous, select, next);
    toolbar.append(back, sentenceControls);

    const crumbs = element('nav', 'breadcrumbs');
    crumbs.setAttribute('aria-label', '拆解层级');
    const card = element('section', 'focus-card');
    const heading = element('div', 'focus-heading');
    const currentRole = element('h3');
    const wordMode = button('word-mode', '逐词查看');
    const source = element('p', 'source-line');
    source.dir = 'auto';
    const notes = element('dl', 'reading-notes');
    const meaningRow = element('div', 'note-row meaning-row');
    const meaningLabel = element('dt');
    const meaning = element('dd', 'meaning');
    meaningRow.append(meaningLabel, meaning);
    const explanationRow = element('div', 'note-row explanation-row');
    const explanationLabel = element('dt');
    const explanation = element('dd', 'explanation');
    explanationRow.append(explanationLabel, explanation);
    notes.append(meaningRow, explanationRow);
    heading.append(currentRole, wordMode);
    card.append(heading, source, notes);

    const components = element('section', 'components');
    components.append(element('h3', '', '分段理解'));
    const componentList = element('ul', 'component-list');
    components.append(componentList);
    const status = element('div', 'grammar-status');
    status.setAttribute('role', 'status');
    const wordResult = element('section', 'word-result');
    wordResult.setAttribute('aria-label', '词义');
    wordResult.setAttribute('aria-live', 'polite');
    wordResult.hidden = true;
    viewer.append(toolbar, crumbs, card, components, status, wordResult);
    shadow.append(viewer);

    const analyses = new Map();
    const definitions = new Map();
    let index = 0;
    let path = [];
    let result;
    let readingWords = false;
    let chosenWord;
    let sentenceRun = 0;
    let wordRun = 0;
    let resizeFrame;
    let revealWordAfterResize = false;
    let started = false;
    let destroyed = false;

    function resize(revealWord = false) {
      revealWordAfterResize ||= revealWord;
      if (resizeFrame !== undefined) return;
      resizeFrame = requestAnimationFrame(() => {
        resizeFrame = undefined;
        if (destroyed) return;
        onResize?.();
        if (revealWordAfterResize && !wordResult.hidden) {
          const panel = host.closest('[data-grammar]');
          if (panel) {
            const panelBox = panel.getBoundingClientRect();
            const wordBox = wordResult.getBoundingClientRect();
            const belowPanel = wordBox.bottom - panelBox.bottom + 8;
            if (belowPanel > 0) panel.scrollTop += Math.min(
              belowPanel, Math.max(0, wordBox.top - panelBox.top - 8));
          }
        }
        revealWordAfterResize = false;
      });
    }

    function clearWord(restore = false) {
      const selected = chosenWord;
      chosenWord = undefined;
      wordRun += 1;
      wordResult.hidden = true;
      wordResult.replaceChildren();
      const previousWord = source.querySelector('.word-button[aria-pressed="true"]');
      previousWord?.setAttribute('aria-pressed', 'false');
      if (selected && restore) previousWord?.focus({preventScroll: true});
      resize();
    }

    function wordHeading(text, pronunciation) {
      const header = element('header');
      const names = element('div');
      names.append(element('h3', '', text));
      if (pronunciation) names.append(element('p', 'pronunciation', pronunciation));
      const close = button('close-word', '关闭词义');
      close.addEventListener('click', () => clearWord(true));
      header.append(names, close);
      return header;
    }

    async function lookup(word, offset, pressedButton) {
      chosenWord = {word, offset};
      source.querySelector('.word-button[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
      pressedButton.setAttribute('aria-pressed', 'true');
      const run = ++wordRun;
      const sentence = sentences[index];
      wordResult.hidden = false;
      wordResult.classList.remove('word-error');
      wordResult.replaceChildren(wordHeading(word), element('p', '', '正在查询词义…'));
      resize(true);
      try {
        const value = await memoize(definitions, JSON.stringify([sentence, offset]), () => onLookup(word, sentence, offset));
        if (destroyed || run !== wordRun) return;
        wordResult.replaceChildren(wordHeading(value.word || word, value.pronunciation));
        if (value.contextMeaning) {
          const context = element('p', 'context-meaning');
          context.append(element('strong', '', '这里的意思'), document.createTextNode(`　${value.contextMeaning}`));
          wordResult.append(context);
        }
        const senses = element('ul', 'senses');
        for (const entry of (value.entries || []).slice(0, 4)) {
          const item = element('li');
          item.append(element('strong', 'sense-label', entry.partOfSpeech),
            element('span', '', (entry.meanings || []).slice(0, 4).join('、')));
          senses.append(item);
        }
        if (senses.childElementCount) wordResult.append(senses);
      } catch (error) {
        if (destroyed || run !== wordRun) return;
        wordResult.classList.add('word-error');
        const retry = button('retry-word', '重试查词');
        retry.addEventListener('click', () => void lookup(word, offset, pressedButton));
        wordResult.replaceChildren(wordHeading(word), element('p', '', error.message || '暂时无法查词。'), retry);
      }
      resize(true);
    }

    function jumpTo(depth) {
      path = path.slice(0, depth);
      readingWords = false;
      renderLayer();
      focusLayer();
    }

    function drill(part, lookUpWord = false) {
      path = [...path, part];
      readingWords = false;
      renderLayer();
      focusLayer();
      if (lookUpWord) {
        const word = source.querySelector('.word-button');
        if (word) {
          word.focus({preventScroll: true});
          word.click();
        }
      }
    }

    function focusLayer() {
      host.closest('[data-grammar]')?.scrollTo({top: 0, behavior: 'instant'});
      crumbs.querySelector('[aria-current]')?.focus({preventScroll: true});
    }

    function renderBreadcrumbs() {
      crumbs.hidden = !result;
      crumbs.replaceChildren();
      if (!result) return;
      ['整句', ...path.map(part => part.label)].forEach((label, depth) => {
        if (depth) {
          const separator = element('span', '', '›');
          separator.setAttribute('aria-hidden', 'true');
          crumbs.append(separator);
        }
        const crumb = button('', label);
        if (depth === path.length) crumb.setAttribute('aria-current', 'location');
        crumb.addEventListener('click', () => jumpTo(depth));
        crumbs.append(crumb);
      });
    }

    function appendWords(text, start) {
      for (const token of wordSegments.segment(text)) {
        if (!token.isWordLike || !/\p{L}/u.test(token.segment)) {
          source.append(document.createTextNode(token.segment));
          continue;
        }
        const word = inlineButton('word-button', token.segment);
        word.setAttribute('aria-pressed', 'false');
        word.setAttribute('aria-label', `查看 ${token.segment} 的词义`);
        word.addEventListener('click', () => void lookup(token.segment, start + token.index, word));
        source.append(word);
      }
    }

    function appendParts(sentence, parts, start, end) {
      let cursor = start;
      for (const part of parts) {
        if (part.start < cursor || part.end > end || part.end <= part.start) continue;
        source.append(document.createTextNode(sentence.slice(cursor, part.start)));
        const label = sentence.slice(part.start, part.end);
        const segment = inlineButton('part-button', label);
        const choice = button('component-button');
        const firstToken = wordSegments.segment(label).containing(0);
        const singleWord = !part.children?.length && firstToken?.isWordLike
          && firstToken.segment === label && /\p{L}/u.test(label);
        const chevron = element('span', 'component-chevron', '›');
        chevron.setAttribute('aria-hidden', 'true');
        const partSource = element('bdi', 'component-source', label);
        choice.append(element('span', 'component-role', part.label), chevron, partSource);
        if (part.meaning) choice.append(element('span', 'component-meaning', part.meaning));
        segment.title = part.label;
        segment.dataset.label = part.label;
        segment.dataset.start = String(part.start);
        for (const control of [segment, choice]) {
          control.dataset.color = colorFor(part.label);
          const gloss = part.meaning ? `，${part.meaning}` : '';
          control.setAttribute('aria-label', `展开 ${part.label}，${label}${gloss}`);
          for (const event of ['pointerenter', 'focus']) {
            control.addEventListener(event, () => [segment, choice].forEach(item => item.setAttribute('data-highlighted', '')));
          }
          for (const event of ['pointerleave', 'blur']) {
            control.addEventListener(event, () => [segment, choice].forEach(item => item.removeAttribute('data-highlighted')));
          }
        }
        choice.addEventListener('click', () => drill(part));
        if (singleWord) segment.setAttribute('aria-label', `展开 ${part.label}并查词，${label}`);
        segment.addEventListener('click', () => drill(part, singleWord));
        const item = element('li');
        item.append(choice);
        source.append(segment);
        componentList.append(item);
        cursor = part.end;
      }
      source.append(document.createTextNode(sentence.slice(cursor, end)));
    }

    function renderLayer() {
      clearWord();
      renderBreadcrumbs();
      const sentence = sentences[index] || '';
      const current = path.at(-1);
      const start = current?.start || 0;
      const end = current?.end ?? sentence.length;
      const parts = current ? current.children : result?.nodes;
      const hasParts = Boolean(parts?.length);
      const gloss = current ? current.meaning : result?.meaning;
      const relation = current ? current.explanation : (result?.composition || result?.summary);
      currentRole.textContent = current?.label || (result?.composition && result.summary) || '当前句子';
      meaningLabel.textContent = current ? '这段的意思' : '这句的意思';
      meaning.textContent = gloss || '';
      meaningRow.hidden = !gloss;
      explanationLabel.textContent = current ? '在结构中的作用' : '意思怎么组成';
      explanation.textContent = relation || '';
      explanationRow.hidden = !relation;
      notes.hidden = !gloss && !relation;
      wordMode.hidden = !hasParts;
      wordMode.textContent = readingWords ? '查看成分' : '逐词查看';
      wordMode.setAttribute('aria-pressed', String(readingWords));
      components.hidden = !hasParts || readingWords;
      componentList.replaceChildren();
      source.replaceChildren();
      if (hasParts && !readingWords) appendParts(sentence, parts, start, end);
      else if (result) appendWords(sentence.slice(start, end), start);
      else source.textContent = sentence;
      resize();
    }

    async function navigate(to) {
      if (to < 0 || to >= sentences.length || destroyed) return;
      const run = ++sentenceRun;
      index = to;
      path = [];
      readingWords = false;
      result = undefined;
      const sentence = sentences[index];
      select.value = String(index);
      select.title = sentence;
      previous.disabled = index === 0;
      next.disabled = index === sentences.length - 1;
      status.hidden = false;
      status.classList.remove('error');
      status.textContent = '正在拆解句子…';
      renderLayer();
      host.closest('[data-grammar]')?.scrollTo({top: 0, behavior: 'instant'});
      try {
        const value = await memoize(analyses, sentence, () => onAnalyze(sentence));
        if (destroyed || run !== sentenceRun) return;
        result = value;
        status.hidden = true;
        renderLayer();
      } catch (error) {
        if (destroyed || run !== sentenceRun) return;
        const retry = button('retry-grammar', '重试拆解');
        retry.addEventListener('click', () => void navigate(index));
        status.classList.add('error');
        status.replaceChildren(element('p', '', error.message || '暂时无法拆解句子。'), retry);
        resize();
      }
    }

    previous.addEventListener('click', () => void navigate(index - 1));
    next.addEventListener('click', () => void navigate(index + 1));
    select.addEventListener('change', () => void navigate(Number(select.value)));
    wordMode.addEventListener('click', () => {readingWords = !readingWords; renderLayer();});

    return {
      element: host,
      start() {
        if (destroyed) return;
        back.focus({preventScroll: true});
        if (started) return;
        started = true;
        void navigate(0);
      },
      destroy() {
        destroyed = true;
        cancelAnimationFrame(resizeFrame);
        host.remove();
      },
    };
  }

  globalThis.duizhaoGrammarView = {create};
})();
