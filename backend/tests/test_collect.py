"""Public-data collectors, run against recorded fixtures (no network)."""

import pytest


@pytest.fixture()
def fx(tmp_db, monkeypatch):
    monkeypatch.setenv("TWIN_COLLECT_FIXTURES", "1")


def test_meb_parse_filters_kinds_and_splits_names(fx):
    from api.collect import meb
    rows = meb.fetch_province(6)
    assert [r["kind"] for r in rows] == ["ilkokul", "ortaokul", "lise"]  # anaokulu, halk eğitimi dropped
    r = rows[0]
    assert r == {"code": "06/01/900001", "name": "Örnek Çınar İlkokulu", "il": "ANKARA", "ilce": "ÇANKAYA",
                 "kind": "ilkokul", "website": "https://ornekcinarilkokulu.meb.k12.tr/"}
    assert [x["name"] for x in meb.search(6, "çınar orta")] == ["Örnek Çınar Ortaokulu"]
    assert [x["name"] for x in meb.search(6, "KEÇİÖREN")] == ["Örnek Fen Lisesi"]
    with pytest.raises(ValueError):
        meb.fetch_province(99)


def test_meb_array_rows_and_bad_host():
    from api.collect import meb
    rows, total = meb.parse_rows({"recordsTotal": "2", "data": [["İZMİR - KONAK - Deneme Lisesi", "evil.com/x", "35/1/1"], 5]})
    assert total == 2 and rows[0]["website"] is None and rows[0]["ilce"] == "KONAK"


def test_meb_form_and_paging(tmp_db, monkeypatch):
    """Real endpoint: DataTables fields + il/ilce; counts are strings; server may cap `length`."""
    import json
    from api.collect import http, meb
    sent = []
    names = [f"ANKARA - AKYURT - Deneme {i} Ortaokulu" for i in range(250)]

    def fake(url, data=None, timeout=10):
        sent.append(data)
        start = int(data["start"])
        page = [{"OKUL_ADI": n, "HOST": f"d{i}", "YOL": f"06/26/{i}"} for i, n in enumerate(names)][start:start + 100]
        return json.dumps({"data": page, "recordsTotal": "250", "recordsFiltered": "250"}).encode()
    monkeypatch.setattr(http, "fetch", fake)
    rows = meb.fetch_province(6)
    assert len(rows) == 250 and [d["start"] for d in sent] == ["0", "100", "200"]
    assert sent[0]["il"] == "6" and sent[0]["ilce"] == "0" and "ILKODU" not in sent[0]


def test_meb_empty_reply_is_fetch_error(tmp_db, monkeypatch):
    from api import db
    from api.collect import http, meb
    monkeypatch.setattr(http, "fetch", lambda *a, **k: b"")
    with pytest.raises(http.FetchError):
        meb.fetch_province(6)
    assert db.cache_get("meb:6", 999) is None  # nothing cached


def test_meb_non_ascii_host_rejected():
    from api.collect import meb
    rows, _ = meb.parse_rows({"data": [{"OKUL_ADI": "ANKARA - AKYURT - Deneme Lisesi", "HOST": "denemelisesı", "YOL": "1"}]})
    assert rows[0]["website"] is None


def test_meb_uses_cache(fx, monkeypatch):
    from api.collect import http, meb
    meb.fetch_province(6)
    monkeypatch.setattr(http, "fetch", lambda *a, **k: (_ for _ in ()).throw(http.FetchError("offline")))
    assert len(meb.fetch_province(6)) == 3


def test_weather_and_comfort_proxy(fx):
    from api.collect import weather
    w = weather.collect(39.9, 32.86)
    assert w["temperature"] == 4.2 and w["pm2_5"] == 35.0 and w["precip_kind"] == "snow"
    assert w["e_proxy"] == pytest.approx(round(0.85 - 0.5 * 10 / 91 - 0.15, 3))
    assert weather.geocode("Çankaya") == {"lat": 39.9179, "lon": 32.8627}
    assert weather.e_proxy([], [], [], None) is None
    assert weather.e_proxy([40] * 5, [0] * 5, [0] * 5, 300) == 0.3  # clipped


def test_website_counts_coords_and_ignores_scripts(fx):
    from api.collect import website
    w = website.collect("https://ornekcinarilkokulu.meb.k12.tr")
    assert len(w["pages"]) == 2 and w["skipped"] is None
    assert (w["students"], w["teachers"], w["classrooms"]) == (640, 38, 24)  # not the 1200 inside <script>
    assert (w["lat"], w["lon"]) == (39.9123, 32.8541)


def test_website_counts_labelled_real_wording():
    from api.collect import website
    t = "Duyurular Derslik Sayısı 28 Öğretmen Sayısı 39 Öğrenci Sayısı 965 Kütüphanedeki kitap"
    assert [website._count(t, website.COUNTS[k]) for k in ("students", "teachers", "classrooms")] == [965, 39, 28]


def test_website_respects_robots(monkeypatch):
    from api.collect import http, website
    calls = []

    def fake(url, data=None, timeout=10):
        calls.append(url)
        if url.endswith("robots.txt"):
            return b"User-agent: *\nDisallow: /\n"
        raise AssertionError("page fetched despite robots.txt")
    monkeypatch.setattr(http, "fetch", fake)
    w = website.collect("https://x.meb.k12.tr/")
    assert w["pages"] == [] and w["skipped"] == "robots.txt"
    assert all(u.endswith("robots.txt") for u in calls)


def test_only_public_source_hosts(monkeypatch):
    from api.collect import http
    monkeypatch.delenv("TWIN_COLLECT_FIXTURES", raising=False)
    assert http.host_allowed("https://www.meb.gov.tr/x") and http.host_allowed("https://abc.meb.k12.tr/")
    assert http.host_allowed("https://api.open-meteo.com/v1/forecast")
    for bad in ("http://www.meb.gov.tr/", "https://evilmeb.k12.tr/", "https://meb.k12.tr.evil.com/", "https://169.254.169.254/"):
        assert not http.host_allowed(bad), bad
        with pytest.raises(http.FetchError):
            http.fetch(bad)


def test_robots_status_semantics(monkeypatch):
    from api.collect import http

    def status(code):
        def f(url, data=None, timeout=10):
            raise http.FetchError("x", code)
        return f
    monkeypatch.setattr(http, "fetch", status(404))
    assert http.robots_allows("https://a.meb.k12.tr/") is True
    monkeypatch.setattr(http, "fetch", status(403))
    assert http.robots_allows("https://a.meb.k12.tr/") is False
    monkeypatch.setattr(http, "fetch", status(None))
    assert http.robots_allows("https://a.meb.k12.tr/") is False
    assert http.robots_block("https://a.meb.k12.tr/") == "site unreachable"


def test_website_unreachable_not_reported_as_robots(monkeypatch):
    from api.collect import http, website

    def down(url, data=None, timeout=10):
        raise http.FetchError("URLError", None)
    monkeypatch.setattr(http, "fetch", down)
    w = website.collect("https://x.meb.k12.tr/")
    assert w["pages"] == [] and w["skipped"] == "site unreachable"
