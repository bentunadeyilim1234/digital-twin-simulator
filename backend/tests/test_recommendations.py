"""Model-based recommendations for the simple screen."""

import pytest
from fastapi.testclient import TestClient

KEYS = {"U_environment", "U_access", "U_coordination", "U_capacity", "U_training", "U_followthrough"}


@pytest.fixture()
def c(tmp_db):
    from api.main import app
    return TestClient(app, headers={"X-Workspace-Id": "rec"}, raise_server_exceptions=False)


def _baseline(c):
    sc = next(s for s in c.get("/api/scenarios").json() if s["is_baseline"])
    sc["interventions"] = []
    return sc


def test_ranked_and_consistent(c):
    sc = _baseline(c)
    r = c.post("/api/recommendations", json={"scenario": sc})
    assert r.status_code == 200, r.text
    out = r.json()
    items = out["items"]
    assert {i["key"] for i in items} == KEYS
    assert out["weakest_domain"] in {"ENV", "SOC", "ORG", "SUP"}
    assert out["weakest_domain"] == min(out["domains_end"], key=out["domains_end"].get)
    keys = [(i["gain_per_100h"], i["total_gain"]) for i in items]
    assert keys == sorted(keys, reverse=True)
    assert any(i["total_gain"] > 0 for i in items)
    for i in items:
        assert i["hours_per_month"] > 0
        assert i["gain_per_100h"] == pytest.approx(100 * i["total_gain"] / (i["hours_per_month"] * sc["horizon_months"]))
    # The base total matches a plain simulation of the same scenario
    sim = c.post("/api/simulate", json={"scenario": sc}).json()
    assert out["base_total_end"] == pytest.approx(sim["indices"]["TOTAL"][sc["horizon_months"]])


def test_saturated_scenario_has_zero_gain_and_no_division_error(c):
    sc = _baseline(c)
    sc["interventions"] = [{"key": k, "intensity": 1.0, "start_month": 1, "ramp_months": 0, "end_month": None} for k in KEYS]
    r = c.post("/api/recommendations", json={"scenario": sc})
    assert r.status_code == 200, r.text
    for i in r.json()["items"]:
        assert i["total_gain"] == pytest.approx(0.0, abs=1e-12)
        assert i["hours_per_month"] == pytest.approx(0.0, abs=1e-9)
        assert i["gain_per_100h"] == 0.0


def test_invalid_scenario_is_422(c):
    sc = _baseline(c)
    sc["horizon_months"] = 0
    assert c.post("/api/recommendations", json={"scenario": sc}).status_code == 422
    assert c.post("/api/recommendations", json={"scenario": sc, "intensity": 2}).status_code == 422
