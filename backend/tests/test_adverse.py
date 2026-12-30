"""Adverse events: stacked on a scenario, compared with the same school without them."""

import pytest
from fastapi.testclient import TestClient

from twin_engine import adverse, default_config
from twin_engine.scenarios import comparability, instantiate_template
from twin_engine.simulator import simulate

IDS = [e["id"] for e in adverse()["events"]]


@pytest.fixture()
def c(tmp_db):
    from api.main import app
    return TestClient(app, headers={"X-Workspace-Id": "adv"}, raise_server_exceptions=False)


def _run(events, **kw):
    cfg = default_config()
    return simulate(cfg, {**instantiate_template(cfg, "S0"), "adverse_events": events, **kw})


def test_config_is_consistent():
    cfg, spec = default_config(), adverse()
    ext, ctx = {e["key"] for e in cfg["external_conditions"]}, {v["symbol"] for v in cfg["variables"] if v["role"] == "context"}
    for e in spec["events"]:
        assert set(e["external"]) <= ext and set(e["context"]) <= ctx and (e["external"] or e["context"])
    assert all(set(s["events"]) <= set(IDS) for s in spec["sets"])


@pytest.mark.parametrize("eid", IDS)
def test_each_event_starts_gradually_and_lowers_the_score(eid):
    calm, r = _run([]), _run([eid])
    assert r["indices"]["TOTAL"][0] == calm["indices"]["TOTAL"][0]
    assert r["indices"]["TOTAL"][12] < calm["indices"]["TOTAL"][12]
    assert r["diagnostics"]["mass_balance_max_error"] < 1e-9


def test_all_events_stay_in_bounds_and_repeats_do_not_stack():
    r = _run(IDS, horizon_months=60)
    assert r["diagnostics"]["min_state"] >= 0 and r["diagnostics"]["max_state"] <= 1
    assert _run(["turnover", "turnover"])["variables"] == _run(["turnover"])["variables"]


def test_unknown_event_is_rejected_and_difference_is_reported(c):
    base = c.get("/api/scenarios").json()[0]
    assert c.post("/api/simulate", json={"scenario": {**base, "adverse_events": ["nope"]}}).status_code == 422
    assert comparability(base, {**base, "adverse_events": ["turnover"]}) == ["adverse_events"]


def test_endpoint_matches_the_engine(c):
    base = c.get("/api/scenarios").json()[0]
    active = ["turnover", "exam_load"]
    out = c.post("/api/adverse", json={"scenario": {**base, "adverse_events": active}}).json()
    calm = _run([])["indices"]["TOTAL"][12]
    assert out["together"]["score"] == pytest.approx(_run(active)["indices"]["TOTAL"][12] - calm)
    pair = next(p for p in out["pairs"] if {p["a"], p["b"]} == set(active))
    for k in ("score", "backlog"):
        assert pair[k] == pytest.approx(out["together"][k] - out["sum_single"][k])
    assert len(out["pairs"]) == 15 and out["variables"]["T"][0] == 0
    saved = c.post("/api/scenarios", json={"scenario": {**base, "adverse_events": active}, "name": "x"}).json()
    assert saved["adverse_events"] == active


def test_endpoint_without_events_is_neutral(c):
    base = c.get("/api/scenarios").json()[0]
    out = c.post("/api/adverse", json={"scenario": base}).json()
    assert out["together"] == out["sum_single"] == {"score": 0, "backlog": 0} and set(out["single"]) == set(IDS)


def test_numbers_quoted_in_the_user_guide():
    """frontend/lib/guide.ts tells readers to expect these; update the text if the model changes."""
    cfg = default_config()

    def end(tid, events=()):
        r = simulate(cfg, {**instantiate_template(cfg, tid), "adverse_events": list(events)})
        return 100 * r["indices"]["TOTAL"][12], r["flows"]["Q"][12]

    assert [round(end(t)[0]) for t in ("S0", "S1", "S4")] == [63, 62, 74]
    assert [round(end(t)[1]) for t in ("S0", "S1")] == [23, 60]
    losses = [round(end("S3")[0] - end("S3", e)[0], 1) for e in (["turnover"], ["exam_load"], ["turnover", "exam_load"])]
    assert losses == [0.8, 1.4, 5.5]
    assert [round(end(t, IDS)[0]) for t in ("S0", "S4")] == [44, 52]
