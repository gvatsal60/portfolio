"""Tests for the Makefile targets.

The Docker targets run against a stub ``docker`` command placed first on
PATH, so they need no Docker daemon. The stub records every call and keeps
its "container" in a state file.
"""

import os
import re
import shutil
import subprocess
import tempfile
import textwrap
import unittest
from typing import ClassVar

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

STUB = textwrap.dedent(
    """\
    #!/bin/sh
    # Stub docker. MODE: ok (default), fail (container never starts),
    # rmfail (docker rm fails).
    echo "docker $*" >> "$STUB_DIR/log"
    state="$STUB_DIR/running"
    case "$1" in
      ps) if [ -f "$state" ]; then echo abc123; fi ;;
      rm)
        if [ "${MODE:-ok}" = rmfail ]; then
          echo "permission denied" >&2; exit 1
        fi
        rm -f "$state" ;;
      run) if [ "${MODE:-ok}" != fail ]; then touch "$state"; fi ;;
      exec) [ -f "$state" ] ;;
      port)
        if [ -f "$state" ]; then echo "127.0.0.1:49153"; else exit 1; fi ;;
      logs) echo "container logs here" ;;
    esac
    """
)


# Make reads HOST and PORT from the environment (HOST ?= ...), so the
# caller's values are removed before running it.
SETTINGS = ("HOST", "PORT", "SRC_DIR", "ALLOWED_HOSTS", "MAKEFLAGS")


def make(
    *args: str, cwd: str = REPO, env: dict[str, str] | None = None
) -> subprocess.CompletedProcess[str]:
    """Run make and capture its output."""
    return subprocess.run(
        ["make", "--no-print-directory", *args],
        cwd=cwd,
        env={
            **{k: v for k, v in os.environ.items() if k not in SETTINGS},
            **(env or {}),
        },
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )


def variable(name: str, cwd: str = REPO) -> str:
    """The value make gives a variable in the Makefile at ``cwd``."""
    out = make("-pn", "help", cwd=cwd).stdout
    match = re.search(rf"^{name} :?= (.*)$", out, re.MULTILINE)
    if match is None:
        raise LookupError(f"{name} not found in the Makefile")
    return match.group(1)


class HelpTest(unittest.TestCase):
    """`make` and `make help` list the targets."""

    TARGETS: ClassVar[tuple[str, ...]] = (
        "serve",
        "docker-serve",
        "docker-clean",
        "jekyll-serve",
        "test",
        "test-setup",
        "test-python",
        "docker-test",
        "clean",
    )

    def test_bare_make_shows_help(self) -> None:
        self.assertEqual(make().stdout, make("help").stdout)

    def test_help_lists_every_target(self) -> None:
        out = re.sub(r"\x1b\[[0-9;]*m", "", make("help").stdout)
        for target in self.TARGETS:
            with self.subTest(target=target):
                self.assertRegex(out, rf"(?m)^{re.escape(target)}\s+\S")


class ServeTest(unittest.TestCase):
    """`make serve` runs serve.py on loopback by default."""

    def test_default_host_and_port(self) -> None:
        out = make("-n", "serve").stdout
        self.assertIn("HOST=127.0.0.1 PORT=0 python3 serve.py", out)

    def test_host_and_port_can_be_overridden(self) -> None:
        out = make("-n", "serve", "HOST=0.0.0.0", "PORT=8000").stdout
        self.assertIn("HOST=0.0.0.0 PORT=8000 python3 serve.py", out)

    def test_all_runs_serve(self) -> None:
        self.assertIn("python3 serve.py", make("-n", "all").stdout)


class CleanTest(unittest.TestCase):
    """`make clean` removes build output but keeps the lock file."""

    def test_clean(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            for name in ("Makefile", "Gemfile", "Gemfile.lock"):
                shutil.copy(os.path.join(REPO, name), tmp)
            for folder in ("_site", ".jekyll-cache", ".sass-cache"):
                os.makedirs(os.path.join(tmp, folder, "x"))
            open(
                os.path.join(tmp, ".jekyll-metadata"), "w", encoding="utf-8"
            ).close()
            result = make("clean", cwd=tmp)
            self.assertEqual(result.returncode, 0, result.stderr)
            left = sorted(os.listdir(tmp))
            self.assertEqual(left, ["Gemfile", "Gemfile.lock", "Makefile"])


class DockerTest(unittest.TestCase):
    """`make docker-serve` and `make docker-clean` against a stub docker."""

    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = tmp.name
        stub = os.path.join(self.dir, "docker")
        with open(stub, "w", encoding="utf-8") as f:
            f.write(STUB)
        os.chmod(stub, 0o700)  # only the test user may run it
        self.env = {
            "PATH": self.dir + os.pathsep + os.environ["PATH"],
            "STUB_DIR": self.dir,
        }

    def run_make(
        self, target: str, mode: str = "ok"
    ) -> subprocess.CompletedProcess[str]:
        return make(target, env={**self.env, "MODE": mode})

    def calls(self) -> list[str]:
        path = os.path.join(self.dir, "log")
        if not os.path.exists(path):
            return []
        with open(path, encoding="utf-8") as f:
            return f.read().splitlines()

    def docker_run(self) -> str:
        runs = [c for c in self.calls() if c.startswith("docker run ")]
        self.assertEqual(len(runs), 1, self.calls())
        return runs[0]

    def test_serve_prints_a_loopback_url(self) -> None:
        result = self.run_make("docker-serve")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Site: http://127.0.0.1:49153", result.stdout)

    def test_port_is_published_on_loopback_only(self) -> None:
        self.run_make("docker-serve")
        self.assertIn(" -p 127.0.0.1::8080 ", self.docker_run())

    def test_container_listens_on_all_interfaces_inside(self) -> None:
        self.run_make("docker-serve")
        run = self.docker_run()
        self.assertIn("-e HOST=0.0.0.0", run)
        self.assertIn("-e ALLOWED_HOSTS=localhost,127.0.0.1", run)

    def test_source_is_mounted_read_only(self) -> None:
        self.run_make("docker-serve")
        run = self.docker_run()
        self.assertIn(f"-v {REPO}/src:/app/src:ro", run.replace('"', ""))
        self.assertIn(
            f"-v {REPO}/serve.py:/app/serve.py:ro", run.replace('"', "")
        )

    def test_container_has_a_per_checkout_name_and_label(self) -> None:
        self.run_make("docker-serve")
        run = self.docker_run()
        ident = variable("DOCKER_ID")
        self.assertRegex(ident, r"^[0-9a-f]{12}$")
        self.assertIn(f"--name portfolio-preview-{ident}", run)
        self.assertIn(f"--label app.portfolio.preview={ident}", run)

    def test_waits_for_the_server_to_answer(self) -> None:
        self.run_make("docker-serve")
        self.assertTrue(
            any(c.startswith("docker exec ") for c in self.calls())
        )

    def test_failed_start_exits_non_zero_and_shows_logs(self) -> None:
        result = self.run_make("docker-serve", mode="fail")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("container logs here", result.stdout)
        self.assertIn("Preview failed to start", result.stdout)

    def test_clean_only_removes_this_checkouts_containers(self) -> None:
        self.run_make("docker-serve")
        result = self.run_make("docker-clean")
        self.assertEqual(result.returncode, 0, result.stderr)
        ident = variable("DOCKER_ID")
        self.assertIn(
            f"docker ps -aq --filter label=app.portfolio.preview={ident}",
            self.calls(),
        )
        self.assertIn("docker rm -f abc123", self.calls())

    def test_clean_with_nothing_to_remove(self) -> None:
        result = self.run_make("docker-clean")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse(any(c.startswith("docker rm") for c in self.calls()))

    def test_clean_reports_a_failed_remove(self) -> None:
        self.run_make("docker-serve")
        result = self.run_make("docker-clean", mode="rmfail")
        self.assertNotEqual(result.returncode, 0)

    def test_serve_replaces_the_previous_preview(self) -> None:
        self.run_make("docker-serve")
        open(os.path.join(self.dir, "log"), "w", encoding="utf-8").close()
        self.run_make("docker-serve")
        self.assertIn("docker rm -f abc123", self.calls())


class CheckoutIdTest(unittest.TestCase):
    """The Docker id is stable for a checkout and differs between checkouts."""

    def test_id(self) -> None:
        with (
            tempfile.TemporaryDirectory() as a,
            tempfile.TemporaryDirectory() as b,
        ):
            for folder in (a, b):
                shutil.copy(os.path.join(REPO, "Makefile"), folder)
            # Two separate make runs in the same folder give the same id.
            first, again = variable("DOCKER_ID", a), variable("DOCKER_ID", a)
            self.assertEqual(first, again)
            self.assertNotEqual(first, variable("DOCKER_ID", b))


if __name__ == "__main__":
    unittest.main()
