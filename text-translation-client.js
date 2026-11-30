(() => {
  if (globalThis.duizhaoTextTranslation) return;

  async function getConfig(feature) {
    const config = await chrome.runtime.sendMessage({type: 'getPageTarget', feature});
    if (!config?.ok) {
      throw Object.assign(new Error(config?.error || '无法读取普通翻译设置。'), {permanent: Boolean(config?.error)});
    }
    return config;
  }

  async function translate(message, signal) {
    const config = await getConfig(message.feature);
    signal?.throwIfAborted();
    if (message.profileKey !== undefined && config.profileKey !== message.profileKey) {
      throw Object.assign(new Error('翻译引擎或模型配置已切换，请重新开始翻译。'), {permanent: true});
    }
    if (config.engine !== 'local') {
      return chrome.runtime.sendMessage({...message, profileKey: config.profileKey, type: 'translate'});
    }
    const target = message.target || config.target || 'zh-CN';
    const local = globalThis.duizhaoLocalTranslation;
    if (!local) throw new Error('浏览器本地翻译未加载，请重新加载扩展和当前页面。');
    const translations = await local.translate(message.texts,
      {source: message.source, target, signal, preserveTerms: message.purpose === 'webpage'});
    signal?.throwIfAborted();
    return {ok: true, translations, target};
  }

  globalThis.duizhaoTextTranslation = {getConfig, translate};
})();
