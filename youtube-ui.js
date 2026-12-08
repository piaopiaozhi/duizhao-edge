(() => {
  if (globalThis.duizhaoYouTubeUI) return;

  const toolbarStyles = new CSSStyleSheet();
  toolbarStyles.replaceSync(`
    :host { all: initial; display: inline-flex; flex: none; align-self: stretch; align-items: center; }
    :host([data-placement='player']) { position: absolute; z-index: 71; inset: 10px 10px auto auto; }
    button { box-sizing: border-box; display: grid; place-items: center; width: var(--dz-control-width, 42px); height: 36px;
      border: 0; padding: 0; background: transparent; cursor: pointer; }
    button:focus-visible { outline: 2px solid #c7ceff; outline-offset: -2px; border-radius: 8px; }
    span { display: grid; place-items: center; box-sizing: border-box; width: 27px; height: 26px; border-radius: 8px;
      color: #f6f7ff; border: 1px solid #ffffff50; background: #202437de;
      font: 650 15px/1 'Segoe UI', 'Noto Sans SC', 'Microsoft YaHei UI', system-ui, sans-serif; }
    button[data-enabled='true'] span { color: #25294c; background: #c5ccff; border-color: #dce0ff; }
    button:hover span, button[aria-expanded='true'] span { box-shadow: 0 0 0 3px #dce0ff33; }
  `);

  const panelStyles = new CSSStyleSheet();
  panelStyles.replaceSync(`
    :host { all: initial; color-scheme: dark; position: absolute; z-index: 72; display: block;
      width: min(300px, calc(100% - 18px)); color: #f5f6fc;
      font: 14px/1.5 'Segoe UI', 'Noto Sans SC', 'Microsoft YaHei UI', system-ui, sans-serif; }
    :host([hidden]), [hidden] { display: none !important; }
    *, *::before, *::after { box-sizing: border-box; }
    .dialog { padding: 14px 17px 16px; border: 1px solid #ffffff26; border-radius: 16px;
      background: #202330f5; box-shadow: 0 8px 30px #090b1745; backdrop-filter: blur(18px);
      overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; max-height: var(--dz-panel-height, 320px); }
    header { display: flex; justify-content: space-between; align-items: center; gap: 8px;
      padding-bottom: 10px; margin-bottom: 3px; border-bottom: 1px solid #ffffff19; }
    h2 { font-size: 16px; margin: 0; font-weight: 650; }
    button, select, input { font: inherit; color: inherit; }
    button, select { cursor: pointer; }
    button { border: 1px solid #ffffff29; background: #ffffff0c; border-radius: 8px; }
    button:hover:not(:disabled) { background: #ffffff1c; border-color: #ffffff50; }
    button:disabled { cursor: default; color: #a8aebb; border-color: #ffffff12; background: transparent; }
    :focus-visible { outline: 2px solid #c5ccff; outline-offset: 2px; }
    .close { width: 30px; height: 30px; padding: 0; font-size: 21px; line-height: 1;
      color: #c4c8da; border: 0; background: transparent; }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 10px;
      min-height: 42px; }
    input { margin: 0; accent-color: #b7c2ff; }
    input[type='checkbox'] { appearance: none; position: relative; flex: none; width: 35px; height: 21px;
      border: 1px solid #878b9e; border-radius: 999px; background: #4b4f60; cursor: pointer; }
    input[type='checkbox']::after { content: ''; position: absolute; inset: 3px auto auto 3px;
      width: 13px; height: 13px; border-radius: 50%; background: #f7f8ff; }
    input[type='checkbox']:checked { background: #b7c2ff; border-color: #b7c2ff; }
    input[type='checkbox']:checked::after { transform: translateX(14px); background: #262a42; }
    select { min-width: 75px; max-width: 52%; padding: 4px 6px; border-radius: 7px;
      font-size: 13px; border: 1px solid #ffffff38; background: #303341; }
    .size { display: flex; justify-content: end; align-items: center; gap: 7px; min-width: 0; }
    .size input { min-width: 20px; width: min(84px, 19vw); cursor: pointer; }
    output { font-size: 12px; color: #c8cce0; min-width: 3.1em; text-align: end; font-variant-numeric: tabular-nums; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 12px; border-top: 1px solid #ffffff19; }
    .actions button { flex: 1 1 auto; padding: 7px 9px; font-size: 13px; }
    .status { color: #c4c9df; font-size: 12px; margin: 11px 0 0; overflow-wrap: anywhere; }
    @media (forced-colors: active) {
      input[type='checkbox'] { appearance: auto; width: 20px; height: 20px; }
      input[type='checkbox']::after { display: none; }
    }
  `);

  const captionStyles = new CSSStyleSheet();
  captionStyles.replaceSync(`
    :host { all: initial; position: absolute; z-index: 56; left: 50%; transform: translateX(-50%);
      display: block; width: max-content; max-width: min(88%, 51em); pointer-events: none;
      color: #fff; font: 500 calc(var(--dz-base-size, 20px) * var(--dz-font-scale, 1))/1.36
        'Segoe UI', 'Noto Sans SC', 'Microsoft YaHei UI', system-ui, sans-serif; }
    :host([hidden]), [hidden] { display: none !important; }
    .caption { box-sizing: border-box; border-radius: .48em; background: #141722e8;
      padding: .31em .76em .38em; text-align: center; box-shadow: 0 2px 12px #080a141f;
      text-shadow: 0 1px 2px #0006; overflow-wrap: anywhere; white-space: pre-wrap; text-wrap: balance; }
    p { margin: 0; }
    .original:has(+ .translation:not([hidden])) { color: #e1e4f1; font-size: .92em; }
    .original:not([hidden]) + .translation:not([hidden]) { margin-top: .14em; }
  `);

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function surface(tag, name, sheet) {
    const host = element(tag);
    host.dataset.duizhao = `youtube-${name}`;
    const root = host.attachShadow({mode: 'closed'});
    root.adoptedStyleSheets = [sheet];
    return {host, root};
  }

  function button(text, className) {
    const node = element('button', className, text);
    node.type = 'button';
    return node;
  }

  function create({player, toolbar, listeningOnly, onToggle, onPractice, onSentence, onPauseAfterSentence, onSpace, onModeChange, onFontChange, onLoadFile, onDownload}) {
    const toolbarSurface = surface('span', 'button', toolbarStyles);
    const panelSurface = surface('div', 'panel', panelStyles);
    const captionSurface = surface('div', 'captions', captionStyles);
    const events = new AbortController();
    const listen = {signal: events.signal};
    let open = false;
    let frame;
    let activeToolbar;
    let cue;
    let state = {enabled: false, loading: false, mode: 'bilingual', fontScale: 1, canDownload: false, status: ''};

    const trigger = button('', 'trigger');
    trigger.title = listeningOnly ? '对照译 · 逐句精听' : '对照译 · 视频字幕';
    trigger.setAttribute('aria-label', trigger.title);
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.append(element('span', '', listeningOnly ? '听' : '译'));
    toolbarSurface.root.append(trigger);

    const dialog = element('section', 'dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-labelledby', 'title');
    const header = element('header');
    const title = element('h2', '', listeningOnly ? '逐句精听' : '视频字幕');
    title.id = 'title';
    const close = button('×', 'close');
    close.setAttribute('aria-label', '关闭字幕设置');
    header.append(title, close);

    const toggleRow = element('label', 'row');
    const toggle = element('input');
    toggle.type = 'checkbox';
    toggleRow.append(element('span', '', '启用对照译字幕工具'), toggle);

    const practiceRow = element('label', 'row');
    const practice = element('input');
    practice.type = 'checkbox';
    practiceRow.append(element('span', '', '逐句精听'), practice);
    const pauseRow = element('label', 'row');
    const pauseAfter = element('input');
    pauseAfter.type = 'checkbox';
    pauseRow.append(element('span', '', '切句或重听后暂停'), pauseAfter);
    const sentenceActions = element('div', 'actions');
    for (const [label, direction] of [['← 上一句', -1], ['R 重听', 0], ['下一句 →', 1]]) {
      const action = button(label);
      action.addEventListener('click', () => onSentence(direction), listen);
      sentenceActions.append(action);
    }
    const practiceHint = element('p', 'status', '等待带时间轴的字幕。也可导入 SRT 或 VTT。');

    const modeRow = element('label', 'row');
    const mode = element('select');
    for (const [value, label] of [['bilingual', '双语'], ['original', '仅原文'], ['translation', '仅译文'], ['hidden', '无字幕']]) {
      if (listeningOnly && (value === 'bilingual' || value === 'translation')) continue;
      const option = element('option', '', label);
      option.value = value;
      mode.append(option);
    }
    modeRow.append(element('span', '', '显示方式（V 切换）'), mode);

    const fontRow = element('label', 'row');
    const size = element('span', 'size');
    const slider = element('input');
    slider.type = 'range';
    slider.min = '0.8';
    slider.max = '1.5';
    slider.step = '0.05';
    const value = element('output');
    value.setAttribute('aria-hidden', 'true');
    size.append(slider, value);
    fontRow.append(element('span', '', '字幕字号'), size);

    const actions = element('div', 'actions');
    const load = button('导入字幕');
    const download = button('下载已译字幕');
    download.title = '导出本视频已翻译的部分';
    const file = element('input');
    file.type = 'file';
    file.accept = '.srt,.vtt,text/vtt,application/x-subrip';
    file.hidden = true;
    actions.append(load, download, file);
    const status = element('p', 'status');
    status.setAttribute('role', 'status');
    dialog.append(header, toggleRow, practiceRow, pauseRow, sentenceActions, practiceHint, modeRow, fontRow, actions, status);
    toggleRow.hidden = download.hidden = Boolean(listeningOnly);
    panelSurface.host.hidden = true;
    panelSurface.root.append(dialog);

    const caption = element('div', 'caption');
    const original = element('p', 'original');
    const translation = element('p', 'translation');
    original.dir = translation.dir = 'auto';
    caption.append(original, translation);
    captionSurface.host.hidden = true;
    captionSurface.root.append(caption);
    player.append(captionSurface.host, panelSurface.host);

    function layout() {
      const bounds = player.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      toolbarSurface.host.style.setProperty('--dz-control-width', `${Math.round(Math.max(30, Math.min(42, bounds.width * .09)))}px`);
      const controlBar = player.querySelector('.ytp-chrome-bottom');
      const hiding = player.classList.contains('ytp-autohide') || player.classList.contains('ytp-hide-controls');
      const controls = controlBar?.getBoundingClientRect();
      const controlTop = !hiding && controls?.height && controls.top < bounds.bottom ? controls.top : null;
      const reserved = hiding ? 0 : controlTop == null ? Math.min(46, bounds.height * .2) : bounds.bottom - controlTop;
      captionSurface.host.style.bottom = `${Math.round(Math.max(bounds.height * .045, reserved + 9))}px`;
      captionSurface.host.style.setProperty('--dz-base-size', `${Math.round(Math.max(14, Math.min(34, bounds.width * .027)))}px`);
      if (!open) return;

      const anchor = trigger.getBoundingClientRect();
      const host = panelSurface.host;
      const gap = 9;
      host.style.setProperty('--dz-panel-height', `${Math.max(40, bounds.height - gap * 2)}px`);
      const left = Math.max(gap, Math.min(bounds.width - host.offsetWidth - gap, anchor.right - bounds.left - host.offsetWidth));
      const above = anchor.top - bounds.top - host.offsetHeight - gap;
      const below = anchor.bottom - bounds.top + gap;
      const top = above >= gap ? above : Math.max(gap, Math.min(below, bounds.height - host.offsetHeight - gap));
      host.style.left = `${Math.round(left)}px`;
      host.style.top = `${Math.round(top)}px`;

      const captionRect = captionSurface.host.getBoundingClientRect();
      const panelRect = host.getBoundingClientRect();
      const overlaps = captionRect.width && captionRect.left < panelRect.right && captionRect.right > panelRect.left &&
        captionRect.top < panelRect.bottom && captionRect.bottom > panelRect.top;
      if (overlaps && top >= captionRect.height + gap * 2) {
        captionSurface.host.style.bottom = `${Math.round(bounds.height - top + gap)}px`;
      }
    }

    function scheduleLayout() {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        layout();
      });
    }

    const resized = new ResizeObserver(scheduleLayout);
    resized.observe(player);
    const changed = new MutationObserver(scheduleLayout);
    changed.observe(player, {attributes: true, attributeFilter: ['class']});
    document.addEventListener('fullscreenchange', scheduleLayout, listen);

    function setToolbar(next) {
      if (next !== activeToolbar || !toolbarSurface.host.isConnected) {
        activeToolbar = next;
        toolbarSurface.host.dataset.placement = next ? 'toolbar' : 'player';
        if (next) {
          const reference = next.querySelector(':scope > .ytp-subtitles-button, :scope > .ytp-settings-button');
          next.insertBefore(toolbarSurface.host, reference);
        } else {
          player.append(toolbarSurface.host);
        }
      }
      scheduleLayout();
    }

    function setOpen(next, restoreFocus = false) {
      if (next === open) return;
      open = next;
      panelSurface.host.hidden = !next;
      trigger.setAttribute('aria-expanded', String(next));
      if (next) {
        layout();
        (listeningOnly ? practice : toggle).focus({preventScroll: true});
      } else if (restoreFocus && trigger.isConnected) {
        trigger.focus({preventScroll: true});
      }
      if (!next) scheduleLayout();
    }

    function setFontScale(next) {
      captionSurface.host.style.setProperty('--dz-font-scale', String(next));
      slider.value = String(next);
      value.textContent = `${Math.round(next * 100)}%`;
    }

    function showCaption(next) {
      cue = next;
      const paired = state.practice || state.mode !== 'bilingual' || Boolean(cue?.original && cue?.translation);
      const show = state.enabled && state.mode !== 'hidden' && paired;
      const sourceText = show && state.mode !== 'translation' ? cue?.original || '' : '';
      const targetText = show && state.mode !== 'original' ? cue?.translation || '' : '';
      const textChanged = original.textContent !== sourceText || translation.textContent !== targetText;
      original.toggleAttribute('hidden', !sourceText);
      translation.toggleAttribute('hidden', !targetText);
      if (original.textContent !== sourceText) original.textContent = sourceText;
      if (translation.textContent !== targetText) translation.textContent = targetText;
      captionSurface.host.toggleAttribute('hidden', !sourceText && !targetText);
      if (open && textChanged) scheduleLayout();
    }

    function update(next) {
      state = {...state, ...next};
      toggle.checked = state.enabled;
      practice.checked = Boolean(state.practice);
      pauseRow.hidden = !state.practice;
      pauseAfter.checked = state.pauseAfterSentence !== false;
      sentenceActions.hidden = !state.practice;
      practiceHint.textContent = state.practiceStatus || '等待读取字幕时间轴。';
      practiceHint.hidden = !state.practice || (state.timed && !state.practiceStatus);
      for (const action of sentenceActions.children) action.disabled = !state.timed;
      trigger.dataset.enabled = String(state.enabled);
      mode.value = state.mode;
      download.disabled = !state.canDownload;
      const text = state.status || (state.loading ? '正在准备字幕…' : '');
      if (status.textContent !== text) status.textContent = text;
      status.hidden = !text;
      setFontScale(state.fontScale);
      showCaption(cue);
      if (open) scheduleLayout();
    }

    for (const host of [toolbarSurface.host, panelSurface.host]) {
      for (const name of ['pointerdown', 'pointerup', 'click', 'dblclick', 'keydown']) {
        host.addEventListener(name, event => event.stopPropagation(), listen);
      }
    }
    trigger.addEventListener('click', () => setOpen(!open), listen);
    close.addEventListener('click', () => setOpen(false, true), listen);
    document.addEventListener('pointerdown', event => {
      if (!open) return;
      const path = event.composedPath();
      if (!path.includes(toolbarSurface.host) && !path.includes(panelSurface.host)) setOpen(false);
    }, {...listen, capture: true});
    document.addEventListener('keydown', event => {
      if (open && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false, true);
      }
    }, {...listen, capture: true});
    toggle.addEventListener('change', () => onToggle(toggle.checked), listen);
    practice.addEventListener('change', () => onPractice(practice.checked), listen);
    pauseAfter.addEventListener('change', () => onPauseAfterSentence(pauseAfter.checked), listen);
    const handledKeys = new Set();
    window.addEventListener('keydown', event => {
      if (!state.enabled || event.defaultPrevented || event.isComposing ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.composedPath()[0];
      if (target !== document.body && target !== document.documentElement && !player.contains(target)) return;
      const control = target === panelSurface.host ? panelSurface.root.activeElement : target;
      if (control?.isContentEditable || control?.closest?.('textarea, select, input:not([type="checkbox"]), [role="textbox"], [role="slider"]')) return;
      const directions = {ArrowLeft: -1, ArrowRight: 1, r: 0, R: 0};
      if (player.classList.contains('ad-showing')) return;
      if (event.key.toLowerCase() === 'v') {
        if (!event.repeat) onModeChange(mode.options[(mode.selectedIndex + 1) % mode.length].value);
      } else if (event.key === ' ' && state.practice && !control?.closest?.('input, select')) {
        if (!event.repeat) onSpace();
      } else {
        if (!state.practice || !state.timed || !Object.hasOwn(directions, event.key)) return;
        if (!event.repeat && !onSentence(directions[event.key])) return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      handledKeys.add(event.code || event.key);
    }, {...listen, capture: true});
    window.addEventListener('keyup', event => {
      if (!handledKeys.delete(event.code || event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, {...listen, capture: true});
    window.addEventListener('blur', () => handledKeys.clear(), listen);
    mode.addEventListener('change', () => onModeChange(mode.value), listen);
    slider.addEventListener('input', () => setFontScale(Number(slider.value)), listen);
    slider.addEventListener('change', () => onFontChange(Number(slider.value)), listen);
    load.addEventListener('click', () => file.click(), listen);
    file.addEventListener('change', () => {
      const picked = file.files?.[0];
      file.value = '';
      if (picked) onLoadFile(picked);
    }, listen);
    download.addEventListener('click', () => onDownload(), listen);

    setToolbar(toolbar);
    update(state);
    return {update, showCaption, setToolbar, destroy() {
      events.abort();
      resized.disconnect();
      changed.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      toolbarSurface.host.remove();
      panelSurface.host.remove();
      captionSurface.host.remove();
    }};
  }

  globalThis.duizhaoYouTubeUI = {create};
})();
