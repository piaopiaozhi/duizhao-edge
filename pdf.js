import { getDocument, GlobalWorkerOptions } from "./pdf-vendor/pdf.min.mjs";
import "./local-translation.js";
import "./text-translation-client.js";

const asset = (path) => new URL(`./pdf-vendor/${path}`, import.meta.url).href;
GlobalWorkerOptions.workerSrc = asset("pdf.worker.min.mjs");

const fileInput = document.querySelector("#pdf-file");
const documentInfo = document.querySelector("#pdf-document");
const options = document.querySelector("#pdf-options");
const startInput = document.querySelector("#pdf-start");
const endInput = document.querySelector("#pdf-end");
const translateButton = document.querySelector("#pdf-translate");
const stopButton = document.querySelector("#pdf-stop");
const status = document.querySelector("#pdf-status");
const exportPanel = document.querySelector("#pdf-export");
const viewSelect = document.querySelector("#pdf-view");
const results = document.querySelector("#pdf-results");
const printTitle = document.querySelector("#pdf-print-title");

const pieceLimit = 1200;
const batchLimit = 4000;
const maxBatchItems = 8;
const eastAsianEnd = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff00-\uffef]$/u;
const eastAsianStart = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff00-\uffef]/u;

let loadingTask = null;
let pdf = null;
let pdfName = "";
let activeRun = null;
let displayedPages = [];
const pageCache = new Map();

function showStatus(message, error = false) {
  status.textContent = message;
  status.classList.toggle("error", error);
}

function clearResults() {
  displayedPages = [];
  exportPanel.hidden = true;
  results.replaceChildren();
}

function setBusy(busy) {
  fileInput.disabled = busy;
  startInput.disabled = busy;
  endInput.disabled = busy;
  translateButton.disabled = busy;
  stopButton.hidden = !busy;
  stopButton.disabled = false;
}

async function openPdf() {
  const file = fileInput.files[0];
  if (!file) return;

  fileInput.disabled = true;
  fileInput.value = "";
  options.hidden = true;
  documentInfo.hidden = true;
  pageCache.clear();
  clearResults();
  showStatus("正在读取 PDF…");

  const previousTask = loadingTask;
  loadingTask = null;
  pdf = null;
  try {
    await previousTask?.destroy().catch(() => {});
    const data = new Uint8Array(await file.arrayBuffer());
    loadingTask = getDocument({
      data,
      cMapUrl: asset("cmaps/"),
      cMapPacked: true,
      standardFontDataUrl: asset("standard_fonts/"),
      useWorkerFetch: false,
      useWasm: false,
      isEvalSupported: false,
    });
    pdf = await loadingTask.promise;
    pdfName = file.name.replace(/\.pdf$/iu, "") || "PDF";
    startInput.max = endInput.max = pdf.numPages;
    startInput.value = 1;
    endInput.value = Math.min(pdf.numPages, 5);
    documentInfo.textContent = `${file.name} · ${pdf.numPages} 页`;
    printTitle.textContent = pdfName;
    options.hidden = false;
    documentInfo.hidden = false;
    showStatus("选定页码后，提取的文字会发送给你设置的翻译 API。");
  } catch (error) {
    const message = error.name === "PasswordException"
      ? "该 PDF 有密码保护。请先另存为不加密的 PDF。"
      : "无法打开该文件。请选择有效的 PDF。";
    showStatus(message, true);
  } finally {
    fileInput.disabled = false;
  }
}

function textLines(items) {
  const lines = [];
  let line = null;

  function finishLine() {
    const text = line?.text.replaceAll("\u00ad", "").trim();
    if (text) lines.push({ ...line, text });
    line = null;
  }

  for (const item of items) {
    if (typeof item.str !== "string") continue;
    const [, , , , x, y] = item.transform;
    const height = item.height || Math.hypot(item.transform[2], item.transform[3]) || 10;
    if (line && Math.abs(line.y - y) > Math.max(line.height, height) * .45 && item.str.trim()) {
      finishLine();
    }
    if (item.str) {
      if (!line) line = { text: "", x, y, height, endX: x };
      if (line.text && x - line.endX > height * .17 && !/\s$/u.test(line.text) && !/^\s/u.test(item.str)) {
        line.text += " ";
      }
      line.text += item.str;
      line.endX = x + item.width;
    }
    if (item.hasEOL) finishLine();
  }
  finishLine();
  return lines;
}

function textParagraphs(lines) {
  const paragraphs = [];
  let previous = null;

  for (const line of lines) {
    const height = Math.max(line.height, previous?.height ?? 0);
    const gap = previous ? Math.abs(previous.y - line.y) : 0;
    const separated = !previous || gap < height * .35 || gap > height * 1.85
      || Math.abs(previous.x - line.x) > height * 1.2
      || Math.abs(previous.height - line.height) > height * .25;

    if (separated) {
      paragraphs.push(line.text);
    } else {
      const joiner = (eastAsianEnd.test(previous.text) && eastAsianStart.test(line.text)) ? "" : " ";
      paragraphs[paragraphs.length - 1] += joiner + line.text;
    }
    previous = line;
  }
  return paragraphs;
}

function splitParagraph(text) {
  const pieces = [];
  while (text.length > pieceLimit) {
    const head = text.slice(0, pieceLimit);
    const sentences = [...head.matchAll(/[。！？.!?](?:\s+|(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]))/gu)];
    const lastSentence = sentences.at(-1);
    const sentenceEnd = lastSentence ? lastSentence.index + lastSentence[0].length : 0;
    const wordEnd = head.lastIndexOf(" ");
    let end = sentenceEnd >= pieceLimit / 2 ? sentenceEnd : wordEnd + 1;
    if (end < pieceLimit / 2) {
      end = pieceLimit;
      if (/[\uD800-\uDBFF]/u.test(text[end - 1])) end--;
    }
    pieces.push(text.slice(0, end).trim());
    text = text.slice(end).trimStart();
  }
  if (text) pieces.push(text);
  return pieces;
}

async function extractPage(pageNumber) {
  if (pageCache.has(pageNumber)) return pageCache.get(pageNumber);
  const page = await pdf.getPage(pageNumber);
  try {
    const { items } = await page.getTextContent();
    const pieces = textParagraphs(textLines(items)).flatMap(splitParagraph)
      .map((source) => ({ source, translation: "" }));
    const data = { number: pageNumber, pieces };
    pageCache.set(pageNumber, data);
    return data;
  } finally {
    page.cleanup();
  }
}

function renderPage(page, target) {
  const section = document.createElement("section");
  section.className = "tool-panel pdf-page-result";
  const heading = document.createElement("h2");
  heading.textContent = `第 ${page.number} 页`;
  section.append(heading);

  if (page.pieces.length === 0) {
    const note = document.createElement("p");
    note.textContent = "这一页没有可提取的文字。";
    section.append(note);
  }

  const translationNodes = page.pieces.map(({ source, translation }) => {
    const row = document.createElement("div");
    row.className = "pdf-result-pair";
    const original = document.createElement("p");
    original.className = "pdf-source";
    original.dir = "auto";
    original.textContent = source;
    const result = document.createElement("p");
    result.className = "pdf-translation";
    result.lang = target;
    result.dir = "auto";
    result.textContent = translation;
    result.hidden = !translation;
    row.append(original, result);
    section.append(row);
    return result;
  });

  results.append(section);
  displayedPages.push(page);
  if (page.pieces.length) exportPanel.hidden = false;
  return translationNodes;
}

function* makeBatches(page) {
  let batch = [];
  let size = 0;
  for (const [index, piece] of page.pieces.entries()) {
    if (piece.translation) continue;
    if (batch.length >= maxBatchItems || size + piece.source.length > batchLimit) {
      yield batch;
      batch = [];
      size = 0;
    }
    batch.push({ index, piece });
    size += piece.source.length;
  }
  if (batch.length) yield batch;
}

async function translatePage(page, run, translationNodes) {
  for (const batch of makeBatches(page)) {
    if (run.stopRequested || run.stale) return;
    const response = await globalThis.duizhaoTextTranslation.translate({
      feature: "pdf",
      texts: batch.map(({ piece }) => piece.source),
      profileKey: run.profileKey,
    });
    if (run.stale) return;
    if (!response?.ok) throw new Error(response?.error ?? "翻译服务没有响应。");
    if (response.target && response.target !== run.target) {
      resetForTargetChange();
      return;
    }
    const translations = response.translations;
    if (!Array.isArray(translations) || translations.length !== batch.length
      || translations.some((value) => typeof value !== "string" || !value.trim())) {
      throw new Error("翻译服务返回的段落不完整，请再试一次。");
    }
    for (const [offset, { index, piece }] of batch.entries()) {
      piece.translation = translations[offset];
      translationNodes[index].textContent = piece.translation;
      translationNodes[index].hidden = false;
    }
  }
}

async function translateRange() {
  if (!pdf || activeRun) return;
  const start = startInput.valueAsNumber;
  const end = endInput.valueAsNumber;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || start > end || end > pdf.numPages) {
    showStatus(`请输入 1 至 ${pdf.numPages} 之间的有效页码范围。`, true);
    return;
  }

  const run = { stopRequested: false, stale: false, target: "zh-CN" };
  activeRun = run;
  setBusy(true);
  showStatus("正在准备翻译…");
  try {
    const settings = await chrome.runtime.sendMessage({ type: "getStatus", feature: "pdf" });
    if (run.stale) return;
    if (!settings?.textConfigured) throw new Error(settings?.routeError || settings?.error || "请在对照译设置中配置 PDF 文本翻译通道。");
    run.target = settings.target ?? "zh-CN";
    run.profileKey = settings.profileKey;
    clearResults();

    let noText = 0;
    let pagesTranslated = 0;
    for (let pageNumber = start; pageNumber <= end; pageNumber++) {
      if (run.stopRequested || run.stale) break;
      showStatus(`正在处理第 ${pageNumber} 页（${pageNumber - start + 1}/${end - start + 1}）…`);
      const page = await extractPage(pageNumber);
      if (run.stale) {
        pageCache.clear();
        break;
      }
      if (run.stopRequested) break;
      const translationNodes = renderPage(page, run.target);
      if (page.pieces.length) {
        await translatePage(page, run, translationNodes);
        if (page.pieces.every(({ translation }) => translation)) pagesTranslated++;
      } else {
        noText++;
      }
    }

    if (run.stale) return;
    if (run.stopRequested) {
      showStatus(`已停止，完成 ${pagesTranslated} 页。再次翻译可继续处理剩余段落。`);
    } else if (pagesTranslated === 0) {
      showStatus("所选页面没有可提取的文字。扫描版 PDF 需要先做 OCR。");
    } else {
      const skipped = noText ? `，${noText} 页没有可提取的文字` : "";
      showStatus(`已完成 ${pagesTranslated} 页${skipped}。`);
    }
  } catch (error) {
    if (!run.stale) showStatus(error.message ?? "翻译失败，请再试一次。", true);
  } finally {
    activeRun = null;
    setBusy(false);
  }
}

function downloadText() {
  const mode = viewSelect.value;
  const pages = [];
  for (const { number, pieces } of displayedPages) {
    const blocks = pieces.map(({ source, translation }) => {
      if (mode === "original") return source;
      if (mode === "translation") return translation;
      return translation ? `${source}\n${translation}` : source;
    }).filter(Boolean);
    if (blocks.length) pages.push(`第 ${number} 页\n\n${blocks.join("\n\n")}`);
  }
  if (pages.length === 0) {
    showStatus("当前显示方式还没有可以下载的文字。", true);
    return;
  }
  const blob = new Blob(["\ufeff", `${pdfName}\n\n`, pages.join("\n\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${pdfName}-${viewSelect.selectedOptions[0].textContent}.txt`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

function resetForTargetChange() {
  if (activeRun) activeRun.stale = true;
  pageCache.clear();
  if (displayedPages.length || activeRun) {
    clearResults();
    showStatus("目标语言已更改。请重新翻译所选页。");
  }
}

fileInput.addEventListener("change", openPdf);
translateButton.addEventListener("click", translateRange);
stopButton.addEventListener("click", () => {
  if (!activeRun) return;
  activeRun.stopRequested = true;
  stopButton.disabled = true;
  showStatus("当前请求结束后停止…");
});
viewSelect.addEventListener("change", () => {
  results.dataset.view = viewSelect.value;
});
document.querySelector("#pdf-text").addEventListener("click", downloadText);
document.querySelector("#pdf-print").addEventListener("click", () => window.print());

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes.settings
    || changes.settings.oldValue?.target === changes.settings.newValue?.target) return;
  resetForTargetChange();
});
