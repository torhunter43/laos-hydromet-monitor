# 🌊 Laos Hydromet & Mekong Flood Monitor v2

> ### 👉 **[เปิดใช้งานเว็บจริงคลิกที่นี่ / Open Live App](https://torhunter43.github.io/laos-hydromet-monitor/)**
>
> [![Open Live App](https://img.shields.io/badge/LIVE%20APP-Open%20Mekong%20%26%20Laos%20Monitor-0b4f8c?style=for-the-badge)](https://torhunter43.github.io/laos-hydromet-monitor/)
>
> **ลิงก์ตรง:** https://torhunter43.github.io/laos-hydromet-monitor/ *(รองรับทั้งมือถือและคอมพิวเตอร์ — ไม่ต้องติดตั้งโปรแกรม)*

**Basin-First Hydrometeorological, Mekong Mainstem MRC Tracking, Tributary Flood Screening & Synoptic Monitoring Web Application for Lao PDR**

![Architecture: Zero-Backend Static + GitHub Actions](https://img.shields.io/badge/Architecture-Static_Web_%2B_6h_Actions-0284c7)
![MRC Feed: 13 Mainstem Stations](https://img.shields.io/badge/MRC_Mainstem-13_Stations_(TH_%7C_LA_%7C_KH)-0b4f8c)
![NWP Ensemble: 4 Global Models](https://img.shields.io/badge/NWP_Ensemble-ECMWF_%7C_JMA_%7C_ICON_%7C_GFS-059669)
![Hydrology: Copernicus GloFAS v4.0](https://img.shields.io/badge/Hydrology-Copernicus_GloFAS_v4.0_(51_Ens)-7c3aed)
![Basins: HydroBASINS Level 6](https://img.shields.io/badge/Basins-19_HydroBASINS_L6_Polygons-0ea5e9)
![License: MIT](https://img.shields.io/badge/Code_License-MIT-334155)

A lightweight, zero-key monitoring web application covering **Lao PDR tributaries, east-draining basins (Nam Ma / Nam Neun), and the Mekong Mainstem from `Chiang Saen` (Thailand) to `Stung Treng` (Cambodia)**. It serves **both everyday residents (`Basic / ดูเร็ว`) and water resources engineers (`Expert / เชิงลึก`)** from a single codebase—compatible with **GitHub Pages (`https://`), local HTTP servers, and offline `file://` execution**.

---

## 1. Key Capabilities

### A. Dual View Modes (`ดูเร็ว | เชิงลึก` / `Basic | Expert`) — Defaults to `Basic`
Instead of forcing users to choose between "mobile" and "desktop" layouts, the app adapts responsively to screen size and separates **content depth** into two instant CSS-driven modes (persisted in `localStorage`, zero extra API calls):
- **`Basic / ดูเร็ว` (Default on First Visit):** Clean public-friendly dashboard hiding engineering jargon (`GloFAS`, `NWP/DEM`, `LTA`, `% Alarm`, 4-model spaghetti, `HydroBASINS` CSV tools). Highlights **MRC 3-KPI summary** (latest level + exact cm change, distance to Alarm/Flood, 7-day peak + approximate travel time), plain-language 24h rain label, single averaged rain & temperature charts, and a collapsed 13-station overview table.
- **`Expert / เชิงลึก`:** Full engineering suite including the 15-card basin ribbon, `Himawari-9 IR` satellite layer, `RainViewer (2h)`, side-by-side TMD surface synoptic chart, on-click **Selected-Basin Areal Mean** (`<= 50` grid pts + CSV exports), 4-model NWP spread, `GloFAS v4.0` + on-demand 51-member ensemble, and expanded 13-station profile table.

### B. Official MRC 13-Station Mekong Profile (`Chiang Saen` → `Stung Treng`)
- **Automated 6-Hour Snapshot (`.github/workflows/update_mrc.yml`):** Because `api.mrcmekong.org` omits browser CORS headers, a stdlib-only Python script (`scripts/fetch_mrc.py`) fetches the public `/api/v1/forecast/current` endpoint every 6 hours and commits `data/mrc_forecast.json` + `data/mrc_forecast_data.js` (for offline `file://` compatibility).
- **13 Stations Across 3 Countries:** 6 Thailand (`Chiang Saen`, `Chiang Khan`, `Nong Khai`, `Nakhon Phanom`, `Mukdahan`, `Khong Chiam`), 6 Laos (`Luang Prabang`, `Vientiane KM4`, `Paksane`, `Thakhek`, `Savannakhet`, `Pakse`), and 1 Cambodia closing station (`Stung Treng`). Each provides 7-day actuals, 7-day forecasts, and 14-day LTA.
- **Delta, Threshold Gap & Approximate Wave Travel Time:** Computes exact change (`cm`) versus the preceding actual reading (displaying the exact comparison date if a reading is skipped—never assuming "yesterday"), exact meters below/above **Alarm** and **Flood** levels, and MRC/IWLEARN approximate flood-wave travel times with explicit hydropower dam disclaimers.
- **Upstream China Transparency:** `Jinghong` (China), `Xieng Kok`, and `/api/v1/time-series/telemetry/*` return `HTTP 401 Unauthorized` without an official MRC `Api-Key`; direct portal links are provided to `https://monitoring.mrcmekong.org/`.

### C. Single-Point 4-Model Rain (`elevation=nan`) & 2m Temp (`90m DEM`) + Stacked Charts
- **Single Focus Point per Basin (Dual `Town/Ridge` Removed):** Displays one clean precipitation/temperature pin per basin (or relocate anywhere via **GPS**, **25-place quick search**, or map click in Expert mode).
- **4 Global NWP Models in Parallel:** Queries `ECMWF IFS` (~9 km), `JMA GSM` (~20–55 km), `DWD ICON` (~13 km), and `NOAA GFS` (~25 km) across **past 24h + next 120h (144h total)** (`Asia/Bangkok`, ICT).
- **Separated Elevation Physics (2 Parallel Requests, Stacked Option-ก Charts):**
  - **Hourly Precipitation (`mm/h`):** `&cell_selection=nearest&elevation=nan` for raw native NWP grid rainfall.
  - **Hourly 2m Air Temperature (`°C`):** `&cell_selection=nearest` **without `elevation=nan`**, preserving Open-Meteo's **90m DEM lapse-rate terrain adjustment** (`dem_elev_m` displayed & exported).
- **Point CSV Export (`#btn-export-point-csv`):** Exports hourly `rain_*_mm`, `rain_mean_mm`, `temp2m_*_c`, `temp2m_mean_c`, and `dem_elev_m`.

### D. Selected `HydroBASINS L6` Areal Mean (On-Click & Cached) + `GloFAS v4.0`
- **No Manual Shapefile Upload Required:** Replaces the v1 `.zip` Shapefile / `shpjs` workflow with the **19 official `HydroBASINS Level 6` polygons** already embedded in `data/laos_basins.geojson` (covering 13 sub-basin groups including east-draining **`Nam Ma / Sam`** and **`Nam Neun / Mat`**).
- **Quota-Safe On-Click Compute (`<= 50` Interior Points):** Clicking a basin card zooms to the polygon without burning API quota; clicking **`คำนวณค่าเฉลี่ยลุ่มน้ำนี้` / `Compute Basin Mean`** runs ray-cast interior sampling (`<= 50` pts), fetches batched rain (`elevation=nan`) + 2m temp (`90m DEM`), plots sample dots on the map, caches results per `basinId`, and enables **Areal Mean CSV** + **Per-Grid-Point CSV** downloads.
- **`GloFAS v4.0` Discharge & On-Demand 51-Member Ensemble:** All tributary `glofas_point` coordinates were verified via live 5×5 grid scans to prevent Mekong mainstem contamination. Clicking **`Load 51-member Ensemble`** fetches `p10/p50/p90` discharge spread (`1 control + 50 perturbed`) **only for the currently selected point**.

### E. Side-by-Side Live Map ↔ TMD Synoptic Chart (`50 / 50`) & Citizen Tools
- **Desktop Side-by-Side Comparison (`> 900px`):** In Expert mode, clicking **`แผนที่อากาศ TMD`** expands the map card to full width placing the **Live Leaflet Map (Left 50%)** directly beside the **TMD Surface Synoptic Chart (Right 50%)**, with a `✕` close button and click-to-open full-resolution JPEG link.
- **Verified TMD URL with 6-Slot Auto-Rollback:** Uses `https://www.tmd.go.th/media/forecast/airmap/topchart_{DD}_{month}_{YYYY}_{HH}.jpg` and automatically rolls back up to 6 synoptic slots (`36h`) when the latest slot lags. *(Intentionally omits HII ThaiWater's `lastest_wc.jpg`, verified frozen at `Last-Modified: 04 Apr 2021`.)*
- **Citizen Quick-Action Bar (Always Available in Both Modes):**
  - **`📍 Near Me (GPS)`** + **25-place quick search** (`Haversine` nearest MRC station auto-match).
  - **`⭐ Save Home`** (`localStorage` — auto-restores saved location & station on next visit).
  - **`📤 Share / Copy Brief`** (live `TH | EN` plain-text summary + direct `line.me/R/msg/text/` share link + disclaimer).
- **Mobile-First & Data-Saver (`<= 900px`):** Stacks status cards **above** the map, automatically pauses `Himawari-9 IR` tiles by default (check box to enable), and stacks TMD below the map.
- **Collapsible MRC Table:** Click **`ย่อตาราง` / `แสดงตาราง (13 สถานี)`** (`Collapse` / `Show Table (13)`) anytime.

---

## 2. System Architecture

```mermaid
flowchart LR
    subgraph GH["GitHub Actions (Every 6 Hours)"]
        ACT["update_mrc.yml"]
        PY["scripts/fetch_mrc.py (stdlib)"]
        MRCAPI["api.mrcmekong.org (Public, No CORS)"]
    end

    subgraph LiveAPIs["Client-Side Zero-Key APIs (HTTPS)"]
        OM["Open-Meteo Forecast (4 Models, Rain + 90m DEM Temp)"]
        GF["Open-Meteo Flood (GloFAS v4.0 + 51 Ens)"]
        GIBS["NASA GIBS (Himawari-9 IR, Expert Only)"]
        RV["RainViewer (2h Radar, Expert Only)"]
        TMD["TMD topchart_* (6-Slot Rollback)"]
        ESRI["Esri Light/Dark Gray, OSM, Imagery"]
    end

    subgraph App["Static Browser App (laos-hydromet-monitor)"]
        DATA["data/ (MRC Snapshot, 19 HydroBASINS L6, 25 Places)"]
        API["api.js (Dual-Elev Rain/Temp, GloFAS, TMD)"]
        UI["app.js + styles.css (Basic/Expert, Mobile-First, ECharts)"]
    end

    subgraph Out["Outputs"]
        VIEW["Basic Summary / Side-by-Side Map + TMD"]
        SHARE["LINE Share Brief & localStorage Home"]
        CSV["3 CSV Exports (Point, Basin Mean, Grid Pts)"]
    end

    MRCAPI --> PY
    ACT --> PY
    PY --> DATA
    DATA --> API
    DATA --> UI
    OM --> API
    GF --> API
    TMD --> API
    RV --> API
    GIBS --> UI
    ESRI --> UI
    API --> UI
    UI --> VIEW
    UI --> SHARE
    UI --> CSV

    style MRCAPI fill:#dbeafe,stroke:#0284c7,stroke-width:2px,color:#0f172a
    style PY fill:#e0f2fe,stroke:#0369a1,stroke-width:2px,color:#0f172a
    style ACT fill:#f1f5f9,stroke:#475569,stroke-width:2px,color:#0f172a
    style OM fill:#dcfce7,stroke:#15803d,stroke-width:2px,color:#0f172a
    style GF fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#0f172a
    style GIBS fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#0f172a
    style RV fill:#e0f2fe,stroke:#0369a1,stroke-width:2px,color:#0f172a
    style TMD fill:#fce7f3,stroke:#be185d,stroke-width:2px,color:#0f172a
    style ESRI fill:#f1f5f9,stroke:#475569,stroke-width:2px,color:#0f172a
    style DATA fill:#1e293b,stroke:#38bdf8,stroke-width:2px,color:#f8fafc
    style API fill:#1e293b,stroke:#38bdf8,stroke-width:2px,color:#f8fafc
    style UI fill:#0f172a,stroke:#10b981,stroke-width:2px,color:#f8fafc
    style VIEW fill:#ecfdf5,stroke:#059669,stroke-width:2px,color:#0f172a
    style SHARE fill:#ecfdf5,stroke:#059669,stroke-width:2px,color:#0f172a
    style CSV fill:#fef9c3,stroke:#ca8a04,stroke-width:2px,color:#0f172a
```

---

## 3. Repository Structure

| File | Size | Role & Responsibility |
| :--- | :---: | :--- |
| `index.html` | ~19.7 KB | App shell, `Basic \| Expert` mode switch, Quick-Action citizen bar, `.map-tmd-wrap` side-by-side container, stacked rain/temp card, collapsible MRC 13-station table (`?v=6`) |
| `styles.css` | ~16.3 KB | Light-first executive theme (+ Dark toggle), `body.mode-basic` / `.expert-only` / `.basic-only` visibility rules, 50/50 `.tmd-expanded` grid, mobile-first order (`<= 900px`) |
| `api.js` | ~15.7 KB | Open-Meteo dual-elevation client (`fetchSinglePointRain`, `fetchPolygonRainAndTemp`), GloFAS v4.0 summary & on-demand 51-member ensemble, TMD `topchart_*` 6-slot rollback, MRC snapshot loader |
| `app.js` | ~84.4 KB | Leaflet map controller (Esri Light/Dark Gray default, no watermark), ECharts 5 graphs, GPS/city search (`Haversine`), `localStorage` Home & Mode, Share brief, basin-mean sampler & 3 CSV exporters |
| `data/basins_config.js` | ~25.0 KB | 4 NWP model specs, 6 basin groups / 15 cards (verified tributary `glofas_point` pixels), 25 `QUICK_PLACES`, and 13 `MRC_TRAVEL_TIME` ranges |
| `data/laos_basins.geojson` | ~33.0 KB | **19 official `HydroBASINS Level 6` polygons** (13 sub-basin groups incl. east-draining `Nam Ma / Sam` & `Nam Neun / Mat`) |
| `data/laos_basins.js` | ~33.0 KB | JS wrapper embedding `laos_basins.geojson` for zero-CORS offline `file://` usage |
| `data/mrc_forecast.json` | ~35.6 KB | Latest 13-station MRC snapshot (`actualValue`, `forecastValue`, `ltaValue`, thresholds, status) |
| `data/mrc_forecast_data.js` | ~35.7 KB | JS wrapper embedding `mrc_forecast.json` for offline `file://` usage |
| `scripts/fetch_mrc.py` | ~7.4 KB | Stdlib-only Python fetcher querying MRC `/api/v1/forecast/current` for all 13 stations |
| `.github/workflows/update_mrc.yml` | ~1.0 KB | Scheduled GitHub Actions workflow (`17 */6 * * *` + `workflow_dispatch`) updating MRC JSON/JS |
| `start_v2.bat` | ~0.3 KB | Pure-ASCII Windows 1-click launcher (`http://127.0.0.1:8765/`) |
| `.nojekyll` / `.gitignore` | <1 KB | Disables Jekyll on GitHub Pages; excludes `__pycache__/`, `*.pyc`, and `data/probe_*.json` |
| `LICENSE` | ~2 KB | MIT License for application code |

---

## 4. Quick Start & Deployment

### Option 1: Live Web App (GitHub Pages — Recommended)
Open directly at **https://torhunter43.github.io/laos-hydromet-monitor/** (HTTPS enables mobile GPS).

To deploy your own fork:
1. Enable **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `/ (root)`**.
2. Enable **Settings → Actions → General → Workflow permissions → Read and write permissions** (required for `update_mrc.yml` to commit refreshed MRC snapshots).
3. Optionally trigger **Actions → Update MRC Mekong Forecast Snapshot → Run workflow** once to test.

### Option 2: Run Locally on Windows (`http://127.0.0.1:8765/`)
Double-click `start_v2.bat` or run:
```powershell
python -m http.server 8765 --bind 127.0.0.1
```

### Option 3: Direct Offline / Field `file://` Mode
Double-click `index.html` directly. The app reads embedded `data/mrc_forecast_data.js` and `data/laos_basins.js` automatically without a local server.

### Refresh MRC Snapshot Manually
```powershell
python scripts/fetch_mrc.py
```

---

## 5. Alert Classification & Hydrology Notes

### A. MRC Mainstem Station Status (`scripts/fetch_mrc.py`)
Evaluated using `ref_val = peakForecastM` (if available) else `latestActualM`:

| Status | Rule |
| :--- | :--- |
| **Flood (`flood`)** | `ref_val >= flood_m` |
| **Alarm (`alarm`)** | `ref_val >= alarm_m` |
| **Watch (`watch`)** | `ref_val / alarm_m >= 80%` |
| **Normal (`normal`)** | Below 80% of Alarm level |

### B. GloFAS v4.0 Tributary Surge Ratio (`api.js` / `app.js`)
Ratio of 14-day forecast ensemble **mean peak** to the preceding 5-day baseline mean (requires `baseMean >= 15 m³/s`): **`>= 2.0×` → `alarm`**, **`>= 1.4×` → `watch`**, otherwise **`normal`**.

### C. Plain-Language 24h Rainfall Label (`app.js`)
`Dry (< 0.5 mm)` · `Light (0.5–9.9 mm)` · `Moderate (10–34.9 mm)` · `Heavy (35–89.9 mm)` · `Very heavy (>= 90 mm)`.

### D. Known Limitations (Transparent Engineering Disclosure)
- **Hydropower Dams:** Live reservoir release schedules (Lancang cascade, Xayaburi, Nam Ou 1–7, Nam Ngum, NT2/XBF, Don Sahong) are **unavailable** to GloFAS and external models. Flood-wave travel times are historical averages only.
- **Boundary Polygon Gaps:** `data/laos_basins.geojson` currently lacks a polygon for `nam_beng` (`9,229 km²`); `nam_suong_khan` covers `Nam Suong` (`6,587 km²`) only (missing `Nam Khan`); `nam_ma` covers `Nam Sam` (`7,693 km²`) only. Full `HydroBASINS L6` sub-basins differ slightly from exact upstream catchments above tributary `glofas_point` pixels, and `mekong_main` excludes China/Myanmar above `Chiang Saen`.
- **Jinghong & Small Flash Floods:** `Jinghong` (China) telemetry requires an MRC `Api-Key`. `GloFAS` (daily, ~5 km) and global NWP (9–25 km) cannot resolve rapid flash flooding in tiny headwater streams (`< 100 km²`).

---

## 6. Upstream Data Sources & Attribution

- **Mekong River Water Levels & 7-Day Forecasts:** [Mekong River Commission (MRC)](https://monitoring.mrcmekong.org/) public endpoint (`/api/v1/forecast/current`).
- **Weather & River Discharge Forecasts:** [Open-Meteo.com](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (Non-Commercial use), integrating **ECMWF IFS**, **JMA GSM**, **DWD ICON**, **NOAA GFS**, and **Copernicus CEMS GloFAS v4.0**.
- **Basin Polygons:** **HydroBASINS Level 6** ([HydroSHEDS](https://www.hydrosheds.org/)).
- **Surface Synoptic Charts:** [Thai Meteorological Department (TMD)](https://www.tmd.go.th/supportData/synopticCharts) (`topchart_*`).
- **Satellite Imagery:** [NASA GIBS WMTS](https://earthdata.nasa.gov/eosdis/science-system-description/eosdis-components/gibs) (**JMA Himawari-9 AHI Band 13 IR**).
- **Weather Radar:** [RainViewer Public Weather Maps API](https://www.rainviewer.com/api.html) (past 2-hour composite radar, Zoom `<= 7`).
- **Basemaps & Charting:** [Esri](https://www.arcgis.com/) (`World_Light_Gray_Base`, `World_Dark_Gray_Base`, `World_Imagery`), [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL), [Leaflet 1.9.4](https://leafletjs.com/), and [Apache ECharts 5.5.1](https://echarts.apache.org/).

> **Disclaimer:** Engineering monitoring and informational screening aid only — **not an official flood warning**. Always follow local authorities and official dam announcements first.
