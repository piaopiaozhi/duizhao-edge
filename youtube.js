(() => {
  if (globalThis.duizhaoYouTube || window.top !== window) return;
  const timeline = globalThis.duizhaoYouTubeTimeline;
  const bili = globalThis.duizhaoBilibili;
  const toolbarSelector = bili?.toolbarSelector || '.ytp-right-controls';
  const createView = globalThis.duizhaoYouTubeUI?.create;
  if (!timeline || !createView) return;

  const requestLimit = 2;
  const aheadBatchSize = 10;
  const aheadSeconds = 55;
  const liveMaxDelay = 5;

  let preferences = {enabled: false, mode: 'bilingual', fontScale: 1, pauseAfterSentence: true};
  let binding;
  let mountTimer;
  let ready = false;
  let navigating = false;
  let preferenceWrites = Promise.resolve();

  const videoId = bili?.videoId || (() => location.pathname === '/watch' && new URL(location.href).searchParams.get('v'));
  const ccButton = player => player.querySelector('button.ytp-subtitles-button');

  function showState(session) {
    session.view.update({...preferences, loading: session.loading, practice: session.practice,
      timed: hasTimedCues(session) || Boolean(session.speech?.available), practiceStatus: session.speech?.status,
      status: session.translationError || (session.buffering ? '正在预译字幕…' : session.status),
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

  function cancelBatches(session, keep = () => false) {
    for (const [id, batch] of session.requests) {
      if (keep(batch)) continue;
      session.requests.delete(id);
      batch.controller.abort();
      chrome.runtime.sendMessage({type: 'cancelYouTubeTranslation', subtitleRequestId: id}).catch(() => {});
    }
  }

  function stop(session, restore = true) {
    session.biliRequest?.abort();
    session.speech?.destroy();
    session.speech = null;
    resetSentence(session);
    session.run += 1;
    clearInterval(session.timer);
    clearTimeout(session.retryTimer);
    cancelBatches(session);
    session.waitingForVideo = false;
    session.loading = false;
    session.buffering = false;
    session.cues = [];
    session.liveBuffer = null;
    session.liveVisible = null;
    session.liveObservedText = '';
    session.liveIgnoredText = '';
    session.liveReadyAfter = 0;
    session.readingTrack = null;
    session.trackRequestRun = undefined;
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
    if (session.source === 'live') {
      cancelBatches(session);
      session.liveVisible = null;
    }
    clearTimeout(session.retryTimer);
    session.cues = cues;
    resetSentence(session);
    session.source = source;
    syncSpeech(session);
    session.language = language;
    session.loading = false;
    session.status = source === 'file' ? '正在使用导入的字幕。' : '已读取带时间轴的字幕。';
    setNativeLayer(session, true);
    showState(session);
    tick(session);
    return true;
  }

  async function readPageTrack(session, run) {
    if (!active(session, run) || session.trackRequestRun === run || session.player.classList.contains('ad-showing')) return false;
    session.trackRequestRun = run;
    let result;
    try {
      result = await chrome.runtime.sendMessage({type: 'readYouTubeTrack', videoId: session.id, target: session.target, preferNative: true});
      if (!active(session, run) || session.player.classList.contains('ad-showing')) return false;
      if (result?.ok && result.text) {
        const cues = timeline.buildTimeline(timeline.parseTimedText(result.text, result.format), result.language);
        if (installTimeline(session, cues, 'track', result.language)) return true;
      }
    } catch {
      // Continue with the captions the player can render.
    } finally {
      if (session.trackRequestRun === run) session.trackRequestRun = undefined;
    }
    if (!active(session, run)) return false;
    if (result?.language && !session.language) session.language = result.language;
    session.trackReason = result?.reason;
    return false;
  }

  function readNativeTrack(session) {
    const tracks = Array.from(session.video.textTracks || []).filter(track => ['captions', 'subtitles'].includes(track.kind));
    const track = tracks.find(item => item.mode === 'showing' && item.cues?.length) || session.readingTrack ||
      tracks.find(item => item.cues?.length);
    if (!track?.cues?.length || (track === session.readingTrack && track.cues.length === session.nativeCount)) return false;
    const raw = Array.from(track.cues).map(cue => ({start: cue.startTime, end: cue.endTime,
      text: cue.getCueAsHTML?.().textContent?.trim() || (typeof cue.text === 'string' ? cue.text : '')}));
    session.readingTrack = track;
    session.nativeCount = track.cues.length;
    const installed = installTimeline(session, timeline.buildTimeline(raw, track.language), 'native', track.language);
    if (installed && track.mode === 'showing') {
      session.nativeTrack = track;
      session.nativeMode = track.mode;
      track.mode = 'hidden';
    }
    return installed;
  }

  function enableNativeCC(session) {
    const native = ccButton(session.player);
    if (!native || native.disabled || native.getAttribute('aria-disabled') === 'true') return false;
    if (native.getAttribute('aria-pressed') === 'false') {
      native.click();
      session.openedCC = native;
    }
    return true;
  }

  function tapLiveCaptions(session, time, now) {
    const text = [...session.player.querySelectorAll('.ytp-caption-segment')]
      .map(element => element.textContent.trim()).filter(Boolean).join(' ');
    if (session.liveIgnoredText && (!text || text === session.liveIgnoredText)) return;
    session.liveIgnoredText = '';
    session.liveObservedText = text;
    session.liveBuffer ??= timeline.createLiveBuffer(session.language);
    const ready = session.liveBuffer.push(text, time, now);
    if (!ready.length) return;
    session.cues.push(...ready);
    if (session.cues.length > 250) session.cues.splice(0, session.cues.length - 250);
  }

  function canTranslate(session, now) {
    return needsTranslation() && !session.blocked && now >= session.resumeAfter;
  }

  function needsTranslation() {
    return !bili && (preferences.mode === 'bilingual' || preferences.mode === 'translation');
  }

  function translateBatch(session, cues) {
    if (!cues.length || session.requests.size >= requestLimit) return;
    const run = session.run;
    const subtitleRequestId = crypto.randomUUID();
    const texts = cues.map(cue => cue.text);
    const controller = new AbortController();
    session.requests.set(subtitleRequestId, {texts, start: cues[0].start, end: cues.at(-1).end, controller});
    const current = () => active(session, run) && session.requests.has(subtitleRequestId);
    globalThis.duizhaoTextTranslation.translate({feature: 'video', purpose: 'subtitles', videoId: session.id, subtitleRequestId, texts,
      source: session.language, target: session.target, profileKey: session.profileKey}, controller.signal).then(result => {
      if (!current()) return;
      if (!result?.ok || !Array.isArray(result.translations) || result.translations.length !== texts.length) {
        throw new Error(result?.error || '翻译服务暂不可用。');
      }
      texts.forEach((text, index) => {
        if (result.translations[index]?.trim()) session.translations.set(text, result.translations[index]);
      });
      session.failures = 0;
      session.translationError = '';
      showState(session);
    }).catch(error => {
      if (!current()) return;
      session.failures += 1;
      session.resumeAfter = performance.now() + 1600;
      session.blocked = session.failures >= 2 || /HTTP (?:400|401|402|403|404)\b|API 地址|配置已切换/u.test(error.message);
      session.translationError = session.blocked ? `${error.message} 重新开启字幕可重试。` : `${error.message} 正在准备重试。`;
      showState(session);
    }).finally(() => {
      if (!current()) return;
      session.requests.delete(subtitleRequestId);
      tick(session);
    });
  }

  function untimedCaption(session, time) {
    const ready = session.cues.findLast(cue => preferences.mode === 'original' || session.translations.has(cue.text));
    if (ready && ready !== session.liveVisible?.cue && time - ready.end <= liveMaxDelay) {
      session.liveVisible = {cue: ready, until: time + Math.min(5, Math.max(2.7, ready.text.length / 22))};
    }
    return time < session.liveVisible?.until ? session.liveVisible.cue : undefined;
  }

  function prefetch(session, time, index) {
    const inflight = new Set([...session.requests.values()].flatMap(batch => batch.texts));
    const missing = cue => !session.translations.has(cue.text) && !inflight.has(cue.text);
    if (session.source === 'live') {
      if (performance.now() < session.liveReadyAfter) return;
      const batch = [];
      for (const cue of session.cues.slice(-8)) {
        if (time - cue.end > liveMaxDelay || !missing(cue)) continue;
        batch.push(cue);
        inflight.add(cue.text);
      }
      translateBatch(session, batch);
      return;
    }
    const cues = session.cues;
    const first = index < 0 ? timeline.firstAtOrAfter(cues, time) : index;
    const upcoming = [];
    const horizon = time + Math.min(105, aheadSeconds * Math.max(1, session.video.playbackRate));
    for (let i = first; i < cues.length && cues[i].start <= horizon && upcoming.length <= aheadBatchSize * 2; i += 1) {
      const cue = cues[i];
      if (!missing(cue)) continue;
      upcoming.push(cue);
      inflight.add(cue.text);
    }
    if (upcoming.length && upcoming[0] === cues[first]) translateBatch(session, upcoming.splice(0, 1));
    while (upcoming.length && session.requests.size < requestLimit) {
      translateBatch(session, upcoming.splice(0, aheadBatchSize));
    }
  }

  function hasTimedCues(session) {
    return session.source !== 'live' && session.cues.length > 0;
  }

  function syncSpeech(session) {
    if (session.practice && active(session) && !hasTimedCues(session)) {
      if (!session.speech) {
        session.speech = globalThis.duizhaoSpeech.create(session.video, session.player, () => showState(session),
          bili && session.player.querySelector('audio[src]') || session.video);
        session.speech.start();
      }
    } else if (session.speech) {
      session.speech.destroy();
      session.speech = null;
    }
  }

  function resetSentence(session) {
    clearTimeout(session.sentenceTimer);
    session.sentenceTimer = undefined;
    session.sentence = null;
    session.sentenceStopped = false;
    session.sentenceSeek = undefined;
  }

  function playSentence(session, direction) {
    if (!active(session) || !session.practice ||
        session.player.classList.contains('ad-showing')) return false;
    if (!hasTimedCues(session)) return session.speech?.command(direction, preferences.pauseAfterSentence) || false;
    const {video, cues} = session;
    let index = session.sentence ? cues.indexOf(session.sentence) : timeline.activeIndex(cues, video.currentTime);
    if (index >= 0) index += direction;
    else {
      index = timeline.firstAtOrAfter(cues, video.currentTime);
      if (direction < 0 || (direction === 0 && index === cues.length)) index--;
    }
    const cue = cues[index];
    if (!cue) return true;
    resetSentence(session);
    session.sentence = preferences.pauseAfterSentence ? cue : null;
    session.sentenceSeek = cue.start;
    video.currentTime = cue.start;
    video.play().catch(() => {});
    return true;
  }

  function followSentence(session, time, index) {
    const {video} = session;
    if (session.sentenceStopped && video.paused) return session.sentence;
    if (session.sentenceStopped) resetSentence(session);
    const cue = session.sentence;
    if (!cue) return session.cues[index];
    if (video.paused) return cue;
    if (time >= cue.end) {
      clearTimeout(session.sentenceTimer);
      session.sentenceTimer = undefined;
      session.sentenceStopped = true;
      video.pause();
    } else if (session.sentenceTimer === undefined) {
      session.sentenceTimer = setTimeout(() => {
        session.sentenceTimer = undefined;
        tick(session);
      }, Math.max(10, (cue.end - time) * 1000 / (video.playbackRate || 1)));
    }
    return cue;
  }

  function tick(session) {
    if (!active(session)) return;
    if (session.player.classList.contains('ad-showing')) {
      if (!session.wasAd) resetSentence(session);
      if (!session.wasAd && session.source === 'live') clearLive(session);
      session.wasAd = true;
      setNativeLayer(session, false);
      session.view.showCaption(null);
      return;
    }
    if (session.wasAd) {
      session.wasAd = false;
      if (session.source || preferences.mode === 'hidden') setNativeLayer(session, true);
    }
    if (session.waitingForVideo) void findSource(session, session.run);
    if (!session.source) return;
    const time = session.video.currentTime;
    if (!Number.isFinite(time) || session.video.seeking) return;
    const now = performance.now();
    if (['live', 'native'].includes(session.source) && now >= session.nextNativeCheck) {
      session.nextNativeCheck = now + 950;
      if (readNativeTrack(session)) return;
    }
    const live = session.source === 'live';
    if (live) tapLiveCaptions(session, time, now);
    const index = live ? -1 : timeline.activeIndex(session.cues, time);
    let cue = live ? untimedCaption(session, time) : session.cues[index];
    if (session.practice && hasTimedCues(session)) cue = followSentence(session, time, index);
    const translation = cue && session.translations.get(cue.text);
    session.view.showCaption(cue && (translation || preferences.mode === 'original' || session.practice) ? {original: cue.text, translation} : null);
    if (canTranslate(session, now)) prefetch(session, time, index);
    const buffering = needsTranslation() && Boolean(!session.blocked &&
      (cue && !translation || session.requests.size && !session.translations.size));
    if (session.buffering !== buffering) {
      session.buffering = buffering;
      showState(session);
    }
  }

  function clearLive(session) {
    cancelBatches(session);
    session.liveBuffer = null;
    session.liveVisible = null;
    session.liveIgnoredText = session.liveObservedText;
    session.cues = [];
  }

  function retryTrack(session, run) {
    if (session.trackRetries >= 2 || !active(session, run) || (session.source && session.source !== 'live')) return;
    const delay = session.trackRetries++ ? 3700 : 1300;
    session.retryTimer = setTimeout(() => void findSource(session, run), delay);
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
    if (readNativeTrack(session)) return;
    const hasCC = enableNativeCC(session);
    if (hasCC && !session.source) {
      session.source = 'live';
      session.liveReadyAfter = performance.now() + 950;
      session.loading = false;
      session.status = '正在读取字幕轨道…';
      setNativeLayer(session, true);
      showState(session);
    }
    if (await readPageTrack(session, run) || !active(session, run)) return;
    if (session.player.classList.contains('ad-showing')) {
      void findSource(session, run);
      return;
    }
    if (session.source && session.source !== 'live') return;
    session.loading = false;
    session.status = hasCC ? '正在合并并翻译播放器字幕。' : '没有可读取的字幕。可以导入 SRT 或 VTT。';
    if (hasCC || session.trackReason !== 'noTrack') retryTrack(session, run);
    showState(session);
  }

  async function start(session) {
    stop(session);
    syncSpeech(session);
    if (preferences.mode === 'hidden') setNativeLayer(session, true);
    const run = session.run;
    session.loading = true;
    session.status = '正在读取字幕轨道…';
    session.trackReason = '';
    session.trackRetries = 0;
    session.nextNativeCheck = 0;
    session.language = '';
    session.wasAd = false;
    session.failures = 0;
    session.blocked = false;
    session.resumeAfter = 0;
    showState(session);
    if (!bili) try {
      const settings = await globalThis.duizhaoTextTranslation.getConfig('video');
      if (!active(session, run)) return;
      if (session.profileKey !== settings?.profileKey || session.target !== settings?.target) session.translations.clear();
      session.profileKey = settings?.profileKey;
      session.target = settings?.target;
    } catch (error) {
      if (!active(session, run)) return;
      session.blocked = true;
      session.translationError = error.message;
      showState(session);
    }
    if (!active(session, run)) return;
    session.timer = setInterval(() => tick(session), 100);
    if (session.localCues) {
      installTimeline(session, session.localCues, 'file');
      return;
    }
    if (!bili) return findSource(session, run);
    if (readNativeTrack(session)) return;
    session.biliRequest = new AbortController();
    try {
      const cues = await bili.readTrack(session.id, session.biliRequest.signal);
      if (!active(session, run)) return;
      if (installTimeline(session, cues, 'track')) return;
    } catch {
      if (!active(session, run)) return;
    }
    session.loading = false;
    session.status = '没有可读取的字幕轨，可按语音停顿精听或导入字幕。';
    showState(session);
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
      binding.practice = false;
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
    const player = bili ? document.querySelector('.bpx-player-container') || document.querySelector('#bilibili-player') :
      document.querySelector('#movie_player');
    const video = bili ? bili.findVideo(player) : player?.querySelector('video');
    const toolbar = player?.querySelector(toolbarSelector);
    if (binding && (binding.id !== id || binding.player !== player || binding.video !== video)) unbind();
    if (!id || (!bili && !/^[\w-]{11}$/.test(id)) || !video) return;
    if (binding) {
      binding.toolbar = toolbar;
      binding.view.setToolbar(toolbar);
      return;
    }
    const session = {id, player, video, toolbar, events: new AbortController(), run: 0, cues: [],
      translations: new Map(), requests: new Map(), status: '', loading: false};
    session.practice = Boolean(bili && preferences.enabled);
    session.view = createView({player, toolbar, listeningOnly: Boolean(bili), onToggle: setEnabled,
      onPractice: enabled => {
        resetSentence(session);
        session.practice = enabled;
        if (bili && !enabled) setEnabled(false);
        if (enabled && !preferences.enabled) setEnabled(true);
        else syncSpeech(session);
        showState(session);
        tick(session);
      },
      onSentence: direction => playSentence(session, direction),
      onPauseAfterSentence: pauseAfterSentence => {
        savePreferences({pauseAfterSentence});
        if (!pauseAfterSentence) {
          resetSentence(session);
          session.speech?.resetTarget();
        }
        showState(session);
      },
      onSpace: () => {
        resetSentence(session);
        session.speech?.resetTarget();
        if (video.paused) video.play().catch(() => {});
        else video.pause();
      },
      onModeChange: mode => {
        savePreferences({mode});
        if (!needsTranslation()) cancelBatches(session);
        if (preferences.enabled && !session.player.classList.contains('ad-showing')) {
          setNativeLayer(session, mode === 'hidden' || Boolean(session.source));
        }
        session.liveVisible = null;
        showState(session);
        tick(session);
      },
      onFontChange: fontScale => {savePreferences({fontScale}); showState(session);},
      onLoadFile: file => importFile(session, file), onDownload: () => download(session)});
    binding = session;
    video.addEventListener('seeking', () => {
      const time = video.currentTime;
      if (session.sentenceSeek === undefined || Math.abs(time - session.sentenceSeek) > 0.05) resetSentence(session);
      if (session.source === 'live') clearLive(session);
      else cancelBatches(session, batch => batch.end >= time && batch.start <= time + 24);
      session.view.showCaption(null);
    }, {signal: session.events.signal});
    video.addEventListener('seeked', () => {
      session.sentenceSeek = undefined;
      tick(session);
    }, {signal: session.events.signal});
    for (const event of ['ratechange', 'playing', 'pause', 'ended']) {
      video.addEventListener(event, () => {
        clearTimeout(session.sentenceTimer);
        session.sentenceTimer = undefined;
        tick(session);
      }, {signal: session.events.signal});
    }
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
    if (!binding || !binding.player.isConnected || !binding.video.isConnected || (bili && binding.id !== videoId()) ||
        binding.player.querySelector(toolbarSelector) !== binding.toolbar ||
        !binding.player.querySelector('[data-duizhao="youtube-button"]') ||
        records.some(record => record.target === binding.player || record.target.classList?.contains('ytp-chrome-bottom'))) queueMount();
  }).observe(document.documentElement, {childList: true, subtree: true});

  globalThis.duizhaoYouTube = {toggle() {mount(); if (!binding) return false; setEnabled(!preferences.enabled); return true;}};
  chrome.runtime.sendMessage({type: 'getYouTubePreferences'}).then(result => {
    if (result?.ok) preferences = {...preferences, ...result.preferences};
    if (bili && preferences.mode !== 'hidden') preferences.mode = 'original';
  }).catch(() => {}).finally(() => {ready = true; mount();});
})();
