const maximumBackoffMs = 10_000;
const maximumTransientRetries = 2;

export function retryAfterMs(response) {
  const value = response.headers?.get?.('Retry-After')?.trim();
  if (!value) return undefined;
  const delay = /^\d+(?:\.\d+)?$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isNaN(delay) ? undefined : Math.max(0, Math.min(delay, 15_000));
}

function translatedText(value) {
  if (typeof value !== 'string' || value.length > 24_000) return null;
  return value.trim() || null;
}

function readTranslations(response, entries) {
  let data = response;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''));
    } catch {
      return [];
    }
  }
  const rows = Array.isArray(data) ? data : data?.translations;
  if (!Array.isArray(rows)) return [];

  const positional = rows.every(row => row === null || typeof row !== 'object');
  if (positional) {
    // A missing positional entry could occur anywhere, so only aligned arrays are usable.
    return rows.length === entries.length ? rows.map(translatedText) : [];
  }

  const positions = new Map(entries.map(({id}, index) => [id, index]));
  const seen = new Set();
  const aligned = Array(entries.length).fill(null);
  for (const row of rows) {
    const index = positions.get(row?.id);
    if (index === undefined) continue;
    // Reject both copies when a model returns the same identifier more than once.
    aligned[index] = seen.has(index) ? null : translatedText(row.text);
    seen.add(index);
  }
  return aligned;
}

function failureKind(error) {
  if (error?.permanent) return 'permanent';
  const status = error?.status;
  if (status === 413) return 'split';
  if (status === 408 || status === 425 || status === 429 || (status >= 500 && status <= 599)) return 'temporary';
  if ((status >= 400 && status <= 499) || error?.retryable === false) return 'permanent';
  if (error?.format || error?.name === 'SyntaxError' ||
      /译文(?:数量|格式)|无法读取的数据|输出达到长度上限|返回了空内容|返回有效的 JSON|响应格式异常/u.test(error?.message || '')) {
    return 'format';
  }
  if (/请在设置中填写|请先在设置中|未获准连接|翻译通道已切换|模型配置已切换|Azure 资源区域代码/u.test(error?.message || '')) {
    return 'permanent';
  }
  return 'temporary';
}

function wait(milliseconds, signal) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', cancel);
      resolve();
    }, milliseconds);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal?.addEventListener('abort', cancel, {once: true});
  });
}

export async function recoverWebpageBatch(segments, {request, signal}) {
  const values = Array(segments.length).fill(null);
  const entries = segments.map((text, index) => ({text, index, id: `p${index + 1}`}));
  const jobs = entries.length ? [{entries, retryFormat: true}] : [];
  let remainingRequests = Math.min(40, segments.length * 3 + 2);

  async function requestJob(items) {
    for (let retry = 0; remainingRequests > 0; retry += 1) {
      signal?.throwIfAborted();
      remainingRequests -= 1;
      try {
        const response = await request(items.map(item => item.text), items.map(item => item.id));
        signal?.throwIfAborted();
        return {translations: readTranslations(response, items)};
      } catch (error) {
        signal?.throwIfAborted();
        const kind = failureKind(error);
        if (kind === 'permanent') {
          if (error?.permanent) throw error;
          throw Object.assign(new Error(error?.message || '翻译配置不可用。', {cause: error}), {permanent: true});
        }
        if (kind !== 'temporary') return {translations: [], split: kind === 'split'};
        if (!remainingRequests || retry >= maximumTransientRetries) break;
        const minimumWait = Number.isFinite(error?.retryAfterMs) ? error.retryAfterMs : 0;
        // Leave long rate-limit windows untouched so a quick retry cannot prolong them.
        if (minimumWait > maximumBackoffMs) break;
        const backoff = Math.max(350 * (2 ** retry), minimumWait);
        const jitter = Math.floor(Math.random() * 100);
        await wait(Math.min(maximumBackoffMs, backoff + jitter), signal);
      }
    }
    return null;
  }

  for (let cursor = 0; cursor < jobs.length && remainingRequests > 0; cursor += 1) {
    const job = jobs[cursor];
    const result = await requestJob(job.entries);
    if (!result) continue;
    const missing = job.entries.filter((entry, index) => {
      const value = result.translations[index];
      if (!value) return true;
      values[entry.index] = value;
      return false;
    });
    if (!missing.length) continue;
    if (!result.split && (job.retryFormat || missing.length < job.entries.length)) {
      jobs.push({entries: missing, retryFormat: false});
    } else if (missing.length > 1) {
      const middle = Math.ceil(missing.length / 2);
      for (const half of [missing.slice(0, middle), missing.slice(middle)]) {
        jobs.push({entries: half, retryFormat: half.length === 1});
      }
    }
  }
  signal?.throwIfAborted();
  return values;
}
