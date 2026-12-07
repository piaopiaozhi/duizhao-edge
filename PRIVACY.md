# 对照译隐私政策 / Duizhao Translate Privacy Policy

更新日期 / Last updated: 2026-12-01 · 适用于 / Applies to: 对照译 · 自带 API

## 简体中文

对照译由 piaopiaozhi 维护。普通翻译可以在浏览器中完成，也可以按功能使用你选择的服务。扩展直接连接该服务。开发者不运营翻译中转服务器，不接收翻译内容或 API 密钥，也不通过扩展收集遥测、投放广告或出售数据。

### 哪些内容会被处理

| 功能 | 处理的内容 |
| --- | --- |
| 网页、划词和语法 | 开启网页翻译后，扩展分批处理可访问的英文正文、界面标签和后续加载的内容，可能包括已授权嵌入页面中的文字。点击划词小点会处理选区，使用模型词典时还会发送附近的一小段原文。点击「解析语法」会把所选句子发送给当前模型。页面地址用于本机判断适用站点和关联翻译任务。网页地址、标签页标题和浏览记录不会作为独立字段提交给翻译服务。如果正文或选区本身含有地址、姓名、消息等信息，它们会作为待译内容一起处理。 |
| PDF 和字幕文件 | 扩展在本机读取你选择的文件。PDF 工具提交指定页码内提取的文字，字幕工具提交要翻译的字幕文本。文件名、时间码、原始 PDF 和字幕文件留在本机。 |
| 无字幕逐句精听 | 开启精听且缺少字幕时间轴时，扩展在本机分析当前播放器音频的音量和停顿。音频只在内存中处理，识别到的句界临时保存在当前视频页面。 |
| 在线字幕 | 在 YouTube 上，扩展会在页面内识别当前视频，并临时读取、缓存播放器自己取得的字幕轨。需要时，扩展用浏览器当前的 YouTube 会话向 YouTube 请求该视频的字幕。启用翻译后会按播放进度预译当前及后续字幕，发送给翻译引擎的是字幕文本和语言信息。开启状态可沿用到后续视频。其他受支持的播放器可处理当前显示的字幕。 |
| 图片及截图文件 | 选择或拖入图片可在本机预览。点击「翻译图片」后，扩展会把整张图片转换为 JPEG，按需缩放、压缩，然后发送给所配置的视觉模型。因此图片上的人脸、背景和私人文字也会随图发送。图片工具读取你提供的文件，不会自动截取屏幕。 |

### 谁会收到请求

网页、划词、PDF、视频字幕和字幕文件可分别选择通道。浏览器本地翻译通过 Edge 提供的语言模型处理文字，首次使用可能由浏览器下载语言包。语法分析及图片翻译始终使用配置的大模型。

选择微软翻译时，扩展会向 Azure Translator 发送待译文字、语言参数及你的 Azure 密钥和区域信息。选择大模型时，扩展向配置中的 API 地址发送完成任务所需的内容、模型和翻译指令，并使用该配置的密钥认证。连接远程模型使用 HTTPS，本机回环服务也可使用 HTTP。点击「测速」会使用内置示例文字。远程服务可以看到发起请求的 IP 地址；其日志、保留期限、训练用途和删除方式取决于服务商及你的账户条款。

### 保存、删除与联系

- 扩展在当前浏览器配置文件的本地扩展存储中保存 API 地址和密钥、选用的模型、语言、各功能通道、悬浮工具及字幕偏好。密钥保存在本机，限扩展受信任的页面和后台读取，不使用扩展同步存储。请勿向其他人提供你的浏览器配置文件。
- 原文、译文、查词结果和字幕缓存临时存在页面或扩展后台内存中。扩展不建立持久翻译历史。你主动下载、复制或打印的结果由你和相应应用管理。
- 可在设置中关闭全站悬浮工具、删除大模型配置，在播放器中关闭字幕翻译，或在 Edge 的扩展详情里管理站点访问。移除扩展会清除其本地扩展存储，包括已保存的 Azure 密钥。若需撤销密钥或删除服务端记录，请通过提供该密钥或服务的账户办理。
- 隐私问题可通过项目的 GitHub Issues 联系维护者。该渠道公开，请只描述问题，避免附上密钥、私人文件或待译原文。[联系维护者](https://github.com/piaopiaozhi/duizhao-edge/issues)

## English

Duizhao Translate is maintained by piaopiaozhi. Text translation can run in the browser or connect directly to the service you choose for each feature. The developer operates no translation relay and receives neither your translation content nor your API keys. The extension has no developer telemetry or advertising and does not sell data.

| Feature | What is processed |
| --- | --- |
| Web pages, selections and grammar | Page translation processes accessible English text and interface labels in batches, including new content and permitted embedded frames. Clicking the selection button processes your selection. AI dictionary lookup also sends a short passage of surrounding text. Clicking the grammar button sends the selected sentence to the active model. Page addresses are used locally to identify supported sites and match requests. Page URLs, tab titles and browsing history are not submitted as separate translation fields. Anything present in the text itself, including names, messages or URLs, is part of the material sent. |
| PDF and subtitle files | The extension opens your file locally and submits extracted text from the chosen PDF pages or subtitle entries. The original file, filename and subtitle timestamps stay on the device. |
| Online captions | On YouTube the extension identifies the current video and temporarily reads and caches caption tracks obtained by the player. It can request a track from YouTube using your browser’s existing YouTube session. When translation is enabled, current and upcoming captions are translated ahead of playback. The translation engine receives caption text and language information. The enabled setting can carry over to subsequent videos. Other supported players can supply their visible captions. |
| Images and screenshot files | Selecting or dropping a file previews it locally. Clicking the image translation button sends the entire image, converted to JPEG and resized or compressed as needed, to your configured vision model. This includes any faces, backgrounds or private text visible in the image. The tool does not automatically capture your screen. |

Browser-local translation uses Edge’s model and may require a language pack download. Grammar analysis and image translation use the configured model even when a local engine is selected for ordinary text. Microsoft translation sends text, language parameters, your Azure key and region information to Azure Translator. Model requests go to the API endpoint you configure and include the task content, model, instructions and configured authentication key. Remote model endpoints use HTTPS. Local loopback endpoints can use HTTP. Connection tests use built-in sample text. Remote services can see the IP address used for the request. Their logging, retention, training and deletion practices depend on the provider and your account terms.

API settings and keys, models, languages, routing choices, floating tools and caption preferences are saved in extension-local storage in the current browser profile. Access is restricted to trusted extension contexts. The extension does not use browser sync storage for this information. Original text, results and captions are cached temporarily in page or extension memory, without a persistent translation history. Files you export, clipboard copies and printed output are managed by you and the relevant applications.

You can delete a model profile in settings, turn off floating tools or caption translation, and manage site access in Edge. Removing the extension clears its local extension storage, including saved Azure credentials. To revoke a key or request deletion of a provider’s records, use that provider’s account controls or contact the provider. For privacy questions, contact the maintainer through the public issue tracker. Please omit keys, private files and source text from your report. [Contact the maintainer](https://github.com/piaopiaozhi/duizhao-edge/issues)
