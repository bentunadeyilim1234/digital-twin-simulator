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
