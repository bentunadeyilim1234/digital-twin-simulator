import sys
from pathlib import Path

import os

import pytest

# The suite only ever writes to a database named for tests: a developer's exported production
# DATABASE_URL must not be wiped by `pytest`.
if os.environ.get("TEST_DATABASE_URL"):
    os.environ["DATABASE_URL"] = os.environ["TEST_DATABASE_URL"]
else:
    os.environ.pop("DATABASE_URL", None)

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from twin_engine import default_config  # noqa: E402
from twin_engine.scenarios import instantiate_template  # noqa: E402


@pytest.fixture()
def cfg():
    return default_config()


@pytest.fixture()
def baseline(cfg):
    return instantiate_template(cfg, "S0")


@pytest.fixture()
def tmp_db(tmp_path, monkeypatch):
    monkeypatch.setenv("TWIN_DB_PATH", str(tmp_path / "test.sqlite3"))
    import os
    if os.environ.get("DATABASE_URL"):  # suite run against Postgres: start each test empty
        from api import db
        with db.conn() as c:
            for t in ("runs", "datasets", "scenarios", "workspaces", "schools", "school_values", "meb_cache"):
                c.execute(f"DELETE FROM {t}")
    return tmp_path / "test.sqlite3"
