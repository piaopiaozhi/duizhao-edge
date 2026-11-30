// Runs in YouTube's main world through chrome.scripting.executeScript.
// Keep every helper inside this function so the browser can serialize it.
export async function readYouTubeCaptions(videoId, targetLanguage) {
  const acceptedHosts = ['www.youtube.com', 'm.youtube.com', 'youtube.com'];
  const expectedId = typeof videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : '';
  const origin = window.location.origin;

  function currentVideoId() {
    const location = new URL(window.location.href);
    if (location.protocol !== 'https:' || !acceptedHosts.includes(location.hostname) || location.origin !== origin) return '';
    if (location.pathname === '/watch') return location.searchParams.get('v') || '';
    return /^\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})(?:\/)?$/.exec(location.pathname)?.[1] || '';
  }

  if (!expectedId || currentVideoId() !== expectedId) return {reason: 'changed', videoId: expectedId};

  function invoke(player, name, ...args) {
    try {
      return player?.[name]?.(...args);
    } catch {
      return undefined;
    }
  }

  function parsePlayerResponse(value) {
    if (typeof value !== 'string') return value;
    if (value.length > 4 * 1024 * 1024) return undefined;
    try {
      return JSON.parse(value);
    } catch {
      return undefined;
    }
  }

  function languageCode(value) {
    return typeof value === 'string' && value.length <= 44 && /^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/i.test(value) ? value : '';
  }

  function primaryLanguage(value) {
    return languageCode(value).toLowerCase().split('-')[0];
  }

  function captionUrl(value) {
    if (typeof value !== 'string' || !value || value.length > 16000) return null;
    try {
      const url = new URL(value, origin);
      if (url.origin !== origin || url.protocol !== 'https:' || url.username || url.password || url.hash ||
          url.pathname !== '/api/timedtext' || url.searchParams.getAll('v').length !== 1 ||
          url.searchParams.get('v') !== expectedId || url.searchParams.has('tlang')) return null;
      return url;
    } catch {
      return null;
    }
  }

  const player = document.getElementById('movie_player') || document.querySelector('.html5-video-player');
  const response = [invoke(player, 'getPlayerResponse'), window.ytInitialPlayerResponse]
    .map(parsePlayerResponse).find(value => value?.videoDetails?.videoId === expectedId);
  const renderer = response?.captions?.playerCaptionsTracklistRenderer;
  const listedTracks = Array.isArray(renderer?.captionTracks) ? renderer.captionTracks.slice(0, 150) : [];
  const moduleTracks = invoke(player, 'getOption', 'captions', 'tracklist');
  const tracks = listedTracks.length ? listedTracks : (Array.isArray(moduleTracks) ? moduleTracks.slice(0, 150) : []);
  const nativeSelection = invoke(player, 'getOption', 'captions', 'track');
  const selectedLanguage = languageCode(typeof nativeSelection === 'string' ? nativeSelection : nativeSelection?.languageCode).toLowerCase();
  const selectedKind = typeof nativeSelection?.kind === 'string' ? nativeSelection.kind : '';
  const selectedVss = typeof nativeSelection?.vssId === 'string' ? nativeSelection.vssId : '';
  const audioTrack = renderer?.audioTracks?.[renderer.defaultAudioTrackIndex ?? 0];
  const defaultTrack = listedTracks[audioTrack?.defaultCaptionTrackIndex];
  const audioLanguage = languageCode(response?.videoDetails?.defaultAudioLanguage) ||
    languageCode(audioTrack?.languageCode) || languageCode(defaultTrack?.languageCode);
  const target = primaryLanguage(targetLanguage);
  const candidates = new Map();

  function addCandidate(value, track, observed = false) {
    const url = captionUrl(value);
    if (!url) return;
    const language = languageCode(track?.languageCode) || languageCode(url.searchParams.get('lang'));
    const kind = url.searchParams.get('kind') || track?.kind || '';
    const short = primaryLanguage(language);
    let score = observed ? 15 : 0;
    if (selectedVss && track?.vssId === selectedVss) score += 480;
    if (selectedLanguage && language.toLowerCase() === selectedLanguage) {
      score += 240;
      if (kind === selectedKind) score += 80;
    }
    if (short && short === primaryLanguage(audioLanguage)) score += 100;
    if (kind !== 'asr') score += 35;
    if (track === defaultTrack && defaultTrack) score += 10;
    if (short && target && short !== target) score += 5;
    const previous = candidates.get(url.href);
    if (!previous || score > previous.score) candidates.set(url.href, {url: url.href, language, score});
  }

  for (const track of tracks) addCandidate(track?.baseUrl, track);

  // An already-used caption URL can carry access parameters supplied by the player.
  // Reuse only its exact same-origin source URL, with no generated auth parameters.
  try {
    for (const entry of performance.getEntriesByType('resource').slice(-180)) {
      const url = captionUrl(entry.name);
      if (!url) continue;
      const track = tracks.find(item => item?.languageCode === url.searchParams.get('lang') &&
        (item?.kind || '') === (url.searchParams.get('kind') || ''));
      addCandidate(entry.name, track, true);
    }
  } catch {
    // Resource timing is optional. Track list candidates still work without it.
  }

  if (!candidates.size) {
    return tracks.length || !response
      ? {reason: 'unavailable', videoId: expectedId, hasTrack: tracks.length > 0}
      : {reason: 'noTrack', videoId: expectedId, hasTrack: false};
  }

  const sizeLimit = 10 * 1024 * 1024;

  async function boundedText(response) {
    if (!response.ok) return '';
    const count = Number(response.headers.get('content-length'));
    if (!response.body || count > sizeLimit) {
      if (response.body) await response.body.cancel().catch(() => {});
      return '';
    }
    const chunks = [];
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    try {
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > sizeLimit) {
          await reader.cancel().catch(() => {});
          return '';
        }
        chunks.push(decoder.decode(value, {stream: true}));
      }
      chunks.push(decoder.decode());
      return chunks.join('').trimStart().replace(/^\)\]\}'\r?\n/, '');
    } finally {
      reader.releaseLock();
    }
  }

  function formatOf(text) {
    if (/^WEBVTT(?:[ \t\r\n]|$)/.test(text)) return 'vtt';
    if (/^(?:<\?xml[^>]*\?>\s*)?<(?:transcript|timedtext|tt)(?=[\s>])/i.test(text) && /<(?:p|text)\s/i.test(text)) return 'xml';
    if (!text.startsWith('{')) return '';
    try {
      const {events} = JSON.parse(text);
      return Array.isArray(events) && events.some(event => Number.isFinite(event?.tStartMs) &&
        Array.isArray(event.segs) && event.segs.some(segment => typeof segment?.utf8 === 'string' && segment.utf8.trim())) ? 'json3' : '';
    } catch {
      return '';
    }
  }

  const ordered = [...candidates.values()].sort((first, second) => second.score - first.score);
  const timer = AbortSignal.timeout(5600);
  for (const candidate of ordered.slice(0, 3)) {
    if (currentVideoId() !== expectedId) return {reason: 'changed', videoId: expectedId};
    if (timer.aborted) break;
    try {
      const signal = AbortSignal.any([timer, AbortSignal.timeout(2300)]);
      const response = await fetch(candidate.url, {credentials: 'same-origin', redirect: 'error', signal});
      const text = await boundedText(response);
      if (currentVideoId() !== expectedId) return {reason: 'changed', videoId: expectedId};
      const format = formatOf(text);
      if (format) return {videoId: expectedId, language: candidate.language, text, format};
    } catch {
      // Empty, expired, blocked and timed-out tracks can use the player's visible captions.
    }
  }
  return currentVideoId() === expectedId
    ? {reason: 'unavailable', videoId: expectedId, hasTrack: true, language: ordered[0]?.language || ''}
    : {reason: 'changed', videoId: expectedId};
}
