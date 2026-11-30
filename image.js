(() => {
  'use strict';

  const MAX_FILE_BYTES = 25 * 1024 * 1024;
  const MAX_INPUT_PIXELS = 80_000_000;
  const MAX_PAYLOAD_LENGTH = 1_500_000;
  const SUPPORTED_TYPES = new Set([
    'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/x-ms-bmp', 'image/avif',
  ]);

  const input = document.getElementById('image-file');
  const layout = document.getElementById('image-layout');
  const dropZone = document.getElementById('drop-zone');
  const fileAction = document.getElementById('file-action');
  const preview = document.getElementById('image-preview');
  const previewImage = document.getElementById('preview-image');
  const previewCaption = document.getElementById('preview-caption');
  const translateButton = document.getElementById('translate-image');
  const clearButton = document.getElementById('clear-image');
  const settingsButton = document.getElementById('open-settings');
  const status = document.getElementById('image-status');
  const results = document.getElementById('image-results');
  const resultList = document.getElementById('result-list');
  const copyButton = document.getElementById('copy-translations');

  let selected = null;
  let revision = 0;
  let translations = [];

  function setStatus(message, state = '') {
    status.textContent = message;
    status.dataset.state = state;
  }

  function clearResults() {
    translations = [];
    resultList.replaceChildren();
    results.hidden = true;
    copyButton.hidden = true;
    layout.classList.remove('has-results');
  }

  function clearSelection() {
    revision += 1;
    const previous = selected;
    selected = null;
    previewImage.removeAttribute('src');
    if (previous) {
      URL.revokeObjectURL(previous.objectUrl);
    }
    previewCaption.textContent = '';
    preview.hidden = true;
    clearButton.hidden = true;
    translateButton.disabled = true;
    fileAction.textContent = '选择图片';
    clearResults();
    setStatus('');
  }

  async function selectFile(file) {
    const hasImageType = SUPPORTED_TYPES.has(file.type.toLowerCase());
    const hasImageExtension = /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name);
    if (!hasImageType && !hasImageExtension) {
      setStatus('请选择 PNG、JPEG、WebP、GIF、BMP 或 AVIF 图片。', 'error');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setStatus('请选择不超过 25 MB 的图片。', 'error');
      return;
    }

    clearSelection();
    const current = revision;
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.src = objectUrl;
    setStatus('正在读取图片…');

    try {
      await image.decode();
      if (current !== revision) {
        URL.revokeObjectURL(objectUrl);
        return;
      }
      const width = image.naturalWidth;
      const height = image.naturalHeight;
      if (!width || !height || width * height > MAX_INPUT_PIXELS) {
        throw new Error('图片尺寸过大，请缩小或裁剪后再试。');
      }
      selected = { objectUrl, image };
      previewImage.src = objectUrl;
      previewCaption.textContent = `${file.name} · ${width} × ${height}`;
      preview.hidden = false;
      clearButton.hidden = false;
      translateButton.disabled = false;
      fileAction.textContent = '更换图片';
      setStatus('');
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      if (current === revision) {
        const message = error instanceof DOMException ? '无法读取这张图片，请换一张图片重试。' : error.message;
        setStatus(message, 'error');
      }
    }
  }

  function encodeImage(image) {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('当前浏览器无法处理这张图片。');
    }
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    let scale = Math.min(1, 2200 / Math.max(width, height));

    for (const quality of [0.88, 0.77, 0.65, 0.54]) {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const encoded = canvas.toDataURL('image/jpeg', quality);
      if (encoded.startsWith('data:image/jpeg;base64,') && encoded.length <= MAX_PAYLOAD_LENGTH) {
        return encoded;
      }
      scale *= 0.78;
    }
    throw new Error('图片压缩后仍然过大，请裁剪后再试。');
  }

  function showResults(items) {
    const fragment = document.createDocumentFragment();
    for (const item of items) {
      const pair = document.createElement('article');
      pair.className = 'image-result-pair';
      const originalLabel = document.createElement('h3');
      originalLabel.textContent = '原文';
      const original = document.createElement('p');
      original.dir = 'auto';
      original.textContent = item.original;
      const translatedLabel = document.createElement('h3');
      translatedLabel.textContent = '译文';
      const translated = document.createElement('p');
      translated.dir = 'auto';
      translated.textContent = item.translation;
      pair.append(originalLabel, original, translatedLabel, translated);
      fragment.append(pair);
    }
    if (!items.length) {
      const empty = document.createElement('p');
      empty.textContent = '这张图片里没有识别到可翻译的文字。';
      fragment.append(empty);
    }
    translations = items.map((item) => item.translation).filter(Boolean);
    resultList.replaceChildren(fragment);
    copyButton.hidden = translations.length === 0;
    results.hidden = false;
    layout.classList.add('has-results');
  }

  input.addEventListener('change', () => {
    const file = input.files[0];
    input.value = '';
    if (file) {
      void selectFile(file);
    }
  });

  window.addEventListener('dragover', (event) => {
    if (event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
    }
  });

  window.addEventListener('drop', (event) => {
    if (event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
    }
  });

  dropZone.addEventListener('dragover', (event) => {
    if (event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      dropZone.classList.add('is-dragging');
    }
  });

  dropZone.addEventListener('dragleave', (event) => {
    if (!dropZone.contains(event.relatedTarget)) {
      dropZone.classList.remove('is-dragging');
    }
  });

  dropZone.addEventListener('drop', (event) => {
    event.preventDefault();
    dropZone.classList.remove('is-dragging');
    const files = event.dataTransfer?.files;
    if (files?.length === 1) {
      void selectFile(files[0]);
    } else if (files?.length) {
      setStatus('每次请选择一张图片。', 'error');
    }
  });

  clearButton.addEventListener('click', () => {
    clearSelection();
    input.focus();
  });

  settingsButton.addEventListener('click', async () => {
    try {
      await chrome.runtime.openOptionsPage();
    } catch {
      setStatus('无法打开翻译设置。', 'error');
    }
  });

  translateButton.addEventListener('click', async () => {
    if (!selected) {
      return;
    }
    const current = revision;
    const { image } = selected;
    translateButton.disabled = true;
    clearResults();
    setStatus('正在识别和翻译图片…');
    try {
      const imageDataUrl = encodeImage(image);
      const response = await chrome.runtime.sendMessage({ type: 'translateImage', imageDataUrl });
      if (current !== revision) {
        return;
      }
      if (!response?.ok) {
        throw new Error(response?.error || '图片翻译没有返回结果，请重试。');
      }
      if (!Array.isArray(response.items) || response.items.some((item) =>
        typeof item?.original !== 'string' || typeof item?.translation !== 'string')) {
        throw new Error('服务返回了无法读取的结果，请重试。');
      }
      showResults(response.items);
      setStatus(response.items.length ? `已完成 ${response.items.length} 段文字的翻译。` : '图片识别已完成。');
    } catch (error) {
      if (current === revision) {
        setStatus(error.message || '图片翻译失败，请重试。', 'error');
      }
    } finally {
      if (current === revision) {
        translateButton.disabled = false;
      }
    }
  });

  copyButton.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(translations.join('\n\n'));
      setStatus('译文已复制。');
    } catch {
      setStatus('复制失败，可以直接选择译文文本。', 'error');
    }
  });
})();
