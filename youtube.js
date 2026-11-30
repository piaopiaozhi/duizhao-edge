(() => {
  if (globalThis.duizhaoYouTube || window.top !== window) return;
  const timeline = globalThis.duizhaoYouTubeTimeline;
  const createView = globalThis.duizhaoYouTubeUI?.create;
  if (!timeline || !createView) return;

  let preferences = {enabled: false, mode: 'bilingual', fontScale: 1};
  let binding;
  let mountTimer;
  let ready = false;
  let navigating = false;
  let preferenceWrites = Promise.resolve();

  const videoId = () => location.pathname === '/watch' && new URL(location.href).searchParams.get('v');
  const ccButton = player => player.querySelector('button.ytp-subtitles-button');

  function showState(session) {
    session.view.update({...preferences, loading: session.loading, status: session.translationError || session.status,
      canDownload: session.cues.some(cue => session.translations.has(cue.text))});
  }

  function savePreferences(change) {
    preferences = {...preferences, ...change};
    const snapshot = preferences;
    preferenceWrites = preferenceWrites.catch(() => {}).then(() => chrome.runtime.sendMessage({
      type: 'setYouTubePreferences', preferences: snapshot,
    }));
    preferenceWrites.catch(() => {});
  }

  function active(session, run = session.run) {
    return session === binding && session.run === run && preferences.enabled && videoId() === session.id;
  }

  function setNativeLayer(session, hidden) {
    session.player.toggleAttribute('data-duizhao-youtube-captions', hidden);
  }

  function stop(session, restore = true) {
    session.run += 1;
    clearInterval(session.timer);
    clearTimeout(session.retryTimer);
    session.pending = null;
    session.waitingForVideo = false;
    session.loading = false;
    session.cues = [];
    session.liveCues = [];
    session.liveText = '';
    session.liveChanged = 0;
    session.source = '';
    session.status = '';
    session.translationError = '';
    session.view.showCaption(null);
    setNativeLayer(session, false);
    if (restore && session.openedCC) {
      const native = session.openedCC.isConnected ? session.openedCC : ccButton(session.player);
      if (native?.getAttribute('aria-pressed') === 'true') native.click();
    }
    session.openedCC = null;
    if (session.nativeTrack && session.nativeTrack.mode === 'hidden') {
      session.nativeTrack.mode = session.nativeMode;
    }
    session.nativeTrack = null;
  }

  function installTimeline(session, cues, source, language = '') {
    if (!cues.length) return false;
    session.cues = cues;
    session.source = source;
    session.language = language;
    session.loading = false;
    session.status = source === 'file' ? '正在使用导入的字幕。' : '已对齐字幕时间轴。';
    setNativeLayer(session, true);
    showState(session);
    tick(session);
    return true;
  }

  async function readPageTrack(session, run) {
    let result;
    try {
      result = await chrome.runtime.sendMessage({type: 'readYouTubeTrack', videoId: session.id, target: session.target});
      if (!active(session, run)) return false;
      if (result?.ok && result.text) {
        const cues = timeline.buildTimeline(timeline.parseTimedText(result.text, result.format), result.language);
        if (installTimeline(session, cues, 'track', result.language)) return true;
      }
    } catch {
      // Continue with the captions the player can render.
    }
    if (!active(session, run)) return false;
    if (result?.language) session.language = result.language;
    session.trackReason = result?.reason;
    return false;
  }

  function readNativeTrack(session) {
    const tracks = Array.from(session.video.textTracks || []).filter(track => ['captions', 'subtitles'].includes(track.kind));
    const track = tracks.find(track => track.mode === 'showing') || tracks[0];
    if (!track?.cues?.length) return false;
    const raw = Array.from(track.cues).map(cue => ({start: cue.startTime, end: cue.endTime,
      text: cue.getCueAsHTML?.().textContent?.trim() || ''}));
    const installed = installTimeline(session, timeline.buildTimeline(raw, track.language), 'track', track.language);
    if (installed && track.mode === 'showing') {
      session.nativeTrack = track;
      session.nativeMode = track.mode;
      track.mode = 'hidden';
    }
    return installed;
  }

  function startFallback(session, run) {
    if (readNativeTrack(session)) return;
    session.source = 'live';
    session.loading = false;
    const native = ccButton(session.player);
    if (native && !native.disabled && native.getAttribute('aria-disabled') !== 'true') {
      if (native.getAttribute('aria-pressed') === 'false') {
        native.click();
        session.openedCC = native;
      }
      session.status = '正在等播放器提供字幕。';
      session.retryTimer = setTimeout(() => {
        if (active(session, run) && session.source === 'live') void readPageTrack(session, run);
      }, 1250);
    } else if (session.video.readyState === 0 && session.trackReason !== 'noTrack' && session.bootstrapRetries < 2) {
      session.bootstrapRetries += 1;
      session.status = '正在等播放器加载字幕来源。';
      session.retryTimer = setTimeout(() => {
        if (active(session, run) && session.source === 'live' && !session.liveText) void findSource(session, run);
      }, 1500);
    } else {
      session.status = '没有可读取的字幕。可以导入 SRT 或 VTT。';
    }
    showState(session);
  }

  function tapLiveCaptions(session, time) {
    const text = [...session.player.querySelectorAll('.ytp-caption-segment')]
      .map(element => element.textContent.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    const previous = session.liveCues.at(-1);
    if (text === session.liveText) {
      if (!text || !previous || previous.end > time + .15) return false;
      previous.end = time + .65;
      return true;
    }
    // Successive live captions can include the previous window. Preserve a small overlap for deduplication.
    if (previous) previous.end = Math.max(previous.start + .15, time + (text ? .45 : 0));
    session.liveText = text;
    session.liveChanged = performance.now();
    if (text) {
      session.liveCues.push({start: time, end: time + .8, text});
      if (session.liveCues.length > 250) session.liveCues.shift();
      session.status = '正在合并并翻译播放器字幕。';
      setNativeLayer(session, true);
      showState(session);
    }
    return true;
  }

  function upcomingTexts(session, time, index) {
    const cues = session.cues;
    let first = index;
    if (first < 0) {
      let low = 0;
      let high = cues.length;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (cues[mid].start < time) low = mid + 1;
        else high = mid;
      }
      first = low;
    }
    const remaining = new Set();
    const limit = session.translations.size ? 8 : 4;
    for (let i = first; i < cues.length && remaining.size < limit && cues[i].start < time + 48; i += 1) {
      if (!session.translations.has(cues[i].text)) remaining.add(cues[i].text);
    }
    return [...remaining];
  }

  function translateNext(session, texts) {
    if (!texts.length || session.pending || session.blocked || performance.now() < session.resumeAfter) return;
    const run = session.run;
    const task = chrome.runtime.sendMessage({type: 'translate', purpose: 'subtitles', texts,
      source: session.language, target: session.target, profileKey: session.profileKey});
    session.pending = task;
    task.then(result => {
      if (!active(session, run)) return;
      if (!result?.ok) throw new Error(result?.error || '翻译服务暂不可用。');
      texts.forEach((text, index) => session.translations.set(text, result.translations[index]));
      showState(session);
    }).catch(error => {
      if (!active(session, run) || session.pending !== task) return;
      session.blocked = true;
      session.translationError = `${error.message} 重新开启字幕可重试。`;
      showState(session);
    }).finally(() => {
      if (session.pending === task) session.pending = null;
    });
  }

  function tick(session) {
    if (!active(session) || session.player.classList.contains('ad-showing')) {
      session.view.showCaption(null);
      return;
    }
    if (session.waitingForVideo) void findSource(session, session.run);
    if (!session.source) return;
    const time = session.video.currentTime;
    if (!Number.isFinite(time)) return;
    if (session.source === 'live' && tapLiveCaptions(session, time)) {
      session.cues = timeline.buildTimeline(session.liveCues, session.language);
    }
    const i = timeline.activeIndex(session.cues, time);
    const cue = session.cues[i];
    session.view.showCaption(cue ? {original: cue.text, translation: session.translations.get(cue.text) || ''} : null);
    if (preferences.mode === 'original') return;
    if (session.source === 'live') {
      if (cue && !session.translations.has(cue.text) && performance.now() - session.liveChanged >= 550) {
        translateNext(session, [cue.text]);
      }
    } else {
      translateNext(session, upcomingTexts(session, time, i));
    }
  }

  async function findSource(session, run) {
    if (!active(session, run)) return;
    if (session.player.classList.contains('ad-showing')) {
      session.waitingForVideo = true;
      session.status = '广告结束后读取视频字幕。';
      showState(session);
      return;
    }
    session.waitingForVideo = false;
    if (readNativeTrack(session) || await readPageTrack(session, run) || !active(session, run)) return;
    if (session.player.classList.contains('ad-showing')) void findSource(session, run);
    else startFallback(session, run);
  }

  async function start(session) {
    stop(session);
    const run = session.run;
    session.loading = true;
    session.status = '正在读取字幕轨道…';
    session.trackReason = '';
    session.bootstrapRetries = 0;
    session.blocked = false;
    session.resumeAfter = 0;
    showState(session);
    try {
      const settings = await chrome.runtime.sendMessage({type: 'getPageTarget'});
      if (!active(session, run)) return;
      if (session.profileKey !== settings?.profileKey || session.target !== settings?.target) session.translations.clear();
      session.profileKey = settings?.profileKey;
      session.target = settings?.target;
    } catch {
      if (!active(session, run)) return;
      session.blocked = true;
    }
    if (!active(session, run)) return;
    session.timer = setInterval(() => tick(session), 180);
    if (session.localCues) {
      installTimeline(session, session.localCues, 'file');
      return;
    }
    await findSource(session, run);
  }

  async function importFile(session, file) {
    try {
      const format = /\.srt$/i.test(file.name) ? 'srt' : /\.vtt$/i.test(file.name) ? 'vtt' : '';
      if (!format || file.size > 10_000_000) throw new Error('请选择 10 MB 以内的 SRT 或 VTT 字幕。');
      const cues = timeline.buildTimeline(timeline.parseTimedText(await file.text(), format));
      if (binding !== session) return;
      if (!cues.length) throw new Error('字幕文件中没有可读的时间轴。');
      session.localCues = cues;
      if (!preferences.enabled) savePreferences({enabled: true});
      void start(session);
    } catch (error) {
      if (binding !== session) return;
      session.status = error.message;
      showState(session);
    }
  }

  function download(session) {
    const contents = timeline.toSrt(session.cues, session.translations);
    if (!contents) return;
    const url = URL.createObjectURL(new Blob([contents], {type: 'text/plain;charset=utf-8'}));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `YouTube-${session.id}-双语字幕.srt`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function setEnabled(enabled) {
    if (!binding || preferences.enabled === enabled) return;
    savePreferences({enabled});
    if (enabled) void start(binding);
    else {
      stop(binding);
      showState(binding);
    }
  }

  function unbind() {
    if (!binding) return;
    stop(binding, videoId() === binding.id);
    binding.events.abort();
    binding.view.destroy();
    binding = null;
  }

  function mount() {
    if (!ready || navigating) return;
    const id = videoId();
    const player = document.querySelector('#movie_player');
    const video = player?.querySelector('video');
    const toolbar = player?.querySelector('.ytp-right-controls');
    if (binding && (binding.id !== id || binding.player !== player || binding.video !== video)) unbind();
    if (!id || !/^[\w-]{11}$/.test(id) || !video) return;
    if (binding) {
      binding.toolbar = toolbar;
      binding.view.setToolbar(toolbar);
      return;
    }
    const session = {id, player, video, toolbar, events: new AbortController(), run: 0, cues: [], liveCues: [],
      translations: new Map(), status: '', loading: false};
    session.view = createView({player, toolbar, onToggle: setEnabled,
      onModeChange: mode => {savePreferences({mode}); showState(session); tick(session);},
      onFontChange: fontScale => {savePreferences({fontScale}); showState(session);},
      onLoadFile: file => importFile(session, file), onDownload: () => download(session)});
    binding = session;
    video.addEventListener('seeking', () => {
      session.resumeAfter = performance.now() + 175;
      session.pending = null;
      if (session.source === 'live') {
        session.liveCues = [];
        session.liveText = '';
        session.cues = [];
      }
      session.view.showCaption(null);
    }, {signal: session.events.signal});
    showState(session);
    if (preferences.enabled) void start(session);
  }

  function queueMount() {
    if (mountTimer !== undefined) return;
    mountTimer = setTimeout(() => {mountTimer = undefined; mount();}, 130);
  }

  document.addEventListener('yt-navigate-start', () => {navigating = true; unbind();});
  document.addEventListener('yt-navigate-finish', () => {navigating = false; queueMount();});
  window.addEventListener('popstate', queueMount);
  new MutationObserver(records => {
    if (!binding || !binding.player.isConnected || !binding.video.isConnected ||
        binding.player.querySelector('.ytp-right-controls') !== binding.toolbar ||
        !binding.player.querySelector('[data-duizhao="youtube-button"]') ||
        records.some(record => record.target === binding.player || record.target.classList?.contains('ytp-chrome-bottom'))) queueMount();
  }).observe(document.documentElement, {childList: true, subtree: true});

  globalThis.duizhaoYouTube = {toggle() {mount(); if (!binding) return false; setEnabled(!preferences.enabled); return true;}};
  chrome.runtime.sendMessage({type: 'getYouTubePreferences'}).then(result => {
    if (result?.ok) preferences = {...preferences, ...result.preferences};
  }).catch(() => {}).finally(() => {ready = true; mount();});
})();
