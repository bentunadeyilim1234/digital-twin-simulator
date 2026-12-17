"""SQLite persistence, scoped by workspace.

A workspace is an opaque identifier sent by the browser (X-Workspace-Id). It separates
scenario libraries in a hosted deployment; it is NOT an authentication mechanism.
"""

from __future__ import annotations

import json
import os
import sqlite3
import threading
import ssl
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator, Literal, Optional
from urllib.parse import parse_qs, unquote, urlparse

_LOCK = threading.Lock()
MAX_RUNS_PER_WORKSPACE = 150

SCHEMA = """
CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, config_json TEXT NOT NULL, seeded INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS scenarios (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, name TEXT NOT NULL, json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_scen_ws ON scenarios(workspace);
CREATE TABLE IF NOT EXISTS datasets (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, name TEXT NOT NULL, data_class TEXT NOT NULL, json TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_ds_ws ON datasets(workspace);
CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, kind TEXT NOT NULL, name TEXT, scenario_ids TEXT, summary_json TEXT, json TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_runs_ws ON runs(workspace, kind);
CREATE TABLE IF NOT EXISTS schools (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_school_ws ON schools(workspace);
CREATE TABLE IF NOT EXISTS school_values (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, school_id TEXT NOT NULL, variable TEXT NOT NULL, json TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_sv_school ON school_values(workspace, school_id);
CREATE TABLE IF NOT EXISTS meb_cache (key TEXT PRIMARY KEY, json TEXT NOT NULL, fetched_at TEXT NOT NULL);
"""


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")  # also the list order key


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def db_path() -> Path:
    # Vercel functions may only write to /tmp.
    # shortcut: /tmp is per-instance and wiped on cold start, so saved scenarios are not durable on Vercel; move to a hosted DB for real use.
    default = Path("/tmp/twin.sqlite3") if os.environ.get("VERCEL") else Path(__file__).resolve().parents[1] / "data" / "twin.sqlite3"
    p = Path(os.environ.get("TWIN_DB_PATH", default))
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def backend() -> Literal["sqlite", "postgres"]:
    return "postgres" if os.environ.get("DATABASE_URL") else "sqlite"


# --- Postgres (hosted: Vercel instances share one database). One connection per process, reused
# under _LOCK; the SQL below is a subset valid in both engines and written with "?" placeholders.
_pg_state: dict[str, Any] = {"url": None, "conn": None}


class _PgCursor:
    def __init__(self, cur: Any) -> None:
        self._cur, self.rowcount = cur, cur.rowcount

    def _row(self, r: Any) -> Optional[dict[str, Any]]:
        return None if r is None else dict(zip([d[0] for d in self._cur.description], r))

    def fetchone(self) -> Optional[dict[str, Any]]:
        return self._row(self._cur.fetchone())

    def fetchall(self) -> list[dict[str, Any]]:
        return [self._row(r) for r in self._cur.fetchall()]  # type: ignore[misc]


class _PgConn:
    def __init__(self, raw: Any) -> None:
        self.raw = raw

    def execute(self, sql: str, params: Any = ()) -> _PgCursor:
        cur = self.raw.cursor()
        cur.execute(sql, tuple(params))
        return _PgCursor(cur)


def _pg_connect(url: str) -> Any:
    import pg8000.dbapi
    pg8000.dbapi.paramstyle = "qmark"
    u = urlparse(url)
    sslmode = parse_qs(u.query).get("sslmode", ["disable"])[0]
    raw = pg8000.dbapi.connect(user=unquote(u.username or ""), password=unquote(u.password or ""), host=u.hostname or "localhost",
                               port=u.port or 5432, database=u.path.lstrip("/"),
                               timeout=10,  # a half-open socket must not stall every request behind _LOCK
                               ssl_context=ssl.create_default_context() if sslmode in ("require", "verify-ca", "verify-full") else None)
    for stmt in (x.strip() for x in SCHEMA.split(";")):
        if stmt:
            try:
                raw.cursor().execute(stmt)
                raw.commit()
            except Exception:  # another instance created it concurrently
                raw.rollback()
    return raw


def _pg() -> _PgConn:
    url = os.environ["DATABASE_URL"]
    raw = _pg_state["conn"] if _pg_state["url"] == url else None
    if raw is not None:
        try:  # hosted Postgres closes idle connections; probe before use
            raw.cursor().execute("SELECT 1")
        except Exception:
            raw = None
    if raw is None:
        raw = _pg_connect(url)
        _pg_state.update(url=url, conn=raw)
    return _PgConn(raw)


@contextmanager
def conn() -> Iterator[Any]:
    with _LOCK:
        if backend() == "postgres":
            c = _pg()
            try:
                yield c
                c.raw.commit()
            except BaseException:
                try:
                    c.raw.rollback()
                except Exception:
                    _pg_state["conn"] = None
                raise
            return
        c = sqlite3.connect(db_path(), timeout=30)
        c.row_factory = sqlite3.Row
        try:
            c.executescript(SCHEMA)
            yield c
            c.commit()
        finally:
            c.close()


# ----------------------------------------------------------------------------- workspace / model
def get_workspace(ws: str) -> Optional[sqlite3.Row]:
    with conn() as c:
        return c.execute("SELECT * FROM workspaces WHERE id=?", (ws,)).fetchone()


def create_workspace(ws: str, config: dict[str, Any]) -> None:
    with conn() as c:
        c.execute("INSERT INTO workspaces(id, created_at, config_json, seeded) VALUES (?,?,?,0) ON CONFLICT(id) DO NOTHING", (ws, now(), json.dumps(config)))


def mark_seeded(ws: str) -> None:
    with conn() as c:
        c.execute("UPDATE workspaces SET seeded=1 WHERE id=?", (ws,))


def get_config(ws: str) -> dict[str, Any]:
    row = get_workspace(ws)
    if row is None:
        raise KeyError(ws)
    return json.loads(row["config_json"])


def save_config(ws: str, config: dict[str, Any]) -> None:
    with conn() as c:
        c.execute("UPDATE workspaces SET config_json=? WHERE id=?", (json.dumps(config), ws))


# ----------------------------------------------------------------------------- scenarios
def list_scenarios(ws: str) -> list[dict[str, Any]]:
    with conn() as c:
        rows = c.execute("SELECT json, created_at, updated_at FROM scenarios WHERE workspace=? ORDER BY created_at, id", (ws,)).fetchall()
    return [{**json.loads(r["json"]), "created_at": r["created_at"], "updated_at": r["updated_at"]} for r in rows]


def get_scenario(ws: str, sid: str) -> Optional[dict[str, Any]]:
    with conn() as c:
        r = c.execute("SELECT json, created_at, updated_at FROM scenarios WHERE workspace=? AND id=?", (ws, sid)).fetchone()
    return None if r is None else {**json.loads(r["json"]), "created_at": r["created_at"], "updated_at": r["updated_at"]}


def upsert_scenario(ws: str, sc: dict[str, Any], overwrite: bool = True) -> dict[str, Any]:
    sc = {k: v for k, v in sc.items() if k not in ("created_at", "updated_at")}
    if not sc.get("id"):
        sc["id"] = new_id("scn")
    t = now()
    with conn() as c:
        # the WHERE keeps another workspace's row with the same id untouched
        c.execute("INSERT INTO scenarios(id, workspace, name, json, created_at, updated_at) VALUES (?,?,?,?,?,?) "
                  + ("ON CONFLICT(id) DO UPDATE SET name=excluded.name, json=excluded.json, updated_at=excluded.updated_at "
                     "WHERE scenarios.workspace=excluded.workspace" if overwrite else "ON CONFLICT(id) DO NOTHING"),
                  (sc["id"], ws, sc["name"], json.dumps(sc), t, t))
    return get_scenario(ws, sc["id"])  # type: ignore[return-value]


def delete_scenario(ws: str, sid: str) -> bool:
    with conn() as c:
        return c.execute("DELETE FROM scenarios WHERE id=? AND workspace=?", (sid, ws)).rowcount > 0


# ----------------------------------------------------------------------------- datasets
def list_datasets(ws: str) -> list[dict[str, Any]]:
    with conn() as c:
        rows = c.execute("SELECT id, name, data_class, json, created_at FROM datasets WHERE workspace=? ORDER BY created_at DESC, id DESC", (ws,)).fetchall()
    out = []
    for r in rows:
        d = json.loads(r["json"])
        out.append({"id": r["id"], "name": r["name"], "data_class": r["data_class"], "created_at": r["created_at"],
                    "n_periods": len(d.get("periods", [])), "periods": [d["periods"][0], d["periods"][-1]] if d.get("periods") else [],
                    "variables": sorted(d.get("variables", {}).keys()), "quality": d.get("quality"), "provenance": d.get("provenance")})
    return out


def get_dataset(ws: str, did: str) -> Optional[dict[str, Any]]:
    with conn() as c:
        r = c.execute("SELECT json FROM datasets WHERE workspace=? AND id=?", (ws, did)).fetchone()
    return None if r is None else json.loads(r["json"])


def save_dataset(ws: str, ds: dict[str, Any], overwrite: bool = True) -> dict[str, Any]:
    ds = dict(ds)
    ds["id"] = ds.get("id") or new_id("ds")
    with conn() as c:
        c.execute("INSERT INTO datasets(id, workspace, name, data_class, json, created_at) VALUES (?,?,?,?,?,?) "
                  + ("ON CONFLICT(id) DO UPDATE SET name=excluded.name, data_class=excluded.data_class, json=excluded.json "
                     "WHERE datasets.workspace=excluded.workspace" if overwrite else "ON CONFLICT(id) DO NOTHING"),
                  (ds["id"], ws, ds["name"], ds["data_class"], json.dumps(ds), now()))
    return ds


def delete_dataset(ws: str, did: str) -> bool:
    with conn() as c:
        return c.execute("DELETE FROM datasets WHERE id=? AND workspace=?", (did, ws)).rowcount > 0


# ----------------------------------------------------------------------------- runs
def save_run(ws: str, kind: str, name: str, scenario_ids: list[str], summary: dict[str, Any], payload: dict[str, Any]) -> str:
    rid = new_id("run")
    with conn() as c:
        c.execute("INSERT INTO runs(id, workspace, kind, name, scenario_ids, summary_json, json, created_at) VALUES (?,?,?,?,?,?,?,?)",
                  (rid, ws, kind, name, json.dumps(scenario_ids), json.dumps(summary), json.dumps(payload), now()))
        old = c.execute("SELECT id FROM runs WHERE workspace=? ORDER BY created_at DESC, id DESC", (ws,)).fetchall()[MAX_RUNS_PER_WORKSPACE:]
        for o in old:
            c.execute("DELETE FROM runs WHERE id=?", (o["id"],))
    return rid


def list_runs(ws: str, kind: Optional[str] = None, limit: int = 50) -> list[dict[str, Any]]:
    q = "SELECT id, kind, name, scenario_ids, summary_json, created_at FROM runs WHERE workspace=?"
    args: list[Any] = [ws]
    if kind:
        q += " AND kind=?"
        args.append(kind)
    q += " ORDER BY created_at DESC, id DESC LIMIT ?"
    args.append(limit)
    with conn() as c:
        rows = c.execute(q, args).fetchall()
    return [{"id": r["id"], "kind": r["kind"], "name": r["name"], "scenario_ids": json.loads(r["scenario_ids"] or "[]"),
             "summary": json.loads(r["summary_json"] or "{}"), "created_at": r["created_at"]} for r in rows]


def get_run(ws: str, rid: str) -> Optional[dict[str, Any]]:
    with conn() as c:
        r = c.execute("SELECT * FROM runs WHERE workspace=? AND id=?", (ws, rid)).fetchone()
    if r is None:
        return None
    return {"id": r["id"], "kind": r["kind"], "name": r["name"], "scenario_ids": json.loads(r["scenario_ids"] or "[]"),
            "summary": json.loads(r["summary_json"] or "{}"), "created_at": r["created_at"], "payload": json.loads(r["json"])}


def delete_run(ws: str, rid: str) -> bool:
    with conn() as c:
        return c.execute("DELETE FROM runs WHERE id=? AND workspace=?", (rid, ws)).rowcount > 0


def reset_workspace(ws: str) -> None:
    with conn() as c:
        for t in ("scenarios", "datasets", "runs", "schools", "school_values"):
            c.execute(f"DELETE FROM {t} WHERE workspace=?", (ws,))
        c.execute("DELETE FROM workspaces WHERE id=?", (ws,))


# ----------------------------------------------------------------------------- schools (workspace-scoped)
def save_school(ws: str, school: dict[str, Any]) -> dict[str, Any]:
    school = {k: v for k, v in school.items() if k not in ("created_at", "updated_at", "values")}
    if not school.get("id"):
        school["id"] = new_id("sch")
    t = now()
    with conn() as c:
        c.execute("INSERT INTO schools(id, workspace, json, created_at, updated_at) VALUES (?,?,?,?,?) "
                  "ON CONFLICT(id) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at WHERE schools.workspace=excluded.workspace",
                  (school["id"], ws, json.dumps(school), t, t))
    return get_school(ws, school["id"])  # type: ignore[return-value]


def get_school(ws: str, sid: str) -> Optional[dict[str, Any]]:
    with conn() as c:
        r = c.execute("SELECT json, created_at, updated_at FROM schools WHERE workspace=? AND id=?", (ws, sid)).fetchone()
    return None if r is None else {**json.loads(r["json"]), "created_at": r["created_at"], "updated_at": r["updated_at"]}


def list_schools(ws: str) -> list[dict[str, Any]]:
    with conn() as c:
        rows = c.execute("SELECT json, created_at, updated_at FROM schools WHERE workspace=? ORDER BY created_at, id", (ws,)).fetchall()
    return [{**json.loads(r["json"]), "created_at": r["created_at"], "updated_at": r["updated_at"]} for r in rows]


def delete_school(ws: str, sid: str) -> bool:
    with conn() as c:
        c.execute("DELETE FROM school_values WHERE workspace=? AND school_id=?", (ws, sid))
        return c.execute("DELETE FROM schools WHERE id=? AND workspace=?", (sid, ws)).rowcount > 0


def set_school_value(ws: str, school_id: str, variable: str, value: dict[str, Any]) -> dict[str, Any]:
    """One current value per (school, variable); a newer entry replaces the older one."""
    rec = {**value, "variable": variable, "updated_at": now()}
    with conn() as c:
        c.execute("INSERT INTO school_values(id, workspace, school_id, variable, json, created_at) VALUES (?,?,?,?,?,?) "
                  "ON CONFLICT(id) DO UPDATE SET json=excluded.json, created_at=excluded.created_at WHERE school_values.workspace=excluded.workspace",
                  (f"{ws}|{school_id}|{variable}", ws, school_id, variable, json.dumps(rec), rec["updated_at"]))
    return rec


def list_school_values(ws: str, school_id: str) -> dict[str, dict[str, Any]]:
    with conn() as c:
        rows = c.execute("SELECT variable, json FROM school_values WHERE workspace=? AND school_id=?", (ws, school_id)).fetchall()
    return {r["variable"]: json.loads(r["json"]) for r in rows}


# ----------------------------------------------------------------------------- shared public-list cache
def cache_get(key: str, max_age_s: float) -> Optional[Any]:
    with conn() as c:
        r = c.execute("SELECT json, fetched_at FROM meb_cache WHERE key=?", (key,)).fetchone()
    if r is None:
        return None
    age = (datetime.now(timezone.utc) - datetime.fromisoformat(r["fetched_at"])).total_seconds()
    return json.loads(r["json"]) if age <= max_age_s else None


def cache_put(key: str, payload: Any) -> None:
    with conn() as c:
        c.execute("INSERT INTO meb_cache(key, json, fetched_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET json=excluded.json, fetched_at=excluded.fetched_at",
                  (key, json.dumps(payload), now()))


def delete_school_value(ws: str, school_id: str, variable: str) -> None:
    with conn() as c:
        c.execute("DELETE FROM school_values WHERE id=? AND workspace=?", (f"{ws}|{school_id}|{variable}", ws))
