"""Build a self-contained SelfLab demo after npm run build."""
from __future__ import annotations

import base64
import html
import re
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
DIST = PROJECT / "dist"
PACKAGES = (
    "react", "react-dom", "scheduler", "papaparse", "lucide-react", "jstat",
    "zod", "idb-keyval", "@fontsource-variable/space-grotesk",
    "@fontsource-variable/inter", "@fontsource/chakra-petch", "@fontsource/ibm-plex-mono",
)
TYPES = {
    ".woff2": "font/woff2", ".woff": "font/woff", ".svg": "image/svg+xml",
    ".png": "image/png",
}


def asset(name: str) -> Path:
    path = (DIST / name.strip().lstrip("/")).resolve()
    if not path.is_relative_to(DIST):
        raise ValueError("Asset must be in dist")
    return path


def data_uri(name: str) -> str:
    path = asset(name)
    encoded = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{TYPES[path.suffix]};base64,{encoded}"


def inline_script(match: re.Match[str]) -> str:
    code = asset(match[1]).read_text()
    if "</script" in code.lower() or re.search(r'''["']/assets/''', code):
        raise ValueError("Check script and chunk references before packing")
    return '<script type="module">' + code + '</script>'


def inline_style(match: re.Match[str]) -> str:
    def convert(url: re.Match[str]) -> str:
        name = url[1].strip(chr(34) + chr(39))
        return url[0] if name.startswith("data:") else f"url({data_uri(name)})"

    style = re.sub(r"url\(([^)]+)\)", convert, asset(match[1]).read_text())
    return f"<style>{style}</style>"


def notices() -> str:
    texts = []
    for package in PACKAGES:
        folder = PROJECT / "node_modules" / package
        license_file = next(p for p in folder.iterdir() if p.name.lower().startswith("licen"))
        texts.append(package + "\n\n" + license_file.read_text())
    return '<template id="licenses">' + html.escape("\n\n".join(texts)) + "</template>"


def main() -> None:
    doc = asset("index.html").read_text()
    doc = re.sub(r'<script[^>]*src="([^"]+\.js)"[^>]*></script>', inline_script, doc)
    doc = re.sub(r'<link[^>]*href="([^"]+\.css)"[^>]*>', inline_style, doc)
    doc = doc.replace('/favicon.svg', data_uri("favicon.svg"))
    doc = doc.replace("</body>", notices() + "</body>")
    if "<style>" not in doc or '<script type="module">' not in doc or '<link rel="modulepreload"' in doc:
        raise ValueError("Expected a single JS and CSS bundle")
    out = DIST / "SelfLab.html"
    out.write_text(doc)
    print("Wrote", out, out.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
