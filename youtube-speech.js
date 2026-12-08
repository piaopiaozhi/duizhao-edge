(() => {
  // Analyse a copy of the player's audio. The video keeps its normal output.
  function create(video, player, notify, audioSource = video) {
    const cues = [];
    const events = new AbortController();
    const listen = {signal: events.signal};
    const samples = new Float32Array(1024);
    let context, stream, input, analyser, interval;
    let currentStart, lastVoice, lastTime, replay, held, ownSeek, silentSince;
    let armed = false, skipCurrent = false, noise = 0.001;
    let status = '正在准备按语音停顿分句…';
    let available = false;
    function report(text, ready) {
      if (text === status && available === ready) return;
      status = text;
      available = ready;
      notify();
    }
    function resetTarget() {
      replay = held = ownSeek = undefined;
      armed = skipCurrent = false;
    }
    function remember(start, end) {
      const existing = cues.find(cue => cue.start < end && start < cue.end);
      if (existing) return existing;
      const cue = {start, end};
      const next = cues.findIndex(item => item.start > start);
      cues.splice(next < 0 ? cues.length : next, 0, cue);
      return cue;
    }
    function finish(time) {
      if (currentStart === undefined) return;
      const start = currentStart;
      currentStart = undefined;
      if (lastVoice - start < 0.16) return;
      const cue = remember(start, Math.min(time, lastVoice + 0.1));
      if (skipCurrent) skipCurrent = false;
      else if (armed && !replay) stopAt(cue);
    }
    function stopAt(cue) {
      held = cue;
      armed = false;
      replay = undefined;
      video.pause();
    }
    function sample() {
      if (player.classList.contains('ad-showing')) {
        currentStart = undefined;
        resetTarget();
        return;
      }
      if (!analyser || video.paused || video.seeking || context.state !== 'running') return;
      const time = video.currentTime;
      if (time === lastTime) return;
      lastTime = time;
      if (replay && time >= replay.end) {
        const cue = replay;
        replay = undefined;
        currentStart = undefined;
        if (armed) stopAt(cue);
        return;
      }
      if (replay) return;
      analyser.getFloatTimeDomainData(samples);
      let energy = 0;
      for (const sample of samples) energy += sample * sample;
      const rms = Math.sqrt(energy / samples.length);
      const voiced = rms > Math.max(0.003, noise * 3);
      if (voiced) {
        silentSince = undefined;
        report('按语音停顿实时分句，可回听已识别的句子。', true);
        if (currentStart === undefined) currentStart = Math.max(0, time - 0.05);
        lastVoice = time;
      } else {
        silentSince ??= time;
        if (time - silentSince >= 6) report('暂未检测到语音，请确认视频正在讲话且播放器音轨可读取。', true);
        noise += 0.03 * (rms - noise);
        if (currentStart !== undefined && time - lastVoice >= 0.4) finish(time);
      }
    }
    function attachAudio() {
      if (!context || !stream) return;
      input?.disconnect();
      analyser = undefined;
      const track = stream.getAudioTracks().find(item => item.readyState === 'live');
      if (!track) {
        report('等待播放器音轨，可先播放视频。', false);
        return;
      }
      input = context.createMediaStreamSource(new MediaStream([track]));
      analyser = context.createAnalyser();
      analyser.fftSize = samples.length;
      input.connect(analyser);
      report('按语音停顿实时分句，可回听已识别的句子。', true);
    }
    function resumeAudio() {
      if (context?.state === 'suspended') context.resume().catch(() => {});
    }
    function start() {
      try {
        context = new AudioContext();
        resumeAudio();
        stream = audioSource.captureStream();
        stream.addEventListener('addtrack', attachAudio, listen);
        stream.addEventListener('removetrack', attachAudio, listen);
        attachAudio();
        interval = setInterval(sample, 25);
      } catch {
        report('播放器音轨不可读取。可导入 SRT 或 VTT 进行精听。', false);
      }
      video.addEventListener('play', () => {
        resumeAudio();
        if (held) resetTarget();
      }, listen);
      video.addEventListener('ended', () => finish(video.currentTime), listen);
      video.addEventListener('seeking', () => {
        currentStart = lastTime = silentSince = undefined;
        if (ownSeek === undefined || Math.abs(video.currentTime - ownSeek) > 0.1) resetTarget();
      }, listen);
      video.addEventListener('seeked', () => { ownSeek = undefined; }, listen);
    }
    function command(direction, pauseAfter) {
      if (!available) return false;
      resumeAudio();
      const time = video.currentTime;
      const anchor = held || replay || cues.find(cue => cue.start <= time && time < cue.end);
      const position = anchor ? anchor.start : (currentStart ?? time);
      let cue;
      if (direction < 0) cue = cues.findLast(item => item.start < position);
      else if (direction > 0) cue = cues.find(item => item.start > position);
      else cue = anchor || (currentStart === undefined ? cues.findLast(item => item.end <= time && time - item.end < 1) : undefined);
      if (direction < 0 && !cue) return true;
      const skip = direction > 0 && !cue && !anchor && currentStart !== undefined;
      let startAt = cue?.start;
      if (!cue && direction === 0) startAt = currentStart;
      if (!cue && direction > 0 && anchor) startAt = anchor.end;
      resetTarget();
      replay = cue;
      armed = pauseAfter;
      skipCurrent = skip;
      if (startAt !== undefined) {
        currentStart = undefined;
        ownSeek = startAt;
        video.currentTime = startAt;
      }
      video.play().catch(() => {});
      return true;
    }
    function destroy() {
      events.abort();
      clearInterval(interval);
      input?.disconnect();
      stream?.getTracks().forEach(track => track.stop());
      context?.close().catch(() => {});
    }
    return {start, command, destroy, resetTarget, get status() { return status; }, get available() { return available; }};
  }
  globalThis.duizhaoSpeech = {create};
})();
