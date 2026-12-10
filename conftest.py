"""Make plugin root importable as `backend` for co-located tests."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


@pytest.fixture(autouse=True)
def _no_real_studio(tmp_path, monkeypatch):  # type: ignore[no-untyped-def]
    """Tests never touch this PC's Studio plugin, token or live hub."""
    from backend import studio_install

    monkeypatch.setattr(studio_install, "plugins_dir", lambda: tmp_path / "no-studio" / "Plugins")
    monkeypatch.setattr(studio_install, "_token_file", lambda: tmp_path / "no-studio" / "token")
