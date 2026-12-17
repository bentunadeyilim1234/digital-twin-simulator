"""Workspace-scoped school storage and the shared public-list cache."""

import pytest


@pytest.fixture()
def db(tmp_db):
    from api import db
    return db


def test_school_roundtrip_and_isolation(db):
    s = db.save_school("wa", {"name": "Atatürk İlkokulu", "il": "ANKARA", "code": "06/01/1"})
    assert s["id"].startswith("sch") and s["name"] == "Atatürk İlkokulu"
    assert db.get_school("wb", s["id"]) is None
    # another workspace cannot overwrite it through the same id
    db.save_school("wb", {**s, "name": "hijack"})
    assert db.get_school("wa", s["id"])["name"] == "Atatürk İlkokulu"
    assert [x["id"] for x in db.list_schools("wa")] == [s["id"]]
    assert db.list_schools("wb") == []


def test_values_latest_wins_and_delete_cascades(db):
    s = db.save_school("wa", {"name": "X"})
    db.set_school_value("wa", s["id"], "E", {"value": 0.5, "source": "tahmini", "confidence": "düşük"})
    db.set_school_value("wa", s["id"], "E", {"value": 0.7, "source": "elle", "confidence": "orta"})
    db.set_school_value("wb", s["id"], "E", {"value": 0.1, "source": "elle"})  # other workspace, separate row
    vals = db.list_school_values("wa", s["id"])
    assert vals["E"]["value"] == 0.7 and vals["E"]["source"] == "elle"
    assert db.delete_school("wa", s["id"])
    assert db.list_school_values("wa", s["id"]) == {}
    assert db.list_school_values("wb", s["id"])["E"]["value"] == 0.1


def test_reset_workspace_clears_schools(db):
    s = db.save_school("wa", {"name": "X"})
    db.set_school_value("wa", s["id"], "T", {"value": 0.4})
    db.reset_workspace("wa")
    assert db.list_schools("wa") == [] and db.list_school_values("wa", s["id"]) == {}


def test_cache_expiry(db):
    assert db.cache_get("meb:6", 60) is None
    db.cache_put("meb:6", [{"name": "A"}])
    assert db.cache_get("meb:6", 60) == [{"name": "A"}]
    assert db.cache_get("meb:6", -1) is None
