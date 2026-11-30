(() => {
  if (globalThis.duizhaoWebTerms) return;

  const brand = /ChatGPT|chatgpt|OpenAI|openai|Codex|DeepSeek(?:[-‑][A-Za-z0-9.]+)*|deepseek(?:[-‑][a-z0-9.]+)*|[Gg][Pp][Tt](?:[-‑][A-Za-z0-9]+(?:[.‑-][A-Za-z0-9]+)*| [3-6](?:\.[0-9]+)?)?|Gemini|Claude|Qwen(?:[0-9]+(?:\.[0-9]+)*)?(?:[-‑][A-Za-z0-9]+)*|Llama|Grok|Linux|Windows(?: (?:Server|10|11))?|macOS|iOS|Android|Microsoft(?: (?:Edge|Azure|365|Excel|Word|Teams))?|Google(?: (?:Chrome|Drive|Docs|Cloud))?|YouTube|GitHub|github|GitLab|Bitbucket|JavaScript|TypeScript|Node\.js|Next\.js|WebAssembly|PowerShell|Visual Studio(?: Code)?|VS Code|Docker|Kubernetes|NumPy|TensorFlow|PyTorch|npm/u;
  const identifier = /[A-Za-z][a-z0-9]+[A-Z][A-Za-z0-9]*|[A-Z][A-Z0-9]{1,7}(?:[\/&-][A-Z0-9]{1,7})*/u;
  const webAddress = /(?:https?:\/\/|www\.)[^\s<>"'，。！？；：（）、]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}(?![A-Za-z0-9_])/iu;
  const matcher = new RegExp('`[^`\\n]{1,160}`|' + webAddress.source +
    '|(?<![A-Za-z0-9_])(?:' + brand.source + '|' + identifier.source + ')(?![A-Za-z0-9_])', 'gu');
  // Capitals alone are often page styling, so reserve bare acronyms for standard terms.
  const standardAcronyms = new Set(('AI API CPU GPU TPU RAM ROM SSD HDD USB HDMI HDR OCR TTS STT GPT LLM SDK IDE UI UX ' +
    'HTML CSS JS JSX TS TSX DOM JSON YAML TOML XML SQL HTTP HTTPS FTP SSH SSL TLS DNS TCP UDP IP URL URI ' +
    'PDF TXT CSV EPUB SRT VTT PNG JPG JPEG GIF SVG TIFF WEBP AAC FLAC WAV AVIF BMP DRM MIME VPN ' +
    'AMD ARM NVIDIA CUDA VR RGB CMYK ASCII UTF JVM JDK JRE SWF APK DMG BIOS UEFI WSL OS ' +
    'FAQ CI CD MR PR VPC JWT SSO MFA PIN SMS CDN SEO RSS REST RPC GDPR ISBN NASA IEEE ISO IEC').split(' '));
  const latinWord = /\p{Script=Latin}[\p{Script=Latin}\p{M}\p{N}]*(?:['’][\p{Script=Latin}\p{M}\p{N}]+)*/gu;
  const otherScript = /(?:(?!\p{Script=Latin})\p{L})/u;
  const englishSignal = /^(?:about|all|and|are|been|but|by|can|did|do|for|from|has|have|help|here|into|is|its|may|not|of|on|or|our|should|that|the|their|them|they|this|these|to|was|were|what|when|where|which|who|will|with|would|you|your)$/i;
  const englishLabel = /^(?:activity|apply|back|cancel|continue|copy|done|edit|help|home|issue|issues|loading|log|metrics|more|next|open|page|profile|project|projects|read|repository|review|reviews|save|search|settings|submit|translate|view|welcome)$/i;
  const foreignSignal = /^(?:aber|alle|auf|aus|avec|bonjour|dans|dem|den|des|die|durch|ein|eine|einen|est|für|gracias|hola|ich|ist|las|les|los|mais|merci|mit|monde|mundo|nicht|nous|pero|pour|que|quel|sans|sehr|sie|sind|sur|tout|una|und|une|uno|über|vous|welt|zum|zur)$/i;
  const otherLatinLanguages = /^(?:af|az|bs|ca|cs|cy|da|de|es|et|eu|fi|fr|ga|hr|hu|id|is|it|lt|lv|ms|mt|nl|no|pl|pt|ro|sk|sl|sq|sv|sw|tl|tr|uz|vi)$/;

  function spans(text) {
    return [...text.matchAll(matcher)].flatMap(match => {
      const value = match[0].replace(/[.,!?;:)\]}]+$/u, '');
      if (!value || (/^[A-Z]+$/.test(value) && !standardAcronyms.has(value))) return [];
      return [{start: match.index, end: match.index + value.length, text: value}];
    });
  }

  function documentLanguage(element) {
    for (let node = element; node; node = node.assignedSlot || node.parentElement || node.getRootNode?.().host) {
      const lang = node.getAttribute('lang') || node.getAttribute('xml:lang');
      if (lang?.trim()) return lang.trim().toLowerCase().split('-')[0];
    }
    return '';
  }

  function withoutTerms(text) {
    let cursor = 0;
    let ordinaryText = '';
    for (const part of spans(text)) {
      ordinaryText += text.slice(cursor, part.start) + ' ';
      cursor = part.end;
    }
    return ordinaryText + text.slice(cursor);
  }

  function hasEnglish(text, language) {
    const words = [...withoutTerms(text).matchAll(latinWord)].map(match => match[0]);
    if (!words.length) return false;
    const likelyEnglish = words.filter(word => englishSignal.test(word) || englishLabel.test(word)).length;
    const likelyForeign = words.filter(word => foreignSignal.test(word)).length;
    if (likelyEnglish > likelyForeign) return true;
    if (likelyForeign >= 2 || (likelyForeign && words.length <= 2)) return false;
    if (otherLatinLanguages.test(language)) return false;
    // In untagged Latin text, non-ASCII words are a useful fallback signal when there is no English wording.
    return words.some(word => /^[A-Za-z]+(?:['’][A-Za-z]+)*$/.test(word)) &&
      !words.some(word => /[^A-Za-z0-9'’]/.test(word));
  }

  function englishSegments(text, element) {
    if (!text) return [];
    const language = documentLanguage(element);
    if (!otherScript.test(text)) return [{text, translate: hasEnglish(text, language)}];
    const segments = [];
    let start;
    let end = 0;
    let cursor = 0;
    function append(value, translate) {
      if (!value) return;
      if (!translate && segments.at(-1)?.translate === false) segments.at(-1).text += value;
      else segments.push({text: value, translate});
    }
    function flush() {
      if (start === undefined) return;
      append(text.slice(cursor, start), false);
      const candidate = text.slice(start, end);
      append(candidate, hasEnglish(candidate, language));
      cursor = end;
      start = undefined;
    }
    for (const match of text.matchAll(latinWord)) {
      if (start !== undefined && otherScript.test(text.slice(end, match.index))) flush();
      start ??= match.index;
      end = match.index + match[0].length;
    }
    flush();
    append(text.slice(cursor), false);
    return segments;
  }

  async function isEnglishWebText(text) {
    if (!englishSegments(text).some(part => part.translate)) return false;
    const sample = withoutTerms(text).trim().slice(0, 768);
    if (sample.length < 26 || sample.split(/\s+/u).length < 4 || !chrome.i18n?.detectLanguage) return true;
    try {
      const result = await chrome.i18n.detectLanguage(sample);
      const first = result?.languages?.[0];
      return !result?.isReliable || first?.language === 'en' || first?.language === 'und' || (first?.percentage ?? 0) < 85;
    } catch {
      return true;
    }
  }

  globalThis.duizhaoWebTerms = {spans, englishSegments, withoutTerms, isEnglishWebText};
})();
