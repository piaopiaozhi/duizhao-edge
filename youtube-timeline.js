(() => {
  if (globalThis.duizhaoYouTubeTimeline) return;

  const pauseSeconds = 0.75;
  const maximumCueSeconds = 7.2;
  const maximumCueWidth = 132;
  const entities = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', lrm: '\u200e', rlm: '\u200f'};
  const jsonOffsets = new WeakMap();
  const compactScript = '[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Thai}\\p{Script=Lao}\\p{Script=Khmer}\\p{Script=Myanmar}]';
  const compactEnd = new RegExp(compactScript + '$', 'u');
  const compactStart = new RegExp('^' + compactScript, 'u');
  const wideGlyph = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
  const abbreviation = /(?:^|\s)(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|e\.g|i\.e)\.[”’"'）)\]】»]*$/i;

  function normalize(text) {
    return text.replace(/[\0\u200b\ufeff]/g, '').replace(/\s+/gu, ' ').trim();
  }

  function decodeEntities(text) {
    return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, code) => {
      if (!code.startsWith('#')) return Object.hasOwn(entities, code.toLowerCase()) ? entities[code.toLowerCase()] : entity;
      const hex = code[1].toLowerCase() === 'x';
      const point = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
      return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
        ? String.fromCodePoint(point) : entity;
    });
  }

  function parseJson3(text) {
    let data;
    try {
      data = JSON.parse(text.replace(/^\)\]\}'[^\n]*\n/, ''));
    } catch {
      throw new Error('无法读取 YouTube 字幕数据。');
    }
    if (!Array.isArray(data?.events)) throw new Error('YouTube 字幕缺少时间轴。');

    const cues = [];
    for (let index = 0; index < data.events.length; index += 1) {
      const event = data.events[index];
      if (!Array.isArray(event?.segs) || !Number.isFinite(event.tStartMs) || event.tStartMs < 0) continue;
      const start = event.tStartMs / 1000;
      const next = data.events[index + 1]?.tStartMs;
      const end = Number.isFinite(event.dDurationMs) && event.dDurationMs > 0
        ? start + event.dDurationMs / 1000
        : Number.isFinite(next) && next > event.tStartMs ? next / 1000 : start + 2;
      let raw = '';
      const markers = [];
      for (const segment of event.segs) {
        if (typeof segment?.utf8 !== 'string') continue;
        if (Number.isFinite(segment.tOffsetMs)) {
          const time = start + segment.tOffsetMs / 1000;
          if (time >= start && time < end) {
            const offset = normalize(raw).length + (/\S\s+$/.test(raw) && /\S/.test(segment.utf8) ? 1 : 0);
            markers.push({offset, time});
          }
        }
        raw += segment.utf8;
      }
      const cueText = normalize(raw);
      if (!cueText) continue;
      const cue = {start, end, text: cueText};
      if (markers.length) jsonOffsets.set(cue, markers);
      cues.push(cue);
    }
    return cues;
  }

  function parseXml(text) {
    const xml = new DOMParser().parseFromString(text, 'application/xml');
    if (xml.querySelector('parsererror') || !xml.documentElement?.matches('transcript, timedtext')) {
      throw new Error('无法读取 XML 字幕。');
    }
    const numberAttribute = (node, key) => {
      const number = node.getAttribute(key);
      return number === null || number === '' ? NaN : Number(number);
    };
    const parsed = [];
    for (const node of xml.querySelectorAll('transcript > text, timedtext body > p')) {
      const transcript = node.localName === 'text';
      const start = numberAttribute(node, transcript ? 'start' : 't') / (transcript ? 1 : 1000);
      const duration = numberAttribute(node, transcript ? 'dur' : 'd') / (transcript ? 1 : 1000);
      for (const breakNode of node.querySelectorAll('br')) breakNode.replaceWith(' ');
      const cueText = normalize(decodeEntities(node.textContent));
      if (Number.isFinite(start) && start >= 0 && cueText) parsed.push({start, duration, text: cueText});
    }
    return parsed.map(({start, duration, text: cueText}, index) => {
      const next = parsed[index + 1]?.start;
      const end = Number.isFinite(duration) && duration > 0 ? start + duration : next > start ? next : start + 2;
      return {start, end, text: cueText};
    });
  }

  function timestampSeconds(value) {
    const [second, minute, hour = '0'] = value.replace(',', '.').split(':').reverse();
    const minutes = Number(minute);
    const seconds = Number(second);
    return minutes < 60 && seconds < 60 ? Number(hour) * 3600 + minutes * 60 + seconds : NaN;
  }

  function parseCueFile(text, format) {
    const normalized = text.replace(/\r\n?/g, '\n').trimStart();
    const vtt = /^WEBVTT(?:[ \t].*)?(?:\n|$)/.test(normalized);
    if (format === 'vtt' && !vtt) throw new Error('VTT 字幕应以 WEBVTT 开头。');
    const stamp = '((?:\\d+:)?\\d{1,2}:\\d{2}[.,]\\d{3})';
    const timingPattern = new RegExp('^\\s*' + stamp + '\\s*-->\\s*' + stamp + '(?:[ \\t].*)?$');
    const cues = [];
    for (const block of normalized.split(/\n[ \t]*\n+/)) {
      if (/^(?:WEBVTT|NOTE|STYLE|REGION)(?:[\s]|$)/.test(block)) continue;
      const lines = block.split('\n');
      const timingIndex = timingPattern.test(lines[0]) ? 0 : 1;
      const timing = lines[timingIndex]?.match(timingPattern);
      if (!timing) continue;
      const start = timestampSeconds(timing[1]);
      const end = timestampSeconds(timing[2]);
      const cueText = normalize(decodeEntities(lines.slice(timingIndex + 1).join('\n')
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<\/?(?:b|i|u|s|font|ruby|rt|v|lang|c)(?=[.\s>])[^>]*>|<\d{2,}:\d{2}(?::\d{2})?\.\d{3}>/gi, '')
        .replace(/\{\\[^}\n]*\}/g, '')));
      if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start && cueText) {
        cues.push({start, end, text: cueText});
      }
    }
    if (!cues.length && !vtt && normalized.trim()) throw new Error('字幕文件中没有可用的时间轴。');
    return cues;
  }

  function parseTimedText(text, format) {
    if (typeof text !== 'string') throw new Error('字幕数据格式不正确。');
    const clean = text.replace(/^\ufeff/, '').trim();
    if (!clean) return [];
    if (format === 'json3' || (!format && /^(?:\{|\)\]\}')/.test(clean))) return parseJson3(clean);
    if (['xml', 'srv1', 'srv2', 'srv3'].includes(format) || (!format && clean.startsWith('<'))) return parseXml(clean);
    if (!format || format === 'vtt' || format === 'srt') return parseCueFile(clean, format);
    throw new Error('不支持这种字幕格式。');
  }

  function segmenterFor(language, granularity) {
    try {
      return new Intl.Segmenter(language || undefined, {granularity});
    } catch {
      return new Intl.Segmenter(undefined, {granularity});
    }
  }

  function captionWidth(text) {
    // Han characters and most neighboring scripts occupy about twice the width of Latin letters.
    let size = 0;
    for (const character of text) size += wideGlyph.test(character) ? 2 : 1;
    return size;
  }

  function endsSentence(text) {
    if (!/[.!?…。！？؟।॥][”’"'）)\]】»]*$/u.test(text)) return false;
    return !abbreviation.test(text);
  }

  function joinText(first, last) {
    return first + (/^[,.!?;:，。！？、；：）)\]】]/u.test(last) ||
      (compactEnd.test(first) && compactStart.test(last)) ? '' : ' ') + last;
  }

  function sentenceParts(text, maximumWidth, sentences, words) {
    const groups = [];
    for (const {segment, index} of sentences.segment(text)) {
      const previous = groups.at(-1);
      if (previous && abbreviation.test(previous.segment.trimEnd())) previous.segment += segment;
      else groups.push({segment, index});
    }
    const parts = [];
    for (const segment of groups) {
      const visible = segment.segment.trim();
      if (!visible) continue;
      const base = segment.index + segment.segment.indexOf(visible);
      let start = 0;
      let previous = 0;
      let clause = 0;
      for (const boundary of words.segment(visible)) {
        if (!boundary.isWordLike) continue;
        const index = boundary.index;
        if (index <= start) continue;
        const preceding = visible.slice(start, index).trimEnd();
        if (captionWidth(preceding) > maximumWidth && previous > start) {
          const cut = clause > start ? clause : previous;
          parts.push({offset: base + start, text: visible.slice(start, cut).trimEnd()});
          start = cut;
          clause = 0;
        }
        if (/[,;:—，；：、]$/u.test(visible.slice(start, index).trimEnd()) &&
            captionWidth(visible.slice(start, index).trimEnd()) >= maximumWidth * .58) {
          clause = index;
        }
        previous = index;
      }
      if (captionWidth(visible.slice(start)) > maximumWidth && previous > start) {
        const cut = clause > start ? clause : previous;
        parts.push({offset: base + start, text: visible.slice(start, cut).trimEnd()});
        start = cut;
      }
      parts.push({offset: base + start, text: visible.slice(start).trimEnd()});
    }
    return parts.filter(part => part.text);
  }

  function rollingOffset(previous, cue, words) {
    if (!previous || cue.start >= previous.end - .04) return 0;
    if (previous.text === cue.text) return cue.text.length;
    const tokens = text => [...words.segment(text)].filter(item => item.isWordLike);
    const first = tokens(previous.text);
    const next = tokens(cue.text);
    for (let length = Math.min(first.length, next.length, 32); length > 0; length -= 1) {
      if (length === 1 && previous.end - cue.start < .42) break;
      if (next.slice(0, length).every((item, index) =>
        item.segment.toLowerCase() === first[first.length - length + index].segment.toLowerCase())) {
        return next[length]?.index ?? cue.text.length;
      }
    }
    return 0;
  }

  function timeAtOffset(cue, offset) {
    if (offset <= 0) return cue.start;
    if (offset >= cue.text.length) return cue.end;
    const markers = jsonOffsets.get(cue);
    if (!markers?.length) return cue.start + (cue.end - cue.start) * offset / cue.text.length;
    let left = {offset: 0, time: cue.start};
    for (const right of [...markers, {offset: cue.text.length, time: cue.end}]) {
      if (right.offset <= left.offset || right.time < left.time) continue;
      if (offset <= right.offset) {
        return left.time + (right.time - left.time) * (offset - left.offset) / (right.offset - left.offset);
      }
      left = right;
    }
    return cue.end;
  }

  function buildTimeline(cues, language) {
    if (!Array.isArray(cues) || !cues.length) return [];
    const words = segmenterFor(language, 'word');
    const sentences = segmenterFor(language, 'sentence');
    const sorted = cues.filter(cue => cue && Number.isFinite(cue.start) && Number.isFinite(cue.end) &&
      cue.start >= 0 && cue.end > cue.start && typeof cue.text === 'string' && normalize(cue.text))
      .sort((first, second) => first.start - second.start || first.end - second.end);
    const fragments = [];
    let previous;

    for (const raw of sorted) {
      const normalized = normalize(raw.text);
      const cue = normalized === raw.text ? raw : {...raw, text: normalized};
      const offset = rollingOffset(previous, cue, words);
      previous = cue;
      if (offset >= cue.text.length) {
        const last = fragments.at(-1);
        if (last?.end >= cue.start) last.end = Math.max(last.end, Math.min(last.start + maximumCueSeconds, cue.end));
        continue;
      }
      const visible = cue.text.slice(offset);
      const duration = cue.end - timeAtOffset(cue, offset);
      const width = Math.min(maximumCueWidth, Math.max(24, Math.ceil(captionWidth(visible) * maximumCueSeconds / duration)));
      const pieces = sentenceParts(visible, width, sentences, words);
      for (let index = 0; index < pieces.length; index += 1) {
        const piece = pieces[index];
        const start = timeAtOffset(cue, offset + piece.offset);
        const nextOffset = index + 1 < pieces.length ? offset + pieces[index + 1].offset : cue.text.length;
        const end = Math.min(start + maximumCueSeconds, timeAtOffset(cue, nextOffset));
        if (end > start) fragments.push({start, end, text: piece.text, breakAfter: index + 1 < pieces.length});
      }
    }
    fragments.sort((first, second) => first.start - second.start || first.end - second.end);

    const result = [];
    let pending;
    function flush() {
      if (!pending) return;
      const last = result.at(-1);
      if (last && last.end > pending.start) {
        if (last.start === pending.start) result.pop();
        else last.end = pending.start;
      }
      result.push(pending);
      pending = undefined;
    }

    for (const {start, end, text, breakAfter} of fragments) {
      const speaker = /^(?:>>|[-–—]\s)/.test(text);
      const sound = /^(?:\[[^\]]+\]|\([^()]+\)|[♫♪].*)$/u.test(text);
      const combined = pending ? joinText(pending.text, text) : text;
      if (pending && (speaker || sound || start - pending.end >= pauseSeconds ||
        Math.max(end, pending.end) - pending.start > maximumCueSeconds || captionWidth(combined) > maximumCueWidth)) {
        flush();
      }
      if (pending) {
        pending.text = combined;
        pending.end = Math.max(pending.end, end);
      } else {
        pending = {start, end, text};
      }
      if (sound || endsSentence(text) || breakAfter) flush();
    }
    flush();
    return result;
  }

  function activeIndex(cues, time) {
    if (!Number.isFinite(time)) return -1;
    let low = 0;
    let high = cues.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (cues[middle].start <= time) low = middle + 1;
      else high = middle;
    }
    const index = low - 1;
    return index >= 0 && time < cues[index].end ? index : -1;
  }

  function firstAtOrAfter(cues, time) {
    let low = 0;
    let high = cues.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (cues[middle].start < time) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  function createLiveBuffer(language) {
    const words = segmenterFor(language, 'word');
    const sentences = segmenterFor(language, 'sentence');
    const tokens = text => [...words.segment(text)].filter(part => part.isWordLike);
    let snapshot = '';
    let observed = '';
    let pending = '';
    let start = 0;
    let changed = 0;

    function follow(next) {
      if (!snapshot) return pending ? joinText(pending, next) : next;
      if (next.startsWith(snapshot)) return normalize(pending + next.slice(snapshot.length));
      if (snapshot.startsWith(next)) {
        return pending.endsWith(snapshot) ? pending.slice(0, -snapshot.length) + next : pending;
      }
      const earlier = tokens(snapshot);
      const later = tokens(next);
      let common = 0;
      while (common < earlier.length && common < later.length &&
        earlier[common].segment.toLowerCase() === later[common].segment.toLowerCase()) common += 1;
      if (common >= 2 && common >= earlier.length - 1 && pending.endsWith(snapshot)) {
        return pending.slice(0, -snapshot.length) + next;
      }
      for (let length = Math.min(earlier.length, later.length, 24); length > 0; length -= 1) {
        if (!later.slice(0, length).every((part, index) =>
          part.segment.toLowerCase() === earlier[earlier.length - length + index].segment.toLowerCase())) continue;
        const earlierLast = earlier.at(-1);
        const laterLast = later[length - 1];
        const alreadySeen = snapshot.slice(earlierLast.index + earlierLast.segment.length);
        let tail = next.slice(laterLast.index + laterLast.segment.length);
        if (alreadySeen && tail.startsWith(alreadySeen)) tail = tail.slice(alreadySeen.length);
        return normalize(pending + tail);
      }
      return pending ? joinText(pending, next) : next;
    }

    return {
      push(text, time, now) {
        const next = normalize(text).slice(0, 900);
        if (next !== observed) {
          if (next && next !== snapshot) {
            if (!pending) start = time;
            pending = follow(next);
            snapshot = next;
          }
          changed = now;
          observed = next;
        }
        if (!next && !pending && now - changed >= 1450) snapshot = '';
        if (!pending || !/[\p{L}\p{N}]/u.test(pending)) return [];
        const parts = sentenceParts(pending, maximumCueWidth, sentences, words);
        const last = parts.at(-1);
        if (!last) return [];
        const enoughWords = tokens(last.text).length >= 3;
        const settled = endsSentence(last.text) || (enoughWords && (now - changed >= 1250 || time - start >= 5));
        const ready = settled ? parts : parts.slice(0, -1);
        if (!ready.length) return [];
        const end = Math.max(start + .15, time);
        const interval = (end - start) / parts.length;
        const output = ready.map((part, index) => ({text: part.text, start: start + index * interval,
          end: start + (index + 1) * interval})).filter(part => /[\p{L}\p{N}]/u.test(part.text));
        pending = settled ? '' : last.text;
        start += ready.length * interval;
        return output;
      },
    };
  }

  function srtTimestamp(milliseconds) {
    const hours = Math.floor(milliseconds / 3600000);
    const minutes = Math.floor(milliseconds / 60000) % 60;
    const seconds = Math.floor(milliseconds / 1000) % 60;
    return [hours, minutes, seconds].map(value => String(value).padStart(2, '0')).join(':') + ',' +
      String(milliseconds % 1000).padStart(3, '0');
  }

  function srtText(text) {
    return text.replace(/\r\n?/g, '\n').replace(/\0/g, '').split('\n').map(line => line.trim()).filter(Boolean)
      .join('\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  }

  function toSrt(cues, translations) {
    const result = [];
    for (const cue of cues) {
      const translation = translations.get(cue.text);
      if (typeof translation !== 'string' || !translation.trim()) continue;
      const start = Math.round(cue.start * 1000);
      const end = Math.max(start + 1, Math.round(cue.end * 1000));
      result.push([String(result.length + 1), srtTimestamp(start) + ' --> ' + srtTimestamp(end),
        srtText(cue.text), srtText(translation)].join('\n'));
    }
    return result.length ? result.join('\n\n') + '\n' : '';
  }

  globalThis.duizhaoYouTubeTimeline = {parseTimedText, buildTimeline, activeIndex, firstAtOrAfter, createLiveBuffer, toSrt};
})();
