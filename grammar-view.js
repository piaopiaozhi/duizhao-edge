(() => {
  if (globalThis.duizhaoGrammarView) return;

  const styles = new CSSStyleSheet();
  styles.replaceSync(`
    :host {
      all: initial;
      display: block;
      color-scheme: light;
      --ink: #23283a; --muted: #565e73; --accent: #515ab1; --line: #dce0ec;
      --soft: #edf0fb; --paper: #fff; --lift: #f6f7fb;
      color: var(--ink);
      font: 13px/1.6 "Segoe UI", "Noto Sans SC", "Microsoft YaHei UI", system-ui, sans-serif;
    }
    *, *::before, *::after { box-sizing: border-box; }
    [hidden] { display: none !important; }
    button, select { font: inherit; color: inherit; }
    button { cursor: pointer; }
    button:disabled { cursor: default; }
    button:focus-visible, select:focus-visible, [role="button"]:focus-visible {
      outline: 2px solid var(--accent); outline-offset: 2px;
    }
    p, h3, ul, dl, dd { margin: 0; }
    .viewer { display: grid; gap: 14px; }
    .toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 7px; }
    .toolbar button, .toolbar select, .word-mode {
      min-height: 32px; border: 1px solid var(--line); border-radius: 8px;
      background: var(--paper); padding: 4px 10px; white-space: nowrap;
    }
    .toolbar button:hover:not(:disabled), .toolbar select:hover, .word-mode:hover {
      border-color: #bac1df; background: var(--lift);
    }
    .back-to-translation { font-weight: 600; color: var(--accent); }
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
    .breadcrumbs > span { padding: 0 2px; color: var(--muted); }
    .breadcrumbs button {
      border: 0; border-radius: 6px; background: transparent; color: var(--muted);
      padding: 3px 6px; overflow-wrap: anywhere;
    }
    .breadcrumbs button:hover { background: var(--lift); color: var(--ink); }
    .breadcrumbs [aria-current] { background: var(--soft); color: var(--accent); font-weight: 650; }
    .focus-card {
      padding: 16px 18px; border: 1px solid #e2e5f0; border-radius: 14px;
      background: linear-gradient(140deg, #f3f4fc, #fafbfe 74%);
      display: grid; gap: 12px; min-width: 0;
    }
    .focus-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .focus-heading h3 { font-size: 12px; font-weight: 650; color: var(--accent); overflow-wrap: anywhere; }
    .word-mode { min-height: 28px; padding: 2px 9px; font-size: 12px; color: var(--muted); }
    .word-mode[aria-pressed="true"] { background: var(--soft); border-color: #bbc2e8; color: var(--accent); }
    .source-line {
      color: var(--ink); font: 500 clamp(17px, 4.5vw, 21px)/1.8 Georgia, "Microsoft YaHei UI", serif;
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
      background: transparent; text-decoration: underline dotted #7881b9;
      text-underline-offset: 4px;
    }
    .word-button:hover, .word-button[aria-pressed="true"] { background: #e1e6fb; }
    .reading-notes {
      display: grid; gap: 9px; padding-top: 12px; border-top: 1px solid var(--line);
    }
    .note-row { display: grid; grid-template-columns: 6.25em minmax(0, 1fr); gap: 9px; align-items: baseline; }
    .note-row dt { color: var(--muted); font-size: 12px; font-weight: 550; }
    .meaning { color: var(--ink); font-size: 15px; font-weight: 650; overflow-wrap: anywhere; }
    .explanation { color: #424a60; font-size: 13px; overflow-wrap: anywhere; }
    .components { display: grid; gap: 9px; }
    .components h3 { color: var(--ink); font-size: 13px; font-weight: 650; }
    .component-list {
      list-style: none; padding: 0; display: grid; gap: 8px;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 148px), 1fr));
    }
    .component-button {
      display: grid; grid-template-columns: minmax(0, 1fr) auto; align-content: start; align-items: start;
      gap: 4px 7px; width: 100%; min-height: 36px; height: 100%; text-align: start;
      border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px;
      background: var(--paper); overflow-wrap: anywhere;
    }
    .component-role {
      display: flex; align-items: baseline; gap: 6px;
      color: var(--muted); font-size: 12px; font-weight: 600;
    }
    .component-role::before {
      content: ""; align-self: center;
      border-radius: 50%; width: 6px; height: 6px; flex: none; background: var(--piece-color);
    }
    .component-button:hover, .component-button[data-highlighted] {
      background: var(--piece-bg); border-color: var(--piece-color);
    }
    .component-source { grid-column: 1 / -1; color: var(--ink); font: 15px/1.4 Georgia, 'Microsoft YaHei UI', serif; }
    .component-meaning { grid-column: 1 / -1; color: var(--muted); font-size: 13px; }
    .component-chevron { color: var(--muted); font-size: 16px; line-height: 1.1; }
    [data-color="main"] { --piece-color: #6570b2; --piece-bg: #e8ebfa; --piece-hover: #d9def8; }
    [data-color="clause"] { --piece-color: #a16c4f; --piece-bg: #f7ece3; --piece-hover: #f2dfcf; }
    [data-color="modifier"] { --piece-color: #517c99; --piece-bg: #e6f0f7; --piece-hover: #d6e8f4; }
    [data-color="complement"] { --piece-color: #92719b; --piece-bg: #f3ebf4; --piece-hover: #eadcee; }
    .grammar-status {
      background: var(--lift); border-radius: 8px; padding: 8px 10px; color: var(--muted);
      overflow-wrap: anywhere;
    }
    .grammar-status.error, .word-result.word-error { color: #913847; background: #fcf0f2; }
    .retry-grammar, .retry-word, .close-word {
      border: 1px solid var(--line); border-radius: 7px; background: var(--paper);
      padding: 3px 9px; color: var(--accent);
    }
    .retry-grammar, .retry-word { margin-top: 6px; }
    .retry-grammar:hover, .retry-word:hover, .close-word:hover { background: var(--soft); }
    .word-result {
      padding: 13px 15px; border: 1px solid #d8dcf0; background: #f6f7fc;
      border-radius: 12px; display: grid; gap: 8px; overflow-wrap: anywhere;
    }
    .word-result.word-error { border-color: #ecd8dc; }
    .word-result header { display: flex; justify-content: space-between; align-items: flex-start; gap: 7px; }
    .word-result h3 { color: var(--ink); font: 600 20px/1.3 Georgia, "Microsoft YaHei UI", serif; }
    .pronunciation { color: var(--muted); font-size: 12px; }
    .close-word { flex: none; font-size: 12px; }
    .context-meaning { color: var(--ink); padding: 5px 9px; border-inline-start: 2px solid #8b93c8; }
    .context-meaning strong, .sense-label { color: var(--accent); font-size: 12px; }
    .senses { padding: 0; list-style: none; display: grid; gap: 3px; }
    .senses li { display: flex; align-items: baseline; gap: 7px; }
    .sense-label { flex: none; }
    @media (max-width: 380px) {
      .viewer { gap: 10px; }
      .focus-card { padding: 12px; gap: 9px; }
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
