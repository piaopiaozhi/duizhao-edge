# 第三方组件与许可

对照译随包附带 Mozilla PDF.js 及其字符映射和标准字体，用于在浏览器本地提取 PDF 文本。这些文件位于 `pdf-vendor/`，版本为 pdfjs-dist 5.6.205。[来源与版本记录](pdf-vendor/README.txt) · [PDF.js 上游版本](https://github.com/mozilla/pdf.js/releases/tag/v5.6.205)

| 文件 | 权利人及许可 |
| --- | --- |
| `pdf-vendor/pdf.min.mjs`、`pdf-vendor/pdf.worker.min.mjs` | Copyright 2024 Mozilla Foundation。采用 [Apache License 2.0](pdf-vendor/LICENSE)。 |
| `pdf-vendor/cmaps/*.bcmap` | Copyright 1990–2009 Adobe Systems Incorporated。采用随附的 [Adobe 三条款许可](pdf-vendor/cmaps/LICENSE)。 |
| `pdf-vendor/standard_fonts/Foxit*.pfb` | Copyright 2014 PDFium Authors。采用随附的 [Foxit 字体三条款许可](pdf-vendor/standard_fonts/LICENSE_FOXIT)。 |
| `pdf-vendor/standard_fonts/LiberationSans-*.ttf` | 数字化数据权利人为 Google Corporation（2010）和 Red Hat, Inc.（2012）。采用 [SIL Open Font License 1.1](pdf-vendor/standard_fonts/LICENSE_LIBERATION)，保留字体名称以该文件中的声明为准。 |

发布含这些文件的源码或扩展包时，请随附上述版权声明和许可文本。
