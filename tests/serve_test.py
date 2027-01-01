"""Unit tests for serve.py, the local preview server (``make serve``).

Run with ``make test-python``. They also run as part of ``make test`` through
tests/dev-server.spec.js. Each test case serves its own temporary ``src/``
folder, so the tests never depend on the real site's files.
"""

import contextlib
import http.client
import importlib.util
import io
import itertools
import os
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from collections.abc import Iterator
from http.server import ThreadingHTTPServer
from types import ModuleType
from typing import Any, ClassVar
from unittest import mock

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SERVE_PY = os.path.join(REPO, "serve.py")
_COUNTER = itertools.count()
# The HOST value that opens `make serve` to the network. Only serve.py's
# settings are tested with it; every test server here listens on 127.0.0.1.
ALL_INTERFACES = "0.0.0.0"  # nosec B104
# serve.py's settings. The tests clear them, so an exported HOST or PORT in
# the developer's shell cannot change what the defaults are tested against.
SETTINGS = ("HOST", "PORT", "SRC_DIR", "ALLOWED_HOSTS")


def clean_env(**overrides: str) -> dict[str, str]:
    """The current environment without serve.py's settings, plus overrides."""
    env = {k: v for k, v in os.environ.items() if k not in SETTINGS}
    return {**env, **overrides}


PAGE = (
    b"---\n"
    b"title: test\n"
    b"---\n"
    b"<!DOCTYPE html>\n"
    b"<a href=\"{{ site.resume_url | default: '#' }}\">resume</a>\n"
    b'<form action="{{ site.contact_url | default: "#" }}"></form>\n'
    b"<p>{{ site.empty | default: '' }}|{{ page.title }}</p>\n"
    b"---\n"
)


def load_serve(**env: str) -> ModuleType:
    """Import a fresh copy of serve.py with the given environment variables.

    serve.py reads its settings at import time, so each configuration needs
    its own copy of the module.
    """
    name = f"serve_under_test_{next(_COUNTER)}"
    spec = importlib.util.spec_from_file_location(name, SERVE_PY)
    if spec is None or spec.loader is None:
        raise ImportError(f"cannot load {SERVE_PY}")
    module = importlib.util.module_from_spec(spec)
    with mock.patch.dict(os.environ, clean_env(**env), clear=True):
        spec.loader.exec_module(module)
    return module


def write(path: str, data: bytes) -> None:
    """Create ``path`` (and its folders) with the given content."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)


class RecordingServer(ThreadingHTTPServer):
    """A server that records request errors instead of printing them."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.errors: list[Any] = []

    def handle_error(self, request: Any, client_address: Any) -> None:
        self.errors.append(sys.exc_info())


class SiteCase(unittest.TestCase):
    """Serve a temporary src/ folder with serve.py's handler on any port."""

    env: ClassVar[dict[str, str]] = {}

    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = os.path.realpath(self.tmp.name)
        self.src = os.path.join(root, "src")
        self.outside = os.path.join(root, "outside")
        write(os.path.join(self.src, "index.html"), PAGE)
        write(os.path.join(self.src, "page.htm"), b"---\n---\n<p>htm</p>")
        write(os.path.join(self.src, "sub", "index.html"), b"<p>sub</p>")
        write(os.path.join(self.src, "nolisting", "file.txt"), b"listed?")
        write(
            os.path.join(self.src, "styles", "style.css"),
            b"---\n{{ x | default: 'y' }}\nbody{}",
        )
        write(os.path.join(self.src, "img", "logo.svg"), b"<svg/>")
        write(os.path.join(self.src, "img", "logo.ico"), b"\x00\x00\x01\x00")
        write(os.path.join(self.src, "space name.txt"), b"spaced")
        write(os.path.join(self.src, "big.bin"), b"\0" * 4_000_000)
        write(os.path.join(self.outside, "private.txt"), b"OUTSIDE-SRC")
        write(os.path.join(root, "src-sibling", "private.txt"), b"OUTSIDE-SRC")
        os.symlink(
            os.path.join(self.outside, "private.txt"),
            os.path.join(self.src, "leak.txt"),
        )
        os.symlink(self.outside, os.path.join(self.src, "dirlink"))
        os.symlink(
            os.path.join(self.src, "sub", "index.html"),
            os.path.join(self.src, "inner-link.html"),
        )

        self.serve = load_serve(SRC_DIR=self.src, **self.env)
        self.server = RecordingServer(("127.0.0.1", 0), self.serve.handler)
        self.errors = self.server.errors
        self.port = self.server.server_port
        thread = threading.Thread(target=self.server.serve_forever)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        # Silence the per-request access log.
        stderr = mock.patch("sys.stderr", io.StringIO())
        stderr.start()
        self.addCleanup(stderr.stop)

    def get(
        self,
        path: str,
        headers: dict[str, str] | None = None,
        method: str = "GET",
    ) -> tuple[http.client.HTTPResponse, bytes]:
        """Send a request with http.client and return the response and body."""
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        conn.request(method, path, headers=headers or {})
        res = conn.getresponse()
        body = res.read()
        conn.close()
        return res, body

    def connect(self) -> socket.socket:
        """Open a raw connection to the test server."""
        return socket.create_connection(("127.0.0.1", self.port), timeout=5)

    def raw(self, request: bytes) -> tuple[int, bytes, bytes]:
        """Send a raw request, so odd paths reach the server unchanged."""
        with self.connect() as s:
            s.sendall(request)
            data = b""
            while chunk := s.recv(65536):
                data += chunk
        head, _, body = data.partition(b"\r\n\r\n")
        return int(head.split()[1]), head, body

    def raw_get(
        self, target: str, host: str = "127.0.0.1"
    ) -> tuple[int, bytes]:
        """GET ``target`` exactly as written, with an optional Host header."""
        host_line = f"Host: {host}\r\n" if host else ""
        status, _, body = self.raw(
            f"GET {target} HTTP/1.0\r\n{host_line}\r\n".encode()
        )
        return status, body


class RenderingTest(SiteCase):
    """HTML is rendered like the Jekyll build; everything else is untouched."""

    def test_front_matter_is_removed(self) -> None:
        res, body = self.get("/")
        self.assertEqual(res.status, 200)
        self.assertTrue(body.startswith(b"<!DOCTYPE html>"))
        self.assertNotIn(b"title: test", body)

    def test_only_the_leading_front_matter_is_removed(self) -> None:
        _, body = self.get("/")
        self.assertTrue(body.rstrip().endswith(b"---"))

    def test_front_matter_with_windows_line_endings(self) -> None:
        write(
            os.path.join(self.src, "crlf.html"),
            b"---\r\na: 1\r\n---\r\n<p>x</p>",
        )
        _, body = self.get("/crlf.html")
        self.assertEqual(body, b"<p>x</p>")

    def test_text_before_dashes_is_not_front_matter(self) -> None:
        page = b"<p>hi</p>\n---\nkeep: me\n---\n"
        write(os.path.join(self.src, "late.html"), page)
        _, body = self.get("/late.html")
        self.assertEqual(body, page)

    def test_liquid_defaults_are_filled_in(self) -> None:
        _, body = self.get("/")
        self.assertIn(b'<a href="#">resume</a>', body)
        self.assertIn(b'<form action="#"></form>', body)
        self.assertIn(b"<p>|", body)  # empty default

    def test_other_liquid_tags_are_left_alone(self) -> None:
        _, body = self.get("/")
        self.assertIn(b"{{ page.title }}", body)

    def test_htm_files_are_rendered_too(self) -> None:
        res, body = self.get("/page.htm")
        self.assertEqual(body, b"<p>htm</p>")
        self.assertEqual(
            res.getheader("Content-Type"), "text/html; charset=utf-8"
        )

    def test_non_html_files_are_byte_identical(self) -> None:
        for name in ("styles/style.css", "img/logo.svg", "img/logo.ico"):
            with self.subTest(name=name):
                _, body = self.get("/" + name)
                with open(os.path.join(self.src, name), "rb") as f:
                    self.assertEqual(body, f.read())

    def test_content_types(self) -> None:
        for path, expected in (
            ("/", "text/html; charset=utf-8"),
            ("/styles/style.css", "text/css"),
            ("/img/logo.svg", "image/svg+xml"),
            ("/img/logo.ico", "image/vnd.microsoft.icon"),
        ):
            with self.subTest(path=path):
                res, _ = self.get(path)
                self.assertEqual(res.getheader("Content-Type"), expected)

    def test_headers(self) -> None:
        res, body = self.get("/")
        self.assertEqual(res.getheader("Content-Length"), str(len(body)))
        self.assertEqual(res.getheader("Cache-Control"), "no-cache")
        self.assertIsNotNone(res.getheader("Last-Modified"))

    def test_head_sends_headers_without_a_body(self) -> None:
        status, head, body = self.raw(
            b"HEAD / HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n"
        )
        self.assertEqual(status, 200)
        self.assertIn(b"Content-Length:", head)
        self.assertEqual(body, b"")

    def test_folder_urls_serve_their_index(self) -> None:
        _, root = self.get("/")
        _, index = self.get("/index.html")
        self.assertEqual(root, index)
        res, body = self.get("/sub/")
        self.assertEqual((res.status, body), (200, b"<p>sub</p>"))

    def test_folder_without_trailing_slash_is_not_found(self) -> None:
        res, _ = self.get("/sub")
        self.assertEqual(res.status, 404)

    def test_query_strings_are_ignored(self) -> None:
        res, _ = self.get("/?utm_source=x&b=2")
        self.assertEqual(res.status, 200)

    def test_paths_are_normalised_before_lookup(self) -> None:
        for path in ("/sub/../index.html", "//index.html", "/./index.html"):
            with self.subTest(path=path):
                status, body = self.raw_get(path)
                self.assertEqual(status, 200)
                # Rendered, not the raw file with its front matter.
                self.assertTrue(body.startswith(b"<!DOCTYPE html>"))

    def test_encoded_names(self) -> None:
        res, body = self.get("/space%20name.txt")
        self.assertEqual((res.status, body), (200, b"spaced"))

    def test_files_added_after_start_are_served(self) -> None:
        write(os.path.join(self.src, "new.txt"), b"new")
        res, body = self.get("/new.txt")
        self.assertEqual((res.status, body), (200, b"new"))


class SafetyTest(SiteCase):
    """A request can never read anything outside src/."""

    def assert_not_served(self, target: str) -> None:
        status, body = self.raw_get(target)
        self.assertEqual(status, 404, target)
        self.assertNotIn(b"OUTSIDE-SRC", body)

    def test_parent_folder_paths(self) -> None:
        for target in (
            "/../outside/private.txt",
            "/%2e%2e/outside/private.txt",
            "/%2E%2E/outside/private.txt",
            "/..%2foutside/private.txt",
            "/..%2Foutside%2Fprivate.txt",
            "/sub/../../outside/private.txt",
            "/%252e%252e/outside/private.txt",
            "/..%5coutside%5cprivate.txt",
            "/../src-sibling/private.txt",
            "http://127.0.0.1/../outside/private.txt",
        ):
            with self.subTest(target=target):
                self.assert_not_served(target)

    def test_nul_byte(self) -> None:
        self.assert_not_served("/index.html%00.txt")

    def test_symlinked_file_leading_outside(self) -> None:
        self.assert_not_served("/leak.txt")

    def test_symlinked_folder_leading_outside(self) -> None:
        self.assert_not_served("/dirlink/private.txt")

    def test_symlinks_inside_src_are_not_followed(self) -> None:
        res, _ = self.get("/inner-link.html")
        self.assertEqual(res.status, 404)

    def test_no_directory_listings(self) -> None:
        for path in ("/nolisting/", "/img/", "/styles/"):
            with self.subTest(path=path):
                res, body = self.get(path)
                self.assertEqual(res.status, 404)
                self.assertNotIn(b"Directory listing", body)

    def test_missing_files(self) -> None:
        for path in ("/nope.html", "/nope/", "/img/nope.svg"):
            with self.subTest(path=path):
                res, _ = self.get(path)
                self.assertEqual(res.status, 404)

    def test_unreadable_file_returns_404(self) -> None:
        with mock.patch.object(
            self.serve, "read_file", side_effect=PermissionError("denied")
        ):
            res, _ = self.get("/index.html")
        self.assertEqual(res.status, 404)

    def test_only_get_and_head_are_supported(self) -> None:
        for method in ("POST", "PUT", "DELETE", "PATCH"):
            with self.subTest(method=method):
                res, _ = self.get("/", method=method)
                self.assertEqual(res.status, 501)

    def test_404_does_not_leak_server_paths(self) -> None:
        _, body = self.raw_get("/../outside/private.txt")
        self.assertNotIn(self.src.encode(), body)

    def test_read_file_refuses_symlinks(self) -> None:
        with self.assertRaises(OSError):
            self.serve.read_file(os.path.join(self.src, "inner-link.html"))

    def test_read_file_refuses_folders(self) -> None:
        with self.assertRaises(OSError):
            self.serve.read_file(os.path.join(self.src, "sub"))

    def test_inside_directory_rejects_lookalike_siblings(self) -> None:
        sibling = os.path.join(
            os.path.dirname(self.src), "src-sibling", "private.txt"
        )
        self.assertFalse(self.serve.inside_directory(sibling))
        self.assertTrue(
            self.serve.inside_directory(os.path.join(self.src, "index.html"))
        )

    def test_site_files_skip_outside_links(self) -> None:
        files = self.serve.site_files()
        self.assertIn("/", files)
        self.assertIn("/sub/", files)
        self.assertNotIn("/leak.txt", files)
        self.assertFalse(any(url.startswith("/dirlink") for url in files))


class HostCheckTest(SiteCase):
    """Bound to loopback, only local Host headers are answered."""

    def test_local_names_are_allowed(self) -> None:
        for host in (
            "127.0.0.1",
            f"127.0.0.1:{self.port}",
            "localhost",
            f"LOCALHOST:{self.port}",
            f"[::1]:{self.port}",
        ):
            with self.subTest(host=host):
                status, _ = self.raw_get("/", host)
                self.assertEqual(status, 200)

    def test_other_names_are_refused(self) -> None:
        for host in (
            "evil.example",
            "127.0.0.1.evil.example",
            "localhost.evil.example",
            "192.168.1.20",
            "[::2]:80",
        ):
            with self.subTest(host=host):
                status, _ = self.raw_get("/", host)
                self.assertEqual(status, 403)

    def test_missing_host_is_refused(self) -> None:
        status, _ = self.raw_get("/", host="")
        self.assertEqual(status, 403)

    def test_static_files_are_refused_too(self) -> None:
        status, _ = self.raw_get("/styles/style.css", "evil.example")
        self.assertEqual(status, 403)


class AnyHostTest(SiteCase):
    """HOST=0.0.0.0 (for phones on the same Wi-Fi) accepts any Host."""

    env: ClassVar[dict[str, str]] = {"HOST": ALL_INTERFACES}

    def test_any_host_is_allowed(self) -> None:
        self.assertEqual(self.serve.ALLOWED_HOSTS, {"*"})
        for host in ("192.168.1.20:8000", "my-laptop.local", "evil.example"):
            with self.subTest(host=host):
                status, _ = self.raw_get("/", host)
                self.assertEqual(status, 200)


class AllowedHostsOverrideTest(SiteCase):
    """ALLOWED_HOSTS replaces the default list (used by make docker-serve)."""

    env: ClassVar[dict[str, str]] = {
        "ALLOWED_HOSTS": "Example.Test, localhost ,"
    }

    def test_only_listed_hosts_are_allowed(self) -> None:
        self.assertEqual(
            self.serve.ALLOWED_HOSTS, {"example.test", "localhost"}
        )
        self.assertEqual(self.raw_get("/", "example.test:1")[0], 200)
        self.assertEqual(self.raw_get("/", "localhost")[0], 200)
        self.assertEqual(self.raw_get("/", "127.0.0.1")[0], 403)


class DisconnectTest(SiteCase):
    """Regression tests for #169: cancelled requests are ignored quietly."""

    def reset_after(self, request: bytes, read: bool) -> None:
        """Send ``request``, maybe read a little, then reset the socket."""
        s = socket.create_connection(("127.0.0.1", self.port), timeout=5)
        s.sendall(request)
        if read:
            s.recv(1024)
        s.setsockopt(
            socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0)
        )
        s.close()

    def assert_quiet_and_alive(self) -> None:
        time.sleep(0.3)
        self.assertEqual(self.errors, [])
        res, _ = self.get("/")
        self.assertEqual(res.status, 200)

    def test_reset_during_a_large_response(self) -> None:
        for _ in range(5):
            self.reset_after(
                b"GET /big.bin HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n", True
            )
        self.assert_quiet_and_alive()

    def test_reset_before_a_404(self) -> None:
        for _ in range(10):
            self.reset_after(
                b"GET /nope HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n", False
            )
        self.assert_quiet_and_alive()

    def test_reset_before_a_403(self) -> None:
        for _ in range(10):
            self.reset_after(
                b"GET / HTTP/1.1\r\nHost: evil.example\r\n\r\n", False
            )
        self.assert_quiet_and_alive()

    def test_malformed_request_is_answered(self) -> None:
        # http.server answers a bad request line with a bare HTTP/0.9-style
        # error page (no status line), so check the page itself.
        with self.connect() as s:
            s.sendall(b"GET / HTTP/1.1 junk\r\n\r\n")
            page = b""
            while chunk := s.recv(65536):
                page += chunk
        self.assertIn(b"Error code: 400", page)
        self.assert_quiet_and_alive()


class HelperTest(unittest.TestCase):
    """The small helper functions in serve.py."""

    serve = load_serve()

    def test_hostname(self) -> None:
        for header, expected in (
            ("localhost", "localhost"),
            ("localhost:8000", "localhost"),
            ("LocalHost:8000", "localhost"),
            ("127.0.0.1:80", "127.0.0.1"),
            ("[::1]:8000", "::1"),
            ("[::1]", "::1"),
            ("", ""),
        ):
            with self.subTest(header=header):
                self.assertEqual(self.serve.hostname(header), expected)

    def test_binds_all_interfaces(self) -> None:
        for host, expected in (
            (ALL_INTERFACES, True),
            ("::", True),
            ("127.0.0.1", False),
            ("192.168.1.2", False),
            ("localhost", False),
            ("", False),
        ):
            with self.subTest(host=host):
                self.assertEqual(
                    self.serve.binds_all_interfaces(host), expected
                )

    def addresses(self, found: list[Any]) -> Any:
        """Make getaddrinfo() return ``found``."""
        return mock.patch.object(
            self.serve.socket, "getaddrinfo", return_value=found
        )

    def test_lan_address_skips_loopback(self) -> None:
        found = [
            (socket.AF_INET, 0, 0, "", ("127.0.1.1", 0)),
            (socket.AF_INET, 0, 0, "", ("192.168.1.5", 0)),
        ]
        with self.addresses(found):
            self.assertEqual(self.serve.lan_address(), "192.168.1.5")

    def test_lan_address_none_when_only_loopback(self) -> None:
        found = [(socket.AF_INET, 0, 0, "", ("127.0.0.1", 0))]
        with self.addresses(found):
            self.assertIsNone(self.serve.lan_address())

    def test_lan_address_none_on_lookup_error(self) -> None:
        with mock.patch.object(
            self.serve.socket, "getaddrinfo", side_effect=OSError("no")
        ):
            self.assertIsNone(self.serve.lan_address())

    def test_defaults(self) -> None:
        serve = load_serve()
        self.assertEqual(serve.HOST, "127.0.0.1")
        self.assertEqual(serve.PORT, 0)
        self.assertEqual(
            serve.DIRECTORY, os.path.realpath(os.path.join(REPO, "src"))
        )
        self.assertEqual(
            serve.ALLOWED_HOSTS, {"127.0.0.1", "localhost", "::1"}
        )


class MainTest(unittest.TestCase):
    """What ``make serve`` prints when it starts."""

    @contextlib.contextmanager
    def fake_server(self) -> Iterator[mock.MagicMock]:
        server = mock.MagicMock()
        server.server_port = 4321
        server.__enter__.return_value = server
        yield server

    def run_main(self, host: str, lan: str | None) -> str:
        serve = load_serve(HOST=host)
        out = io.StringIO()
        with (
            self.fake_server() as server,
            mock.patch.object(
                serve, "ThreadingHTTPServer", return_value=server
            ),
            mock.patch.object(serve, "lan_address", return_value=lan),
            contextlib.redirect_stdout(out),
        ):
            serve.main()
        server.serve_forever.assert_called_once()
        return out.getvalue()

    def test_prints_the_local_url(self) -> None:
        out = self.run_main("127.0.0.1", "192.168.1.5")
        self.assertEqual(out, "Serving at http://localhost:4321\n")

    def test_prints_the_network_url_when_open_to_the_network(self) -> None:
        out = self.run_main(ALL_INTERFACES, "192.168.1.5")
        self.assertIn("On your network: http://192.168.1.5:4321", out)

    def test_no_network_url_without_a_lan_address(self) -> None:
        out = self.run_main(ALL_INTERFACES, None)
        self.assertNotIn("On your network", out)

    def test_starts_as_a_script(self) -> None:
        env = clean_env(PORT="0", HOST="127.0.0.1")
        proc = subprocess.Popen(
            [sys.executable, SERVE_PY],
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
        )
        if proc.stdout is None:
            self.fail("no stdout pipe")
        self.addCleanup(proc.stdout.close)
        self.addCleanup(proc.wait)
        self.addCleanup(proc.kill)
        line = proc.stdout.readline()
        self.assertRegex(line, r"^Serving at http://localhost:\d+$")
        port = int(line.rsplit(":", 1)[1])
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        conn.request("GET", "/")
        res = conn.getresponse()
        self.assertEqual(res.status, 200)
        self.assertTrue(
            res.read().lstrip().lower().startswith(b"<!doctype html>")
        )
        conn.close()


if __name__ == "__main__":
    unittest.main()
