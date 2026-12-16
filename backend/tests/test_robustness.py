"""Robustness: no endpoint answers 500 and no response carries NaN/Infinity, whatever the input."""

import json

import pytest
from fastapi.testclient import TestClient


def _strict(text):
    def bad(c):
        raise ValueError(f"non-finite JSON constant {c}")
    return json.loads(text, parse_constant=bad)


@pytest.fixture()
def env(tmp_db):
    from api.main import _verification_cached, app
    _verification_cached.cache_clear()
    c = TestClient(app, headers={"X-Workspace-Id": "rob"}, raise_server_exceptions=False)
    sid = c.get("/api/scenarios").json()[0]["id"]
    did = c.get("/api/datasets").json()[0]["id"]

    def imp(text, name):
        cols = text.splitlines()[0].split(",")
        r = c.post("/api/datasets/import", files={"file": (f"{name}.csv", text, "text/csv")},
                   data={"mapping": json.dumps({k: k for k in cols}), "data_class": "SYNTHETIC", "name": name})
        assert r.status_code == 200, r.text
        return r.json()["id"]

    short = imp("period,T,C\n2024-09,0.5,0.6\n2024-10,0.55,0.62\n", "short")
    empty_col = imp("period,T,C\n" + "".join(f"2024-{m:02d},0.5,\n" for m in range(1, 13)), "emptycol")
    const = imp("period,T,C\n" + "".join(f"2024-{m:02d},0.5,0.6\n" for m in range(1, 13)), "const")
    return c, sid, did, short, empty_col, const


def test_non_finite_floats_render_as_null(tmp_db):
    from api.main import app
    if not any(getattr(r, "path", "") == "/api/_test_nan" for r in app.routes):
        app.add_api_route("/api/_test_nan", lambda: {"a": float("nan"), "b": [float("inf"), 1.0]})
    r = TestClient(app, raise_server_exceptions=False).get("/api/_test_nan")
    assert r.status_code == 200 and _strict(r.text) == {"a": None, "b": [None, 1.0]}


def _cases(sid, did, short, empty_col, const):
    bayes = {"n_iter": 200, "burn": 100, "n_chains": 2, "save": False}
    sc = lambda **kw: {"scenario": {"name": "x", **kw}}  # noqa: E731
    cases = [
        ("post", "/api/calibration/lsq", {"dataset_id": did, "holdout": 36}),
        ("post", "/api/calibration/lsq", {"dataset_id": did, "holdout": 99}),
        ("post", "/api/calibration/lsq", {"dataset_id": did, "param_ids": ["does.not.exist"]}),
        ("post", "/api/calibration/lsq", {"dataset_id": did, "targets": []}),
        ("post", "/api/calibration/bayes", {"dataset_id": did, "holdout": 99, **bayes}),
        ("post", "/api/calibration/bayes", {"dataset_id": did, "param_ids": ["does.not.exist"], **bayes}),
        ("post", "/api/validation/historical", {"dataset_id": did, "holdout": 99}),
        ("post", "/api/calibration/lsq", {"dataset_id": "nope"}),
        ("post", "/api/analysis/sensitivity", {"scenario_id": sid, "param_ids": []}),
        ("post", "/api/analysis/sensitivity", {"scenario_id": sid, "n": 1}),
        ("post", "/api/analysis/sensitivity", {"scenario_id": sid, "method": "sobol", "n": 1}),
        ("post", "/api/analysis/sensitivity", {"scenario_id": sid, "month": 999}),
        ("post", "/api/analysis/sensitivity", {"scenario_id": sid, "month": -3}),
        ("post", "/api/analysis/uncertainty", {"scenario_ids": [sid], "n_samples": 10}),
        ("post", "/api/analysis/uncertainty", {"scenario_ids": [sid], "n_samples": 10, "ranges": {"lambda.T": [0.4, 0.1]}}),
        ("post", "/api/analysis/uncertainty", {"scenario_ids": [sid], "n_samples": 10, "param_ids": []}),
        ("post", "/api/simulate", sc(horizon_months=1)),
        ("post", "/api/simulate", sc(horizon_months=60)),
        ("post", "/api/simulate", sc(interventions=[{"key": k, "intensity": 1, "start_month": 1, "ramp_months": 0}
                                                    for k in ("U_environment", "U_access", "U_coordination", "U_capacity", "U_training", "U_followthrough")])),
        ("post", "/api/simulate", sc(initial_state={k: 0.0 for k in ("E", "C", "T", "A", "K", "S", "P")})),
        ("post", "/api/simulate", sc(initial_state={k: 1.0 for k in ("E", "C", "T", "A", "K", "S", "P")})),
        ("post", "/api/simulate", sc(interventions=[{"key": "U_access", "intensity": 0.5, "start_month": 99}])),
        ("post", "/api/simulate", {}),
        ("post", "/api/compare", {"scenario_ids": [sid, "missing"]}),
        ("post", "/api/validation/intervention", {"dataset_id": did, "variable": "T", "intervention_period": 0}),
        ("post", "/api/validation/intervention", {"dataset_id": did, "variable": "T", "intervention_period": -4}),
        ("post", "/api/validation/intervention", {"dataset_id": did, "variable": "T", "intervention_period": 500}),
        ("post", "/api/validation/intervention", {"dataset_id": did, "variable": "ZZ", "intervention_period": 10}),
        ("post", "/api/validation/report", {"dataset_id": did, "holdout": 99}),
        ("get", "/api/analysis/sensitivity/estimate?method=sobol&n_params=0", None),
        ("get", "/api/analysis/sensitivity/estimate?method=bogus&n_params=3", None),
    ]
    for ds in (short, empty_col, const):
        cases += [
            ("post", "/api/calibration/lsq", {"dataset_id": ds}),
            ("post", "/api/calibration/bayes", {"dataset_id": ds, **bayes}),
            ("post", "/api/validation/historical", {"dataset_id": ds, "holdout": 1}),
            ("post", "/api/validation/intervention", {"dataset_id": ds, "variable": "T", "intervention_period": 1}),
            ("post", "/api/validation/report", {"dataset_id": ds, "holdout": 1}),
            ("get", f"/api/datasets/{ds}/quality", None),
            ("get", f"/api/datasets/{ds}/export.csv", None),
        ]
    cases += [("post", "/api/simulate", {"scenario": {"name": "anchored", "dataset_id": ds}}) for ds in (short, empty_col, const)]
    cases += [("get", "/api/validation/envelope", None), ("get", "/api/overview", None)]
    return cases


def test_dirty_inputs_never_500(env):
    c, *ids = env
    failures = []
    for method, path, body in _cases(*ids):
        r = c.request(method.upper(), path, json=body)
        problem = None
        if r.status_code >= 500:
            problem = f"{r.status_code}: {r.text[:300]}"
        elif "json" in r.headers.get("content-type", ""):
            try:
                _strict(r.text)
            except ValueError as e:
                problem = str(e)
        if problem:
            failures.append(f"{method.upper()} {path} {json.dumps(body)[:160]} -> {problem}")
    assert not failures, "\n".join(failures)
