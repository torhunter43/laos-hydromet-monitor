"""
scripts/fetch_mrc.py
Stdlib-only Python fetcher for Mekong River Commission (MRC) public
/api/v1/forecast/current endpoint (13 stations: Chiang Saen -> Stung Treng,
including Thai-side comparison stations).

Saves static JSON to data/mrc_forecast.json so the zero-backend browser UI
and offline file:// mode can read MRC water levels & 7-day forecasts without
hitting browser CORS restrictions.

Note: Jinghong (China) and /api/v1/time-series/telemetry/* require an official
MRC Api-Key (HTTP 401 without key); this script uses only the public endpoint.
"""
import datetime
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

API_BASE = "https://api.mrcmekong.org/api/v1/forecast/current"
HEADERS = {"User-Agent": "laos-hydromet-monitor/2.0 (+https://github.com/torhunter43/laos-hydromet-monitor)"}

# Ordered upstream (north) -> downstream (south), ending at Stung Treng (Cambodia)
STATIONS = [
    {"enum": "CHIANG_SAEN",   "code": "010501", "country": "TH", "name_th": "เชียงแสน",       "name_en": "Chiang Saen",   "lat": 20.2730, "lon": 100.0890, "alarm_m": 11.50, "flood_m": 12.80},
    {"enum": "LUANG_PRABANG", "code": "011201", "country": "LA", "name_th": "หลวงพระบาง",     "name_en": "Luang Prabang", "lat": 19.8917, "lon": 102.1367, "alarm_m": 17.50, "flood_m": 18.00},
    {"enum": "CHIANG_KHAN",   "code": "011401", "country": "TH", "name_th": "เชียงคาน",       "name_en": "Chiang Khan",   "lat": 17.8960, "lon": 101.6620, "alarm_m": 14.50, "flood_m": 16.00},
    {"enum": "VIENTIANE",     "code": "011901", "country": "LA", "name_th": "เวียงจันทน์ KM4", "name_en": "Vientiane KM4", "lat": 17.9283, "lon": 102.6200, "alarm_m": 11.50, "flood_m": 12.50},
    {"enum": "NONG_KHAI",     "code": "012001", "country": "TH", "name_th": "หนองคาย",        "name_en": "Nong Khai",     "lat": 17.8810, "lon": 102.7420, "alarm_m": 11.40, "flood_m": 12.20},
    {"enum": "PAKSANE",       "code": "012703", "country": "LA", "name_th": "ปากซัน",         "name_en": "Paksane",       "lat": 18.3720, "lon": 103.6670, "alarm_m": 13.50, "flood_m": 14.50},
    {"enum": "NAKHON_PHANOM", "code": "013101", "country": "TH", "name_th": "นครพนม",         "name_en": "Nakhon Phanom", "lat": 17.4070, "lon": 104.7820, "alarm_m": 11.50, "flood_m": 12.00},
    {"enum": "THAKHEK",       "code": "013102", "country": "LA", "name_th": "ท่าแขก",         "name_en": "Thakhek",       "lat": 17.3933, "lon": 104.8067, "alarm_m": 13.00, "flood_m": 14.00},
    {"enum": "MUKDAHAN",      "code": "013402", "country": "TH", "name_th": "มุกดาหาร",       "name_en": "Mukdahan",      "lat": 16.5440, "lon": 104.7280, "alarm_m": 12.00, "flood_m": 12.50},
    {"enum": "SAVANNAKHET",   "code": "013401", "country": "LA", "name_th": "สะหวันนะเขต",    "name_en": "Savannakhet",   "lat": 16.5617, "lon": 104.7467, "alarm_m": 12.00, "flood_m": 13.00},
    {"enum": "KHONG_CHIAM",   "code": "013801", "country": "TH", "name_th": "โขงเจียม",       "name_en": "Khong Chiam",   "lat": 15.3200, "lon": 105.5020, "alarm_m": 13.50, "flood_m": 14.50},
    {"enum": "PAKSE",         "code": "013901", "country": "LA", "name_th": "ปากเซ",          "name_en": "Pakse",         "lat": 15.1167, "lon": 105.8000, "alarm_m": 11.00, "flood_m": 12.00},
    {"enum": "STUNG_TRENG",   "code": "014501", "country": "KH", "name_th": "สตึงแตรง",       "name_en": "Stung Treng",   "lat": 13.5330, "lon": 105.9500, "alarm_m": 10.70, "flood_m": 12.00},
]


def fetch_station(enum_id: str) -> list[dict]:
    url = f"{API_BASE}?station={enum_id}"
    req = urllib.request.Request(url, headers=HEADERS, method="GET")
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def summarize_station(meta: dict, rows: list[dict]) -> dict:
    actual_rows = [r for r in rows if isinstance(r.get("actualValue"), (int, float))]
    fcst_rows = [r for r in rows if isinstance(r.get("forecastValue"), (int, float))]
    latest_actual = actual_rows[-1]["actualValue"] if actual_rows else None
    latest_actual_day = actual_rows[-1]["day"] if actual_rows else None
    peak_fcst = max((r["forecastValue"] for r in fcst_rows), default=None)
    peak_fcst_day = next((r["day"] for r in fcst_rows if r["forecastValue"] == peak_fcst), None) if peak_fcst is not None else None
    alarm_m = meta["alarm_m"]
    flood_m = meta["flood_m"]
    ref_val = peak_fcst if peak_fcst is not None else latest_actual
    pct_alarm = round((ref_val / alarm_m) * 100.0, 1) if (ref_val is not None and alarm_m) else None
    status = "normal"
    if ref_val is not None and flood_m and ref_val >= flood_m:
        status = "flood"
    elif ref_val is not None and alarm_m and ref_val >= alarm_m:
        status = "alarm"
    elif pct_alarm is not None and pct_alarm >= 80.0:
        status = "watch"
    return {
        **meta,
        "stationName": rows[0].get("stationName", meta["name_en"]) if rows else meta["name_en"],
        "latestActualM": latest_actual,
        "latestActualDay": latest_actual_day,
        "peakForecastM": peak_fcst,
        "peakForecastDay": peak_fcst_day,
        "pctOfAlarm": pct_alarm,
        "status": status,
        "series": rows,
    }


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    out_dir = root / "data"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_json = out_dir / "mrc_forecast.json"
    out_js = out_dir / "mrc_forecast_data.js"

    now_utc = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    now_ict = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=7)).strftime("%Y-%m-%d %H:%M ICT")

    results = []
    errors = []
    for meta in STATIONS:
        try:
            rows = fetch_station(meta["enum"])
            item = summarize_station(meta, rows)
            results.append(item)
            print(f"OK {meta['enum']:14s} ({meta['country']}) act={item['latestActualM']} fcst_peak={item['peakForecastM']} ({item['status']})")
        except Exception as exc:
            errors.append({"enum": meta["enum"], "error": str(exc)})
            print(f"ERR {meta['enum']:14s}: {exc}")

    if not results:
        print("FATAL: Zero stations fetched.")
        return 1

    payload = {
        "source": "Mekong River Commission (MRC) Information System API (/api/v1/forecast/current)",
        "coverage": "Chiang Saen (TH) -> Stung Treng (KH), incl. Laos & Thailand comparison stations",
        "upstream_note": "Jinghong (China) & Xieng Kok require an official MRC Api-Key (HTTP 401 on public API). Link out to monitoring.mrcmekong.org.",
        "updated_utc": now_utc,
        "updated_ict": now_ict,
        "station_count": len(results),
        "error_count": len(errors),
        "errors": errors,
        "stations": results,
    }

    text = json.dumps(payload, ensure_ascii=False, indent=2)
    out_json.write_text(text, encoding="utf-8")
    # Also write JS wrapper so file:// offline mode loads without CORS/fetch errors
    out_js.write_text("window.MRC_FORECAST_SNAPSHOT = " + text + ";\n", encoding="utf-8")
    print(f"SAVED {out_json.name} ({len(text)} bytes) + {out_js.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
