/* Laos Hydromet & Mekong Flood Monitor v2
 * - Basin-First Light UI inspired by Vietnam-Floodcaster
 * - Single-point 4-model NWP rainfall (elevation=nan) + 90m DEM temp2m (stacked Option ก)
 * - MRC 13 stations (Chiang Saen -> Stung Treng, incl. Thai side)
 * - Real HydroBASINS Level 6 clickable polygons + on-click basin-mean calculator
 * - Verified TMD topchart synoptic URL with 6h rollback (no stale 2021 fallback)
 * - On-demand GloFAS v4.0 51-member ensemble for 1 selected station
 */
(function () {
  "use strict";

  var CFG = window.LAOS_V2_CONFIG;
  var API = window.LaosV2API;
  var BASINS_GEO = window.LAOS_BASINS_GEOJSON || { type: "FeatureCollection", features: [] };

  var state = {
    lang: "th",
    theme: "light",
    selectedBasinId: "all",
    selectedMrcEnum: "VIENTIANE",
    mrcData: null,
    rainData: null,
    rainPoint: { lat: 17.9667, lon: 102.6000, label_th: "เวียงจันทน์", label_en: "Vientiane" },
    pickRainMode: false,
    glofasData: null,
    ensembleData: null,
    // Selected-basin areal mean cache (keyed by basinId to save Open-Meteo quota)
    basinMeanCache: {},
    basinMeanLoadingId: null,
    // Saved favorite ("My Home") in localStorage
    homeFav: null,
    mobileDataSaverApplied: false,
    // View mode: "basic" ("ดูเร็ว", default) | "expert" ("เชิงลึก")
    viewMode: "basic",
    mrcTableCollapsed: true
  };

  var HOME_STORAGE_KEY = "laos_hydromet_v2_home";
  var MODE_STORAGE_KEY = "laos_hydromet_v2_mode";

  var map, basemapLayer, gibsLayer, rvLayer, basinGeoLayer, mrcLayerGroup, rainPinMarker, userDotsLayer;
  var chartMrc, chartGlofas, chartRain, chartTemp;
  var tmdLoadSeq = 0;

  var BASEMAPS = {
    light: { url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", attr: "© Esri Light Gray" },
    osm: { url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attr: "© OpenStreetMap" },
    sat: { url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", attr: "© Esri World Imagery" },
    dark: { url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", attr: "© Esri Dark Gray" }
  };

  function el(id) { return document.getElementById(id); }
  function t(th, en) { return state.lang === "th" ? th : en; }
  function fmt(v, d) { return typeof v === "number" && isFinite(v) ? v.toFixed(d === undefined ? 2 : d) : "–"; }

  function statusColor(st) {
    if (st === "flood") return "#b91c1c";
    if (st === "alarm") return "#b45309";
    if (st === "watch") return "#0369a1";
    if (st === "normal") return "#15803d";
    return "#64748b";
  }

  function statusLabel(st) {
    var mapL = {
      normal: t("ปกติ", "Normal"),
      watch: t("เฝ้าระวัง", "Watch"),
      alarm: t("เตือนภัย", "Alarm"),
      flood: t("ล้นตลิ่ง", "Flood")
    };
    return mapL[st] || st || "–";
  }

  function getBasin(id) {
    return CFG.BASINS.find(function (b) { return b.id === id; }) || CFG.BASINS[0];
  }

  function getMrcStation(enumId) {
    var list = (state.mrcData && state.mrcData.stations) || [];
    return list.find(function (s) { return s.enum === enumId; }) || list[0] || null;
  }

  function initMap() {
    map = L.map("map", { zoomControl: true, preferCanvas: true }).setView([17.9, 103.5], 6);
    basemapLayer = L.tileLayer(BASEMAPS.light.url, { attribution: BASEMAPS.light.attr, maxZoom: 18 }).addTo(map);
    L.control.scale({ imperial: false, maxWidth: 160 }).addTo(map);

    // #5 Mobile data-saver: disable heavy satellite IR layer on small screens by default
    if (window.innerWidth <= 900) {
      el("chk-gibs").checked = false;
      state.mobileDataSaverApplied = true;
      el("mobile-save-note").classList.remove("hidden");
      el("mobile-save-note").textContent = t(
        "โหมดประหยัดเน็ตมือถือ: ปิดภาพดาวเทียม Himawari-9 ไว้ก่อน (ติ๊กเปิดเมื่อต้องการดูได้ค่ะ)",
        "Mobile data saver: Himawari-9 IR paused by default (check box to load)."
      );
    }

    basinGeoLayer = L.geoJSON(BASINS_GEO, {
      style: styleBasinFeature,
      onEachFeature: function (feature, layer) {
        var gid = feature.properties && feature.properties.group_id;
        layer.on("click", function (ev) {
          if (state.pickRainMode) return;
          if (gid) selectBasin(gid);
          L.DomEvent.stopPropagation(ev);
        });
        layer.on("mouseover", function () {
          layer.setStyle({ weight: 2.6, fillOpacity: 0.28 });
        });
        layer.on("mouseout", function () {
          basinGeoLayer.resetStyle(layer);
        });
        var name = feature.properties.group_name + " (" + (feature.properties.sub_name || "") + ") — " +
          Number(feature.properties.sub_area_km2 || 0).toLocaleString() + " km²";
        layer.bindTooltip(name, { sticky: true });
      }
    }).addTo(map);

    mrcLayerGroup = L.layerGroup().addTo(map);
    userDotsLayer = L.layerGroup().addTo(map);

    rainPinMarker = L.marker([state.rainPoint.lat, state.rainPoint.lon], {
      icon: L.divIcon({ className: "", html: '<div class="rain-pin" title="Single Rain Point"></div>', iconSize: [14, 14], iconAnchor: [7, 7] }),
      zIndexOffset: 900
    }).addTo(map);

    map.on("click", function (ev) {
      if (!state.pickRainMode) return;
      state.pickRainMode = false;
      el("btn-pick-rain").classList.remove("btn-primary");
      el("map").style.cursor = "";
      setRainPoint(ev.latlng.lat, ev.latlng.lng, "จุดที่เลือกเอง", "Custom Point");
    });

    syncGibsLayer();
  }

  function styleBasinFeature(feature) {
    var gid = feature.properties && feature.properties.group_id;
    var active = state.selectedBasinId !== "all" && gid === state.selectedBasinId;
    var isEast = gid === "nam_ma" || gid === "nam_neun";
    var isMain = gid === "mekong_main";
    var color = isMain ? "#0b4f8c" : isEast ? "#7c3aed" : "#0284c7";
    return {
      color: active ? "#b91c1c" : color,
      weight: active ? 2.8 : 1.3,
      fillColor: active ? "#f59e0b" : color,
      fillOpacity: active ? 0.24 : (state.selectedBasinId === "all" ? 0.08 : 0.04)
    };
  }

  function syncGibsLayer() {
    if (gibsLayer) { map.removeLayer(gibsLayer); gibsLayer = null; }
    if (state.viewMode !== "expert" || !el("chk-gibs").checked) return;
    // Use yesterday UTC date fallback safely so GIBS never renders blank tiles during ingest lag
    var d = new Date(Date.now() - 2 * 3600 * 1000).toISOString().slice(0, 10);
    var url = CFG.GIBS_BAND13_URL.replace("{date}", d);
    gibsLayer = L.tileLayer(url, {
      opacity: Number(el("rng-gibs").value) / 100,
      maxNativeZoom: 6,
      maxZoom: 18,
      attribution: "Himawari-9 IR (NASA GIBS)"
    }).addTo(map);
  }

  function toggleRainViewer() {
    if (rvLayer) { map.removeLayer(rvLayer); rvLayer = null; }
    if (!el("chk-rv").checked) return;
    API.fetchRainViewerLatest().then(function (info) {
      if (!info || !el("chk-rv").checked) return;
      rvLayer = L.tileLayer(info.host + info.path + "/256/{z}/{x}/{y}/2/1_1.png", {
        opacity: 0.55, maxNativeZoom: 7, maxZoom: 18, attribution: "RainViewer"
      }).addTo(map);
    });
  }

  function renderBasinRibbon() {
    var container = el("basin-groups");
    container.innerHTML = "";
    CFG.BASIN_GROUPS.forEach(function (grp) {
      var groupDiv = document.createElement("div");
      groupDiv.className = "basin-group";
      var label = document.createElement("div");
      label.className = "basin-group-label";
      label.textContent = t(grp.label_th, grp.label_en);
      groupDiv.appendChild(label);

      var cardsWrap = document.createElement("div");
      cardsWrap.className = "basin-cards";
      CFG.BASINS.filter(function (b) { return b.group === grp.id; }).forEach(function (b) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "basin-card" + (state.selectedBasinId === b.id ? " active" : "");
        btn.dataset.basinId = b.id;

        var dotClass = "normal";
        var subText = t(b.sub_th, b.sub_en);
        if (b.id === "mekong_main" && state.mrcData && state.mrcData.stations) {
          var worst = worstMrcStation(state.mrcData.stations);
          if (worst) {
            dotClass = worst.status;
            subText = statusLabel(worst.status) + ", " + fmt(worst.pctOfAlarm, 0) + "% Alarm";
          }
        }
        btn.innerHTML =
          '<div class="bc-title"><span class="status-dot ' + dotClass + '"></span><span>' +
          t(b.name_th, b.name_en) + '</span></div>' +
          '<div class="bc-sub">' + subText + '</div>';
        btn.addEventListener("click", function () { selectBasin(b.id); });
        cardsWrap.appendChild(btn);
      });
      groupDiv.appendChild(cardsWrap);
      container.appendChild(groupDiv);
    });
  }

  function worstMrcStation(stations) {
    var rank = { normal: 0, watch: 1, alarm: 2, flood: 3 };
    return stations.reduce(function (best, s) {
      if (!best) return s;
      if ((rank[s.status] || 0) > (rank[best.status] || 0)) return s;
      if ((rank[s.status] || 0) === (rank[best.status] || 0) && (s.pctOfAlarm || 0) > (best.pctOfAlarm || 0)) return s;
      return best;
    }, null);
  }

  function renderMrcMarkersAndTable() {
    mrcLayerGroup.clearLayers();
    var stations = (state.mrcData && state.mrcData.stations) || [];
    var sel = el("sel-mrc-station");
    sel.innerHTML = "";
    stations.forEach(function (s) {
      var opt = document.createElement("option");
      opt.value = s.enum;
      opt.textContent = "[" + s.country + "] " + t(s.name_th, s.name_en) + " (" + fmt(s.latestActualM, 2) + " m)";
      if (s.enum === state.selectedMrcEnum) opt.selected = true;
      sel.appendChild(opt);

      var m = L.marker([s.lat, s.lon], {
        icon: L.divIcon({
          className: "",
          html: '<div class="station-marker" style="background:' + statusColor(s.status) + ';transform:scale(' +
            (s.enum === state.selectedMrcEnum ? "1.22" : "1") + ');">' + s.country + '</div>',
          iconSize: [22, 22], iconAnchor: [11, 11]
        })
      });
      m.bindTooltip(
        "<b>" + t(s.name_th, s.name_en) + " (" + s.country + ")</b><br>" +
        t("ล่าสุด: ", "Actual: ") + fmt(s.latestActualM, 2) + " m (" + (s.latestActualDay || "–") + ")<br>" +
        t("พยากรณ์สูงสุด 7 วัน: ", "7d Forecast Peak: ") + fmt(s.peakForecastM, 2) + " m (" + fmt(s.pctOfAlarm, 0) + "% Alarm)"
      );
      m.on("click", function () {
        state.selectedMrcEnum = s.enum;
        el("sel-mrc-station").value = s.enum;
        renderMrcCard();
        renderMrcMarkersAndTable();
        map.panTo([s.lat, s.lon]);
      });
      m.addTo(mrcLayerGroup);
    });

    // Full-width MRC 13-station North -> South comparison table
    var tblWrap = el("mrc-overview-table");
    if (!stations.length) {
      tblWrap.innerHTML = "<p class='summary-text'>No MRC snapshot loaded. Run <code>python scripts/fetch_mrc.py</code>.</p>";
      return;
    }
    var html = '<table><thead><tr>' +
      '<th>' + t("สถานี (เหนือ → ใต้)", "Station (N → S)") + '</th>' +
      '<th>' + t("รหัส", "Code") + '</th>' +
      '<th class="num">' + t("ล่าสุด (m)", "Actual (m)") + '</th>' +
      '<th>' + t("วันที่", "Date") + '</th>' +
      '<th class="num">' + t("พยากรณ์สูงสุด 7d (m)", "7d Fcst Peak (m)") + '</th>' +
      '<th class="num">Alarm (m)</th>' +
      '<th class="num">Flood (m)</th>' +
      '<th class="num">% Alarm</th>' +
      '<th>' + t("สถานะ", "Status") + '</th>' +
      '</tr></thead><tbody>';
    stations.forEach(function (s) {
      html += '<tr class="clickable' + (s.enum === state.selectedMrcEnum ? " selected-row" : "") + '" data-enum="' + s.enum + '">' +
        '<td><strong>' + t(s.name_th, s.name_en) + '</strong><span class="country-pill ' + s.country + '">' + s.country + '</span></td>' +
        '<td class="mono">' + s.code + '</td>' +
        '<td class="num">' + fmt(s.latestActualM, 2) + '</td>' +
        '<td class="mono">' + (s.latestActualDay || "–") + '</td>' +
        '<td class="num">' + fmt(s.peakForecastM, 2) + '</td>' +
        '<td class="num">' + fmt(s.alarm_m, 2) + '</td>' +
        '<td class="num">' + fmt(s.flood_m, 2) + '</td>' +
        '<td class="num">' + fmt(s.pctOfAlarm, 1) + '%</td>' +
        '<td><span class="badge ' + s.status + '">' + statusLabel(s.status) + '</span></td>' +
        '</tr>';
    });
    html += '</tbody></table>';
    tblWrap.innerHTML = html;
    tblWrap.querySelectorAll("tr[data-enum]").forEach(function (tr) {
      tr.addEventListener("click", function () {
        var en = tr.dataset.enum;
        var st = getMrcStation(en);
        if (!st) return;
        state.selectedMrcEnum = en;
        el("sel-mrc-station").value = en;
        renderMrcCard();
        renderMrcMarkersAndTable();
        map.setView([st.lat, st.lon], 8);
      });
    });

    el("mrc-updated-pill").textContent = "MRC: " + (state.mrcData.updated_ict || state.mrcData.updated_utc || "OK");
  }

  function getMrcDeltaAndGap(s) {
    var rows = s.series || [];
    var actRows = rows.filter(function (r) { return typeof r.actualValue === "number" && isFinite(r.actualValue); });
    var deltaM = null, prevDay = null, dayDiff = null, ltaDiffM = null;
    if (actRows.length >= 2) {
      var lastR = actRows[actRows.length - 1];
      var prevR = actRows[actRows.length - 2];
      deltaM = Number((lastR.actualValue - prevR.actualValue).toFixed(2));
      prevDay = prevR.day;
      var d1 = Date.parse(lastR.day + "T00:00:00Z");
      var d2 = Date.parse(prevR.day + "T00:00:00Z");
      if (isFinite(d1) && isFinite(d2)) dayDiff = Math.round((d1 - d2) / 86400000);
    }
    if (actRows.length >= 1) {
      var lr = actRows[actRows.length - 1];
      if (typeof lr.ltaValue === "number" && isFinite(lr.ltaValue)) {
        ltaDiffM = Number((lr.actualValue - lr.ltaValue).toFixed(2));
      }
    }
    var refM = typeof s.latestActualM === "number" ? s.latestActualM : null;
    var gapAlarm = (refM !== null && typeof s.alarm_m === "number") ? Number((s.alarm_m - refM).toFixed(2)) : null;
    var gapFlood = (refM !== null && typeof s.flood_m === "number") ? Number((s.flood_m - refM).toFixed(2)) : null;
    return { deltaM: deltaM, prevDay: prevDay, dayDiff: dayDiff, ltaDiffM: ltaDiffM, gapAlarm: gapAlarm, gapFlood: gapFlood };
  }

  function formatShortDate(isoDay) {
    if (!isoDay) return "–";
    return isoDay.slice(5);
  }

  function renderMrcCard() {
    var s = getMrcStation(state.selectedMrcEnum);
    if (!s) return;
    var info = getMrcDeltaAndGap(s);

    el("mrc-status-badge").className = "badge " + s.status;
    el("mrc-status-badge").textContent = statusLabel(s.status);
    el("mrc-val-act").textContent = fmt(s.latestActualM, 2) + " m";
    el("mrc-val-fcst").textContent = fmt(s.peakForecastM, 2) + " m";
    el("mrc-fcst-day").textContent = s.peakForecastDay ? (t("วันที่ ", "On ") + formatShortDate(s.peakForecastDay)) : "–";
    el("mrc-val-pct").textContent = fmt(s.pctOfAlarm, 1) + "%";

    // Delta vs previous actual reading (exact date, never falsely assumes yesterday!)
    var dSub = el("mrc-delta-sub");
    if (info.deltaM !== null) {
      var cm = Math.round(info.deltaM * 100);
      var cmpLbl = info.dayDiff === 1
        ? t("จากวันก่อนหน้า", "vs prev day")
        : t("เทียบ " + formatShortDate(info.prevDay), "vs " + formatShortDate(info.prevDay));
      if (cm > 0) {
        dSub.textContent = "▲ +" + cm + " " + t("ซม. ", "cm ") + "(" + cmpLbl + ")";
        dSub.className = "km-sub up";
      } else if (cm < 0) {
        dSub.textContent = "▼ " + cm + " " + t("ซม. ", "cm ") + "(" + cmpLbl + ")";
        dSub.className = "km-sub down";
      } else {
        dSub.textContent = t("→ คงที่ (", "→ Steady (") + cmpLbl + ")";
        dSub.className = "km-sub";
      }
    } else {
      dSub.textContent = "–";
      dSub.className = "km-sub";
    }

    // Distance below/above Alarm & Flood thresholds
    var gapVal = el("mrc-val-gap");
    if (info.gapAlarm !== null) {
      if (info.gapAlarm >= 0) {
        gapVal.textContent = fmt(info.gapAlarm, 2) + " m";
        gapVal.className = "km-val" + (info.gapAlarm <= 1.5 ? " danger" : " safe");
      } else {
        gapVal.textContent = t("เกิน +", "Over +") + fmt(Math.abs(info.gapAlarm), 2) + " m";
        gapVal.className = "km-val danger";
      }
    } else {
      gapVal.textContent = "–";
      gapVal.className = "km-val";
    }
    el("mrc-gap-flood").textContent = info.gapFlood !== null
      ? (info.gapFlood >= 0
          ? t("ห่าง Flood ", "Below Flood ") + fmt(info.gapFlood, 2) + " m"
          : t("เกิน Flood +", "Over Flood +") + fmt(Math.abs(info.gapFlood), 2) + " m")
      : "–";

    // LTA difference
    el("mrc-lta-sub").textContent = info.ltaDiffM !== null
      ? t("เทียบ LTA: ", "vs LTA: ") + (info.ltaDiffM >= 0 ? "+" : "") + fmt(info.ltaDiffM, 2) + " m"
      : "–";

    // Approximate Mekong wave travel time note (with dam caveat!)
    var ttMap = CFG.MRC_TRAVEL_TIME || {};
    var ttInfo = ttMap[s.enum];
    var ttEl = el("mrc-travel-note");
    if (ttInfo) {
      ttEl.classList.remove("hidden");
      ttEl.textContent = "⏱ " + t(
        "เวลาคลื่นน้ำเดินทางโดยประมาณ: " + ttInfo.th + " • เขื่อนขวางหลายแห่งทำให้เวลาจริงอาจเร็ว/ช้ากว่าค่าเฉลี่ยได้มาก",
        "Approx. flood-wave travel time: " + ttInfo.en + " • Dams may strongly speed up or delay real arrivals."
      );
    } else {
      ttEl.classList.add("hidden");
    }

    el("mrc-narrative").textContent = t(
      s.name_th + " (" + s.country + ", รหัส " + s.code + "): ล่าสุด " + fmt(s.latestActualM, 2) + " ม. (" + (s.latestActualDay || "–") + ") • พยากรณ์สูงสุด 7 วัน " +
      fmt(s.peakForecastM, 2) + " ม. (" + (s.peakForecastDay || "–") + ") • เกณฑ์ Alarm " + fmt(s.alarm_m, 2) + " ม. / Flood " + fmt(s.flood_m, 2) + " ม.",
      s.name_en + " (" + s.country + ", " + s.code + "): Latest actual " + fmt(s.latestActualM, 2) + " m (" + (s.latestActualDay || "–") + ") • 7-day peak forecast " +
      fmt(s.peakForecastM, 2) + " m (" + (s.peakForecastDay || "–") + ") • Alarm " + fmt(s.alarm_m, 2) + " m / Flood " + fmt(s.flood_m, 2) + " m."
    );

    var rows = s.series || [];
    var days = rows.map(function (r) { return r.day.slice(5); });
    var actArr = rows.map(function (r) { return typeof r.actualValue === "number" ? r.actualValue : null; });
    var fcstArr = rows.map(function (r) { return typeof r.forecastValue === "number" ? r.forecastValue : null; });
    var ltaArr = rows.map(function (r) { return typeof r.ltaValue === "number" ? r.ltaValue : null; });

    // Connect last actual point to first forecast point visually
    var lastActIdx = -1;
    for (var i = 0; i < actArr.length; i++) if (actArr[i] !== null) lastActIdx = i;
    if (lastActIdx >= 0 && lastActIdx + 1 < fcstArr.length && fcstArr[lastActIdx] === null) {
      fcstArr[lastActIdx] = actArr[lastActIdx];
    }

    var dark = document.documentElement.classList.contains("dark");
    var txt = dark ? "#cbd5e1" : "#334155";
    var grid = dark ? "#1f2937" : "#e2e8f0";
    var yMax = Math.max(s.flood_m || 0, Math.max.apply(null, actArr.concat(fcstArr, ltaArr).filter(function (v) { return typeof v === "number"; }).concat([0]))) * 1.12;

    var series = [
      { name: t("ระดับน้ำจริง", "Actual"), type: "line", data: actArr, smooth: false, lineStyle: { width: 2.5, color: "#0b4f8c" }, itemStyle: { color: "#0b4f8c" } },
      {
        name: t("พยากรณ์ 7 วัน", "Forecast"), type: "line", data: fcstArr, smooth: false,
        lineStyle: { width: 2.5, type: "dashed", color: "#0284c7" }, itemStyle: { color: "#0284c7" },
        markLine: {
          silent: true, symbol: "none", label: { fontSize: 10, position: "insideEndTop" },
          data: [
            { yAxis: s.alarm_m, lineStyle: { color: "#b45309", type: "dashed" }, name: "Alarm" },
            { yAxis: s.flood_m, lineStyle: { color: "#b91c1c", type: "solid" }, name: "Flood" }
          ]
        }
      }
    ];
    if (state.viewMode === "expert") {
      series.push({ name: t("ค่าเฉลี่ยระยะยาว (LTA)", "LTA"), type: "line", data: ltaArr, smooth: true, showSymbol: false, lineStyle: { width: 1.5, type: "dotted", color: "#64748b" }, itemStyle: { color: "#64748b" } });
    }
    if (!chartMrc) chartMrc = echarts.init(el("chart-mrc"));
    chartMrc.setOption({
      animation: false,
      tooltip: { trigger: "axis" },
      legend: { top: 0, textStyle: { color: txt, fontSize: 11 } },
      grid: { left: 46, right: 20, top: 38, bottom: 26 },
      xAxis: { type: "category", data: days, axisLabel: { color: txt, fontSize: 11 } },
      yAxis: { type: "value", name: "m", max: Number(yMax.toFixed(1)), nameTextStyle: { color: txt }, axisLabel: { color: txt, fontSize: 11 }, splitLine: { lineStyle: { color: grid } } },
      series: series
    }, true);

    var tbl = '<table><thead><tr><th>Day</th><th class="num">Actual (m)</th><th class="num">Forecast (m)</th><th class="num">LTA (m)</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      tbl += '<tr><td class="mono">' + r.day + '</td><td class="num">' + fmt(r.actualValue, 2) + '</td><td class="num">' +
        fmt(r.forecastValue, 2) + '</td><td class="num">' + fmt(r.ltaValue, 2) + '</td></tr>';
    });
    el("wrap-mrc-tbl").innerHTML = tbl + '</tbody></table>';
  }

  function renderRainCard() {
    var r = state.rainData;
    var p = state.rainPoint;
    el("rain-coord-badge").textContent = t(p.label_th, p.label_en) + " (" + p.lat.toFixed(3) + ", " + p.lon.toFixed(3) + ")";
    if (!r) return;
    el("rain-last24").textContent = fmt(r.rainLast24h, 1) + " mm";
    el("rain-next24").textContent = fmt(r.rainNext24h, 1) + " mm";
    el("rain-next72").textContent = fmt(r.rainNext72h, 1) + " mm";
    el("temp-now").textContent = r.hasTemp && r.tempNowC !== null ? fmt(r.tempNowC, 1) + " °C" : "–";
    el("temp-range24").textContent = r.hasTemp && r.tempMin24h !== null && r.tempMax24h !== null
      ? fmt(r.tempMin24h, 1) + "–" + fmt(r.tempMax24h, 1) + " °C"
      : "–";
    el("rain-elev-badge").textContent = r.elevationM !== null ? ("NWP " + Math.round(r.elevationM) + " m") : "NWP raw";
    el("rain-dem-badge").textContent = r.demElevM !== null ? ("DEM " + Math.round(r.demElevM) + " m") : "DEM –";
    el("rain-basic-badge").textContent = t("24 ชม. หน้า: ", "Next 24h: ") + classifyRain24h(r.rainNext24h);

    var dark = document.documentElement.classList.contains("dark");
    var txt = dark ? "#cbd5e1" : "#334155";
    var grid = dark ? "#1f2937" : "#e2e8f0";
    var labels = r.times.map(function (ts) { return ts.slice(5, 16).replace("T", " "); });
    var isExpert = state.viewMode === "expert";

    var rainSeries = [];
    if (isExpert) {
      rainSeries = CFG.FORECAST_MODELS.map(function (m) {
        return { name: m.label, type: "line", data: r.byModel[m.id] || [], showSymbol: false, lineStyle: { width: 1.5, color: m.color }, itemStyle: { color: m.color } };
      });
    }
    rainSeries.push({ name: isExpert ? t("เฉลี่ย 4 โมเดล", "4-Model Mean") : t("ฝนเฉลี่ย (mm/h)", "Rain (mm/h)"), type: "bar", data: r.mean, itemStyle: { color: isExpert ? "rgba(11,79,140,0.32)" : "#0284c7" } });

    if (!chartRain) chartRain = echarts.init(el("chart-rain"));
    chartRain.setOption({
      animation: false,
      tooltip: { trigger: "axis" },
      legend: { top: 0, textStyle: { color: txt, fontSize: 10.5 } },
      grid: { left: 44, right: 16, top: isExpert ? 52 : 34, bottom: 24 },
      xAxis: { type: "category", data: labels, axisLabel: { color: txt, fontSize: 10, interval: 23 } },
      yAxis: { type: "value", name: "mm/h", nameGap: 8, nameTextStyle: { color: txt, align: "left", padding: [0, 0, 2, -18] }, axisLabel: { color: txt, fontSize: 10 }, splitLine: { lineStyle: { color: grid } } },
      series: rainSeries
    }, true);

    var tempSeries = [];
    if (isExpert) {
      tempSeries = CFG.FORECAST_MODELS.map(function (m) {
        return { name: m.label, type: "line", data: r.tempByModel[m.id] || [], showSymbol: false, smooth: true, lineStyle: { width: 1.5, color: m.color }, itemStyle: { color: m.color } };
      });
    }
    tempSeries.push({
      name: isExpert ? t("เฉลี่ย 4 โมเดล", "4-Model Mean") : t("อุณหภูมิเฉลี่ย (°C)", "Temp (°C)"),
      type: "line",
      data: r.tempMean || [],
      showSymbol: false,
      smooth: true,
      lineStyle: { width: 2.3, type: isExpert ? "dashed" : "solid", color: isExpert ? (dark ? "#f8fafc" : "#0f172a") : "#d97706" },
      itemStyle: { color: isExpert ? (dark ? "#f8fafc" : "#0f172a") : "#d97706" }
    });

    if (!chartTemp) chartTemp = echarts.init(el("chart-temp"));
    chartTemp.setOption({
      animation: false,
      tooltip: { trigger: "axis" },
      legend: { top: 0, textStyle: { color: txt, fontSize: 10.5 } },
      grid: { left: 44, right: 16, top: isExpert ? 54 : 34, bottom: 24 },
      xAxis: { type: "category", data: labels, axisLabel: { color: txt, fontSize: 10, interval: 23 } },
      yAxis: {
        type: "value",
        scale: true,
        name: "°C",
        nameGap: 8,
        nameTextStyle: { color: txt, align: "left", padding: [0, 0, 2, -14] },
        axisLabel: { color: txt, fontSize: 10 },
        splitLine: { lineStyle: { color: grid } }
      },
      series: tempSeries
    }, true);

    var tbl = '<table><thead><tr><th>Time (ICT)</th>';
    CFG.FORECAST_MODELS.forEach(function (m) { tbl += '<th class="num">R ' + m.label.split(" ")[0] + '</th>'; });
    tbl += '<th class="num">R Mean</th>';
    CFG.FORECAST_MODELS.forEach(function (m) { tbl += '<th class="num">T ' + m.label.split(" ")[0] + '</th>'; });
    tbl += '<th class="num">T Mean</th></tr></thead><tbody>';
    for (var i = Math.max(0, r.nowIdx - 6); i < Math.min(r.times.length, r.nowIdx + 48); i++) {
      tbl += '<tr><td class="mono">' + r.times[i].replace("T", " ") + '</td>';
      CFG.FORECAST_MODELS.forEach(function (m) { tbl += '<td class="num">' + fmt(r.byModel[m.id][i], 2) + '</td>'; });
      tbl += '<td class="num"><strong>' + fmt(r.mean[i], 2) + '</strong></td>';
      CFG.FORECAST_MODELS.forEach(function (m) { tbl += '<td class="num">' + fmt((r.tempByModel[m.id] || [])[i], 1) + '</td>'; });
      tbl += '<td class="num"><strong>' + fmt((r.tempMean || [])[i], 1) + '</strong></td></tr>';
    }
    el("wrap-rain-tbl").innerHTML = tbl + '</tbody></table>';
  }

  function renderGlofasCard() {
    var b = getBasin(state.selectedBasinId);
    if (state.viewMode !== "expert" || !b.glofas_point) {
      el("card-glofas").classList.add("hidden");
      return;
    }
    el("card-glofas").classList.remove("hidden");
    var g = state.glofasData;
    var ens = state.ensembleData;
    el("lbl-glofas-title").textContent = t("อัตราการไหล GloFAS v4.0 — ", "GloFAS v4.0 Discharge — ") + t(b.glofas_point.label_th, b.glofas_point.label_en);
    if (!g) { el("glofas-narrative").textContent = t("กำลังโหลด...", "Loading..."); return; }

    var sBadge = g.surgeRatio >= 2.0 ? "alarm" : g.surgeRatio >= 1.4 ? "watch" : "normal";
    el("glofas-badge").className = "badge " + sBadge;
    el("glofas-badge").textContent = g.surgeRatio ? (g.surgeRatio + "× baseline") : "Normal";
    var ensMsg = ens ? (" • Ensemble (" + ens.memberCount + " members) loaded") : "";
    el("glofas-narrative").textContent = t(
      "ฐาน 5 วัน: " + fmt(g.baseMean, 1) + " m³/s • พยากรณ์สูงสุด 14 วัน (mean): " + fmt(g.peakMean, 1) + " m³/s (" + (g.peakDay || "–") + ") • พิกัดกริดจริง (" + g.snappedLat.toFixed(3) + ", " + g.snappedLon.toFixed(3) + ")" + ensMsg,
      "5d baseline: " + fmt(g.baseMean, 1) + " m³/s • 14d peak mean: " + fmt(g.peakMean, 1) + " m³/s (" + (g.peakDay || "–") + ") • Grid (" + g.snappedLat.toFixed(3) + ", " + g.snappedLon.toFixed(3) + ")" + ensMsg
    );

    var dark = document.documentElement.classList.contains("dark");
    var txt = dark ? "#cbd5e1" : "#334155";
    var grid = dark ? "#1f2937" : "#e2e8f0";
    var days = g.times.map(function (d) { return d.slice(5); });
    var series = [
      { name: "Mean (m³/s)", type: "line", data: g.mean, lineStyle: { width: 2.3, color: "#0b4f8c" }, itemStyle: { color: "#0b4f8c" } },
      { name: "p75", type: "line", data: g.p75, showSymbol: false, lineStyle: { width: 1.2, type: "dashed", color: "#0284c7" } },
      { name: "p25", type: "line", data: g.p25, showSymbol: false, lineStyle: { width: 1.2, type: "dashed", color: "#64748b" } }
    ];
    if (ens && ens.p90) {
      series.push({ name: "Ens p90 (51)", type: "line", data: ens.p90, showSymbol: false, lineStyle: { width: 1.6, color: "#d97706" } });
      series.push({ name: "Ens p10 (51)", type: "line", data: ens.p10, showSymbol: false, lineStyle: { width: 1.2, type: "dotted", color: "#94a3b8" } });
    }
    if (!chartGlofas) chartGlofas = echarts.init(el("chart-glofas"));
    chartGlofas.setOption({
      animation: false,
      tooltip: { trigger: "axis" },
      legend: { top: 0, textStyle: { color: txt, fontSize: 10.5 } },
      grid: { left: 48, right: 16, top: 38, bottom: 26 },
      xAxis: { type: "category", data: days, axisLabel: { color: txt, fontSize: 10 } },
      yAxis: { type: "value", name: "m³/s", nameTextStyle: { color: txt }, axisLabel: { color: txt, fontSize: 10 }, splitLine: { lineStyle: { color: grid } } },
      series: series
    }, true);

    var tbl = '<table><thead><tr><th>Date</th><th class="num">Mean</th><th class="num">p25</th><th class="num">p75</th><th class="num">Max</th></tr></thead><tbody>';
    g.times.forEach(function (d, i) {
      tbl += '<tr><td class="mono">' + d + '</td><td class="num">' + fmt(g.mean[i], 1) + '</td><td class="num">' + fmt(g.p25[i], 1) + '</td><td class="num">' + fmt(g.p75[i], 1) + '</td><td class="num">' + fmt(g.max[i], 1) + '</td></tr>';
    });
    el("wrap-glofas-tbl").innerHTML = tbl + '</tbody></table>';
  }

  function setRainPoint(lat, lon, labelTh, labelEn) {
    state.rainPoint = { lat: lat, lon: lon, label_th: labelTh, label_en: labelEn };
    rainPinMarker.setLatLng([lat, lon]);
    el("rain-coord-badge").textContent = "Loading…";
    API.fetchSinglePointRain(lat, lon).then(function (data) {
      state.rainData = data;
      renderRainCard();
    }).catch(function (err) {
      el("rain-coord-badge").textContent = "Rain error: " + err.message;
    });
  }

  function updateDamWarningText(b) {
    var isExpert = state.viewMode === "expert";
    el("dam-warning").textContent = isExpert
      ? ("⚠ " + t(b.dam_note_th, b.dam_note_en))
      : t(
          "⚠ หมายเหตุ: มีเขื่อนอยู่ด้านบน เว็บนี้ไม่ทราบเวลาเขื่อนปล่อยน้ำจริง โปรดติดตามประกาศทางการร่วมด้วยค่ะ",
          "⚠ Note: Upstream dams regulate river flow. Live release schedules are unavailable — follow official announcements."
        );
  }

  function selectBasin(basinId, opts) {
    opts = opts || {};
    state.selectedBasinId = basinId;
    state.ensembleData = null;
    state.glofasData = null;
    var b = getBasin(basinId);

    renderBasinRibbon();
    basinGeoLayer.setStyle(styleBasinFeature);

    el("basin-title").textContent = t(b.name_th, b.name_en);
    el("basin-badge").textContent = Number(b.area_km2 || 0).toLocaleString() + " km²";
    el("basin-sub").textContent = t(b.sub_th, b.sub_en);
    updateDamWarningText(b);

    if (b.default_mrc && !opts.keepMrc) {
      state.selectedMrcEnum = b.default_mrc;
      el("sel-mrc-station").value = b.default_mrc;
      renderMrcCard();
      renderMrcMarkersAndTable();
    }

    // Zoom map to matching HydroBASINS polygons
    if (!opts.skipFit) {
      if (basinId === "all") {
        map.setView([17.9, 103.5], 6);
      } else {
        var bounds = L.latLngBounds([]);
        basinGeoLayer.eachLayer(function (l) {
          if (l.feature && l.feature.properties && l.feature.properties.group_id === basinId) {
            bounds.extend(l.getBounds());
          }
        });
        if (bounds.isValid()) map.fitBounds(bounds.pad(0.18));
      }
    }

    // Single-point rainfall & 2m temp update
    if (!opts.skipRain) {
      setRainPoint(b.rain_point.lat, b.rain_point.lon, b.rain_point.label_th, b.rain_point.label_en);
    }

    // Sync selected-basin areal mean bar (DO NOT auto-fetch Open-Meteo — wait for button click!)
    syncBasinMeanPanel();

    // GloFAS discharge update (only show card in expert mode)
    if (b.glofas_point) {
      if (state.viewMode === "expert") {
        el("card-glofas").classList.remove("hidden");
        el("btn-load-ens").disabled = false;
        el("btn-load-ens").textContent = t("โหลด Ensemble 51 สมาชิก", "Load 51-member Ensemble");
        renderGlofasCard();
      } else {
        el("card-glofas").classList.add("hidden");
      }
      API.fetchGloFasSummary(b.glofas_point.lat, b.glofas_point.lon).then(function (g) {
        state.glofasData = g;
        renderGlofasCard();
      }).catch(function (err) {
        el("glofas-narrative").textContent = "GloFAS error: " + err.message;
      });
    } else {
      el("card-glofas").classList.add("hidden");
    }
  }

  // ===== FIXED P0 EXPORTERS (Point CSV + Polygon Areal/Grid CSV) =====
  function downloadCsv(lines, filename) {
    var blob = new Blob(["\uFEFF" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function slugify(str) {
    return String(str || "laos").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "point";
  }

  function exportPointCsv() {
    if (!state.rainData) return;
    var r = state.rainData;
    var ids = CFG.FORECAST_MODELS.map(function (m) { return m.id; });
    var header = ["time_ict", "lat", "lon", "dem_elev_m"]
      .concat(ids.map(function (id) { return "rain_" + id + "_mm"; }))
      .concat(["rain_mean_mm"])
      .concat(ids.map(function (id) { return "temp2m_" + id + "_c"; }))
      .concat(["temp2m_mean_c"]);
    var lines = [header.join(",")];
    for (var i = 0; i < r.times.length; i++) {
      var row = [r.times[i], r.lat.toFixed(4), r.lon.toFixed(4), r.demElevM !== null ? r.demElevM : ""];
      ids.forEach(function (id) { row.push(typeof r.byModel[id][i] === "number" ? r.byModel[id][i] : ""); });
      row.push(r.mean[i] !== null ? r.mean[i] : "");
      ids.forEach(function (id) {
        var tv = (r.tempByModel && r.tempByModel[id]) ? r.tempByModel[id][i] : null;
        row.push(typeof tv === "number" ? tv : "");
      });
      row.push(r.tempMean && r.tempMean[i] !== null ? r.tempMean[i] : "");
      lines.push(row.join(","));
    }
    var ts = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 16).replace(/[-:T]/g, "");
    var slug = slugify(state.selectedBasinId); // FIXED P0: previously undefined provSlug!
    downloadCsv(lines, "laos_point_rain_temp_" + slug + "_" + ts + ".csv");
  }

  // ===== Selected HydroBASINS L6 Polygon Areal Mean (<=50 pt ray-cast, cached per basin) =====
  function pointInRing(pt, ring) {
    var x = pt[0], y = pt[1], inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }

  function samplePolygonInterior(geojson, maxPts) {
    var rings = [];
    (geojson.features || []).forEach(function (f) {
      var g = f.geometry; if (!g) return;
      if (g.type === "Polygon") rings.push(g.coordinates[0]);
      else if (g.type === "MultiPolygon") g.coordinates.forEach(function (p) { rings.push(p[0]); });
    });
    if (!rings.length) return [];
    var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    rings.forEach(function (ring) {
      ring.forEach(function (p) {
        if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
      });
    });
    var step = 0.08, pts = [];
    for (var iter = 0; iter < 10; iter++) {
      pts = [];
      for (var lat = minY + step * 0.5; lat <= maxY; lat += step) {
        for (var lon = minX + step * 0.5; lon <= maxX; lon += step) {
          if (rings.some(function (r) { return pointInRing([lon, lat], r); })) {
            pts.push({ lat: Number(lat.toFixed(4)), lon: Number(lon.toFixed(4)) });
          }
        }
      }
      if (pts.length <= maxPts) break;
      step *= 1.35;
    }
    if (!pts.length) pts.push({ lat: Number(((minY + maxY) / 2).toFixed(4)), lon: Number(((minX + maxX) / 2).toFixed(4)) });
    return pts.map(function (p, i) { return { id: "P" + String(i + 1).padStart(2, "0"), lat: p.lat, lon: p.lon }; });
  }

  function getSelectedBasinGeo(basinId) {
    if (!basinId || basinId === "all") return { features: [], areaKm2: 0, subNames: [] };
    var feats = (BASINS_GEO.features || []).filter(function (f) {
      return f.properties && f.properties.group_id === basinId;
    });
    var area = 0, subs = [];
    feats.forEach(function (f) {
      area += Number((f.properties && f.properties.sub_area_km2) || 0);
      if (f.properties && f.properties.sub_name) subs.push(f.properties.sub_name);
    });
    return { features: feats, areaKm2: area, subNames: subs };
  }

  function buildBasinCaveat(basinId, geoInfo) {
    var parts = [];
    if (basinId === "mekong_main") {
      parts.push(t(
        "ขอบเขตแนวลำน้ำโขงช่วงเชียงแสน–สตึงแตรงเท่านั้น (ไม่รวมพื้นที่ต้นน้ำในจีน/เมียนมา)",
        "Mainstem corridor (Chiang Saen–Stung Treng) only — excludes upstream China/Myanmar."
      ));
    } else if (basinId === "nam_suong_khan") {
      parts.push(t(
        "ไฟล์ Polygon ปัจจุบันมีเฉพาะ Nam Suong (6,587 km²) — ยังขาด Nam Khan",
        "Polygon file currently covers Nam Suong (6,587 km²) only — Nam Khan missing."
      ));
    } else if (basinId === "nam_ma") {
      parts.push(t(
        "ไฟล์ Polygon ปัจจุบันมีเฉพาะ Nam Sam (7,693 km²) ของลุ่มน้ำม้าฝั่งลาว",
        "Polygon file currently covers Nam Sam (7,693 km²) only."
      ));
    }
    parts.push(t(
      "HydroBASINS L6 ครอบคลุมทั้งลุ่มน้ำย่อย (ต่างจากพื้นที่รับน้ำต้นน้ำเหนือจุด GloFAS เล็กน้อย)",
      "HydroBASINS L6 covers the full sub-basin (slightly differs from exact upstream area above the GloFAS pixel)."
    ));
    return "⚠ " + parts.join(" • ");
  }

  function computeBasinSummary(res) {
    if (!res || !res.length) return null;
    var ids = CFG.FORECAST_MODELS.map(function (m) { return m.id; });
    var times = res[0].times || [];
    var ictNow = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 13) + ":00";
    var nowIdx = -1;
    for (var ti = 0; ti < times.length; ti++) {
      if (times[ti] >= ictNow) { nowIdx = ti; break; }
    }
    if (nowIdx < 0) nowIdx = 0;

    function hourlyArealMean(idx, field) {
      var mSum = 0, mCnt = 0;
      ids.forEach(function (id) {
        var s = 0, c = 0;
        res.forEach(function (p) {
          var v = p[field][id][idx];
          if (typeof v === "number" && isFinite(v)) { s += v; c++; }
        });
        if (c) { mSum += s / c; mCnt++; }
      });
      return mCnt ? mSum / mCnt : null;
    }

    var r24 = 0, r72 = 0, tMin = null, tMax = null;
    for (var k = nowIdx; k < Math.min(times.length, nowIdx + 72); k++) {
      var rm = hourlyArealMean(k, "rainByModel");
      if (rm !== null) {
        if (k < nowIdx + 24) r24 += rm;
        r72 += rm;
      }
      if (k < nowIdx + 24) {
        var tm = hourlyArealMean(k, "tempByModel");
        if (tm !== null) {
          if (tMin === null || tm < tMin) tMin = tm;
          if (tMax === null || tm > tMax) tMax = tm;
        }
      }
    }
    var elevs = res.map(function (p) { return p.demElevM; }).filter(function (v) { return typeof v === "number" && isFinite(v); });
    var eMin = elevs.length ? Math.round(Math.min.apply(null, elevs)) : null;
    var eMax = elevs.length ? Math.round(Math.max.apply(null, elevs)) : null;
    return {
      r24: Number(r24.toFixed(1)),
      r72: Number(r72.toFixed(1)),
      tMin: tMin !== null ? Number(tMin.toFixed(1)) : null,
      tMax: tMax !== null ? Number(tMax.toFixed(1)) : null,
      pts: res.length,
      eMin: eMin,
      eMax: eMax
    };
  }

  function renderSampleDots(pts) {
    userDotsLayer.clearLayers();
    (pts || []).forEach(function (p) {
      L.circleMarker([p.lat, p.lon], {
        radius: 3.5, color: "#fff", weight: 1, fillColor: "#d946ef", fillOpacity: 0.9
      }).addTo(userDotsLayer);
    });
  }

  function syncBasinMeanPanel() {
    var bid = state.selectedBasinId;
    var b = getBasin(bid);
    var geoInfo = getSelectedBasinGeo(bid);
    var cached = state.basinMeanCache[bid] || null;
    var isLoading = state.basinMeanLoadingId === bid;

    userDotsLayer.clearLayers();

    if (bid === "all") {
      el("bm-target-badge").textContent = t("กรุณาเลือกลุ่มน้ำย่อย", "Select a sub-basin");
      el("btn-bm-fetch").disabled = true;
      el("btn-csv-areal").disabled = true;
      el("btn-csv-grid").disabled = true;
      el("btn-bm-clear").classList.add("hidden");
      el("bm-summary").classList.add("hidden");
      el("bm-status").textContent = t(
        "คลิกเลือกลุ่มน้ำย่อยจากแถบด้านบน หรือคลิก Polygon บนแผนที่ เพื่อคำนวณค่าเฉลี่ยทั้งลุ่มน้ำ",
        "Click a sub-basin card above or a polygon on the map to compute its areal mean."
      );
      return;
    }

    if (!geoInfo.features.length) {
      el("bm-target-badge").textContent = t(b.name_th, b.name_en);
      el("btn-bm-fetch").disabled = true;
      el("btn-csv-areal").disabled = true;
      el("btn-csv-grid").disabled = true;
      el("btn-bm-clear").classList.add("hidden");
      el("bm-summary").classList.add("hidden");
      el("bm-status").textContent = t(
        "⚠ ยังไม่มีขอบเขต Polygon สำหรับ " + b.name_th + " ใน laos_basins.geojson (ใช้พยากรณ์จุดเดียวด้านขวาได้ตามปกติ)",
        "⚠ No HydroBASINS polygon for " + b.name_en + " in laos_basins.geojson yet (use the single-point card)."
      );
      return;
    }

    el("bm-target-badge").textContent = t(b.name_th, b.name_en) + " • " + geoInfo.areaKm2.toLocaleString() + " km²";
    el("btn-bm-fetch").disabled = isLoading;

    if (cached && cached.results && cached.results.length) {
      renderSampleDots(cached.pts);
      var sum = cached.summary;
      el("bm-val-r24").textContent = fmt(sum.r24, 1) + " mm";
      el("bm-val-r72").textContent = fmt(sum.r72, 1) + " mm";
      el("bm-val-temp").textContent = sum.tMin !== null && sum.tMax !== null
        ? fmt(sum.tMin, 1) + "–" + fmt(sum.tMax, 1) + " °C"
        : "–";
      el("bm-val-pts").textContent = sum.pts + " pts" + (sum.eMin !== null ? (" / " + sum.eMin + "–" + sum.eMax + "m") : "");
      el("bm-caveat").textContent = buildBasinCaveat(bid, geoInfo);
      el("bm-summary").classList.remove("hidden");
      el("btn-csv-areal").disabled = false;
      el("btn-csv-grid").disabled = false;
      el("btn-bm-clear").classList.remove("hidden");
      el("bm-status").textContent = t(
        "พร้อมใช้งาน (" + sum.pts + " จุดกริด • ดึงเมื่อ " + cached.fetchedAt + " • ใช้แคชไม่กินโควตาเพิ่ม)",
        "Ready (" + sum.pts + " grid pts • fetched " + cached.fetchedAt + " • cached)"
      );
    } else {
      el("bm-summary").classList.add("hidden");
      el("btn-csv-areal").disabled = true;
      el("btn-csv-grid").disabled = true;
      el("btn-bm-clear").classList.add("hidden");
      if (isLoading) {
        el("bm-status").textContent = t("กำลังดึงฝน+อุณหภูมิทั้งลุ่มน้ำจาก Open-Meteo…", "Fetching basin rain+temp from Open-Meteo…");
      } else {
        var extraNote = "";
        if (bid === "nam_suong_khan") extraNote = t(" (เฉพาะ Nam Suong)", " (Nam Suong only)");
        else if (bid === "nam_ma") extraNote = t(" (เฉพาะ Nam Sam)", " (Nam Sam only)");
        el("bm-status").textContent = t(
          "กดปุ่ม 'คำนวณค่าเฉลี่ยลุ่มน้ำนี้' เพื่อสุ่มจุดกริด (≤50 จุด) และดึงฝน+อุณหภูมิ 4 โมเดล" + extraNote,
          "Click 'Compute Basin Mean' to sample ≤50 interior pts & fetch 4-model rain+temp" + extraNote
        );
      }
    }
  }

  function fetchSelectedBasinMean() {
    var bid = state.selectedBasinId;
    var geoInfo = getSelectedBasinGeo(bid);
    if (!geoInfo.features.length) return;
    var fc = { type: "FeatureCollection", features: geoInfo.features };
    var pts = samplePolygonInterior(fc, 50);
    if (!pts.length) {
      el("bm-status").textContent = t("ไม่พบจุดสุ่มภายใน Polygon", "No interior sample points found.");
      return;
    }
    state.basinMeanLoadingId = bid;
    renderSampleDots(pts);
    el("btn-bm-fetch").disabled = true;
    el("bm-status").textContent = t(
      "กำลังดึง " + pts.length + " จุดกริด (ฝน+อุณหภูมิ 4 โมเดล)…",
      "Fetching " + pts.length + " grid pts (4-model rain+temp)…"
    );
    API.fetchPolygonRainAndTemp(pts).then(function (res) {
      var nowIct = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(11, 16) + " ICT";
      state.basinMeanCache[bid] = {
        pts: pts,
        results: res,
        summary: computeBasinSummary(res),
        fetchedAt: nowIct
      };
      state.basinMeanLoadingId = null;
      if (state.selectedBasinId === bid) syncBasinMeanPanel();
    }).catch(function (err) {
      state.basinMeanLoadingId = null;
      if (state.selectedBasinId === bid) {
        el("btn-bm-fetch").disabled = false;
        el("bm-status").textContent = "Fetch error: " + err.message;
      }
    });
  }

  function exportPolygonArealCsv() {
    var cached = state.basinMeanCache[state.selectedBasinId];
    var res = cached && cached.results;
    if (!res || !res.length) return;
    var ids = CFG.FORECAST_MODELS.map(function (m) { return m.id; });
    var times = res[0].times || [];
    var header = ["time_ict"].concat(ids.map(function (i) { return "rain_" + i + "_mm"; }))
      .concat(["rain_mean_mm"])
      .concat(ids.map(function (i) { return "temp2m_" + i + "_c"; }))
      .concat(["temp2m_mean_c"]);
    var lines = [header.join(",")];
    times.forEach(function (ts, ti) {
      var row = [ts], rAll = [], tAll = [];
      ids.forEach(function (id) {
        var s = 0, c = 0;
        res.forEach(function (p) { var v = p.rainByModel[id][ti]; if (typeof v === "number" && isFinite(v)) { s += v; c++; } });
        var m = c ? Number((s / c).toFixed(3)) : null;
        if (m !== null) rAll.push(m);
        row.push(m !== null ? m : "");
      });
      row.push(rAll.length ? (rAll.reduce(function (a, b) { return a + b; }, 0) / rAll.length).toFixed(3) : "");
      ids.forEach(function (id) {
        var s = 0, c = 0;
        res.forEach(function (p) { var v = p.tempByModel[id][ti]; if (typeof v === "number" && isFinite(v)) { s += v; c++; } });
        var m = c ? Number((s / c).toFixed(2)) : null;
        if (m !== null) tAll.push(m);
        row.push(m !== null ? m : "");
      });
      row.push(tAll.length ? (tAll.reduce(function (a, b) { return a + b; }, 0) / tAll.length).toFixed(2) : "");
      lines.push(row.join(","));
    });
    var tsStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 16).replace(/[-:T]/g, "");
    downloadCsv(lines, "laos_basin_mean_" + slugify(state.selectedBasinId) + "_" + tsStr + ".csv");
  }

  function exportPolygonGridCsv() {
    var cached = state.basinMeanCache[state.selectedBasinId];
    var res = cached && cached.results;
    if (!res || !res.length) return;
    var ids = CFG.FORECAST_MODELS.map(function (m) { return m.id; });
    var header = ["basin_id", "point_id", "req_lat", "req_lon", "snap_lat", "snap_lon", "dem_elev_m", "time_ict"]
      .concat(ids.map(function (i) { return "rain_" + i + "_mm"; }))
      .concat(ids.map(function (i) { return "temp2m_" + i + "_c"; }));
    var lines = [header.join(",")];
    res.forEach(function (p) {
      (p.times || []).forEach(function (ts, ti) {
        var row = [state.selectedBasinId, p.pointId, p.reqLat, p.reqLon, p.snapLat, p.snapLon, p.demElevM !== null ? p.demElevM : "", ts];
        ids.forEach(function (id) { var v = p.rainByModel[id][ti]; row.push(typeof v === "number" ? v : ""); });
        ids.forEach(function (id) { var v = p.tempByModel[id][ti]; row.push(typeof v === "number" ? v : ""); });
        lines.push(row.join(","));
      });
    });
    var tsStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 16).replace(/[-:T]/g, "");
    downloadCsv(lines, "laos_basin_grid_" + slugify(state.selectedBasinId) + "_" + tsStr + ".csv");
  }

  // ===== Citizen Group A (#2 GPS/Search, #3 Share, #6 localStorage Favorite) =====
  function haversineKm(lat1, lon1, lat2, lon2) {
    var R = 6371;
    var dLat = (lat2 - lat1) * Math.PI / 180;
    var dLon = (lon2 - lon1) * Math.PI / 180;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function findNearestMrc(lat, lon) {
    var list = (state.mrcData && state.mrcData.stations) || [];
    var best = null, bestKm = 1e9;
    list.forEach(function (s) {
      var km = haversineKm(lat, lon, s.lat, s.lon);
      if (km < bestKm) { bestKm = km; best = s; }
    });
    return best ? { station: best, distKm: bestKm } : null;
  }

  function populatePlaceDatalist() {
    var dl = el("place-list");
    dl.innerHTML = "";
    var seen = {};
    (CFG.QUICK_PLACES || []).forEach(function (p) {
      var key = p.name_th;
      if (seen[key]) return;
      seen[key] = true;
      var opt = document.createElement("option");
      opt.value = t(p.name_th, p.name_en);
      dl.appendChild(opt);
    });
  }

  function focusUserLocation(lat, lon, labelTh, labelEn, basinHint) {
    if (basinHint && basinHint !== state.selectedBasinId) {
      state.selectedBasinId = basinHint;
      renderBasinRibbon();
      basinGeoLayer.setStyle(styleBasinFeature);
      var b = getBasin(basinHint);
      el("basin-title").textContent = t(b.name_th, b.name_en);
      el("basin-badge").textContent = Number(b.area_km2 || 0).toLocaleString() + " km²";
      el("basin-sub").textContent = t(b.sub_th, b.sub_en);
      updateDamWarningText(b);
      syncBasinMeanPanel();
      if (b.glofas_point && state.viewMode === "expert") {
        state.glofasData = null; state.ensembleData = null;
        el("card-glofas").classList.remove("hidden");
        renderGlofasCard();
        API.fetchGloFasSummary(b.glofas_point.lat, b.glofas_point.lon).then(function (g) {
          state.glofasData = g; renderGlofasCard();
        }).catch(function (err) { el("glofas-narrative").textContent = "GloFAS error: " + err.message; });
      }
    }
    setRainPoint(lat, lon, labelTh, labelEn);
    var near = findNearestMrc(lat, lon);
    if (near) {
      state.selectedMrcEnum = near.station.enum;
      el("sel-mrc-station").value = near.station.enum;
      renderMrcCard();
      renderMrcMarkersAndTable();
      el("citizen-status").textContent = t(
        "📍 กำลังดู " + labelTh + " • ใกล้สถานี MRC " + near.station.name_th + " (" + near.station.country + ") มากที่สุด ~" + near.distKm.toFixed(1) + " กม.",
        "📍 Focused on " + labelEn + " • Nearest MRC station: " + near.station.name_en + " (" + near.station.country + ", ~" + near.distKm.toFixed(1) + " km)"
      );
    }
    map.setView([lat, lon], 8);
  }

  function handleGpsLocate() {
    if (!navigator.geolocation) {
      el("citizen-status").textContent = t("เบราว์เซอร์นี้ไม่รองรับ GPS", "Geolocation is not supported by this browser.");
      return;
    }
    el("citizen-status").textContent = t("กำลังค้นหาพิกัด GPS…", "Finding your GPS location…");
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        focusUserLocation(pos.coords.latitude, pos.coords.longitude, "ตำแหน่ง GPS ของฉัน", "My GPS Location", null);
      },
      function (err) {
        var msg = t("ไม่สามารถดึงพิกัด GPS ได้ — ลองพิมพ์ค้นหาชื่อเมืองแทนนะคะ", "Could not get GPS location — try searching a city instead.");
        if (err && err.code === 1) msg = t("ไม่ได้รับอนุญาตให้เข้าถึง GPS — กดอนุญาตในเบราว์เซอร์หรือค้นหาชื่อเมืองแทนนะคะ", "GPS permission denied — allow location or search a city name.");
        el("citizen-status").textContent = msg;
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  }

  function handlePlaceSearch() {
    var q = (el("inp-place").value || "").trim().toLowerCase();
    if (!q) return;
    var places = CFG.QUICK_PLACES || [];
    var hit = places.find(function (p) {
      return p.name_th.toLowerCase() === q || p.name_en.toLowerCase() === q;
    }) || places.find(function (p) {
      return p.name_th.toLowerCase().indexOf(q) !== -1 || p.name_en.toLowerCase().indexOf(q) !== -1;
    });
    if (!hit) {
      el("citizen-status").textContent = t(
        "ไม่พบ '" + el("inp-place").value + "' — ลองเลือกจากรายการที่เด้งขึ้นมาหรือกดจิ้มบนแผนที่ได้ค่ะ",
        "Place not found — pick from the dropdown list or click the map."
      );
      return;
    }
    focusUserLocation(hit.lat, hit.lon, hit.name_th, hit.name_en, hit.basin || null);
  }

  function loadHomeFavorite() {
    try {
      var raw = localStorage.getItem(HOME_STORAGE_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      return (obj && obj.rainPoint && typeof obj.rainPoint.lat === "number") ? obj : null;
    } catch (_) { return null; }
  }

  function syncHomeButtons() {
    var has = Boolean(state.homeFav);
    el("btn-home-go").classList.toggle("hidden", !has);
    el("btn-home-clear").classList.toggle("hidden", !has);
    if (has) {
      el("lbl-home-go").textContent = t("ไปบ้านฉัน (", "Home (") + t(state.homeFav.label_th, state.homeFav.label_en) + ")";
    }
  }

  function saveCurrentAsHome() {
    var s = getMrcStation(state.selectedMrcEnum);
    var fav = {
      rainPoint: {
        lat: state.rainPoint.lat,
        lon: state.rainPoint.lon,
        label_th: state.rainPoint.label_th,
        label_en: state.rainPoint.label_en
      },
      mrcEnum: s ? s.enum : state.selectedMrcEnum,
      basinId: state.selectedBasinId,
      label_th: state.rainPoint.label_th || (s ? s.name_th : "บ้านฉัน"),
      label_en: state.rainPoint.label_en || (s ? s.name_en : "My Home")
    };
    try {
      localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify(fav));
      state.homeFav = fav;
      syncHomeButtons();
      el("citizen-status").textContent = t(
        "⭐ บันทึก '" + fav.label_th + "' เป็นบ้านฉันเรียบร้อยแล้ว — เปิดเว็บครั้งหน้าจะเด้งมาดูจุดนี้ทันทีค่ะ",
        "⭐ Saved '" + fav.label_en + "' as My Home — next visit jumps right here."
      );
    } catch (_) {
      el("citizen-status").textContent = t("ไม่สามารถบันทึกลงเบราว์เซอร์ได้ (อาจเปิดโหมดไม่ระบุตัวตน)", "Could not save to browser storage.");
    }
  }

  function jumpToHome(isBoot) {
    var fav = state.homeFav;
    if (!fav) return;
    selectBasin(fav.basinId || "all", { keepMrc: true, skipRain: true, skipFit: true });
    if (fav.mrcEnum) {
      state.selectedMrcEnum = fav.mrcEnum;
      el("sel-mrc-station").value = fav.mrcEnum;
    }
    if (fav.rainPoint) {
      setRainPoint(fav.rainPoint.lat, fav.rainPoint.lon, fav.rainPoint.label_th, fav.rainPoint.label_en);
      map.setView([fav.rainPoint.lat, fav.rainPoint.lon], 8);
    }
    renderMrcCard();
    renderMrcMarkersAndTable();
    el("citizen-status").textContent = t(
      "🏠 กำลังดูบ้านฉัน: " + fav.label_th,
      "🏠 Viewing My Home: " + fav.label_en
    );
  }

  function clearHomeFavorite() {
    try { localStorage.removeItem(HOME_STORAGE_KEY); } catch (_) {}
    state.homeFav = null;
    syncHomeButtons();
    el("citizen-status").textContent = t("ลบจุดบ้านฉันออกจากเครื่องนี้แล้วค่ะ", "Removed saved Home location.");
  }

  function classifyRain24h(mm) {
    if (typeof mm !== "number" || !isFinite(mm)) return "–";
    if (mm < 0.5) return t("แทบไม่มีฝน", "Dry");
    if (mm < 10) return t("ฝนเล็กน้อย", "Light");
    if (mm < 35) return t("ฝนปานกลาง", "Moderate");
    if (mm < 90) return t("ฝนหนัก", "Heavy");
    return t("ฝนหนักมาก", "Very heavy");
  }

  function buildShareSummaryText() {
    var s = getMrcStation(state.selectedMrcEnum);
    var r = state.rainData;
    var p = state.rainPoint;
    var upd = (state.mrcData && (state.mrcData.updated_ict || state.mrcData.updated_utc)) || "";
    var lines = [];
    if (state.lang === "th") {
      lines.push("🌊 สรุประดับน้ำโขง & อากาศ (" + (upd || "ล่าสุด") + ")");
      if (s) {
        var inf = getMrcDeltaAndGap(s);
        var dTxt = inf.deltaM !== null ? (" (" + (inf.deltaM > 0 ? "▲ +" : inf.deltaM < 0 ? "▼ " : "→ ") + Math.round(inf.deltaM * 100) + " ซม. เทียบ " + formatShortDate(inf.prevDay) + ")") : "";
        var gTxt = inf.gapAlarm !== null ? (inf.gapAlarm >= 0 ? "ห่าง Alarm " + fmt(inf.gapAlarm, 2) + " ม." : "เกิน Alarm +" + fmt(Math.abs(inf.gapAlarm), 2) + " ม.!") : "";
        lines.push("• สถานี MRC " + s.name_th + " (" + s.country + "): " + fmt(s.latestActualM, 2) + " ม." + dTxt + " | " + gTxt);
        lines.push("• พยากรณ์สูงสุด 7 วัน: " + fmt(s.peakForecastM, 2) + " ม. (" + statusLabel(s.status) + ", " + fmt(s.pctOfAlarm, 0) + "% Alarm)");
      }
      if (r) {
        var tTxt = (r.hasTemp && r.tempMin24h !== null && r.tempMax24h !== null) ? (" • อุณหภูมิ " + fmt(r.tempMin24h, 1) + "–" + fmt(r.tempMax24h, 1) + " °C") : "";
        lines.push("• จุดฝน " + p.label_th + ": 24 ชม. หน้า " + fmt(r.rainNext24h, 1) + " มม. (" + classifyRain24h(r.rainNext24h) + ")" + tTxt);
      }
      lines.push("⚠ ใช้ดูประกอบเท่านั้น ไม่ใช่ประกาศเตือนภัยทางการ (หากทางการ/เขื่อนประกาศ ให้เชื่อทางการก่อนเสมอ)");
    } else {
      lines.push("🌊 Mekong & Weather Brief (" + (upd || "latest") + ")");
      if (s) {
        var infE = getMrcDeltaAndGap(s);
        var dE = infE.deltaM !== null ? (" (" + (infE.deltaM > 0 ? "+" : "") + Math.round(infE.deltaM * 100) + " cm vs " + formatShortDate(infE.prevDay) + ")") : "";
        var gE = infE.gapAlarm !== null ? (infE.gapAlarm >= 0 ? fmt(infE.gapAlarm, 2) + " m below Alarm" : "+" + fmt(Math.abs(infE.gapAlarm), 2) + " m OVER Alarm!") : "";
        lines.push("• MRC " + s.name_en + " (" + s.country + "): " + fmt(s.latestActualM, 2) + " m" + dE + " | " + gE);
        lines.push("• 7d Forecast Peak: " + fmt(s.peakForecastM, 2) + " m (" + statusLabel(s.status) + ", " + fmt(s.pctOfAlarm, 0) + "% Alarm)");
      }
      if (r) {
        var tE = (r.hasTemp && r.tempMin24h !== null && r.tempMax24h !== null) ? (" • Temp " + fmt(r.tempMin24h, 1) + "–" + fmt(r.tempMax24h, 1) + " °C") : "";
        lines.push("• Rain @ " + p.label_en + ": next 24h " + fmt(r.rainNext24h, 1) + " mm (" + classifyRain24h(r.rainNext24h) + ")" + tE);
      }
      lines.push("⚠ Informational screening aid only — follow official local warnings first.");
    }
    return lines.join("\n");
  }

  function openSharePanel() {
    var txt = buildShareSummaryText();
    el("share-text").value = txt;
    el("link-share-line").href = "https://line.me/R/msg/text/?" + encodeURIComponent(txt);
    el("share-copy-msg").textContent = "";
    el("share-panel").classList.remove("hidden");
    if (navigator.share && window.innerWidth <= 900) {
      navigator.share({ title: "Laos Hydromet Brief", text: txt }).catch(function () {});
    }
  }

  function copyShareText() {
    var txt = el("share-text").value || buildShareSummaryText();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () {
        el("share-copy-msg").textContent = t("✓ คัดลอกแล้ว — วางใน LINE / WhatsApp ได้เลยค่ะ", "✓ Copied — paste into LINE / WhatsApp.");
      }).catch(function () { fallbackCopy(); });
    } else {
      fallbackCopy();
    }
    function fallbackCopy() {
      el("share-text").select();
      try { document.execCommand("copy"); el("share-copy-msg").textContent = t("✓ คัดลอกแล้ว", "✓ Copied"); }
      catch (_) { el("share-copy-msg").textContent = t("กรุณาเลือกข้อความแล้วกดคัดลอกเอง", "Please select & copy manually."); }
    }
  }

  function setTmdPanelOpen(open) {
    var panel = el("tmd-panel");
    var ws = el("workspace-main");
    if (open && state.viewMode === "expert") {
      panel.classList.remove("hidden");
      ws.classList.add("tmd-expanded");
      loadTmdChartWithRollback();
    } else {
      panel.classList.add("hidden");
      ws.classList.remove("tmd-expanded");
    }
    setTimeout(function () {
      if (map) map.invalidateSize();
      if (chartMrc) chartMrc.resize();
      if (chartGlofas) chartGlofas.resize();
      if (chartRain) chartRain.resize();
      if (chartTemp) chartTemp.resize();
    }, 60);
  }

  function syncMrcOverviewTableVisibility() {
    var tbl = el("mrc-overview-table");
    var hint = el("lbl-table-hint");
    var btn = el("btn-toggle-mrc-overview");
    tbl.classList.toggle("hidden", state.mrcTableCollapsed);
    hint.classList.toggle("hidden", state.mrcTableCollapsed);
    btn.textContent = state.mrcTableCollapsed
      ? t("แสดงตาราง (13 สถานี)", "Show Table (13)")
      : t("ย่อตาราง", "Collapse");
  }

  function setViewMode(mode, persist) {
    state.viewMode = mode === "expert" ? "expert" : "basic";
    var isExpert = state.viewMode === "expert";
    document.body.classList.toggle("mode-expert", isExpert);
    document.body.classList.toggle("mode-basic", !isExpert);
    el("btn-mode-basic").classList.toggle("active", !isExpert);
    el("btn-mode-expert").classList.toggle("active", isExpert);
    state.mrcTableCollapsed = !isExpert;
    if (!isExpert) setTmdPanelOpen(false);
    if (persist) {
      try { localStorage.setItem(MODE_STORAGE_KEY, state.viewMode); } catch (_) {}
    }
    applyStaticLang();
    syncMrcOverviewTableVisibility();
    syncGibsLayer();
    setTimeout(function () {
      if (map) map.invalidateSize();
      if (chartMrc) chartMrc.resize();
      if (chartGlofas) chartGlofas.resize();
      if (chartRain) chartRain.resize();
      if (chartTemp) chartTemp.resize();
    }, 60);
  }

  function loadTmdChartWithRollback() {
    var seq = ++tmdLoadSeq;
    var candidates = API.getTmdSynopticCandidates(6);
    var img = el("tmd-img");
    var lbl = el("tmd-label");
    var st = el("tmd-status");
    var fullLink = el("link-tmd-full");
    var idx = 0;

    img.classList.remove("hidden");
    st.classList.add("hidden");

    function tryNext() {
      if (seq !== tmdLoadSeq) return;
      if (idx >= candidates.length) {
        img.classList.add("hidden");
        lbl.textContent = t("ไม่พบภาพล่าสุด", "Unavailable");
        st.textContent = t(
          "ไม่พบแผนที่อากาศ TMD ใน 6 รอบล่าสุด (36 ชม.) กรุณาเปิดหน้าเว็บไซต์ TMD ด้านขวาโดยตรง",
          "No TMD synoptic chart found across the last 6 slots (36h). Please open the TMD portal link."
        );
        st.classList.remove("hidden");
        return;
      }
      var cand = candidates[idx++];
      lbl.textContent = t("กำลังตรวจรอบ ", "Checking ") + cand.label + "…";
      img.onload = function () {
        if (seq !== tmdLoadSeq) return;
        lbl.textContent = cand.label + (idx > 1 ? t(" (รอบล่าสุดที่มี)", " (latest available)") : "");
        fullLink.href = cand.url;
        st.classList.add("hidden");
      };
      img.onerror = function () {
        if (seq !== tmdLoadSeq) return;
        tryNext();
      };
      img.src = cand.url;
    }

    tryNext();
  }

  function applyStaticLang() {
    var isExpert = state.viewMode === "expert";
    el("btn-mode-basic").textContent = t("ดูเร็ว", "Basic");
    el("btn-mode-expert").textContent = t("เชิงลึก", "Expert");
    el("ui-title").textContent = t("ระบบติดตามระดับน้ำโขง MRC & ลุ่มน้ำ สปป.ลาว", "Laos Hydromet & Mekong Flood Monitor");
    el("ui-header-note").textContent = isExpert
      ? t(
          "รวมระดับน้ำจริงและพยากรณ์ 7 วันของ MRC (ไทย–ลาว–กัมพูชา), ขอบเขตลุ่มน้ำจริง HydroBASINS L6, พยากรณ์ฝน & อุณหภูมิ 2 ม. 4 โมเดลแบบจุดเดียว, ค่าเฉลี่ยทั้งลุ่มน้ำ และ GloFAS v4.0 (Ensemble 51 สมาชิก)",
          "Official MRC water levels & 7-day forecasts (TH–LA–KH), HydroBASINS L6 polygons, single-point 4-model rain & 2m temp, selected-basin areal mean, and GloFAS v4.0 (on-demand 51-member ensemble)."
        )
      : t(
          "เช็กระดับน้ำโขง ฝน และอุณหภูมิใกล้บ้านคุณ • ใช้ดูประกอบเท่านั้น ไม่ใช่ประกาศเตือนภัยทางการ",
          "Check Mekong levels, rain, and temperature near you • Informational aid only, not an official warning."
        );
    el("lbl-basemap").textContent = t("แผนที่:", "Base map:");
    el("lbl-pick-rain").textContent = t("เลือกจุดฝนบนแผนที่", "Pick rain point");
    el("lbl-tmd").textContent = t("แผนที่อากาศ TMD", "TMD Chart");
    el("lbl-tmd-panel-title").textContent = t("แผนที่อากาศผิวพื้น (TMD Surface Synoptic Chart)", "TMD Surface Synoptic Chart");
    el("link-tmd-portal").textContent = t("↗ หน้า TMD", "↗ TMD Portal");
    el("link-tmd-full").title = t("คลิกเพื่อเปิดดูภาพขนาดเต็ม", "Click to open full-resolution chart");
    el("lbl-rain-pin").textContent = t("จุดพยากรณ์ฝน", "Rain focus point");
    el("map-hint").textContent = t("คลิกที่ขอบเขตลุ่มน้ำ หรือหมุดสถานี MRC เพื่อดูข้อมูล", "Click a basin polygon or MRC marker to inspect");
    el("lbl-bm-title").textContent = t("ค่าเฉลี่ยฝน & อุณหภูมิทั้งลุ่มน้ำที่เลือก (HydroBASINS L6):", "Selected-Basin Areal Mean (HydroBASINS L6):");
    el("btn-bm-fetch").textContent = t("คำนวณค่าเฉลี่ยลุ่มน้ำนี้", "Compute Basin Mean");
    el("btn-csv-areal").textContent = t("CSV เฉลี่ยลุ่มน้ำ", "Areal Mean CSV");
    el("btn-csv-grid").textContent = t("CSV รายจุดกริด", "Grid Points CSV");
    el("btn-bm-clear").textContent = t("ล้างผล", "Clear");
    el("lbl-bm-r24").textContent = t("ฝนเฉลี่ย 24 ชม. หน้า", "Mean Rain Next 24h");
    el("lbl-bm-r72").textContent = t("ฝนเฉลี่ย 3 วันหน้า", "Mean Rain Next 3d");
    el("lbl-bm-temp").textContent = t("อุณหภูมิ 24 ชม. (ต่ำ–สูง)", "24h Temp Min–Max");
    el("lbl-bm-pts").textContent = t("จุดกริด / DEM", "Grid Pts / DEM");
    el("link-mrc-portal").textContent = t("↗ ดูสถานีจิ่งหง (จีน) & เชียงกก บน MRC Portal", "↗ View Jinghong (China) & Chiang Kok on MRC Portal");
    el("link-floodhub").textContent = t("↗ เปิด Google Flood Hub", "↗ Open Google Flood Hub");
    el("lbl-mrc-title").textContent = t("ระดับน้ำจริง & พยากรณ์ 7 วัน (MRC)", "MRC Water Level & 7-Day Forecast");
    el("lbl-mrc-act").textContent = t("ล่าสุด (Actual)", "Latest Actual");
    el("lbl-mrc-gap").textContent = t("ห่างระดับเตือนภัย (Alarm)", "Distance to Alarm");
    el("lbl-mrc-fcst").textContent = t("สูงสุด 7 วัน (Forecast)", "7d Forecast Peak");
    el("lbl-mrc-pct").textContent = t("% ของระดับ Alarm", "% of Alarm Level");
    el("lbl-gps").textContent = t("ใกล้บ้านฉัน (GPS)", "Near Me (GPS)");
    el("inp-place").placeholder = t("ค้นหาเมือง/แขวง เช่น ปากเซ, หนองคาย…", "Search city/province e.g. Pakse, Nong Khai…");
    el("btn-place-go").textContent = t("ไป", "Go");
    el("lbl-home-save").textContent = t("ตั้งเป็นบ้านฉัน", "Save Home");
    el("lbl-share").textContent = t("แชร์ / คัดลอกสรุป", "Share / Copy Brief");
    el("btn-share-copy").textContent = t("คัดลอกข้อความ", "Copy Text");
    el("link-share-line").textContent = t("เปิดแชร์ LINE", "Share via LINE");
    el("btn-share-close").textContent = t("ปิด", "Close");
    if (state.mobileDataSaverApplied) {
      el("mobile-save-note").textContent = t(
        "โหมดประหยัดเน็ตมือถือ: ปิดภาพดาวเทียม Himawari-9 ไว้ก่อน (ติ๊กเปิดเมื่อต้องการดูได้ค่ะ)",
        "Mobile data saver: Himawari-9 IR paused by default (check box to load)."
      );
    }
    populatePlaceDatalist();
    syncHomeButtons();
    if (!el("share-panel").classList.contains("hidden")) {
      var sTxt = buildShareSummaryText();
      el("share-text").value = sTxt;
      el("link-share-line").href = "https://line.me/R/msg/text/?" + encodeURIComponent(sTxt);
    }
    el("lbl-r-past").textContent = t("24 ชม. ที่ผ่านมา", "Last 24h");
    el("lbl-r-next24").textContent = t("24 ชม. ข้างหน้า", "Next 24h");
    el("lbl-r-next72").textContent = t("3 วันข้างหน้า", "Next 3 days");
    el("lbl-t-now").textContent = t("อุณหภูมิปัจจุบัน", "Temp Now");
    el("lbl-t-range").textContent = t("ต่ำ–สูง 24 ชม.", "24h Min–Max");
    el("lbl-rain-title").textContent = isExpert
      ? t("พยากรณ์ฝน & อุณหภูมิ 2 ม. จุดเดียว 4 โมเดล (120 ชม.)", "Single-Point 4-Model Rain & 2m Temp (120h)")
      : t("พยากรณ์ฝน & อุณหภูมิใกล้บ้าน (5 วัน)", "Local Rain & Temperature (5 Days)");
    el("lbl-rain-sub").textContent = isExpert
      ? t("ปริมาณฝนรายชั่วโมง (mm/h • กริดดิบ NWP)", "Hourly Precipitation (mm/h • raw NWP grid)")
      : t("ปริมาณฝนรายชั่วโมง (mm/h • ค่าเฉลี่ย)", "Hourly Rain (mm/h • average)");
    el("lbl-temp-sub").textContent = isExpert
      ? t("อุณหภูมิอากาศ 2 ม. (°C • ปรับแก้ตาม 90m DEM)", "2m Air Temperature (°C • 90m DEM lapse-adjusted)")
      : t("อุณหภูมิอากาศ (°C • ค่าเฉลี่ย)", "Temperature (°C • average)");
    el("lbl-table-title").textContent = t("สรุป 13 สถานี MRC เรียงจากเหนือลงใต้ (เชียงแสน → สตึงแตรง • เทียบไทย–ลาว–กัมพูชา)", "13 MRC Stations North → South (Chiang Saen → Stung Treng • TH / LA / KH)");
    el("lbl-table-hint").textContent = t("คลิกแถวเพื่อดูกราฟและซูมบนแผนที่", "Click a row to inspect chart & zoom on map");
    el("ui-footer-note").innerHTML = isExpert
      ? t(
          '<strong>แหล่งข้อมูล &amp; ข้อควรระวัง:</strong> MRC Water Levels &amp; 7-Day Forecasts: <code>api.mrcmekong.org/api/v1/forecast/current</code> (อัปเดตผ่าน <code>scripts/fetch_mrc.py</code> • สถานี Jinghong จีนต้องใช้ MRC Api-Key) · Weather &amp; GloFAS v4.0: <a class="ext-link" href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0 Non-Commercial — ECMWF IFS, JMA GSM, DWD ICON, NOAA GFS, Copernicus GloFAS v4.0) · Basin Polygons: HydroBASINS Level 6 (HydroSHEDS) · Synoptic Chart: TMD Surface Analysis (<code>topchart_*</code>) · Satellite: NASA GIBS Himawari-9 IR (Full-Disk) · เครื่องมือนี้เพื่อการเฝ้าระวังเชิงวิศวกรรม ไม่ใช่ประกาศเตือนภัยทางการ',
          '<strong>Sources &amp; Disclaimer:</strong> MRC Water Levels &amp; 7-Day Forecasts: <code>api.mrcmekong.org/api/v1/forecast/current</code> (updated via <code>scripts/fetch_mrc.py</code> • Jinghong requires an MRC Api-Key) · Weather &amp; GloFAS v4.0: <a class="ext-link" href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0 Non-Commercial — ECMWF IFS, JMA GSM, DWD ICON, NOAA GFS, Copernicus GloFAS v4.0) · Basin Polygons: HydroBASINS Level 6 (HydroSHEDS) · Synoptic Chart: TMD Surface Analysis (<code>topchart_*</code>) · Satellite: NASA GIBS Himawari-9 IR (Full-Disk) · Engineering monitoring aid only, not an official flood warning.'
        )
      : t(
          'ข้อมูลอ้างอิงจาก MRC และ <a class="ext-link" href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> • ใช้ดูประกอบเท่านั้น ไม่ใช่ประกาศเตือนภัยทางการ (หากทางการหรือเขื่อนประกาศ ให้เชื่อทางการก่อนเสมอ)',
          'Data from MRC &amp; <a class="ext-link" href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> • Informational aid only — always follow official local warnings first.'
        );
    el("btn-toggle-mrc-tbl").textContent = t("แสดงเป็นตาราง", "Show as a table");
    el("btn-toggle-glofas-tbl").textContent = t("แสดงเป็นตาราง", "Show as a table");
    el("btn-toggle-rain-tbl").textContent = t("แสดงเป็นตาราง", "Show as a table");
    if (!state.ensembleData) el("btn-load-ens").textContent = t("โหลด Ensemble 51 สมาชิก", "Load 51-member Ensemble");
    renderBasinRibbon();
    renderMrcMarkersAndTable();
    renderMrcCard();
    renderRainCard();
    renderGlofasCard();
    syncBasinMeanPanel();
    syncMrcOverviewTableVisibility();
    var b = getBasin(state.selectedBasinId);
    el("basin-title").textContent = t(b.name_th, b.name_en);
    el("basin-sub").textContent = t(b.sub_th, b.sub_en);
    updateDamWarningText(b);
  }

  function wireEvents() {
    el("btn-lang").addEventListener("click", function () {
      state.lang = state.lang === "th" ? "en" : "th";
      applyStaticLang();
    });
    el("btn-theme").addEventListener("click", function () {
      var dark = document.documentElement.classList.toggle("dark");
      state.theme = dark ? "dark" : "light";
      el("btn-theme").textContent = dark ? "☀️ Light" : "🌙 Dark";
      renderMrcCard(); renderRainCard(); renderGlofasCard();
    });
    el("sel-basemap").addEventListener("change", function (e) {
      var bm = BASEMAPS[e.target.value] || BASEMAPS.light;
      basemapLayer.setUrl(bm.url);
    });
    el("chk-gibs").addEventListener("change", syncGibsLayer);
    el("rng-gibs").addEventListener("input", function () {
      if (gibsLayer) gibsLayer.setOpacity(Number(el("rng-gibs").value) / 100);
    });
    el("chk-rv").addEventListener("change", toggleRainViewer);
    el("btn-pick-rain").addEventListener("click", function () {
      state.pickRainMode = !state.pickRainMode;
      el("btn-pick-rain").classList.toggle("btn-primary", state.pickRainMode);
      el("map").style.cursor = state.pickRainMode ? "crosshair" : "";
    });
    el("btn-tmd-toggle").addEventListener("click", function () {
      var isHidden = el("tmd-panel").classList.contains("hidden");
      setTmdPanelOpen(isHidden);
    });
    el("btn-tmd-close").addEventListener("click", function () { setTmdPanelOpen(false); });
    el("btn-toggle-mrc-overview").addEventListener("click", function () {
      state.mrcTableCollapsed = !state.mrcTableCollapsed;
      syncMrcOverviewTableVisibility();
    });
    el("btn-mode-basic").addEventListener("click", function () { setViewMode("basic", true); });
    el("btn-mode-expert").addEventListener("click", function () { setViewMode("expert", true); });
    el("sel-mrc-station").addEventListener("change", function (e) {
      state.selectedMrcEnum = e.target.value;
      var st = getMrcStation(state.selectedMrcEnum);
      renderMrcCard(); renderMrcMarkersAndTable();
      if (st) map.panTo([st.lat, st.lon]);
    });
    el("btn-load-ens").addEventListener("click", function () {
      var b = getBasin(state.selectedBasinId);
      if (!b.glofas_point) return;
      el("btn-load-ens").disabled = true;
      el("btn-load-ens").textContent = "Loading 51…";
      API.fetchGloFasEnsemble(b.glofas_point.lat, b.glofas_point.lon).then(function (ens) {
        state.ensembleData = ens;
        el("btn-load-ens").textContent = "Loaded (" + ens.memberCount + ")";
        renderGlofasCard();
      }).catch(function (err) {
        el("btn-load-ens").disabled = false;
        el("btn-load-ens").textContent = "Retry 51-member";
        el("glofas-narrative").textContent = "Ensemble error: " + err.message;
      });
    });
    [["btn-toggle-mrc-tbl", "wrap-mrc-tbl"], ["btn-toggle-glofas-tbl", "wrap-glofas-tbl"], ["btn-toggle-rain-tbl", "wrap-rain-tbl"]].forEach(function (pair) {
      el(pair[0]).addEventListener("click", function () {
        el(pair[1]).classList.toggle("hidden");
      });
    });
    el("btn-export-point-csv").addEventListener("click", exportPointCsv);
    el("btn-bm-fetch").addEventListener("click", fetchSelectedBasinMean);
    el("btn-csv-areal").addEventListener("click", exportPolygonArealCsv);
    el("btn-csv-grid").addEventListener("click", exportPolygonGridCsv);
    el("btn-bm-clear").addEventListener("click", function () {
      userDotsLayer.clearLayers();
      delete state.basinMeanCache[state.selectedBasinId];
      syncBasinMeanPanel();
    });
    el("btn-gps").addEventListener("click", handleGpsLocate);
    el("btn-place-go").addEventListener("click", handlePlaceSearch);
    el("inp-place").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); handlePlaceSearch(); } });
    el("btn-home-save").addEventListener("click", saveCurrentAsHome);
    el("btn-home-go").addEventListener("click", function () { jumpToHome(false); });
    el("btn-home-clear").addEventListener("click", clearHomeFavorite);
    el("btn-share-summary").addEventListener("click", openSharePanel);
    el("btn-share-copy").addEventListener("click", copyShareText);
    el("btn-share-close").addEventListener("click", function () { el("share-panel").classList.add("hidden"); });
    window.addEventListener("resize", function () {
      if (chartMrc) chartMrc.resize();
      if (chartGlofas) chartGlofas.resize();
      if (chartRain) chartRain.resize();
      if (chartTemp) chartTemp.resize();
    });
  }

  function boot() {
    var savedMode = "basic";
    try {
      var m = localStorage.getItem(MODE_STORAGE_KEY);
      if (m === "expert" || m === "basic") savedMode = m;
    } catch (_) {}
    initMap();
    populatePlaceDatalist();
    state.homeFav = loadHomeFavorite();
    syncHomeButtons();
    wireEvents();
    API.loadMrcSnapshot().then(function (snap) {
      state.mrcData = snap;
      setViewMode(savedMode, false);
      if (state.homeFav) {
        jumpToHome(true);
      } else {
        selectBasin("all");
      }
    });
  }

  boot();
})();
