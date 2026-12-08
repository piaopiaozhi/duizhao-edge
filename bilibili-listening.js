(() => {
  function videoId() {
    const match = location.pathname.match(/^\/video\/(BV[\da-zA-Z]+|av\d+)(?:\/|$)/i);
    if (!match) return '';
    const part = Number(new URLSearchParams(location.search).get('p') || 1);
    return Number.isSafeInteger(part) && part > 0 ? match[1] + ':' + part : '';
  }

  async function readTrack(id, signal) {
    const [video, part] = id.split(':');
    const query = new URLSearchParams(/^av/i.test(video) ? {aid: video.slice(2)} : {bvid: video});
    async function api(path) {
      const response = await fetch('https://api.bilibili.com' + path + '?' + query, {credentials: 'include', signal});
      if (!response.ok) return null;
      const result = await response.json();
      return result.code === 0 ? result.data : null;
    }
    const info = await api('/x/web-interface/view');
    const cid = info?.pages?.find(page => page.page === Number(part))?.cid;
    if (!cid) return [];
    query.set('cid', cid);
    const player = await api('/x/player/v2');
    const tracks = player?.subtitle?.subtitles?.filter(track => track.subtitle_url) || [];
    const track = tracks.find(item => /^(?:ai-)?en(?:-|$)/i.test(item.lan)) || tracks[0];
    if (!track) return [];
    const url = new URL(track.subtitle_url, location.href);
    if (url.protocol !== 'https:' || !/(?:^|\.)(?:bilibili\.com|hdslb\.com|biliapi\.net)$/.test(url.hostname)) return [];
    const response = await fetch(url, {signal, credentials: 'omit'});
    if (!response.ok) return [];
    const {body} = await response.json();
    if (!Array.isArray(body)) return [];
    const cues = body.filter(row => Number.isFinite(row?.from) && Number.isFinite(row.to) &&
      row.to > row.from && typeof row.content === 'string').map(row => ({start: row.from, end: row.to, text: row.content}));
    return globalThis.duizhaoYouTubeTimeline.buildTimeline(cues, track.lan);
  }

  function findVideo(player) {
    const video = player?.querySelector('video');
    if (video) return video;
    const custom = player?.querySelector('bwp-video');
    if (!custom) return null;
    const root = custom.shadowRoot || chrome.dom?.openOrClosedShadowRoot(custom);
    return root?.querySelector('video') || (typeof custom.play === 'function' ? custom : null);
  }

  globalThis.duizhaoBilibili = {videoId, readTrack, findVideo,
    toolbarSelector: '.bpx-player-control-bottom-right'};
})();
