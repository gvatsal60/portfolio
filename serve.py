"""Local preview server for the site (used by ``make serve``).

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

# Configuration
HOST = os.getenv("HOST", "0.0.0.0")
PORT = int(os.getenv("PORT", "0"))
DIRECTORY = os.getenv(
    "SRC_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "src")
)

# A front matter block: "---" on the first line, up to the next "---" line.
FRONT_MATTER = re.compile(
    rb"\A---\r?\n.*?^---[ \t]*\r?\n", re.DOTALL | re.MULTILINE)
# {{ site.name | default: 'fallback' }}  ->  fallback
LIQUID_DEFAULT = re.compile(
    rb"\{\{\s*[\w.]+\s*\|\s*default:\s*(['\"])(.*?)\1\s*\}\}")


class PagesHandler(SimpleHTTPRequestHandler):
    """Static file handler that renders HTML the way Jekyll would."""

    def send_head(self) -> BytesIO | BinaryIO | None:
        path = self.translate_path(self.path)
        if os.path.isdir(path):
            # Let the base class handle redirects ("/dir" -> "/dir/") first.
            if not self.path.split("?", 1)[0].endswith("/"):
                return super().send_head()
            path = os.path.join(path, "index.html")
        if not path.endswith((".html", ".htm")) or not os.path.isfile(path):
            return super().send_head()
        try:
            with open(path, "rb") as f:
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
