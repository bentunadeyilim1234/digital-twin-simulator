"""Storage: deterministic, idempotent seeding (multi-instance hosting) and the db layer contract."""

from fastapi.testclient import TestClient


def _client(ws):
    from api.main import app
    return TestClient(app, headers={"X-Workspace-Id": ws})


def _ids(ws):
    c = _client(ws)
    return [s["id"] for s in c.get("/api/scenarios").json()], [d["id"] for d in c.get("/api/datasets").json()]


def test_seed_ids_are_deterministic_across_fresh_databases(tmp_path, monkeypatch):
    monkeypatch.setenv("TWIN_DB_PATH", str(tmp_path / "a.sqlite3"))
    first = _ids("abc")
    monkeypatch.setenv("TWIN_DB_PATH", str(tmp_path / "b.sqlite3"))
    second = _ids("abc")
    assert first == second
    assert "s0_abc" in first[0] and "ds_seed_abc" in first[1]


def test_seed_ids_do_not_collide_for_shared_prefix(tmp_db):
    a, b = _client("abcdefgh1"), _client("abcdefgh2")
    ra, rb = a.get("/api/scenarios"), b.get("/api/scenarios")
    assert ra.status_code == rb.status_code == 200
    ida, idb = {s["id"] for s in ra.json()}, {s["id"] for s in rb.json()}
    assert len(ida) == len(idb) == 5 and not ida & idb


def test_seed_is_idempotent_when_run_twice(tmp_db):
    from api import db, main
    main._seed_unlocked("dup")
    main._seed_unlocked("dup")
    assert len(db.list_scenarios("dup")) == 5
    assert len(db.list_datasets("dup")) == 1


def test_scenario_order_is_template_order(tmp_db):
    names = [s["template_id"] for s in _client("order").get("/api/scenarios").json()][:5]
    assert names == ["S0", "S1", "S2", "S3", "S4"]


# ----------------------------------------------------------------------------- db layer contract, per backend
import os  # noqa: E402

import pytest  # noqa: E402

PG_URL = os.environ.get("TEST_DATABASE_URL")
TABLES = ("runs", "datasets", "scenarios", "workspaces")


@pytest.fixture(params=["sqlite", "postgres"])
def store(request, tmp_path, monkeypatch):
    from api import db
    if request.param == "postgres":
        if not PG_URL:
            pytest.skip("TEST_DATABASE_URL not set")
        monkeypatch.setenv("DATABASE_URL", PG_URL)
        with db.conn() as c:
            for t in TABLES:
                c.execute(f"DELETE FROM {t}")
    else:
        monkeypatch.delenv("DATABASE_URL", raising=False)
        monkeypatch.setenv("TWIN_DB_PATH", str(tmp_path / "s.sqlite3"))
    return db


def test_backend_selection(store):
    assert store.backend() == ("postgres" if os.environ.get("DATABASE_URL") else "sqlite")


def test_roundtrip_all_tables(store):
    db, ws = store, "rt"
    db.create_workspace(ws, {"a": 1})
    db.create_workspace(ws, {"a": 2})  # no-op on conflict
    assert db.get_config(ws) == {"a": 1}
    db.save_config(ws, {"a": 3})
    assert db.get_config(ws) == {"a": 3}
    db.mark_seeded(ws)
    assert db.get_workspace(ws)["seeded"] == 1
    sc = db.upsert_scenario(ws, {"id": "x1", "name": "One", "k": [1, 2]})
    assert sc["name"] == "One" and sc["k"] == [1, 2]
    sc = db.upsert_scenario(ws, {**sc, "name": "Renamed"})
    assert [s["name"] for s in db.list_scenarios(ws)] == ["Renamed"]
    ds = db.save_dataset(ws, {"name": "D", "data_class": "SYNTHETIC", "periods": ["2024-01", "2024-02"], "variables": {"E": [0.5, None]}})
    assert db.get_dataset(ws, ds["id"])["variables"] == {"E": [0.5, None]}
    assert db.list_datasets(ws)[0]["n_periods"] == 2
    rids = [db.save_run(ws, "simulation", f"r{i}", ["x1"], {"i": i}, {"p": i}) for i in range(3)]
    assert len(db.list_runs(ws)) == 3 and len(db.list_runs(ws, "simulation", 2)) == 2
    assert db.get_run(ws, rids[0])["payload"] == {"p": 0}
    assert db.delete_run(ws, rids[0]) is True and db.delete_run(ws, rids[0]) is False
    assert db.delete_scenario(ws, "x1") is True and db.get_scenario(ws, "x1") is None
    assert db.delete_dataset(ws, ds["id"]) is True and db.delete_dataset(ws, ds["id"]) is False
    db.reset_workspace(ws)
    assert db.get_workspace(ws) is None and db.list_runs(ws) == []


def test_run_retention_cap(store):
    db, ws = store, "cap"
    db.create_workspace(ws, {})
    for i in range(db.MAX_RUNS_PER_WORKSPACE + 5):
        db.save_run(ws, "simulation", f"r{i}", [], {}, {})
    assert len(db.list_runs(ws, limit=200)) == db.MAX_RUNS_PER_WORKSPACE


def test_reconnects_after_connection_drop(store):
    db, ws = store, "drop"
    if db.backend() != "postgres":
        pytest.skip("postgres only")
    db.create_workspace(ws, {"a": 1})
    db._pg_state["conn"].close()  # what Neon does to an idle connection
    assert db.get_workspace(ws)["id"] == ws


# ----------------------------------------------------------------------------- final-review fixes
def test_suite_never_uses_ambient_database_url():
    # a developer's exported production DATABASE_URL must never be what the suite writes to
    assert os.environ.get("DATABASE_URL") in (None, os.environ.get("TEST_DATABASE_URL"))


def test_scenarios_list_in_creation_order_within_one_second(tmp_db):
    c = _client("burst")
    made = [c.post("/api/scenarios", json={"template_id": "S1", "name": n}).json()["id"] for n in "ABCDEFGH"]
    listed = [s["id"] for s in c.get("/api/scenarios").json()]
    assert [i for i in listed if i in made] == made


def test_reseed_does_not_overwrite_user_edits(tmp_db):
    from api import db, main
    main._seed_unlocked("keep")
    sc = db.get_scenario("keep", "s0_keep")
    db.upsert_scenario("keep", {**sc, "name": "Edited by user"})
    main._seed_unlocked("keep")  # a parallel instance finishing its seed late
    assert db.get_scenario("keep", "s0_keep")["name"] == "Edited by user"


def test_postgres_connect_has_timeout(monkeypatch):
    import pg8000.dbapi
    from api import db
    seen = {}

    class Fake:
        def cursor(self):
            return self

        def execute(self, *a):
            pass

        commit = rollback = execute

    def fake_connect(**kw):
        seen.update(kw)
        return Fake()
    monkeypatch.setattr(pg8000.dbapi, "connect", fake_connect)
    db._pg_connect("postgresql://u:p@h:5432/d?sslmode=require")
    assert seen.get("timeout") and seen["timeout"] <= 15
