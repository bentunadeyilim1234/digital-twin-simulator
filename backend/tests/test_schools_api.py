"""School profile API: picker, collection, completeness, manual values, documents, AI, export."""

import io
import json

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def c(tmp_db, monkeypatch):
    monkeypatch.setenv("TWIN_COLLECT_FIXTURES", "1")
    for k in ("AI_BASE_URL", "AI_API_KEY", "AI_MODEL"):
        monkeypatch.delenv(k, raising=False)
    from api.main import app
    return TestClient(app, headers={"X-Workspace-Id": "sch"}, raise_server_exceptions=False)


def _pick(c):
    item = c.get("/api/schools/catalog", params={"il": 6, "q": "çınar ilk"}).json()["items"][0]
    return c.post("/api/schools", json=item).json()


def test_pick_collect_and_completeness(c):
    s = _pick(c)
    assert s["name"] == "Örnek Çınar İlkokulu" and s["completeness"]["default"] == 16
    assert c.post("/api/schools", json={"name": "Örnek Çınar İlkokulu", "code": s["code"]}).json()["id"] == s["id"]  # no duplicate
    r = c.post(f"/api/schools/{s['id']}/collect").json()
    steps = {x["step"]: x["status"] for x in r["collect_steps"]}
    assert steps == {"website": "ok", "weather": "ok"}  # map on the site → no geocoding step
    assert (r["classrooms"], r["students"], r["lat"]) == (24, 640, 39.9123)
    assert r["weather"]["pm2_5"] == 35.0
    assert r["values"]["E"]["source"].startswith("tahmini") and r["values"]["E"]["confidence"] == "düşük"
    assert r["completeness"] | {"rule": ""} == {"total": 16, "real": 0, "estimated": 1, "default": 15, "confidence": "düşük", "rule": ""}


def test_failing_source_does_not_stop_others(c, monkeypatch):
    from api.collect import website
    s = _pick(c)
    monkeypatch.setattr(website, "collect", lambda url: (_ for _ in ()).throw(__import__("api.collect.http", fromlist=["x"]).FetchError("down")))
    r = c.post(f"/api/schools/{s['id']}/collect").json()
    steps = {x["step"]: x["status"] for x in r["collect_steps"]}
    assert steps == {"website": "failed", "location": "ok", "weather": "ok"}
    assert r["location_source"].startswith("ilçe")


def test_catalog_bad_province_is_422(c):
    assert c.get("/api/schools/catalog", params={"il": 0}).status_code == 422
    assert c.get("/api/schools/catalog", params={"il": "x"}).status_code == 422


def test_website_must_be_official_school_site(c):
    for bad in ("http://x.meb.k12.tr/", "https://evil.com/", "https://a.meb.k12.tr.evil.com/", "https://127.0.0.1/"):
        assert c.post("/api/schools", json={"name": "X okul", "website": bad}).status_code == 422, bad
    assert c.post("/api/schools", json={"name": "X okul", "website": "https://abc-ilk.meb.k12.tr/x"}).json()["website"] == "https://abc-ilk.meb.k12.tr/"


def test_manual_values_normalise_and_feed_the_scenario(c):
    s = _pick(c)
    r = c.put(f"/api/schools/{s['id']}/values/F", json={"raw": 80}).json()  # F measured in % on time
    assert r["values"]["F"]["value"] == pytest.approx(0.8) and r["values"]["F"]["source"] == "elle"
    assert c.put(f"/api/schools/{s['id']}/values/F", json={"raw": 180}).status_code == 422
    assert c.put(f"/api/schools/{s['id']}/values/T", json={"value": 1.4}).status_code == 422
    assert c.put(f"/api/schools/{s['id']}/values/ZZ", json={"value": 0.4}).status_code == 404
    c.put(f"/api/schools/{s['id']}/values/T", json={"value": 0.31})
    sc = c.get(f"/api/schools/{s['id']}/scenario").json()
    assert sc["scenario"]["initial_state"]["T"] == 0.31 and sc["sources"]["T"] == "elle" and sc["sources"]["C"] == "varsayılan"
    assert c.post("/api/simulate", json={"scenario": sc["scenario"]}).status_code == 200
    r = c.delete(f"/api/schools/{s['id']}/values/T").json()
    assert "T" not in r["values"]


def test_workspace_isolation(c):
    s = _pick(c)
    other = TestClient(c.app, headers={"X-Workspace-Id": "other"}, raise_server_exceptions=False)
    assert other.get(f"/api/schools/{s['id']}").status_code == 404
    assert other.put(f"/api/schools/{s['id']}/values/T", json={"value": 0.1}).status_code == 404
    assert other.delete(f"/api/schools/{s['id']}").status_code == 404
    assert other.get("/api/schools").json() == []


def _upload(c, sid, name, body, consent="true"):
    return c.post(f"/api/schools/{sid}/documents", files={"file": (name, body)}, data={"consent": consent})


def test_document_table_proposals_then_confirm(c):
    s = _pick(c)
    csv = "period,T,F,C\n2025-05,0.5,70,0.6\n2025-06,0.62,85,\n"
    assert _upload(c, s["id"], "anket.csv", csv, consent="").status_code == 422
    r = _upload(c, s["id"], "anket.csv", csv).json()
    got = {p["variable"]: p["value"] for p in r["proposals"]}
    assert got == {"T": 0.62, "F": 0.85, "C": 0.6} and r["stored"] is False
    assert c.get(f"/api/schools/{s['id']}").json()["values"] == {}  # nothing stored before confirmation
    r = c.post(f"/api/schools/{s['id']}/documents/confirm", json={"items": [{"variable": "T", "value": 0.62, "evidence": "column 'T'"}]}).json()
    assert r["values"]["T"]["source"] == "belge" and r["completeness"]["real"] == 1
    assert c.post(f"/api/schools/{s['id']}/documents/confirm", json={"items": [{"variable": "X", "value": 0.5}]}).status_code == 422


def test_document_privacy_guard_and_limits(c, monkeypatch):
    from api.collect import ai
    s = _pick(c)
    monkeypatch.setattr(ai, "chat", lambda *a, **k: pytest.fail("AI called for a rejected file"))
    r = _upload(c, s["id"], "liste.csv", "ad,soyad,T\nAli,Veli,0.4\n")
    assert r.status_code == 422 and "privacy" in r.json()["detail"]
    assert _upload(c, s["id"], "x.docx", b"abc").status_code == 422
    assert _upload(c, s["id"], "big.csv", b"a" * (10 * 1024 * 1024 + 5)).status_code == 422
    assert _upload(c, s["id"], "bad.pdf", b"%PDF-1.4 broken").status_code == 422


def _pdf(text: str) -> bytes:
    """Minimal one-page PDF with a text layer."""
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
            b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
            b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out, offs = io.BytesIO(), []
    out.write(b"%PDF-1.4\n")
    for i, o in enumerate(objs, 1):
        offs.append(out.tell())
        out.write(b"%d 0 obj\n" % i + o + b"\nendobj\n")
    x = out.tell()
    out.write(b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + b"".join(b"%010d 00000 n \n" % o for o in offs))
    out.write(b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, x))
    return out.getvalue()


def test_pdf_without_ai_and_with_mocked_ai(c, monkeypatch):
    from api.collect import ai
    s = _pick(c)
    pdf = _pdf("Anket: kurumsal guven ortalamasi yuzde 72. Iletisim 05321234567")
    r = _upload(c, s["id"], "rapor.pdf", pdf).json()
    assert r["proposals"] == [] and "not configured" in r["notes"][0]
    for k, v in {"AI_BASE_URL": "https://ai.example/v1", "AI_API_KEY": "k", "AI_MODEL": "m"}.items():
        monkeypatch.setenv(k, v)
    sent = {}

    def fake_chat(system, user, max_tokens=700):
        sent["user"] = user
        return '```json\n{"items":[{"variable":"T","value":72,"unit":"%","evidence":"yuzde 72"},' \
               '{"variable":"Q","value":3},{"variable":"C","value":"high"},{"variable":"A","value":900,"unit":"%"}]}\n```'
    monkeypatch.setattr(ai, "chat", fake_chat)
    r = _upload(c, s["id"], "rapor.pdf", pdf).json()
    assert [(p["variable"], p["value"]) for p in r["proposals"]] == [("T", 0.72)]
    assert "05321234567" not in sent["user"] and "[telefon]" in sent["user"]
    monkeypatch.setattr(ai, "chat", lambda *a, **k: "no json here")
    r = _upload(c, s["id"], "rapor.pdf", pdf).json()
    assert r["proposals"] == [] and r["notes"]


def test_ai_explain(c, monkeypatch):
    from api.collect import ai
    assert c.get("/api/ai/status").json() == {"configured": False}
    assert c.post("/api/ai/explain", json={"summary": {"score": 63}}).status_code == 404
    for k, v in {"AI_BASE_URL": "https://ai.example/v1", "AI_API_KEY": "k", "AI_MODEL": "m"}.items():
        monkeypatch.setenv(k, v)
    monkeypatch.setattr(ai, "chat", lambda system, user, max_tokens=700: f"ok {user}")
    r = c.post("/api/ai/explain", json={"summary": {"score": 63, "weakest": "SUP"}, "lang": "tr"}).json()
    assert r["text"] == "ok Summary: score=63, weakest=SUP"
    assert c.post("/api/ai/explain", json={"summary": {"x": "y" * 500}}).status_code == 422
    monkeypatch.setattr(ai, "chat", lambda *a, **k: (_ for _ in ()).throw(ai.AIError("down")))
    assert c.post("/api/ai/explain", json={"summary": {"score": 1}}).status_code == 502


def test_export_import_includes_schools(c):
    s = _pick(c)
    c.put(f"/api/schools/{s['id']}/values/T", json={"value": 0.33})
    proj = c.get("/api/export/project").json()
    assert proj["schools"][0]["name"] == "Örnek Çınar İlkokulu" and proj["schools"][0]["values"]["T"]["value"] == 0.33
    other = TestClient(c.app, headers={"X-Workspace-Id": "imp"}, raise_server_exceptions=False)
    assert other.post("/api/import/project", json=json.loads(json.dumps(proj))).status_code == 200
    got = other.get("/api/schools").json()
    assert len(got) == 1 and got[0]["values"]["T"]["value"] == 0.33 and got[0]["id"] != s["id"]
