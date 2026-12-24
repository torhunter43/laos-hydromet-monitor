# 🌊 Laos Hydromet & Mekong Flood Monitor v2

> ### 👉 **[เปิดใช้งานเว็บจริงคลิกที่นี่ / Open Live App](https://torhunter43.github.io/laos-hydromet-monitor/)**
>
> [![Open Live App](https://img.shields.io/badge/LIVE%20APP-Open%20Mekong%20%26%20Laos%20Monitor-0b4f8c?style=for-the-badge)](https://torhunter43.github.io/laos-hydromet-monitor/)
>
> **ลิงก์ตรง:** https://torhunter43.github.io/laos-hydromet-monitor/ *(รองรับทั้งมือถือและคอมพิวเตอร์ — ไม่ต้องติดตั้งโปรแกรม)*

Lightweight, zero-backend monitoring web app for Lao PDR and the Mekong River (`Chiang Saen` -> `Stung Treng`, including Thailand comparison stations).

## Key Features
1. **Basic / Expert Mode Switch (`ดูเร็ว | เชิงลึก`) — Defaults to `Basic`:**
   - **Basic (`ดูเร็ว`):** Clean public-friendly view with GPS / City search (`25` Laos/border places), My Home favorite (`localStorage`), Share/Copy Brief (LINE-ready), MRC 3-KPI card (Latest + cm delta, Distance to Alarm/Flood, 7d Forecast Peak + approx. travel time), simple rain/temp average charts, and collapsed 13-station table.
   - **Expert (`เชิงลึก`):** Full 15-basin ribbon (`HydroBASINS L6`), `Himawari-9 IR` satellite layer, `RainViewer (2h)`, side-by-side **Live Map <-> TMD Surface Synoptic Chart (50/50 on desktop)** with 6h rollback, on-click **Selected-Basin Areal Mean** (`<=50` grid pts, cached per basin, CSV exports), 4-model NWP rainfall (`elevation=nan`) & 2m temperature (`90m DEM`), and **GloFAS v4.0** daily discharge with on-demand **51-member ensemble**.
2. **Official MRC 13-Station Snapshot (`Chiang Saen` -> `Stung Treng`):**
   - Covers 6 TH + 6 LA + 1 KH station with 7d actual, 7d forecast, and 14d LTA.
   - Updated every 6 hours by `.github/workflows/update_mrc.yml` running `scripts/fetch_mrc.py` (stdlib-only Python).
   - `Jinghong` (China) and `/telemetry/*` require an official MRC `Api-Key` (`HTTP 401` on public API); linked out to `https://monitoring.mrcmekong.org/`.
3. **Mobile-First & Data-Saver (`<= 900px`):**
   - Status cards stack above the map, heavy satellite IR layer pauses by default, and TMD chart stacks cleanly below the map.
4. **Hydrology & Boundary Notes:**
   - `data/laos_basins.geojson` holds **19 HydroBASINS Level 6 polygons** across 13 sub-basin groups (including east-draining `Nam Ma / Sam` and `Nam Neun / Mat`).
   - Known polygon gaps (disclosed in-app): `nam_beng` polygon is not yet included; `nam_suong_khan` covers `Nam Suong` (`6,587 km2`) only; `nam_ma` covers `Nam Sam` (`7,693 km2`) only.
   - Full sub-basin polygons differ slightly from exact upstream catchments above tributary `glofas_point` pixels, and `mekong_main` excludes China/Myanmar above `Chiang Saen`.
   - Tributary `glofas_point` pixels were checked via live 5x5 grid scan to avoid Mekong mainstem contamination.

## Quick Start (Local)
- **Local Windows:** Double-click `start_v2.bat` (opens `http://127.0.0.1:8765/`).
- **Offline `file://`:** Open `index.html` directly (reads embedded `data/mrc_forecast_data.js` and `data/laos_basins.js`).
- **Refresh MRC Snapshot Manually:** `python scripts/fetch_mrc.py`
- **GitHub Pages Setup:** `Settings -> Pages -> Deploy from branch -> main / (root)` and `Settings -> Actions -> General -> Workflow permissions -> Read and write permissions`.

## Disclaimer
Engineering monitoring and informational screening aid only — **not an official flood warning**. Real-time hydropower dam release schedules are unavailable. Open-Meteo free API is CC BY 4.0 Non-Commercial.
