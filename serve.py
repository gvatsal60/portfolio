"""Local preview server for the site (used by ``make serve``)."""

# GitHub Pages builds ``src/`` with Jekyll, which removes the YAML front matter
# (the ``---`` block) from the top of HTML files and renders Liquid tags such
# as ``{{ site.resume_url | default: '#' }}``. This server does both, so the
# local preview renders like the live site instead of falling into quirks mode
# or showing raw ``{{ ... }}`` text. Only the ``default:`` fallback is applied;
# the real URLs are injected by the GitHub Actions workflow, never used locally.
#
# Only files that were found by scanning ``src/`` are served. A request path is
# normalised and used as a lookup key, never to build a file path.

import ipaddress
import os
import re
import socket
import stat
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from posixpath import normpath
from typing import BinaryIO
from urllib.parse import unquote, urlsplit

# Configuration
LOOPBACK = ("127.0.0.1", "localhost", "::1")
HOST = os.getenv("HOST", "127.0.0.1")
PORT = int(os.getenv("PORT", "0"))
SRC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "src")
DIRECTORY = os.path.realpath(os.getenv("SRC_DIR", SRC_DIR))
# Host headers accepted by the server ("*" accepts any). While the server is
# bound to loopback only local names are accepted, which stops DNS rebinding.
ALLOWED_HOSTS = {
    name.strip().lower()
    for name in os.getenv(
        "ALLOWED_HOSTS", ",".join(LOOPBACK) if HOST in LOOPBACK else "*"
    ).split(",")
    if name.strip()
}

# A front matter block: "---" on the first line, up to the next "---" line.
FRONT_MATTER_RE = rb"\A---\r?\n.*?^---[ \t]*\r?\n"
FRONT_MATTER = re.compile(FRONT_MATTER_RE, re.DOTALL | re.MULTILINE)
# {{ site.name | default: 'fallback' }}  ->  fallback
LIQUID_DEFAULT_RE = rb"\{\{\s*[\w.]+\s*\|\s*default:\s*(['\"])(.*?)\1\s*\}\}"
LIQUID_DEFAULT = re.compile(LIQUID_DEFAULT_RE)
HTML_SUFFIXES = (".html", ".htm")


def inside_directory(path: str) -> bool:
    """Return True when the real path of ``path`` is inside DIRECTORY."""
    return os.path.commonpath([DIRECTORY, os.path.realpath(path)]) == DIRECTORY


def site_files() -> dict[str, str]:
    """Map URL paths to the files under DIRECTORY (scanned on each call)."""
    files: dict[str, str] = {}
    for folder, _, names in os.walk(DIRECTORY):
        for name in names:
            file_path = os.path.join(folder, name)
            if not inside_directory(file_path):
                continue
            rel_path = os.path.relpath(file_path, DIRECTORY)
            url = "/" + rel_path.replace(os.sep, "/")
            files[url] = file_path
            if name == "index.html":
                files[url.removesuffix("index.html")] = file_path
    return files


def read_file(path: str) -> tuple[bytes, float]:
    """Read a regular file without following a symlink at the last step."""
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0)
    with os.fdopen(os.open(path, flags), "rb") as f:
        info = os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode):
            raise OSError("not a regular file")
        return f.read(), info.st_mtime


def hostname(host_header: str) -> str:
    """Return the lower-case host name from a Host header, without the port."""
    if host_header.startswith("["):
        return host_header.partition("]")[0].lstrip("[").lower()
    return host_header.rsplit(":", 1)[0].lower()


def lan_address() -> str | None:
    """Return this machine's address on the local network, if it has one."""
    try:
        found = socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)
    except OSError:
        return None
    for _, _, _, _, sockaddr in found:
        candidate = str(sockaddr[0])
        if not candidate.startswith("127."):
            return candidate
    return None


def binds_all_interfaces(host: str) -> bool:
    """Return True when ``host`` is the wildcard address (IPv4 or IPv6)."""
    try:
        return ipaddress.ip_address(host).is_unspecified
    except ValueError:
        return False


class PagesHandler(SimpleHTTPRequestHandler):
    """Static file handler that renders HTML the way Jekyll would."""

    def handle_one_request(self) -> None:
        """Handle a request, ignoring clients that disconnect mid-response."""
        try:
            super().handle_one_request()
        except ConnectionError:
            # The browser cancelled the request (closed the tab, navigated
            # away). Nothing is left to send, so drop the connection quietly.
            self.close_connection = True

    def request_url(self) -> str:
        """Return the request path with dot segments and encoding resolved."""
        path = "/" + unquote(urlsplit(self.path).path).lstrip("/")
        url = "/" + normpath(path).lstrip("/")
        return url + "/" if path.endswith("/") and url != "/" else url

    def send_head(self) -> BytesIO | BinaryIO | None:
        host = self.headers.get("Host", "")
        if "*" not in ALLOWED_HOSTS and hostname(host) not in ALLOWED_HOSTS:
            self.send_error(HTTPStatus.FORBIDDEN, "Host not allowed")
            return None
        file_path = site_files().get(self.request_url())
        if file_path is None:
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return None
        try:
            body, mtime = read_file(file_path)
        except OSError:
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return None
        content_type = self.guess_type(file_path)
        if file_path.endswith(HTML_SUFFIXES):
            body = FRONT_MATTER.sub(b"", body, count=1)
            body = LIQUID_DEFAULT.sub(rb"\2", body)
            content_type = "text/html; charset=utf-8"
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        modified = self.date_time_string(int(mtime))
        self.send_header("Last-Modified", modified)
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)
        return None


# Serve files from src/, wherever the script is run from
handler = partial(PagesHandler, directory=DIRECTORY)


def main() -> None:
    """Start the preview server and print where to open it."""
    with ThreadingHTTPServer((HOST, PORT), handler) as server:
        port = server.server_port
        print(f"Serving at http://localhost:{port}", flush=True)
        if binds_all_interfaces(HOST) and (address := lan_address()):
            print(f"On your network: http://{address}:{port}", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
