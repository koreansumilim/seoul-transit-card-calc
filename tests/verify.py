#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
SeoulTap — T-money vs Climate Card Pass Calculator + Show This
Local Playwright verification (desktop + mobile + offline PWA + overlay).

Run from the project root:
    python3 tests/verify.py
"""
import json
import os
import re
import socket
import subprocess
import sys
import time
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PREVIEWS = os.path.join(ROOT, "previews")
REPORT_PATH = os.path.join(HERE, "report.json")
TODAY = "2026-12-24"
SITE = "https://koreansumilim.github.io/seoul-transit-card-calc/"
GSC_META = "mgAqCzNkf-Hafx-MFRhesnmiX5JUXHTx2pTtI01GIb0"
GUIDES = [
    "https://ko-fi.com/s/a59f1932cc",
    "https://ko-fi.com/s/63d9e06591",
    "https://ko-fi.com/s/ff4e318e78",
    "https://ko-fi.com/s/359d8b9151",
]
KOFI_URL = "https://ko-fi.com/seoullocallab"
RATES = {"USD": ("$", 1337.6, 2), "EUR": ("€", 1431.37, 2), "JPY": ("¥", 8.2762, 0)}
GOOGLE_BASE = "https://translate.google.com/?sl=en&tl=ko&text="
PAPAGO_BASE = "https://papago.naver.com/?sk=en&tk=ko&st="


def fx(krw, code):
    sym, rate, dec = RATES[code]
    return f"≈ {sym}{krw / rate:,.{dec}f}"

BUNDLED_LIBS = "/workspace/.local/chromium-deps/root/usr/lib/x86_64-linux-gnu"
if os.path.isdir(BUNDLED_LIBS):
    cur = os.environ.get("LD_LIBRARY_PATH", "")
    if BUNDLED_LIBS not in cur:
        os.environ["LD_LIBRARY_PATH"] = BUNDLED_LIBS + (":" + cur if cur else "")

from playwright.sync_api import sync_playwright  # noqa: E402

results = []


def check(cid, name, cond, detail=""):
    ok = bool(cond)
    results.append({"id": cid, "name": name, "ok": ok, "detail": str(detail)[:400]})
    print(f"[{'PASS' if ok else 'FAIL'}] {cid} — {name}" + (f" :: {detail}" if detail else ""))
    return ok


def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close(); return port


def start_server():
    port = free_port()
    proc = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"],
                            cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    end = time.time() + 10
    while time.time() < end:
        with socket.socket() as s:
            if s.connect_ex(("127.0.0.1", port)) == 0:
                return proc, f"http://127.0.0.1:{port}"
        time.sleep(0.1)
    raise RuntimeError("server did not start")


def N(s):
    return re.sub(r"\s+", " ", (s or "").replace("\u00a0", " ").replace("\u2212", "-")).strip()


class Tracker:
    def __init__(self):
        self.console_errors = []
        self.page_errors = []
        self.external = []
        self.failed = []

    def attach(self, page, origin, label=""):
        def on_console(msg):
            if msg.type == "error":
                self.console_errors.append(f"{label}: {msg.text}")

        def on_pageerror(err):
            self.page_errors.append(f"{label}: {err}")

        def on_request(req):
            url = req.url
            if url.startswith("data:") or url.startswith("blob:"):
                return
            if not url.startswith(origin):
                (self.external.append(f"{label}: {url}") if ("goatcounter" not in url and "gc.zgo.at" not in url) else None)

        def on_reqfailed(req):
            self.failed.append(f"{label}: {req.url}")

        page.on("console", on_console)
        page.on("pageerror", on_pageerror)
        page.on("request", on_request)
        page.on("requestfailed", on_reqfailed)


# ---------------------------------------------------------------- Python model
PASSES = [(1, 5000), (2, 8000), (3, 10000), (5, 15000), (7, 20000)]


def py_best_combo(days):
    # minimal-cost DP (same semantics as the JS calculator: min cost, then min passes, then min days covered)
    states = {0: (0, 0)}
    for dd in range(1, days + 8):
        st = None
        for pd, pp in PASSES:
            if dd >= pd and (dd - pd) in states:
                c = states[dd - pd][0] + pp
                n = states[dd - pd][1] + 1
                if st is None or c < st[0] or (c == st[0] and n < st[1]):
                    st = (c, n)
        states[dd] = st
    winners = []
    for cov in range(days, days + 8):
        if cov in states and states[cov] is not None:
            winners.append((states[cov][0], states[cov][1], cov))
    winners.sort()
    return winners[0][0]


def py_calc(days, rides, fare, ex_rides, ex_fare, has_tmoney, foreign):
    ex = days * ex_rides * ex_fare if ex_rides else 0
    tm_card = 0 if has_tmoney else 3000
    tmoney = days * rides * fare + ex + tm_card
    pass_cost = py_best_combo(days)
    base = pass_cost + 3000
    fee = int(base * 0.037 + 0.5) if foreign else 0
    tm_for_ex = 3000 if (ex > 0 and not has_tmoney) else 0
    climate = base + fee + ex + tm_for_ex
    return {"tmoney": tmoney, "climate": climate, "savings": tmoney - climate, "pass": pass_cost}


def money(n):
    return "₩" + f"{int(round(n)):,}"


# ---------------------------------------------------------------- test groups
def run_static_checks(page, console_issues):
    html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
    check("static.title", "title에 T-money·Climate Card 포함", "T-money" in page.title() and "Climate Card" in page.title(), page.title())
    check("static.lang", "<html lang='en'>", page.get_attribute("html", "lang") == "en")
    meta = page.get_attribute('meta[name="google-site-verification"]', "content")
    check("static.gsc_meta", "GSC 소유확인 메타태그 존재", meta == GSC_META, meta)
    check("static.canonical", "canonical = 라이브 URL", page.get_attribute('link[rel="canonical"]', "href") == SITE)
    check("static.og", "OG/Twitter 메타 완비", page.get_attribute('meta[property="og:image"]', "content") == SITE + "previews/og.png" and page.get_attribute('meta[name="twitter:card"]', "content") == "summary_large_image")
    check("static.manifest_link", "manifest 링크 + apple-touch-icon", page.locator('link[rel="manifest"]').count() == 1 and page.locator('link[rel="apple-touch-icon"]').count() == 1)
    check("static.viewport", "viewport-fit=cover 모바일 메타", "viewport-fit=cover" in (page.get_attribute('meta[name="viewport"]', "content") or ""))

    # JSON-LD
    blocks = page.eval_on_selector_all('script[type="application/ld+json"]', "els => els.map(e => e.textContent)")
    parsed = []
    ok_jsonld = True
    for b in blocks:
        try:
            parsed.append(json.loads(b))
        except Exception as e:
            ok_jsonld = False
            parsed.append({"error": str(e)})
    faq_ld = [x for x in parsed if isinstance(x, dict) and x.get("@type") == "FAQPage"]
    app_ld = [x for x in parsed if isinstance(x, dict) and x.get("@type") == "WebApplication"]
    check("static.jsonld", "JSON-LD 파싱 성공 (FAQPage + WebApplication)", ok_jsonld and len(faq_ld) == 1 and len(app_ld) == 1, f"blocks={len(parsed)} faq={len(faq_ld)} app={len(app_ld)}")
    details = page.eval_on_selector_all("#faq-list details summary", "els => els.map(e => e.textContent.trim())")
    lq = [q["name"] for q in faq_ld[0]["mainEntity"]] if faq_ld else []
    check("static.faq_match", "FAQ 화면 8문항 == JSON-LD 8문항", len(details) == 8 and [N(x) for x in details] == [N(x) for x in lq], f"details={len(details)} ld={len(lq)}")
    check("static.faq_open", "FAQ 접기/펼치기 동작", page.locator("#faq-list details").first.get_attribute("open") is None and (page.locator("#faq-list details").first.locator("summary").click() or True) and page.locator("#faq-list details").first.get_attribute("open") is not None)

    # PWA files
    man = json.loads(open(os.path.join(ROOT, "manifest.webmanifest"), encoding="utf-8").read())
    check("pwa.manifest", "manifest: name/standalone/192·512·maskable 아이콘", man.get("display") == "standalone" and man.get("start_url") == "./" and {i["sizes"] for i in man["icons"]} >= {"192x192", "512x512"} and any(i.get("purpose") == "maskable" for i in man["icons"]))
    check("pwa.sw_file", "sw.js · robots.txt · sitemap.xml 존재", os.path.exists(os.path.join(ROOT, "sw.js")) and "Sitemap: " + SITE + "sitemap.xml" in open(os.path.join(ROOT, "robots.txt")).read() and SITE in open(os.path.join(ROOT, "sitemap.xml")).read())
    try:
        from PIL import Image
        dims = {}
        for f in ["icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"]:
            im = Image.open(os.path.join(ROOT, "icons", f)); dims[f] = im.size
        check("pwa.icons", "아이콘 4종 실제 크기 일치", dims["icon-192.png"] == (192, 192) and dims["icon-512.png"] == (512, 512) and dims["icon-maskable-512.png"] == (512, 512) and dims["apple-touch-icon.png"] == (180, 180), str(dims))
    except Exception as e:
        check("pwa.icons", "아이콘 4종 실제 크기 일치", False, str(e))
    check("static.footer_date", "확인 기준일 2026-12-24 표기", "Dec 24, 2026" in page.inner_text("#verified-badge") and "2026-12-24" in page.inner_text(".footer-sources"), page.inner_text("#verified-badge"))

    # guides
    guide_links = page.eval_on_selector_all("#guides-grid a.guide-cta", "els => els.map(a => ({href: a.getAttribute('href'), rel: a.getAttribute('rel'), target: a.getAttribute('target')}))")
    check("guides.links", "Seoul Local Lab 1·2·3·4호 Ko-fi 실링크 4개", [g["href"] for g in guide_links] == GUIDES and all(g["target"] == "_blank" and "noopener" in (g["rel"] or "") for g in guide_links), str([g["href"] for g in guide_links]))
    guide_cards = page.eval_on_selector_all("#guides-grid .guide-card", "els => els.map(e => ({no: e.querySelector('.guide-no').textContent.trim(), title: e.querySelector('h3').textContent.trim(), price: e.querySelector('.guide-price').textContent.trim(), href: e.querySelector('a.guide-cta').getAttribute('href')}))")
    check("guides.no04", "No. 04 Korean Postpartum Care at Home 카드 — $5.90 · 신규 Ko-fi 링크",
          len(guide_cards) == 4 and any(g["no"] == "No. 04" and g["title"] == "Korean Postpartum Care at Home" and g["price"] == "$5.90" and g["href"] == "https://ko-fi.com/s/359d8b9151" for g in guide_cards), str(guide_cards))
    kofi = page.eval_on_selector("#kofi-line a.kofi-btn", "a => ({href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel'), text: a.textContent.trim()})")
    kofi_after = page.evaluate("(() => { const g = document.querySelector('#guides-grid'); const k = document.querySelector('#kofi-line'); return !!(g && k && (g.compareDocumentPosition(k) & Node.DOCUMENT_POSITION_FOLLOWING)); })()")
    check("guides.kofi", "Ko-fi 커피 한 줄: guides 카드 아래 · seoullocallab · noopener noreferrer · _blank",
          kofi["href"] == KOFI_URL and kofi["target"] == "_blank" and "noopener" in (kofi["rel"] or "") and "noreferrer" in (kofi["rel"] or "")
          and "Buy us a coffee" in kofi["text"] and "Saved money on your Seoul trip?" in N(page.inner_text("#kofi-line")) and kofi_after,
          f"{kofi} after={kofi_after}")
    check("static.no_coupang", "쿠팡·해외 제휴 링크 없음", "coupang" not in html.lower() and "everbee" not in html.lower())

    # config single source for the v2 additions
    cfgv = page.evaluate("""() => { const c = window.SEOULTAP.config; return {
        cur: c.currencies.list.map(x => [x.code, x.krwPer, x.decimals]), verified: c.currencies.verifiedDate,
        em: c.emergency.items.map(x => [x.number, x.tel]), kofi: c.koFi.url, slots: c.showThis.destination.slots.map(s => s.label),
        custom: !!(c.showThis.custom && c.showThis.custom.google && c.showThis.custom.papago), vdate: c.verifiedDate } }""")
    check("config.v2", "config.js 단일 소스: 통화3(기준일 2026-12-24)·비상3·Ko-fi·목적지3·커스텀",
          cfgv["cur"] == [["USD", 1337.6, 2], ["EUR", 1431.37, 2], ["JPY", 8.2762, 0]] and cfgv["verified"] == "2026-12-24" and cfgv["vdate"] == "2026-12-24"
          and cfgv["em"] == [["1330", "tel:1330"], ["112", "tel:112"], ["119", "tel:119"]] and cfgv["kofi"] == KOFI_URL
          and cfgv["slots"] == ["Hotel", "Spot 1", "Spot 2"] and cfgv["custom"], str(cfgv))

    # sources count
    src_n = page.locator("#sources-list li").count()
    check("static.sources", "공식 출처 6개 링크", src_n == 6, src_n)
    tips_n = page.locator("#tips-grid .tip-card").count()
    cov_in = page.locator("#coverage-included li").count()
    cov_ex = page.locator("#coverage-excluded li").count()
    check("static.sections", "팁 4종 · 포함 3 · 제외 6 · 면책 문구", tips_n == 4 and cov_in == 3 and cov_ex == 6 and "not affiliated" in page.inner_text("#footer-disclaimer").lower(), f"tips={tips_n} in={cov_in} ex={cov_ex}")


def run_calculator_checks(page):
    def read_result():
        return {
            "tmoney": N(page.inner_text("#tmoney-total")),
            "climate": N(page.inner_text("#climate-total")),
            "save": N(page.inner_text("#verdict-save")),
            "badge": N(page.inner_text("#verdict-badge")),
            "sub": N(page.inner_text("#verdict-sub")),
            "usd": N(page.inner_text("#verdict-usd")),
            "tm_usd": N(page.inner_text("#tmoney-usd")),
            "cl_usd": N(page.inner_text("#climate-usd")),
            "rate": N(page.inner_text("#result-rate")),
            "chips": N(page.inner_text("#combo-chips")),
            "tm_bd": N(page.inner_text("#tmoney-breakdown")),
            "cl_bd": N(page.inner_text("#climate-breakdown")),
            "be": N(page.inner_text("#breakeven")),
            "note": N(page.inner_text("#result-note")),
        }

    # defaults
    check("calc.defaults", "기본값: 5일·4회·₩1,550·외국카드 ON·제외노선 OFF",
          page.input_value("#days") == "5" and page.input_value("#rides") == "4" and page.input_value("#fare") == "1550"
          and page.is_checked("#foreignCard") and not page.is_checked("#excluded") and not page.is_checked("#hasTmoney"))
    d = read_result()
    exp = py_calc(5, 4, 1550, 0, 0, False, True)
    check("calc.default.tmoney", "기본 T-money = ₩34,000", d["tmoney"] == money(exp["tmoney"]) == "₩34,000", d["tmoney"])
    check("calc.default.climate", "기본 Climate = ₩18,666 (5일권 15,000 + 카드 3,000 + 수수료 666)", d["climate"] == money(exp["climate"]) == "₩18,666", d["climate"])
    check("calc.default.savings", "기본 절약 = ₩15,334 · Climate Card wins", d["save"] == "₩15,334" and "Climate Card wins" in d["badge"] and "Climate Card is cheaper" in d["sub"], f"{d['save']} / {d['badge']}")
    check("calc.default.usd", "기본 USD 참고 ≈ $11.46 (₩1,337.6/USD)", d["usd"] == fx(15334, "USD") == "≈ $11.46" and d["tm_usd"] == fx(34000, "USD") and d["cl_usd"] == fx(18666, "USD") and d["rate"] == "$1 ≈ ₩1,337.6", f"{d['usd']} {d['tm_usd']} {d['cl_usd']} {d['rate']}")
    check("calc.default.combo", "기본 최적 조합 = 5-day pass ×1", "5-day pass ×1" in d["chips"] and "Pass combo: 5-day pass" in d["cl_bd"], d["chips"])

    # currency toggle chips (EUR / JPY / back to USD)
    cur_chips = page.eval_on_selector_all("#currency-chips .cur-chip", "els => els.map(b => b.dataset.currency)")
    check("currency.chips", "결과 카드 USD·EUR·JPY 전환 칩 3개 (기본 USD 활성)", cur_chips == ["USD", "EUR", "JPY"] and page.get_attribute('.cur-chip[data-currency="USD"]', "aria-pressed") == "true", str(cur_chips))
    page.click('.cur-chip[data-currency="EUR"]')
    d = read_result()
    check("currency.eur", "EUR 전환: 절약 €10.71 · T-money €23.75 · Climate €13.04 · €1 ≈ ₩1,431.37",
          d["usd"] == fx(15334, "EUR") and d["tm_usd"] == fx(34000, "EUR") and d["cl_usd"] == fx(18666, "EUR") and d["rate"] == "€1 ≈ ₩1,431.37"
          and page.get_attribute('.cur-chip[data-currency="EUR"]', "aria-pressed") == "true" and page.get_attribute('.cur-chip[data-currency="USD"]', "aria-pressed") == "false",
          f"{d['usd']} {d['tm_usd']} {d['cl_usd']} {d['rate']}")
    page.click('.cur-chip[data-currency="JPY"]')
    d = read_result()
    check("currency.jpy", "JPY 전환: 절약 ¥1,853 (0자리) · T-money ¥4,108 · Climate ¥2,255 · ¥1 ≈ ₩8.2762",
          d["usd"] == fx(15334, "JPY") and d["tm_usd"] == fx(34000, "JPY") and d["cl_usd"] == fx(18666, "JPY") and d["rate"] == "¥1 ≈ ₩8.2762" and "." not in d["usd"],
          f"{d['usd']} {d['tm_usd']} {d['cl_usd']} {d['rate']}")
    check("currency.stored", "통화 선택 localStorage 저장 (JPY)", page.evaluate("JSON.parse(localStorage.getItem('seoultap:v1')).currency") == "JPY")
    page.click('.cur-chip[data-currency="USD"]')
    d = read_result()
    check("currency.back_usd", "USD로 복귀 → ≈ $11.46 · $1 ≈ ₩1,337.6", d["usd"] == "≈ $11.46" and d["rate"] == "$1 ≈ ₩1,337.6", f"{d['usd']} {d['rate']}")
    check("calc.default.breakdown", "기본 내역: T-money 카드 3,000 · 외국카드 수수료 3.7%", "T-money card" in d["tm_bd"] and "₩3,000" in d["tm_bd"] and "Foreign card fee (3.7%)" in d["cl_bd"] and "₩666" in d["cl_bd"], d["tm_bd"] + " | " + d["cl_bd"])
    check("calc.default.breakeven", "손익분기 안내 (2.5 rides/day, ₩3,000/day)", "2.5 covered rides a day" in d["be"] and "₩3,000/day" in d["be"], d["be"])

    # foreign card off
    page.uncheck("#foreignCard")
    d = read_result()
    check("calc.fc_off", "외국카드 OFF → Climate ₩18,000 · 절약 ₩16,000 · 수수료 줄 없음",
          d["climate"] == "₩18,000" and d["save"] == "₩16,000" and "Foreign card fee" not in d["cl_bd"], f"{d['climate']} {d['save']}")
    check("calc.fc_off.usd", "USD 참고 ≈ $11.96", d["usd"] == fx(16000, "USD") == "≈ $11.96", d["usd"])

    # has T-money card + fc off
    page.check("#hasTmoney")
    d = read_result()
    check("calc.has_tmoney", "T-money 카드 보유 → T-money ₩31,000 · 절약 ₩13,000",
          d["tmoney"] == "₩31,000" and d["climate"] == "₩18,000" and d["save"] == "₩13,000" and "already owned" in d["tm_bd"], f"{d['tmoney']} {d['save']}")
    page.uncheck("#hasTmoney")
    page.check("#foreignCard")

    # excluded lines
    page.locator('label[for="excluded"]').click()
    check("calc.excluded_visible", "제외 노선 체크 시 입력란 표시", page.is_visible("#excluded-fields"))
    d = read_result()
    exp_ex = py_calc(5, 4, 1550, 1, 4750, False, True)
    check("calc.excluded", "제외 노선 1회/일 ₩4,750 → T-money ₩57,750 · Climate ₩45,416(카드 2장) · 절약 ₩12,334",
          d["tmoney"] == money(exp_ex["tmoney"]) == "₩57,750" and d["climate"] == money(exp_ex["climate"]) == "₩45,416" and d["save"] == "₩12,334", f"{d['tmoney']} / {d['climate']} / {d['save']}")
    check("calc.excluded.note", "제외 노선 경고 문구 + 내역 표시", "does not cover excluded lines" in d["note"] and "Excluded-line rides" in d["tm_bd"] and "Excluded-line rides (paid by T-money)" in d["cl_bd"], d["note"][:120])
    # AREX T2 chip
    page.click('[data-exfare="5350"]')
    exp_ex2 = py_calc(5, 4, 1550, 1, 5350, False, True)
    d = read_result()
    check("calc.excluded.arex_t2", "AREX T2 ₩5,350 칩 → 제외 비용 26,750 반영",
          page.input_value("#excludedFare") == "5350" and d["tmoney"] == money(exp_ex2["tmoney"]) and d["climate"] == money(exp_ex2["climate"]), f"{d['tmoney']} / {d['climate']}")
    page.click('[data-exfare="4750"]')
    # excluded with no t-money card owned: climate needs 3,000 card for excluded rides
    d = read_result()
    check("calc.excluded.tm_card", "제외 노선 이용 시 Climate 쪽에도 T-money 카드 ₩3,000 포함", "T-money card for excluded rides" in d["cl_bd"] and "₩3,000" in d["cl_bd"])
    page.check("#hasTmoney")
    d = read_result()
    check("calc.excluded.has_card", "T-money 카드 보유 시 제외 노선 카드비 중복 없음", "T-money card for excluded rides" not in d["cl_bd"] and "Excluded-line rides (paid by T-money)" in d["cl_bd"])
    page.uncheck("#hasTmoney")
    page.locator('label[for="excluded"]').click()
    check("calc.excluded_hidden", "제외 노선 해제 시 입력란 숨김", not page.is_visible("#excluded-fields"))

    # day presets & combos
    expected_combo = {1: "1-day pass ×1", 2: "2-day pass ×1", 3: "3-day pass ×1", 4: "5-day pass ×1", 5: "5-day pass ×1", 6: "7-day pass ×1", 7: "7-day pass ×1"}
    for day, combo in expected_combo.items():
        if day in (1, 2, 3, 5, 7):
            page.click(f'[data-days="{day}"]')
        else:
            page.fill("#days", str(day))
        c = N(page.inner_text("#combo-chips"))
        e = py_calc(day, 4, 1550, 0, 0, False, True)
        ok = combo in c and N(page.inner_text("#climate-total")) == money(e["climate"]) and N(page.inner_text("#tmoney-total")) == money(e["tmoney"])
        check(f"calc.days{day}", f"{day}일 최적 조합 {combo} · 합계 일치", ok, f"{c} | {N(page.inner_text('#climate-total'))} vs {money(e['climate'])}")

    # 8, 10, 14, 30 days via input
    for day, expect_chip, expect_climate in [(8, "7-day pass ×1 1-day pass ×1", py_calc(8, 4, 1550, 0, 0, False, True)["climate"]),
                                              (10, "7-day pass ×1 3-day pass ×1", py_calc(10, 4, 1550, 0, 0, False, True)["climate"]),
                                              (14, "7-day pass ×2", py_calc(14, 4, 1550, 0, 0, False, True)["climate"]),
                                              (30, "7-day pass ×4 2-day pass ×1", py_calc(30, 4, 1550, 0, 0, False, True)["climate"])]:
        page.fill("#days", str(day))
        c = N(page.inner_text("#combo-chips"))
        ok = expect_chip in c and N(page.inner_text("#climate-total")) == money(expect_climate)
        check(f"calc.days{day}", f"{day}일 조합 {expect_chip} · ₩{expect_climate:,}", ok, f"{c} | {N(page.inner_text('#climate-total'))}")

    # JS vs Python cross-check across 12 scenarios
    scenarios = [
        (1, 2, 1550, 0, 0, False, True), (2, 6, 1550, 0, 0, False, True), (3, 5, 1500, 0, 0, False, False),
        (4, 5, 1550, 0, 0, True, True), (5, 4, 1550, 1, 4750, False, True), (6, 3, 1500, 2, 2500, True, False),
        (7, 4, 1550, 0, 0, False, True), (8, 5, 1550, 1, 5350, False, True), (10, 4, 1550, 0, 0, True, True),
        (14, 3, 1500, 0, 0, False, False), (3, 0, 1550, 0, 0, False, True), (5, 2, 1550, 0, 0, True, True),
    ]
    mism = []
    for (dd, rr, ff, er, ef, tm, fc) in scenarios:
        js = page.evaluate("s => window.SEOULTAP.calc({days:s.days, ridesPerDay:s.rides, fare:s.fare, excluded:s.er>0, excludedRidesPerDay:s.er, excludedFare:s.ef, hasTmoney:s.tm, foreignCard:s.fc})", {"days": dd, "rides": rr, "fare": ff, "er": er, "ef": ef, "tm": tm, "fc": fc})
        py = py_calc(dd, rr, ff, er, ef, tm, fc)
        if js["tmoneyTotal"] != py["tmoney"] or js["climateTotal"] != py["climate"] or js["savings"] != py["savings"]:
            mism.append((dd, rr, ff, er, ef, tm, fc, js["tmoneyTotal"], py["tmoney"], js["climateTotal"], py["climate"]))
    check("calc.crosscheck", "JS ↔ Python 독립모델 12 시나리오 일치", len(mism) == 0, str(mism[:2]))

    # t-money wins case (1 day, 1 ride)
    page.fill("#days", "1")
    page.fill("#rides", "1")
    d = read_result()
    check("calc.tmoney_wins", "1일 1회 → T-money wins (T-money ₩4,550 vs Climate ₩8,296)",
          "T-money wins" in d["badge"] and d["tmoney"] == "₩4,550" and d["climate"] == "₩8,296" and d["save"] == "₩3,746", f"{d['badge']} / {d['tmoney']} / {d['climate']} / {d['save']}")
    # days=4, rides=3, fare=1500, hasTmoney true, fc off: tmoney=18,000; climate=18,000 → tie
    page.fill("#days", "4"); page.fill("#rides", "3"); page.fill("#fare", "1500"); page.check("#hasTmoney"); page.uncheck("#foreignCard")
    d = read_result()
    check("calc.tie", "4일 3회 ₩1,500 · 카드 보유 · 수수료 OFF → 동률 ₩18,000",
          "tie" in d["badge"].lower() and d["tmoney"] == "₩18,000" and d["climate"] == "₩18,000" and d["save"] == "₩0", f"{d['badge']} {d['tmoney']} {d['climate']}")

    # bus preset + stepper + presets
    page.click("#reset-btn")
    check("calc.reset", "Reset → 기본값 복원", page.input_value("#days") == "5" and page.input_value("#rides") == "4" and page.input_value("#fare") == "1550" and page.is_checked("#foreignCard") and not page.is_checked("#excluded"))
    page.click('[data-fare="1500"]')
    d = read_result()
    check("calc.bus", "버스 ₩1,500 → T-money ₩33,000 · 절약 ₩14,334", d["tmoney"] == "₩33,000" and d["save"] == "₩14,334", f"{d['tmoney']} {d['save']}")
    page.click('[data-rides="6"]')
    d = read_result()
    check("calc.rides6", "6회/일(버스 ₩1,500) → T-money ₩48,000", d["tmoney"] == "₩48,000", d["tmoney"])
    page.click('.step-btn[data-step="days"][data-dir="1"]')
    check("calc.stepper", "스테퍼 + → 6일", page.input_value("#days") == "6" and "7-day pass" in N(page.inner_text("#combo-chips")), page.input_value("#days"))
    page.click('[data-preset="weekend"]')
    d = read_result()
    e = py_calc(2, 6, 1550, 0, 0, False, True)
    check("calc.preset_weekend", "K-pop weekend 프리셋 → 2일·6회·₩1,550 · ₩10,193 절약",
          page.input_value("#days") == "2" and page.input_value("#rides") == "6" and page.input_value("#fare") == "1550" and d["save"] == "₩10,193" and d["save"] == money(e["savings"]), f"{d['save']} {d['tmoney']} {d['climate']}")

    # copy link / share url
    page.click("#reset-btn")
    su = page.evaluate("window.SEOULTAP.shareUrl()")
    check("share.url", "공유 URL에 d/r/f/ef/tm/fc 파라미터", all(x in su for x in ["?d=5", "r=4", "f=1550", "tm=0", "fc=1"]) and su.startswith(SITE), su)
    page.click("#copy-link")
    page.wait_for_timeout(200)
    toast = N(page.inner_text("#toast"))
    check("share.copy", "Copy result link → URL 갱신 + 토스트", "d=5" in page.url and "r=4" in page.url, f"{toast} | {page.url}")

    # number sanitize
    page.fill("#days", "99")
    page.locator("#days").blur()
    page.wait_for_timeout(100)
    check("calc.clamp", "일수 99 → 30으로 보정", page.input_value("#days") == "30", page.input_value("#days"))
    page.click("#reset-btn")


def run_show_checks(page, browser):
    # switch tab via click
    page.click("#tab-show")
    check("tabs.show", "Show This 탭 전환: 계산 패널 숨김 · 문구 패널 표시",
          page.is_visible("#panel-show") and not page.is_visible("#panel-calc")
          and page.get_attribute("#tab-show", "aria-selected") == "true" and page.get_attribute("#tab-calc", "aria-selected") == "false")

    # emergency one-tap buttons (top of Show This tab)
    em = page.eval_on_selector_all("#emergency-grid a.emergency-btn", "els => els.map(a => ({href: a.getAttribute('href'), text: a.innerText.replace(/\\s+/g, ' ').trim(), h: a.getBoundingClientRect().height}))")
    em_before_cats = page.evaluate("(() => { const e = document.querySelector('.emergency-card'); const c = document.querySelector('#show-categories'); return !!(e && c && (e.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)); })()")
    check("show.emergency", "긴급 전화 원터치 3종 (tel:1330 · tel:112 · tel:119) · Show This 상단 · ≥44px",
          len(em) == 3 and [e["href"] for e in em] == ["tel:1330", "tel:112", "tel:119"]
          and "1330" in em[0]["text"] and "Korea Travel Hotline" in em[0]["text"] and "24h" in em[0]["text"] and "English" in em[0]["text"]
          and "112" in em[1]["text"] and "Police" in em[1]["text"]
          and "119" in em[2]["text"] and "Fire / Ambulance" in em[2]["text"]
          and all(e["h"] >= 44 for e in em) and em_before_cats,
          f"{em} before={em_before_cats}")
    cats = page.eval_on_selector_all("#show-categories .show-category .cat-head h2", "els => els.map(e => e.textContent.trim())")
    check("show.categories", "4개 카테고리: Food / Dining · Pharmacy / Urgent · Taxi / Directions · Shopping / Basics",
          cats == ["Food / Dining", "Pharmacy / Urgent", "Taxi / Directions", "Shopping / Basics"], str(cats))
    cards = page.eval_on_selector_all("#show-categories .phrase-card", "els => els.map(e => ({cat: e.closest('.show-category').dataset.cat, ko: e.querySelector('.p-ko').textContent.trim(), rom: e.querySelector('.p-rom').textContent.trim(), en: e.querySelector('.p-en').textContent.trim()}))")
    check("show.card_count", "문구 카드 17장 (4+5+4+4)", len(cards) == 17, len(cards))

    expected = [
        ("food", "안 맵게 해주세요", "An maepge haejuseyo", "Not spicy, please."),
        ("food", "고수 빼주세요", "Gosu ppaejuseyo", "No cilantro, please."),
        ("food", "포장해 주세요", "Pojanghae juseyo", "Takeout, please."),
        ("food", "계산할게요", "Gyesanhalgeyo", "I'll pay now."),
        ("pharmacy", "배탈 났어요", "Baetal nasseoyo", "I have an upset stomach / diarrhea."),
        ("pharmacy", "열이 나요", "Yeori nayo", "I have a fever."),
        ("pharmacy", "두통약이나 감기약 주세요", "Dutongyak-ina gamgiyak juseyo", "Headache or cold medicine, please."),
        ("pharmacy", "처방전 필요 없나요", "Cheobangjeon piryo eomnnayo", "Does this need a prescription?"),
        ("pharmacy", "병원 가야 해요", "Byeongwon gaya haeyo", "I need to go to a hospital / see a doctor."),
        ("taxi", "여기로 가 주세요", "Yeogiro ga juseyo", "Please take me here."),
        ("taxi", "여기서 세워 주세요", "Yeogiseo sewo juseyo", "Please stop here."),
        ("taxi", "카드로 결제할게요", "Kadeuro gyeoljehalgeyo", "I'll pay by card."),
        ("taxi", "트렁크 열어 주세요", "Teureongkeu yeoreo juseyo", "Please open the trunk."),
        ("shopping", "면세 되나요?", "Myeonse doenayo?", "Is tax refund available here?"),
        ("shopping", "봉투 주세요", "Bongtu juseyo", "A bag, please."),
        ("shopping", "이거 얼마예요?", "Igeo eolmayeyo?", "How much is this?"),
        ("shopping", "다른 색이나 사이즈 있나요?", "Dareun saegi-na saijeu innayo?", "Do you have another color or size?"),
    ]
    got = [(c["cat"], c["ko"], c["rom"], c["en"]) for c in cards]
    check("show.phrases_exact", "17장 한글·로마자·영어 문구 정확 일치", got == expected, str([g for g in got if g not in expected][:2]))

    # open a normal card overlay
    page.locator('.phrase-card[data-card="not-spicy"]').click()
    page.wait_for_timeout(250)
    ov = page.locator("#show-overlay")
    box = ov.bounding_box()
    vp = page.viewport_size
    close_box = page.locator("#overlay-close").bounding_box()
    ko_fs = page.evaluate("parseFloat(getComputedStyle(document.getElementById('overlay-ko')).fontSize)")
    check("show.overlay_open", "카드 탭 → 전체 화면 오버레이 (뷰포트 전체 덮음)",
          page.is_visible("#show-overlay") and box and abs(box["width"] - vp["width"]) <= 1 and abs(box["height"] - vp["height"]) <= 1,
          f"box={box} vp={vp}")
    check("show.overlay_content", "오버레이: 큰 한글 + 로마자 + 영어",
          N(page.inner_text("#overlay-ko")) == "안 맵게 해주세요" and N(page.inner_text("#overlay-rom")) == "An maepge haejuseyo" and N(page.inner_text("#overlay-en")) == "Not spicy, please." and ko_fs >= 40,
          f"{N(page.inner_text('#overlay-ko'))} | font={ko_fs}px")
    check("show.overlay_close_big", "닫기 버튼 큼 (≥48px 높이, 상단·하단 2개)", close_box and close_box["height"] >= 48 and page.locator("#overlay-close-top").bounding_box()["height"] >= 44, str(close_box))
    page.screenshot(path=os.path.join(PREVIEWS, "showthis_overlay.png"))
    page.click("#overlay-close")
    page.wait_for_timeout(150)
    check("show.overlay_close", "닫기 버튼 → 오버레이 닫힘 · 스크롤 복원", not page.is_visible("#show-overlay") and page.evaluate("document.documentElement.style.overflow") == "")

    # ESC closes
    page.locator('.phrase-card[data-card="fever"]').click()
    page.wait_for_timeout(150)
    page.keyboard.press("Escape")
    page.wait_for_timeout(150)
    check("show.overlay_esc", "Esc 키 → 오버레이 닫힘", not page.is_visible("#show-overlay"))

    # allergy multi-select
    page.check('input[data-allergen="nuts"]')
    page.check('input[data-allergen="seafood"]')
    pk = N(page.inner_text("#allergy-preview-ko"))
    pe = N(page.inner_text("#allergy-preview-en"))
    check("show.allergy_preview", "알레르기 복수 선택(견과류+해산물) → 조합 문구",
          pk == "견과류, 해산물 빼주세요" and pe == "No nuts or seafood, please. I have a food allergy." and not page.is_disabled("#show-allergy-btn"), f"{pk} | {pe}")
    page.click("#show-allergy-btn")
    page.wait_for_timeout(200)
    check("show.allergy_overlay", "알레르기 조합 전체 화면 카드 표시 (한글·로마자·영어·부제)",
          page.is_visible("#show-overlay")
          and N(page.inner_text("#overlay-ko")) == "견과류, 해산물 빼주세요"
          and N(page.inner_text("#overlay-rom")) == "Gyeongwaryu, Haesanmul ppaejuseyo"
          and N(page.inner_text("#overlay-en")) == "No nuts or seafood, please. I have a food allergy."
          and N(page.inner_text("#overlay-sub")) == "알레르기가 있어요",
          f"{N(page.inner_text('#overlay-ko'))} | {N(page.inner_text('#overlay-rom'))} | {N(page.inner_text('#overlay-en'))}")
    page.screenshot(path=os.path.join(PREVIEWS, "showthis_allergy_overlay.png"))
    page.click("#overlay-close-top")
    page.wait_for_timeout(120)
    # add a third allergen -> Oxford comma
    page.check('input[data-allergen="peanuts"]')
    pk3 = N(page.inner_text("#allergy-preview-ko"))
    pe3 = N(page.inner_text("#allergy-preview-en"))
    check("show.allergy_three", "3개 선택 → 견과류, 해산물, 땅콩 빼주세요 / Oxford comma",
          pk3 == "견과류, 해산물, 땅콩 빼주세요" and pe3 == "No nuts, seafood, or peanuts, please. I have a food allergy.", f"{pk3} | {pe3}")
    # uncheck all -> button disabled
    for k in ["nuts", "seafood", "peanuts"]:
        page.uncheck(f'input[data-allergen="{k}"]')
    check("show.allergy_empty", "선택 0개 → 표시 버튼 비활성", page.is_disabled("#show-allergy-btn"))

    # taxi destination favorites — 3 slots
    slot_labels = page.eval_on_selector_all("#dest-slots .dest-label", "els => els.map(e => e.value)")
    slot_inputs = page.locator("#dest-slots .dest-address").count()
    check("dest.slots", "택시 목적지 슬롯 3개 (Hotel · Spot 1 · Spot 2)", slot_labels == ["Hotel", "Spot 1", "Spot 2"] and slot_inputs == 3, f"{slot_labels} inputs={slot_inputs}")
    addrs = ["서울시 중구 명동길 14", "서울시 마포구 연남로 1", "서울시 강남구 테헤란로 152"]
    page.fill("#dest-input", addrs[0])
    page.fill("#dest-label-1", "Cafe")
    page.fill("#dest-input-1", addrs[1])
    page.fill("#dest-input-2", addrs[2])
    page.wait_for_timeout(150)
    ls_dest = page.evaluate("JSON.parse(localStorage.getItem('seoultap:v1')).destinations")
    check("dest.save", "라벨·한글 주소 입력 → localStorage 3슬롯 저장 + Saved 배지",
          ls_dest == [{"label": "Hotel", "address": addrs[0]}, {"label": "Cafe", "address": addrs[1]}, {"label": "Spot 2", "address": addrs[2]}]
          and all("Saved" in N(page.inner_text(s)) for s in ["#dest-saved", "#dest-saved-1", "#dest-saved-2"]),
          f"{ls_dest}")
    page.click('[data-show-slot="1"]')
    page.wait_for_timeout(200)
    ov1_box = page.locator("#show-overlay").bounding_box(); vp1 = page.viewport_size
    ko_fs1 = page.evaluate("parseFloat(getComputedStyle(document.getElementById('overlay-ko')).fontSize)")
    addr_fs = page.evaluate("parseFloat(getComputedStyle(document.getElementById('overlay-address')).fontSize)")
    check("dest.show_overlay", "슬롯 탭 → 전체 화면 즉시 표시: 라벨 Cafe · 여기로 가 주세요 · 주소 큰 글씨",
          page.is_visible("#show-overlay") and abs(ov1_box["width"] - vp1["width"]) <= 1 and abs(ov1_box["height"] - vp1["height"]) <= 1
          and N(page.inner_text("#overlay-sub")) == "Cafe" and N(page.inner_text("#overlay-ko")) == "여기로 가 주세요"
          and page.is_visible("#overlay-address") and N(page.inner_text("#overlay-address")) == addrs[1]
          and N(page.inner_text("#overlay-en")) == "Please take me to this address." and ko_fs1 >= 40 and addr_fs >= 20,
          f"sub={N(page.inner_text('#overlay-sub'))} addr={N(page.inner_text('#overlay-address'))} ko={ko_fs1} addr={addr_fs}")
    page.screenshot(path=os.path.join(PREVIEWS, "showthis_dest_overlay.png"))
    page.click("#overlay-close")
    page.wait_for_timeout(120)
    page.locator('.phrase-card[data-card="destination"]').click()
    page.wait_for_timeout(150)
    check("dest.card_first", "여기로 가 주세요 카드 → 첫 번째 입력 슬롯(Hotel) 표시",
          N(page.inner_text("#overlay-address")) == addrs[0] and N(page.inner_text("#overlay-sub")) == "Hotel",
          f"{N(page.inner_text('#overlay-sub'))} {N(page.inner_text('#overlay-address'))}")
    page.click("#overlay-close")
    page.wait_for_timeout(100)
    page.click('[data-clear-slot="2"]')
    page.wait_for_timeout(100)
    dest2 = page.evaluate("JSON.parse(localStorage.getItem('seoultap:v1')).destinations[2]")
    check("dest.clear", "슬롯 삭제(Clear) → 주소 비움 · 라벨 기본값 복귀 · Not saved",
          page.input_value("#dest-input-2") == "" and page.input_value("#dest-label-2") == "Spot 2" and dest2 == {"label": "Spot 2", "address": ""}
          and "Not saved" in N(page.inner_text("#dest-saved-2")), f"{dest2} {N(page.inner_text('#dest-saved-2'))}")

    # reload -> destinations + allergies persisted
    page.check('input[data-allergen="dairy"]')
    page.wait_for_timeout(100)
    page.reload(wait_until="load")
    page.wait_for_timeout(300)
    page.click("#tab-show"); page.wait_for_timeout(200)
    check("dest.persist", "새로고침 후 슬롯 3개 유지 (Hotel·Cafe / Spot 2 비움)",
          page.input_value("#dest-input") == addrs[0] and page.input_value("#dest-label-1") == "Cafe" and page.input_value("#dest-input-1") == addrs[1] and page.input_value("#dest-input-2") == "",
          f"{page.input_value('#dest-input')} / {page.input_value('#dest-input-1')}")
    check("show.allergy_persist", "새로고침 후 알레르기 선택 유지 (유제품)", page.is_checked('input[data-allergen="dairy"]') and N(page.inner_text("#allergy-preview-ko")) == "유제품 빼주세요", N(page.inner_text("#allergy-preview-ko")))

    # empty destination fallback
    page.click('[data-clear-slot="0"]')
    page.click('[data-clear-slot="1"]')
    page.wait_for_timeout(100)
    page.locator('.phrase-card[data-card="destination"]').click()
    page.wait_for_timeout(150)
    check("dest.empty", "주소 모두 비움 → 오버레이에 주소 숨김 + 안내 문구", not page.is_visible("#overlay-address") and "Add your Korean address" in N(page.inner_text("#overlay-hint")), N(page.inner_text("#overlay-hint")))
    page.click("#overlay-close")
    page.uncheck('input[data-allergen="dairy"]')

    # custom big-text card + one-tap translation links
    check("custom.empty", "Custom big-text 카드: 빈 입력 → Show 비활성 · 번역 링크 aria-disabled · 새 탭",
          page.is_disabled("#custom-show-btn") and page.get_attribute("#custom-google", "aria-disabled") == "true" and page.get_attribute("#custom-papago", "aria-disabled") == "true"
          and page.get_attribute("#custom-google", "target") == "_blank" and "noopener" in (page.get_attribute("#custom-google", "rel") or "") and "noreferrer" in (page.get_attribute("#custom-google", "rel") or "")
          and page.get_attribute("#custom-papago", "target") == "_blank" and "noopener" in (page.get_attribute("#custom-papago", "rel") or "") and "noreferrer" in (page.get_attribute("#custom-papago", "rel") or ""))
    ko_text = "화장실이 어디예요?"
    page.fill("#custom-text", ko_text)
    page.wait_for_timeout(100)
    g_href = page.get_attribute("#custom-google", "href")
    p_href = page.get_attribute("#custom-papago", "href")
    check("custom.translate_links", "텍스트 입력 → Google Translate / Papago 링크 (URL 인코딩, localStorage 저장)",
          g_href == GOOGLE_BASE + urllib.parse.quote(ko_text, safe="") and p_href == PAPAGO_BASE + urllib.parse.quote(ko_text, safe="")
          and not page.is_disabled("#custom-show-btn") and page.evaluate("JSON.parse(localStorage.getItem('seoultap:v1')).customText") == ko_text,
          f"{g_href} | {p_href}")
    page.click("#custom-show-btn")
    page.wait_for_timeout(200)
    ovc_box = page.locator("#show-overlay").bounding_box(); vpc = page.viewport_size
    ko_fsc = page.evaluate("parseFloat(getComputedStyle(document.getElementById('overlay-ko')).fontSize)")
    check("custom.overlay", "Show big text → 전체 화면 큰 글씨 카드 (로마자·영문 숨김, 커스텀 클래스)",
          page.is_visible("#show-overlay") and abs(ovc_box["width"] - vpc["width"]) <= 1 and abs(ovc_box["height"] - vpc["height"]) <= 1
          and N(page.inner_text("#overlay-ko")) == ko_text and not page.is_visible("#overlay-rom") and not page.is_visible("#overlay-en")
          and "is-custom" in (page.get_attribute("#show-overlay", "class") or "") and ko_fsc >= 40,
          f"ko={N(page.inner_text('#overlay-ko'))} fs={ko_fsc} romvis={page.is_visible('#overlay-rom')} envis={page.is_visible('#overlay-en')}")
    page.screenshot(path=os.path.join(PREVIEWS, "showthis_custom_overlay.png"))
    page.keyboard.press("Escape"); page.wait_for_timeout(120)
    en_text = "Where is the bathroom?"
    page.fill("#custom-text", en_text); page.wait_for_timeout(100)
    check("custom.english_links", "영문 입력 → Google/Papago 링크 갱신",
          page.get_attribute("#custom-google", "href") == GOOGLE_BASE + urllib.parse.quote(en_text, safe="") and page.get_attribute("#custom-papago", "href") == PAPAGO_BASE + urllib.parse.quote(en_text, safe=""),
          page.get_attribute("#custom-google", "href"))
    page.reload(wait_until="load"); page.wait_for_timeout(300); page.click("#tab-show"); page.wait_for_timeout(200)
    check("custom.persist", "새로고침 후 커스텀 텍스트·번역 링크 유지", page.input_value("#custom-text") == en_text and page.get_attribute("#custom-google", "href") == GOOGLE_BASE + urllib.parse.quote(en_text, safe=""), page.input_value("#custom-text"))
    page.fill("#custom-text", ""); page.wait_for_timeout(100)
    check("custom.clear", "텍스트 지움 → Show 버튼 다시 비활성 · 링크 aria-disabled", page.is_disabled("#custom-show-btn") and page.get_attribute("#custom-google", "aria-disabled") == "true")

    # keyboard tabs
    page.focus("#tab-show")
    page.keyboard.press("ArrowLeft")
    check("tabs.keyboard", "탭 키보드 ArrowLeft → Calculator로 이동", page.is_visible("#panel-calc") and not page.is_visible("#panel-show") and page.evaluate("document.activeElement.id") == "tab-calc")
    page.keyboard.press("ArrowRight")
    check("tabs.keyboard2", "탭 키보드 ArrowRight → Show This로 이동", page.is_visible("#panel-show"))
    page.click("#tab-calc")


def run_responsive_checks(browser, base):
    # Desktop screenshots + overflow
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=1)
    page = ctx.new_page()
    tr = Tracker(); tr.attach(page, base, "desktop")
    page.goto(base + "/", wait_until="load"); page.wait_for_timeout(350)
    page.screenshot(path=os.path.join(PREVIEWS, "landing.png"))
    page.screenshot(path=os.path.join(PREVIEWS, "landing_full.png"), full_page=True)
    sw = page.evaluate("({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
    check("resp.desktop", "데스크톱 1280: 콘솔 에러 0 · 가로 스크롤 0 · 외부 요청 0",
          not tr.console_errors and not tr.page_errors and sw["sw"] <= sw["iw"] and not tr.external and not tr.failed,
          f"err={tr.console_errors[:2]} sw={sw} ext={tr.external[:2]} failed={tr.failed[:2]}")
    # wide elements check
    wide = page.evaluate("""() => { const out=[]; document.querySelectorAll('body *').forEach(el=>{ if (el.closest('.bg-blobs')) return; const r=el.getBoundingClientRect(); if (r.width>0 && r.right>window.innerWidth+1) out.push(el.tagName+'.'+String(el.className).slice(0,30)+':'+Math.round(r.right)); }); return out.slice(0,8); }""")
    check("resp.desktop.wide", "데스크톱 넘침 요소 0", len(wide) == 0, str(wide))
    ctx.close()

    # Mobile 390
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    tr = Tracker(); tr.attach(page, base, "mobile")
    page.goto(base + "/", wait_until="load"); page.wait_for_timeout(350)
    sw = page.evaluate("({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
    check("resp.mobile", "모바일 390: 콘솔 에러 0 · 가로 스크롤 0", not tr.console_errors and not tr.page_errors and sw["sw"] <= sw["iw"] and not tr.external,
          f"err={tr.console_errors[:2]} sw={sw} ext={tr.external[:2]}")
    page.screenshot(path=os.path.join(PREVIEWS, "mobile_top.png"))
    page.screenshot(path=os.path.join(PREVIEWS, "mobile_full.png"), full_page=True)
    # mobile result visible
    check("resp.mobile.result", "모바일에서도 결과 카드 표시 (₩15,334)", N(page.inner_text("#verdict-save")) == "₩15,334" and page.is_visible("#climate-total"))
    page.click("#tab-show"); page.wait_for_timeout(250)
    sw2 = page.evaluate("({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
    check("resp.mobile.show", "모바일 Show This: 가로 스크롤 0 · 카테고리 4개", sw2["sw"] <= sw2["iw"] and page.locator("#show-categories .show-category").count() == 4, str(sw2))
    m_sec = page.evaluate("({em: document.querySelectorAll('#emergency-grid .emergency-btn').length, slots: document.querySelectorAll('#dest-slots .dest-slot').length, custom: !!document.querySelector('#custom-text') && document.querySelector('#custom-show-btn').getBoundingClientRect().width > 0})")
    check("resp.mobile.show.v2", "모바일 Show This: 긴급 3 · 목적지 슬롯 3 · Custom 카드 표시", m_sec == {"em": 3, "slots": 3, "custom": True}, str(m_sec))
    page.screenshot(path=os.path.join(PREVIEWS, "mobile_showthis.png"), full_page=True)
    # mobile custom big-text overlay (long Korean sentence) no overflow
    page.fill("#custom-text", "저희는 지금 서울역으로 가고 있습니다. 도착하면 알려주세요.")
    page.click("#custom-show-btn"); page.wait_for_timeout(200)
    c_ov = page.evaluate("({sw: document.getElementById('show-overlay').scrollWidth, iw: window.innerWidth, ko: document.getElementById('overlay-ko').getBoundingClientRect().width})")
    check("resp.mobile.custom_overlay", "모바일 390 커스텀 큰 글씨 오버레이: 가로 넘침 0", c_ov["sw"] <= c_ov["iw"] and c_ov["ko"] <= c_ov["iw"], str(c_ov))
    page.click("#overlay-close")
    # mobile overlay long phrase (allergy 3) no overflow
    page.check('input[data-allergen="nuts"]'); page.check('input[data-allergen="seafood"]'); page.check('input[data-allergen="peanuts"]')
    page.click("#show-allergy-btn"); page.wait_for_timeout(250)
    ov_sw = page.evaluate("({sw: document.getElementById('show-overlay').scrollWidth, iw: window.innerWidth, ko: document.getElementById('overlay-ko').getBoundingClientRect().width})")
    check("resp.mobile.overlay", "모바일 390 알레르기 오버레이: 가로 넘침 0 · 글자 크기 여유", ov_sw["sw"] <= ov_sw["iw"] and ov_sw["ko"] <= ov_sw["iw"], str(ov_sw))
    page.screenshot(path=os.path.join(PREVIEWS, "mobile_overlay.png"))
    page.click("#overlay-close")
    ctx.close()

    # Mobile 320 (narrow)
    ctx = browser.new_context(viewport={"width": 320, "height": 640}, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    tr = Tracker(); tr.attach(page, base, "m320")
    page.goto(base + "/", wait_until="load"); page.wait_for_timeout(300)
    sw = page.evaluate("({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
    check("resp.320", "모바일 320: 가로 스크롤 0 · 에러 0", sw["sw"] <= sw["iw"] and not tr.console_errors and not tr.page_errors, f"{sw} {tr.console_errors[:1]}")
    page.click("#tab-show"); page.wait_for_timeout(200)
    sw2 = page.evaluate("({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
    check("resp.320.show", "모바일 320 Show This: 가로 스크롤 0", sw2["sw"] <= sw2["iw"], str(sw2))
    ctx.close()

    # localStorage persistence across reload (desktop)
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    page = ctx.new_page()
    page.goto(base + "/", wait_until="load"); page.wait_for_timeout(250)
    page.fill("#days", "3"); page.fill("#rides", "6"); page.wait_for_timeout(150)
    page.reload(wait_until="load"); page.wait_for_timeout(250)
    check("storage.persist", "새로고침 후 계산 입력값 유지 (3일·6회 → ₩10,000 조합)",
          page.input_value("#days") == "3" and page.input_value("#rides") == "6" and "3-day pass" in N(page.inner_text("#combo-chips")),
          f"{page.input_value('#days')} {page.input_value('#rides')} {N(page.inner_text('#combo-chips'))}")
    page.click('.cur-chip[data-currency="EUR"]'); page.wait_for_timeout(100)
    eur_txt = N(page.inner_text("#verdict-usd"))
    page.reload(wait_until="load"); page.wait_for_timeout(250)
    check("storage.currency", "새로고침 후 통화 선택(EUR) 유지",
          page.get_attribute('.cur-chip[data-currency="EUR"]', "aria-pressed") == "true" and N(page.inner_text("#verdict-usd")) == eur_txt and N(page.inner_text("#result-rate")) == "€1 ≈ ₩1,431.37",
          f"{N(page.inner_text('#verdict-usd'))} {N(page.inner_text('#result-rate'))}")
    page.click('.cur-chip[data-currency="USD"]')
    # query override
    page.goto(base + "/?d=7&r=6&f=1500&ex=1&e=2&ef=4750&tm=1&fc=0", wait_until="load"); page.wait_for_timeout(250)
    exp_q = py_calc(7, 6, 1500, 2, 4750, True, False)
    check("storage.query", "URL 쿼리(7일·6회·₩1,500·제외 2회·카드 보유·수수료 OFF) 적용",
          page.input_value("#days") == "7" and page.input_value("#rides") == "6" and page.input_value("#fare") == "1500"
          and page.is_checked("#excluded") and page.is_checked("#hasTmoney") and not page.is_checked("#foreignCard")
          and N(page.inner_text("#tmoney-total")) == money(exp_q["tmoney"]) and N(page.inner_text("#climate-total")) == money(exp_q["climate"]),
          f"{N(page.inner_text('#tmoney-total'))} vs {money(exp_q['tmoney'])} | {N(page.inner_text('#climate-total'))} vs {money(exp_q['climate'])}")
    ctx.close()


def run_legacy_dest_check(browser, base):
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    page = ctx.new_page()
    page.goto(base + "/", wait_until="load"); page.wait_for_timeout(200)
    page.evaluate("localStorage.setItem('seoultap:v1', JSON.stringify({destination: '서울시 중구 명동길 14'}))")
    page.reload(wait_until="load"); page.wait_for_timeout(300)
    page.click("#tab-show"); page.wait_for_timeout(200)
    ok = page.input_value("#dest-input") == "서울시 중구 명동길 14" and page.input_value("#dest-label-0") == "Hotel" and "Saved" in N(page.inner_text("#dest-saved")) and page.input_value("#dest-input-1") == ""
    page.click('.phrase-card[data-card="destination"]'); page.wait_for_timeout(150)
    ok2 = N(page.inner_text("#overlay-address")) == "서울시 중구 명동길 14"
    check("dest.legacy", "구버전 단일 목적지 저장값 → 슬롯 0으로 호환 마이그레이션", ok and ok2, f"{page.input_value('#dest-input')} | {ok2}")
    ctx.close()


def run_pwa_checks(browser, base):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    page.goto(base + "/", wait_until="load")
    # wait for service worker active
    sw_ok = False
    try:
        page.evaluate("navigator.serviceWorker.ready.then(r => r.active && r.active.state)")
        page.wait_for_timeout(1200)
        sw_ok = page.evaluate("navigator.serviceWorker.getRegistrations().then(rs => rs.length > 0 && !!rs[0].active)")
    except Exception as e:
        sw_ok = False
    check("pwa.sw_register", "서비스 워커 등록·활성화", sw_ok)
    page.reload(wait_until="load"); page.wait_for_timeout(500)
    controlled = page.evaluate("!!navigator.serviceWorker.controller")
    check("pwa.controlled", "재방문 시 서비스 워커가 페이지 제어", controlled)
    # manifest fetch
    man = page.evaluate("fetch('manifest.webmanifest').then(r => r.json()).then(j => ({name: j.name, display: j.display, icons: j.icons.length}))")
    check("pwa.manifest_fetch", "manifest.webmanifest HTTP 200 파싱", man["display"] == "standalone" and man["icons"] >= 3, str(man))
    # offline reload
    ctx.set_offline(True)
    offline_ok = False
    try:
        page.reload(wait_until="load", timeout=8000)
        page.wait_for_timeout(300)
        offline_ok = page.evaluate("!!window.SEOULTAP && document.getElementById('days').value") == "5" and page.locator("#verdict-save").inner_text().strip() == "₩15,334"
    except Exception as e:
        offline_ok = False
    check("pwa.offline", "오프라인 재접속: 앱 로드 + 계산 동작", offline_ok, str(offline_ok))
    if offline_ok:
        page.click("#tab-show"); page.wait_for_timeout(150)
        page.locator('.phrase-card[data-card="not-spicy"]').click(); page.wait_for_timeout(150)
        check("pwa.offline.showthis", "오프라인에서도 Show This 카드·긴급번호·목적지 슬롯 동작", page.is_visible("#show-overlay") and N(page.inner_text("#overlay-ko")) == "안 맵게 해주세요" and page.locator("#emergency-grid .emergency-btn").count() == 3 and page.locator("#dest-slots .dest-slot").count() == 3)
    ctx.set_offline(False)
    ctx.close()


def main():
    os.makedirs(PREVIEWS, exist_ok=True)
    proc, base = start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)

            # Main desktop session
            ctx = browser.new_context(viewport={"width": 1280, "height": 900})
            page = ctx.new_page()
            tr = Tracker(); tr.attach(page, base, "main")
            page.goto(base + "/", wait_until="load")
            page.wait_for_timeout(400)
            run_static_checks(page, tr)
            run_calculator_checks(page)
            page.screenshot(path=os.path.join(PREVIEWS, "result.png"))
            run_show_checks(page, browser)
            check("console.main", "메인 세션: 콘솔 에러 0 · 페이지 에러 0 · 외부 요청 0 · 실패 요청 0",
                  not tr.console_errors and not tr.page_errors and not tr.external and not tr.failed,
                  f"console={tr.console_errors[:3]} page={tr.page_errors[:2]} ext={tr.external[:3]} failed={tr.failed[:3]}")
            ctx.close()

            run_responsive_checks(browser, base)
            run_legacy_dest_check(browser, base)
            run_pwa_checks(browser, base)
            browser.close()
    finally:
        proc.terminate()

    passed = sum(1 for r in results if r["ok"])
    total = len(results)
    report = {"date": TODAY, "site": SITE, "passed": passed, "total": total,
              "failed": [r for r in results if not r["ok"]], "results": results}
    json.dump(report, open(REPORT_PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(f"\n== {passed}/{total} passed ==")
    if passed != total:
        print("FAILED:", [(r["id"], r["detail"][:120]) for r in results if not r["ok"]])
        sys.exit(1)


if __name__ == "__main__":
    main()
