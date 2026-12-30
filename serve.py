"""
Local preview server for the site (used by ``make serve``).

GitHub Pages builds ``src/`` with Jekyll, which removes the YAML front matter
(the ``---`` block) from the top of HTML files and renders Liquid tags such as
``{{ site.resume_url | default: '#' }}``. This server does both, so the local
preview renders like the live site instead of falling into quirks mode or
showing raw ``{{ ... }}`` text. Only the ``default:`` fallback is applied; the
real URLs are injected by the GitHub Actions workflow and never used locally.
"""

import os
import re
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from typing import BinaryIO
from urllib.parse import unquote, urlsplit

# Configuration
HOST = os.getenv("HOST", "127.0.0.1")
PORT = int(os.getenv("PORT", "0"))
DIRECTORY = os.getenv(
    "SRC_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "src")
)

# A front matter block: "---" on the first line, up to the next "---" line.
FRONT_MATTER_RE = rb"\A---\r?\n.*?^---[ \t]*\r?\n"
FRONT_MATTER = re.compile(FRONT_MATTER_RE, re.DOTALL | re.MULTILINE)
# {{ site.name | default: 'fallback' }}  ->  fallback
LIQUID_DEFAULT_RE = rb"\{\{\s*[\w.]+\s*\|\s*default:\s*(['\"])(.*?)\1\s*\}\}"
LIQUID_DEFAULT = re.compile(LIQUID_DEFAULT_RE)


def html_pages() -> dict[str, str]:
    """
    Map URL paths to the HTML files under DIRECTORY.

    The request path is only used as a lookup key in this map, never to build
    a file path, so a request cannot reach files outside DIRECTORY.
    """
    pages: dict[str, str] = {}
    for folder, _, names in os.walk(DIRECTORY):
        for name in names:
            file_path = os.path.join(folder, name)
            if not name.endswith((".html", ".htm")):
                continue
            if os.path.islink(file_path):
                continue
            rel_path = os.path.relpath(file_path, DIRECTORY)
            url = "/" + rel_path.replace(os.sep, "/")
            pages[url] = file_path
            if name == "index.html":
                pages[url[: -len("index.html")]] = file_path
    return pages


class PagesHandler(SimpleHTTPRequestHandler):
    """Static file handler that renders HTML the way Jekyll would."""

    def send_head(self) -> BytesIO | BinaryIO | None:
        url = unquote(urlsplit(self.path).path)
        file_path = html_pages().get(url)
        if file_path is None:
            # Not an HTML page: the standard handler serves it (or sends 404).
            return super().send_head()
        try:
            with open(file_path, "rb") as f:
                mtime = os.fstat(f.fileno()).st_mtime
                raw = f.read()
        except OSError:
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return None
        body = FRONT_MATTER.sub(b"", raw, count=1)
        body = LIQUID_DEFAULT.sub(rb"\2", body)
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Last-Modified", self.date_time_string(int(mtime)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)
        return None


# Serve files from src/, wherever the script is run from
handler = partial(PagesHandler, directory=DIRECTORY)

if __name__ == "__main__":
    with ThreadingHTTPServer((HOST, PORT), handler) as server:
        print(f"Serving at http://localhost:{server.server_port}", flush=True)
        server.serve_forever()
