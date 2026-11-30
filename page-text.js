(() => {
  if (globalThis.duizhaoPageText) return;

  const excluded = 'head, script, style, noscript, template, pre, iframe, object, embed, canvas, svg, math, ' +
    'audio, video, datalist, option, optgroup, .ytp-caption-window-container, [hidden], ' +
    '[contenteditable]:not([contenteditable="false"]), [data-duizhao]';
  const prose = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, dt, dd, td, th, [role="paragraph"]';
  const controls = 'a, button, label, summary, [role="button"], [role="link"], [role="menuitem"], ' +
    '[role="menuitemcheckbox"], [role="menuitemradio"], [role="tab"], [role="option"], ' +
    '[role="checkbox"], [role="radio"], [role="switch"]';
  const inlineRegions = `nav, menu, [role="navigation"], [role="menu"], [role="menubar"], [role="toolbar"], [role="tablist"], ${controls}`;
  const sections = 'body, main, article, section, nav, aside, header, footer, fieldset, form, menu, ' +
    'ul, ol, dl, table, thead, tbody, tfoot, tr, colgroup, details, [role="navigation"], [role="menu"], [role="menubar"], [role="toolbar"]';

  const normalize = text => text.replace(/\s+/g, ' ').trim();

  function parentInTree(node) {
    return node.assignedSlot || node.parentElement || node.parentNode?.host || null;
  }

  function isOwn(node) {
    for (let current = node; current; current = current.parentNode || current.host) {
      if (current.nodeType === Node.ELEMENT_NODE && current.hasAttribute('data-duizhao')) return true;
    }
    return false;
  }

  const originalValues = {text: node => node.data, attribute: (node, name) => node.getAttribute(name)};

  function createScan(source = originalValues) {
    return {styles: new WeakMap(), inline: new WeakMap(), visibleText: new WeakMap(),
      range: document.createRange(), roots: new Set([document]), items: [], source};
  }

  function styleOf(element, scan) {
    if (!scan.styles.has(element)) scan.styles.set(element, getComputedStyle(element));
    return scan.styles.get(element);
  }

  function isHidden(element, scan) {
    if (element.matches(excluded)) return true;
    const style = styleOf(element, scan);
    if (style.display === 'none' || style.contentVisibility === 'hidden' || Number(style.opacity) === 0) return true;
    if (style.position === 'absolute' || style.position === 'fixed') {
      const clipped = /^rect\(0px,\s*0px,\s*0px,\s*0px\)$/.test(style.clip) || /^inset\(50%/.test(style.clipPath);
      return clipped || (style.overflow === 'hidden' && element.offsetWidth <= 1 && element.offsetHeight <= 1);
    }
    return false;
  }

  function isInlineRegion(element, scan) {
    if (!element) return false;
    if (!scan.inline.has(element)) {
      scan.inline.set(element, element.matches(inlineRegions) || isInlineRegion(parentInTree(element), scan));
    }
    return scan.inline.get(element);
  }

  function originalText(text) {
    const value = normalize(text);
    return /\p{L}/u.test(value) && !/^(?:https?:\/\/\S+|[a-f0-9]{20,})$/i.test(value) ? value : '';
  }

  function layoutSeparatesChildren(style) {
    return /(?:flex|grid|table)/.test(style.display);
  }

  function canReadText(node, scan, sourceText) {
    const parent = parentInTree(node);
    if (!parent || styleOf(parent, scan).visibility !== 'visible') return false;
    if (!sourceText.trim() || sourceText !== node.data) return true;
    if (!scan.visibleText.has(node)) {
      scan.range.selectNodeContents(node);
      scan.visibleText.set(node, [...scan.range.getClientRects()].some(rect => rect.width > 0 && rect.height > 0));
    }
    return scan.visibleText.get(node);
  }

  function readInline(node, scan, asProse) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = scan.source.text(node);
      if (!canReadText(node, scan, text)) return '';
      if (text) scan.units?.push({node, text, literal: Boolean(parentInTree(node)?.closest('code, kbd, samp'))});
      return text;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || isHidden(node, scan)) return '';
    if (node.localName === 'br') {
      scan.units?.push({text: '\n', literal: true});
      return ' ';
    }
    if (node.localName === 'code' && !asProse) return null;
    if (node.shadowRoot || node.matches('slot, input, select, textarea') ||
        (node.matches(controls) && !(asProse && node.localName === 'a'))) return null;
    const {display, position} = styleOf(node, scan);
    if ((!display.startsWith('inline') && display !== 'contents') || position === 'absolute' || position === 'fixed') return null;
    if (!asProse && node.children.length === 0 && [...node.childNodes].every(child => child.nodeType === Node.TEXT_NODE) &&
        /^\s*[\p{N}\p{P}\p{S}]+\s*$/u.test([...node.childNodes].map(scan.source.text).join(''))) return null;
    let text = '';
    for (const child of node.childNodes) {
      const part = readInline(child, scan, asProse);
      if (part === null) return null;
      text += part;
    }
    return text;
  }

  function readGroup(element, scan, asProse) {
    let text = '';
    for (const node of element.childNodes) {
      const part = readInline(node, scan, asProse);
      if (part === null) return '';
      text += part;
    }
    return originalText(text);
  }

  function modeFor(element, scan) {
    const style = styleOf(element, scan);
    if (isInlineRegion(element, scan)) return 'inline';
    if (element.matches(prose)) return 'block';
    const parent = parentInTree(element);
    const parentStyle = parent && styleOf(parent, scan);
    const flexRow = box => box?.display.includes('flex') && box.flexDirection.startsWith('row');
    return style.display.startsWith('inline') || style.display === 'contents' || flexRow(style) || flexRow(parentStyle)
      ? 'inline' : 'block';
  }

  function nativeSource(element, source) {
    if (element.localName === 'select') {
      const option = !element.multiple && element.size <= 1 && element.selectedOptions[0];
      if (option) return {node: option, attribute: 'label', text: source.attribute(option, 'label') ?? option.textContent};
      return null;
    }
    if (element.matches('input[type="button" i], input[type="submit" i], input[type="reset" i]')) {
      return {node: element, attribute: 'value', text: source.attribute(element, 'value') || '',
        preserveValue: element.type === 'submit'};
    }
    if (element.matches(':placeholder-shown')) {
      return {node: element, attribute: 'placeholder', text: source.attribute(element, 'placeholder') || ''};
    }
    return null;
  }

  function walkChildren(container, scan) {
    const assigned = container.localName === 'slot' ? container.assignedNodes({flatten: true}) : null;
    const nodes = assigned?.length ? assigned : container.childNodes;
    const mergeRuns = container.nodeType === Node.ELEMENT_NODE && !isInlineRegion(container, scan) &&
      !layoutSeparatesChildren(styleOf(container, scan));
    let parts = [];
    let raw = '';

    function flush() {
      const original = originalText(raw);
      if (original) {
        const first = parts[0];
        const element = first.nodeType === Node.ELEMENT_NODE ? first : parentInTree(first);
        scan.items.push({key: first, element, original, mode: modeFor(element, scan), after: parts.at(-1), parts, asProse: allowProse});
      }
      parts = [];
      raw = '';
    }

    const allowProse = container.nodeType === Node.ELEMENT_NODE && container.matches(prose);
    for (const node of nodes) {
      if (node.nodeType === Node.TEXT_NODE || (mergeRuns && parts.length)) {
        const piece = readInline(node, scan, allowProse);
        if (piece !== null) {
          if (piece) {
            if (piece.trim() || parts.length) {
              parts.push(node);
              raw += piece;
            }
            if (!mergeRuns) flush();
          }
          continue;
        }
      }
      flush();
      if (node.nodeType === Node.ELEMENT_NODE) walkElement(node, scan);
    }
    flush();
  }

  function walkElement(element, scan) {
    if (isHidden(element, scan)) return;
    if (element.shadowRoot) {
      scan.roots.add(element.shadowRoot);
      walkChildren(element.shadowRoot, scan);
      return;
    }
    if (element.localName === 'slot') {
      walkChildren(element, scan);
      return;
    }
    if (element.localName === 'details' && !element.open) {
      const summary = [...element.children].find(child => child.localName === 'summary');
      if (summary) walkElement(summary, scan);
      return;
    }
    if (element.matches('input, textarea, select')) {
      if (styleOf(element, scan).visibility === 'visible') {
        const original = originalText(nativeSource(element, scan.source)?.text || '');
        if (original) scan.items.push({key: element, element, original, mode: 'inline', after: element, native: true});
      }
      return;
    }
    if (element.localName === 'code') return;

    const asProse = element.matches(prose) && !isInlineRegion(element, scan);
    const hasDirectText = [...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && scan.source.text(node).trim());
    const childStylesMatter = layoutSeparatesChildren(styleOf(element, scan)) && element.childElementCount > 0;
    const anchoredLabel = !hasDirectText && !element.matches('p, blockquote, [role="paragraph"]') &&
      [...element.children].some(child => child.matches(controls));
    if (!element.matches(sections) && !childStylesMatter && !anchoredLabel && (asProse || hasDirectText)) {
      const original = readGroup(element, scan, asProse);
      if (original) {
        scan.items.push({key: element, element, original, mode: modeFor(element, scan), asProse});
        return;
      }
    }
    walkChildren(element, scan);
  }

  function isCurrent(item, source) {
    const {element, original, after, parts, asProse, native} = item;
    if (!element.isConnected || (after && !after.isConnected)) return false;
    const scan = createScan(source);
    let child = element;
    for (let current = element; current; current = parentInTree(current)) {
      if (isHidden(current, scan)) return false;
      if (current.localName === 'details' && !current.open && child.localName !== 'summary') return false;
      child = current;
    }
    if (native) return styleOf(element, scan).visibility === 'visible' && originalText(nativeSource(element, scan.source)?.text || '') === original;
    if (!parts) return readGroup(element, scan, asProse) === original;
    if (!parts.every(node => node.isConnected && node.parentNode === after.parentNode)) return false;
    return originalText(parts.map(node => readInline(node, scan, asProse) || '').join('')) === original;
  }

  function sourceUnits(item, source) {
    const scan = createScan(source);
    if (item.native) {
      const unit = nativeSource(item.element, scan.source);
      return unit ? [unit] : [];
    }
    scan.units = [];
    for (const node of item.parts || item.element.childNodes) readInline(node, scan, item.asProse);
    return scan.units;
  }

  function collect(source) {
    const scan = createScan(source);
    if (document.body && !isHidden(document.documentElement, scan)) walkElement(document.body, scan);
    return {items: scan.items, roots: [...scan.roots]};
  }

  globalThis.duizhaoPageText = {collect, isCurrent, isOwn, sourceUnits};
})();
