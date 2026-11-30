"use strict";

const previewPageSize = 24;
const maximumBatchCharacters = 4600;
const maximumBatchItems = 20;

const subtitleEntities = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", lrm: "\u200e", rlm: "\u200f",
};

function plainCueText(text) {
  return text
    .replace(/<\/?(?:b|i|u|s|font|ruby|rt|v|lang|c)(?=[.\s>])[^>]*>|<\d{2,}:\d{2}(?::\d{2})?\.\d{3}>/gi, "")
    .replace(/\{\\[^}\n]*\}/g, "")
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, code) => {
      if (!code.startsWith("#")) return Object.hasOwn(subtitleEntities, code) ? subtitleEntities[code] : entity;
      const point = code[1].toLowerCase() === "x"
        ? Number.parseInt(code.slice(2), 16)
        : Number.parseInt(code.slice(1), 10);
      return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
        ? String.fromCodePoint(point)
        : entity;
    })
    .trim();
}

function parseCaptions(text, filename) {
  const bom = text.startsWith("\ufeff") ? "\ufeff" : "";
  const lineEnding = text.match(/\r\n|\n|\r/)?.[0] ?? "\n";
  const lines = text.slice(bom.length).split(/\r\n|\n|\r/);
  const isVtt = /^WEBVTT(?:[ \t].*)?$/.test(lines[0]);
  if (!isVtt && /\.vtt$/i.test(filename)) {
    throw new Error("WebVTT 文件必须以 WEBVTT 开头。请检查文件格式或编码。");
  }

  const stamp = isVtt ? "(?:\\d{2,}:)?\\d{2}:\\d{2}\\.\\d{3}" : "\\d{1,}:\\d{2}:\\d{2}[,.]\\d{3}";
  const spacing = isVtt ? "[ \\t]+" : "[ \\t]*";
  const timingPattern = new RegExp(`^[ \\t]*(${stamp})${spacing}-->${spacing}(${stamp})(?:[ \\t].*)?$`);
  const cues = [];
  let at = 0;

  while (at < lines.length) {
    const start = at;
    while (at < lines.length && (isVtt ? lines[at] : lines[at].trim()) !== "") at += 1;
    const end = at;
    at += 1;
    if (end - start < 2 || (isVtt && start === 0)) continue;

    const firstLine = lines[start];
    if (isVtt && /^NOTE(?:[ \t]|$)/.test(firstLine)) continue;
    const firstTiming = firstLine.match(timingPattern);
    const timingIndex = firstTiming ? start : start + 1;
    const timing = firstTiming ?? lines[timingIndex].match(timingPattern);
    const textStart = timingIndex + 1;
    if (!timing || textStart >= end) continue;

    const original = plainCueText(lines.slice(textStart, end).join("\n"));
    if (!original) continue;
    const parts = [];
    let offset = 0;
    while (offset < original.length) {
      let next = Math.min(offset + maximumBatchCharacters, original.length);
      const last = original.charCodeAt(next - 1);
      if (next < original.length && last >= 0xd800 && last <= 0xdbff) next -= 1;
      const text = original.slice(offset, next).trim();
      if (text) parts.push({ text, translation: null });
      offset = next;
    }

    cues.push({ start: textStart, end, timing: `${timing[1]} → ${timing[2]}`, original, parts });
  }

  if (!cues.length) {
    throw new Error("没有找到带时间轴的字幕。请检查文件格式或编码。");
  }
  return { bom, lineEnding, lines, cues, format: isVtt ? "vtt" : "srt" };
}

function decodeCaptions(bytes, encoding) {
  let format = encoding || "utf-8";
  if (!encoding && bytes[0] === 0xff && bytes[1] === 0xfe) format = "utf-16le";
  if (!encoding && bytes[0] === 0xfe && bytes[1] === 0xff) format = "utf-16be";

  try {
    return new TextDecoder(format, { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error("无法按当前编码读取文件。请选择文件原来的编码。");
  }
}

function finishedCue(cue) {
  return cue.parts.every((part) => part.translation !== null);
}

function cueTranslation(cue) {
  return cue.parts.map((part) => part.translation ?? "").join("\n");
}

function formatCaptions(captions, bilingual) {
  let at = 0;
  const output = [];
  for (const cue of captions.cues) {
    if (!finishedCue(cue)) continue;
    for (; at < (bilingual ? cue.end : cue.start); at += 1) output.push(captions.lines[at]);
    const translation = cueTranslation(cue).replace(/\r\n|\r/g, "\n").replace(/\0/g, "");
    const safeText = translation.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    output.push(...safeText.split("\n").filter((line) => line.trim() !== ""));
    at = cue.end;
  }
  for (; at < captions.lines.length; at += 1) output.push(captions.lines[at]);
  return captions.bom + output.join(captions.lineEnding);
}

function* pendingBatches(cues) {
  let batch = [];
  let characters = 0;
  for (const cue of cues) {
    for (const part of cue.parts) {
      if (part.translation !== null) continue;
      if (batch.length === maximumBatchItems || characters + part.text.length > maximumBatchCharacters) {
        yield batch;
        batch = [];
        characters = 0;
      }
      batch.push(part);
      characters += part.text.length;
    }
  }
  if (batch.length) yield batch;
}

function initCaptions() {
  const fileInput = document.querySelector("#caption-file");
  const encoding = document.querySelector("#caption-encoding");
  const startButton = document.querySelector("#caption-start");
  const status = document.querySelector("#caption-status");
  const output = document.querySelector("#caption-output");
  const preview = document.querySelector("#caption-preview");
  const pager = document.querySelector("#caption-pages");
  const pageNumber = document.querySelector("#caption-page");
  const previous = document.querySelector("#caption-previous");
  const next = document.querySelector("#caption-next");
  const bilingual = document.querySelector("#caption-bilingual");
  const translated = document.querySelector("#caption-translated");
  let captions = null;
  let page = 0;
  let loadingVersion = 0;
  let translating = false;
  let stopRequested = false;
  let done = 0;
  let target;
  let profileKey;

  function updateButtons() {
    const complete = Boolean(captions && done === captions.cues.length);
    startButton.disabled = !captions || complete || stopRequested;
    startButton.textContent = translating ? "暂停翻译" : done ? "继续翻译" : "翻译字幕";
    fileInput.disabled = translating;
    encoding.disabled = translating;
    bilingual.disabled = !complete;
    translated.disabled = !complete;
  }

  function renderPreview() {
    output.hidden = !captions;
    if (!captions) {
      preview.replaceChildren();
      return;
    }

    const start = page * previewPageSize;
    const items = captions.cues.slice(start, start + previewPageSize).map((cue) => {
      const item = document.createElement("li");
      const timing = document.createElement("time");
      timing.textContent = cue.timing;
      const original = document.createElement("p");
      original.dir = "auto";
      original.textContent = cue.original;
      item.append(timing, original);
      if (finishedCue(cue)) {
        const translation = document.createElement("p");
        translation.className = "caption-translation";
        translation.dir = "auto";
        translation.textContent = cueTranslation(cue);
        item.append(translation);
      }
      return item;
    });
    preview.replaceChildren(...items);
    const totalPages = Math.ceil(captions.cues.length / previewPageSize);
    pager.hidden = totalPages === 1;
    pageNumber.textContent = `第 ${page + 1} / ${totalPages} 页`;
    previous.disabled = page === 0;
    next.disabled = page === totalPages - 1;
  }

  async function loadFile() {
    const thisLoad = ++loadingVersion;
    const file = fileInput.files[0];
    captions = null;
    target = undefined;
    profileKey = undefined;
    page = 0;
    done = 0;
    updateButtons();
    renderPreview();
    status.textContent = file ? "正在读取字幕…" : "";
    if (!file) return;

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (thisLoad !== loadingVersion) return;
      captions = parseCaptions(decodeCaptions(bytes, encoding.value), file.name);
      status.textContent = `已读取 ${captions.cues.length} 条字幕。`;
    } catch (error) {
      if (thisLoad !== loadingVersion) return;
      status.textContent = error.message;
    }
    updateButtons();
    renderPreview();
  }

  async function translate() {
    if (translating) {
      stopRequested = true;
      status.textContent = "当前批次完成后暂停…";
      updateButtons();
      return;
    }
    if (!captions) return;

    translating = true;
    updateButtons();
    try {
      const settings = await globalThis.duizhaoTextTranslation.getConfig('subtitles');
      const language = settings?.target ?? "zh-CN";
      if (target !== undefined && (language !== target || settings.profileKey !== profileKey)) {
        for (const cue of captions.cues) {
          for (const part of cue.parts) part.translation = null;
        }
        done = 0;
        renderPreview();
      }
      target = language;
      profileKey = settings.profileKey;

      for (const batch of pendingBatches(captions.cues)) {
        if (stopRequested) break;
        status.textContent = `正在翻译 ${done} / ${captions.cues.length} 条…`;
        const response = await globalThis.duizhaoTextTranslation.translate({
          feature: "subtitles", texts: batch.map((part) => part.text), target, profileKey,
        });
        if (!response?.ok) throw new Error(response?.error || "翻译服务没有返回结果。");
        const translations = response.translations;
        if (!Array.isArray(translations) || translations.length !== batch.length
          || translations.some((line) => typeof line !== "string" || !line.replace(/\0/g, "").trim())) {
          throw new Error("翻译服务返回的字幕条数不匹配，或其中含有空译文。");
        }
        batch.forEach((part, index) => { part.translation = translations[index].trim(); });
        while (done < captions.cues.length && finishedCue(captions.cues[done])) done += 1;
        renderPreview();
      }
      const total = captions.cues.length;
      status.textContent = done === total
        ? `已翻译 ${total} 条字幕。`
        : `已暂停，完成 ${done} / ${total} 条。`;
    } catch (error) {
      const progress = done ? `已完成 ${done} / ${captions.cues.length} 条。 ` : "";
      status.textContent = progress + error.message;
    } finally {
      translating = false;
      stopRequested = false;
      updateButtons();
    }
  }

  function download(withOriginal) {
    if (!captions || done !== captions.cues.length) return;

    const base = fileInput.files[0].name.replace(/\.[^.]+$/, "");
    const suffix = withOriginal ? "双语" : "译文";
    const type = captions.format === "vtt" ? "text/vtt" : "application/x-subrip";
    const blob = new Blob([formatCaptions(captions, withOriginal)], { type: `${type};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${base}.${suffix}.${captions.format}`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  fileInput.addEventListener("change", loadFile);
  encoding.addEventListener("change", loadFile);
  startButton.addEventListener("click", translate);
  document.querySelector("#caption-options").addEventListener("click", () => chrome.runtime.openOptionsPage());
  previous.addEventListener("click", () => { page -= 1; renderPreview(); });
  next.addEventListener("click", () => { page += 1; renderPreview(); });
  bilingual.addEventListener("click", () => download(true));
  translated.addEventListener("click", () => download(false));
}

if (typeof document !== "undefined") initCaptions();
