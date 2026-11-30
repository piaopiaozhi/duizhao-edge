(() => {
  if (globalThis.duizhaoControlLabel) return;

  const attribute = 'data-duizhao-submit-label';
  const controls = new Map();
  const styledRoots = new WeakSet();
  const mask = new CSSStyleSheet();
  mask.replaceSync(`input[${attribute}] { -webkit-text-fill-color: transparent !important; text-shadow: none !important; }`);
  const captionStyle = new CSSStyleSheet();
  captionStyle.replaceSync(`
    :host { all: initial; box-sizing: border-box; position: fixed; z-index: 2147483645; pointer-events: none;
      display: flex; align-items: center; }
    :host([hidden]) { display: none !important; }
    span { width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  `);
  const clipped = /^(?:auto|scroll|hidden|clip)$/;
  const fontProperties = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'wordSpacing',
    'lineHeight', 'textTransform', 'textAlign', 'direction'];
  const sides = ['Top', 'Right', 'Bottom', 'Left'];
  const mutationsToWatch = {subtree: true, childList: true, attributes: true,
    attributeFilter: ['class', 'style', 'hidden', 'disabled', 'open', 'name', 'type', 'value']};
  let events;
  let frame;

  function installMask(control) {
    const root = control.getRootNode();
    if (!styledRoots.has(root)) {
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, mask];
      styledRoots.add(root);
    }
  }

  function visibleBounds(control, rect) {
    let left = Math.max(0, rect.left);
    let top = Math.max(0, rect.top);
    let right = Math.min(innerWidth, rect.right);
    let bottom = Math.min(innerHeight, rect.bottom);
    for (let parent = control; parent; parent = parent.assignedSlot || parent.parentElement || parent.getRootNode().host) {
      const style = getComputedStyle(parent);
      if (Number(style.opacity) === 0 || style.contentVisibility === 'hidden') return null;
      if (parent !== control && parent !== document.documentElement &&
          (clipped.test(style.overflowX) || clipped.test(style.overflowY))) {
        const bounds = parent.getBoundingClientRect();
        if (clipped.test(style.overflowX)) {
          left = Math.max(left, bounds.left + parent.clientLeft);
          right = Math.min(right, bounds.left + parent.clientLeft + parent.clientWidth);
        }
        if (clipped.test(style.overflowY)) {
          top = Math.max(top, bounds.top + parent.clientTop);
          bottom = Math.min(bottom, bounds.top + parent.clientTop + parent.clientHeight);
        }
      }
    }
    return right > left && bottom > top ? [top - rect.top, rect.right - right, rect.bottom - bottom, left - rect.left] : null;
  }

  function isCovered(control, rect, clip) {
    const x = rect.left + (rect.width + clip[3] - clip[1]) / 2;
    const y = rect.top + (rect.height + clip[0] - clip[2]) / 2;
    let hit = document.elementFromPoint(x, y);
    while (hit?.shadowRoot) {
      const inner = hit.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === hit) break;
      hit = inner;
    }
    return hit !== control;
  }

  function position(control, entry) {
    if (!control.isConnected || control.type !== 'submit' || control.value !== entry.value) {
      hide(control);
      return;
    }
    const {host, text} = entry;
    const parent = document.fullscreenElement || document.documentElement;
    if (document.fullscreenElement && !parent.contains(control)) {
      host.hidden = true;
      return;
    }
    const style = getComputedStyle(control);
    const rect = control.getBoundingClientRect();
    const clip = style.visibility === 'visible' && rect.width && rect.height && visibleBounds(control, rect);
    host.hidden = !clip || (style.pointerEvents !== 'none' && isCovered(control, rect, clip));
    if (host.hidden) return;
    if (host.parentElement !== parent) parent.append(host);
    Object.assign(host.style, {left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`,
      height: `${rect.height}px`, clipPath: `inset(${clip.map(value => `${value}px`).join(' ')})`,
      padding: sides.map(side => `${(parseFloat(style[`padding${side}`]) || 0) +
        (parseFloat(style[`border${side}Width`]) || 0)}px`).join(' ')});
    for (const property of fontProperties) text.style[property] = style[property];
    text.style.color = entry.fill || style.color;
    text.style.textShadow = entry.shadow;
  }

  function schedule() {
    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      controls.forEach((entry, control) => position(control, entry));
    });
  }

  const resize = new ResizeObserver(schedule);
  const intersects = new IntersectionObserver(schedule);
  const mutations = new MutationObserver(records => {
    if (records.some(record => !record.target.closest?.('[data-duizhao]') &&
        (record.type !== 'childList' || [...record.addedNodes, ...record.removedNodes]
          .some(node => !node.hasAttribute?.('data-duizhao'))))) schedule();
  });

  function show(control, translated) {
    if (!control.isConnected || control.localName !== 'input' || control.type !== 'submit' || !translated.trim()) return false;
    installMask(control);
    let entry = controls.get(control);
    if (entry && control.value !== entry.value) {
      hide(control);
      entry = undefined;
    }
    if (!entry) {
      const style = getComputedStyle(control);
      const fill = style.webkitTextFillColor === style.color ? '' : style.webkitTextFillColor;
      const shadow = style.textShadow;
      control.setAttribute(attribute, '');
      if (getComputedStyle(control).webkitTextFillColor !== 'rgba(0, 0, 0, 0)') {
        control.removeAttribute(attribute);
        return false;
      }
      const host = document.createElement('span');
      host.dataset.duizhao = 'submit-label';
      host.setAttribute('aria-hidden', 'true');
      const root = host.attachShadow({mode: 'closed'});
      root.adoptedStyleSheets = [captionStyle];
      const text = document.createElement('span');
      root.append(text);
      entry = {host, text, fill, shadow, value: control.value};
      controls.set(control, entry);
      resize.observe(control);
      intersects.observe(control);
      if (!events) {
        events = new AbortController();
        const options = {signal: events.signal};
        window.addEventListener('scroll', schedule, {...options, passive: true, capture: true});
        window.addEventListener('resize', schedule, options);
        document.addEventListener('fullscreenchange', schedule, options);
        document.addEventListener('toggle', schedule, {...options, capture: true});
        mutations.observe(document.documentElement, mutationsToWatch);
      }
      if (control.getRootNode() !== document) mutations.observe(control.getRootNode(), mutationsToWatch);
    }
    entry.text.textContent = translated;
    position(control, entry);
    return controls.has(control);
  }

  function hide(control) {
    const entry = controls.get(control);
    if (!entry) return;
    controls.delete(control);
    control.removeAttribute(attribute);
    entry.host.remove();
    resize.unobserve(control);
    intersects.unobserve(control);
    if (!controls.size) {
      events?.abort();
      events = undefined;
      mutations.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    }
  }

  globalThis.duizhaoControlLabel = {show, hide};
})();
