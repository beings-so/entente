"""A hub to test against: the fixtures in ENTENTE_FIXTURES, or a throwaway
reference hub started from this repository (pnpm --filter @entente/reference-hub
conformance:hub). Tests that need it are skipped when neither is there."""

import json
import os
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[3]


@pytest.fixture(scope="session")
def hub_fixtures():
    given = os.environ.get("ENTENTE_FIXTURES")
    if given:
        yield json.loads(Path(given).read_text())
        return
    if not shutil.which("pnpm") or not (REPO / "reference" / "hub" / "scripts" / "conformance-hub.ts").exists():
        pytest.skip("No hub: set ENTENTE_FIXTURES, or run from a clone of the repository with pnpm installed.")
    out = Path(tempfile.mkdtemp()) / "fixtures.json"
    proc = subprocess.Popen(
        ["pnpm", "--filter", "@entente/reference-hub", "--silent", "conformance:hub", "--out", str(out)],
        cwd=REPO,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        start_new_session=True,
    )
    try:
        deadline = time.monotonic() + 60
        while not out.exists() or not out.stat().st_size:
            if proc.poll() is not None:
                pytest.fail(f"The hub did not start: {proc.stderr.read().decode()[-2000:]}")
            if time.monotonic() > deadline:
                pytest.fail("The hub did not start within 60 seconds.")
            time.sleep(0.2)
        time.sleep(0.2)
        yield json.loads(out.read_text())
    finally:
        os.killpg(proc.pid, 15)
        proc.wait(timeout=10)
        out.unlink(missing_ok=True)
