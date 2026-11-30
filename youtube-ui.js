(() => {
  if (globalThis.duizhaoYouTubeUI) return;

  const toolbarStyles = new CSSStyleSheet();
  toolbarStyles.replaceSync(`
    :host { all: initial; display: inline-flex; flex: none; align-self: stretch; align-items: center; }
    :host([data-placement='player']) { position: absolute; z-index: 71; inset: 10px 10px auto auto; }
    button { box-sizing: border-box; display: grid; place-items: center; width: var(--dz-control-width, 42px); height: 36px;
      border: 0; padding: 0; background: transparent; cursor: pointer; }
    button:focus-visible { outline: 2px solid #a6e0c8; outline-offset: -2px; border-radius: 7px; }
    span { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 7px;
      color: #f4fbf7; border: 1px solid #c9e4d5; background: #173c30e8;
      font: 750 15px/1 system-ui, 'Microsoft YaHei UI', sans-serif; box-shadow: 0 1px 7px #0005; }
    button[data-enabled='true'] span { color: #0f2c21; background: #a8e2c4; border-color: #a8e2c4; }
    button:hover span, button[aria-expanded='true'] span { box-shadow: 0 0 0 3px #b0e0cb61; }
  `);

  const panelStyles = new CSSStyleSheet();
  panelStyles.replaceSync(`
    :host { all: initial; position: absolute; z-index: 72; display: block; width: min(298px, calc(100% - 16px));
      color: #152d25; font: 14px/1.45 system-ui, 'Microsoft YaHei UI', sans-serif; }
    :host([hidden]), [hidden] { display: none !important; }
    *, *::before, *::after { box-sizing: border-box; }
    .dialog { padding: 12px 14px 14px; border: 1px solid #ccded4; border-radius: 12px;
      background: #f8fdf9; box-shadow: 0 8px 28px #091e1560; overflow: auto;
      overscroll-behavior: contain; max-height: var(--dz-panel-height, 320px); }
    header { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 7px; }
    h2 { font-size: 15px; margin: 0; font-weight: 740; }
    button, select, input { font: inherit; color: inherit; }
    button, select { cursor: pointer; }
    button { border: 1px solid #bfd3c7; background: #e7f3eb; border-radius: 7px; }
    button:hover:not(:disabled) { background: #d7ecdf; }
    button:disabled { cursor: default; color: #577269; opacity: .72; }
    :focus-visible { outline: 2px solid #207a59; outline-offset: 2px; }
    .close { width: 25px; height: 25px; padding: 0; font-size: 17px; line-height: 1; }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 10px;
      min-height: 34px; border-top: 1px solid #e4ece6; }
    input { margin: 0; accent-color: #1c7656; }
    input[type='checkbox'] { width: 17px; height: 17px; }
    select { min-width: 100px; max-width: 150px; padding: 3px 4px;
      border-radius: 5px; border: 1px solid #bfd3c7; background: #fff; }
    .size { display: flex; justify-content: end; align-items: center; gap: 7px; }
    .size input { min-width: 0; width: min(105px, 28vw); }
    output { font-size: 12px; color: #436658; min-width: 3.3em; text-align: end; }
    .actions { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 9px; }
    .actions button { flex: 1 1 auto; padding: 5px 8px; font-size: 12px; }
    .status { color: #436658; font-size: 12px; margin: 9px 0 0; overflow-wrap: anywhere; }
  `);

  const captionStyles = new CSSStyleSheet();
  captionStyles.replaceSync(`
    :host { all: initial; position: absolute; z-index: 56; left: 50%; transform: translateX(-50%);
      display: block; width: max-content; max-width: min(88%, 51em); pointer-events: none;
      color: #f4f9f6; font: 520 calc(var(--dz-base-size, 20px) * var(--dz-font-scale, 1))/1.34
        system-ui, 'Microsoft YaHei UI', sans-serif; }
    :host([hidden]), [hidden] { display: none !important; }
    .caption { box-sizing: border-box; border-radius: .45em; border-inline-start: .15em solid #51b98d;
      background: #101714eb; padding: .27em .63em .31em; text-align: center;
      text-shadow: 0 1px 2px #0007; overflow-wrap: anywhere; white-space: pre-wrap; }
    p { margin: 0; }
    .translation { color: #c5f5db; }
    .original:not([hidden]) + .translation:not([hidden]) { margin-top: .11em; }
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

  function create({player, toolbar, onToggle, onModeChange, onFontChange, onLoadFile, onDownload}) {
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
    trigger.title = '对照译 · 视频字幕';
    trigger.setAttribute('aria-label', trigger.title);
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.append(element('span', '', '译'));
    toolbarSurface.root.append(trigger);

    const dialog = element('section', 'dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-labelledby', 'title');
    const header = element('header');
    const title = element('h2', '', '视频字幕');
    title.id = 'title';
    const close = button('×', 'close');
    close.setAttribute('aria-label', '关闭字幕设置');
    header.append(title, close);

    const toggleRow = element('label', 'row');
    const toggle = element('input');
    toggle.type = 'checkbox';
    toggleRow.append(element('span', '', '显示对照译字幕'), toggle);

    const modeRow = element('label', 'row');
    const mode = element('select');
    for (const [value, label] of [['bilingual', '双语'], ['original', '仅原文'], ['translation', '仅译文']]) {
      const option = element('option', '', label);
      option.value = value;
      mode.append(option);
    }
    modeRow.append(element('span', '', '显示方式'), mode);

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
    dialog.append(header, toggleRow, modeRow, fontRow, actions, status);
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
        toggle.focus({preventScroll: true});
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
      const paired = state.mode !== 'bilingual' || Boolean(cue?.original && cue?.translation);
      const show = state.enabled && paired;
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
