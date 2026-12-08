"""Build the Edge Add-ons ZIP from the extension checkout (Python 3.8+)."""
import argparse
import hashlib
import json
import tempfile
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
REQUIRED = (
    "manifest.json", "README.md", "PRIVACY.md", "LICENSE", "THIRD_PARTY_NOTICES.md",
    "background.js", "content.js", "settings.js", "floating.js", "floating-access.js",
    "grammar-view.js", "local-translation.js", "microsoft-engine.js",
    "page-control-label.js", "page-text.js", "text-translation-client.js",
    "web-terms.js", "webpage-recovery.js", "tool.css",
    "youtube-native-captions.js", "youtube-page.js", "youtube-player.css", "bilibili-listening.js",
    "youtube-timeline.js", "youtube-speech.js", "youtube-ui.js", "youtube.js",
    "pdf-vendor/LICENSE", "pdf-vendor/README.txt", "pdf-vendor/pdf.min.mjs",
    "pdf-vendor/pdf.worker.min.mjs", "pdf-vendor/cmaps/LICENSE",
    "pdf-vendor/standard_fonts/LICENSE_FOXIT", "pdf-vendor/standard_fonts/LICENSE_LIBERATION",
)


def package(output_dir):
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    paths = {ROOT / name for name in REQUIRED}
    for surface in ("popup", "options", "pdf", "image", "captions"):
        paths.update(ROOT / (surface + ext) for ext in (".js", ".css", ".html"))
    paths.update(ROOT / path for path in manifest["icons"].values())
    paths.add(ROOT / "_locales" / manifest["default_locale"] / "messages.json")
    paths.update((ROOT / "_locales").glob("*/messages.json"))
    paths.update((ROOT / "pdf-vendor/cmaps").glob("*.bcmap"))
    for ext in ("*.pfb", "*.ttf"):
        paths.update((ROOT / "pdf-vendor/standard_fonts").glob(ext))

    output_dir.mkdir(parents=True, exist_ok=True)
    target = output_dir / ("Duizhao-Edge-" + manifest["version"] + ".zip")
    with tempfile.TemporaryDirectory(dir=output_dir) as staging:
        archive = Path(staging) / target.name
        with zipfile.ZipFile(archive, "w") as zipped:
            for path in sorted(paths, key=lambda p: p.relative_to(ROOT).as_posix()):
                entry = zipfile.ZipInfo(path.relative_to(ROOT).as_posix(), (1980, 1, 1, 0, 0, 0))
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                zipped.writestr(entry, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        with zipfile.ZipFile(archive) as zipped:
            if zipped.testzip() is not None:
                raise ValueError("ZIP integrity check failed")
        archive.replace(target)
    print(f"{target}\nSHA-256  {hashlib.sha256(target.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out-dir", type=Path, default=ROOT / "dist")
    package(parser.parse_args().out_dir)
