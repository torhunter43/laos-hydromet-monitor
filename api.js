/* Clean API client for Laos Hydromet & Mekong Flood Monitor v2
 * - Single-point 4-model NWP rainfall (elevation=nan) + 90m DEM temp2m (separate call)
 * - GloFAS v4.0 daily discharge + on-demand 51-member ensemble for 1 selected point
 * - Selected HydroBASINS L6 polygon areal rain (elevation=nan) + 90m DEM temp2m
 * - Verified TMD topchart synoptic URL with 6-hour rollback candidates
 * - Loads MRC 13-station snapshot (Chiang Saen -> Stung Treng) from JSON / offline JS
 */
(function () {
  "use strict";

  var FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
  var FLOOD_URL = "https://flood-api.open-meteo.com/v1/flood";
  var RAINVIEWER_URL = "https://api.rainviewer.com/public/weather-maps.json";

  function getConfig() {
    return window.LAOS_V2_CONFIG || { FORECAST_MODELS: [] };
  }

  function fetchJson(url, timeoutMs) {
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, timeoutMs || 25000) : null;
    return fetch(url, { method: "GET", signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .finally(function () { if (timer) clearTimeout(timer); });
  }

  function loadMrcSnapshot() {
    var embedded = window.MRC_FORECAST_SNAPSHOT || null;
    if (window.location && window.location.protocol === "file:") {
      return Promise.resolve(embedded);
    }
    return fetchJson("./data/mrc_forecast.json?t=" + Math.floor(Date.now() / 600000), 12000)
      .then(function (fresh) { return fresh && fresh.stations ? fresh : embedded; })
      .catch(function () { return embedded; });
  }

  function getModelIds() {
    return (getConfig().FORECAST_MODELS || []).map(function (m) { return m.id; });
  }

  function findModelSeries(hourly, prefix, modelId) {
    var exact = prefix + "_" + modelId;
    if (Array.isArray(hourly[exact])) return hourly[exact];
    if (Array.isArray(hourly[prefix])) return hourly[prefix];
    return [];
  }

  function fetchSinglePointRain(lat, lon) {
    var ids = getModelIds();
    var baseParams =
      "?latitude=" + encodeURIComponent(lat.toFixed(4)) +
      "&longitude=" + encodeURIComponent(lon.toFixed(4)) +
      "&models=" + encodeURIComponent(ids.join(",")) +
      "&cell_selection=nearest&forecast_days=5&past_days=1" +
      "&timezone=" + encodeURIComponent("Asia/Bangkok");
    var rainUrl = FORECAST_URL + baseParams + "&hourly=precipitation&elevation=nan";
    var tempUrl = FORECAST_URL + baseParams + "&hourly=temperature_2m";

    var rainReq = fetchJson(rainUrl, 22000);
    var tempReq = fetchJson(tempUrl, 22000).catch(function () { return null; });

    return Promise.all([rainReq, tempReq]).then(function (pair) {
      var rData = pair[0] || {};
      var tData = pair[1] || null;
      var h = rData.hourly || {};
      var th = (tData && tData.hourly) || {};
      var times = Array.isArray(h.time) ? h.time : [];
      var byModel = {};
      var tempByModel = {};
      ids.forEach(function (id) {
        byModel[id] = findModelSeries(h, "precipitation", id);
        tempByModel[id] = tData ? findModelSeries(th, "temperature_2m", id) : [];
      });
      var meanArr = times.map(function (_, i) {
        var sum = 0, cnt = 0;
        ids.forEach(function (id) {
          var v = byModel[id][i];
          if (typeof v === "number" && isFinite(v)) { sum += v; cnt++; }
        });
        return cnt ? Number((sum / cnt).toFixed(2)) : null;
      });
      var tempMeanArr = times.map(function (_, i) {
        if (!tData) return null;
        var sum = 0, cnt = 0;
        ids.forEach(function (id) {
          var v = tempByModel[id][i];
          if (typeof v === "number" && isFinite(v)) { sum += v; cnt++; }
        });
        return cnt ? Number((sum / cnt).toFixed(1)) : null;
      });
      // Compute Last 24h, Next 24h, Next 72h based on current ICT hour
      var ictNow = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 13) + ":00";
      var nowIdx = -1;
      for (var t = 0; t < times.length; t++) {
        if (times[t] >= ictNow) { nowIdx = t; break; }
      }
      if (nowIdx < 0) nowIdx = Math.min(24, times.length);
      function sumRange(a, b) {
        var s = 0, c = 0;
        for (var k = Math.max(0, a); k < Math.min(times.length, b); k++) {
          var v = meanArr[k];
          if (typeof v === "number" && isFinite(v)) { s += v; c++; }
        }
        return c ? Number(s.toFixed(1)) : 0;
      }
      function minMaxRange(arr, a, b) {
        var mn = null, mx = null;
        for (var k = Math.max(0, a); k < Math.min(times.length, b); k++) {
          var v = arr[k];
          if (typeof v === "number" && isFinite(v)) {
            if (mn === null || v < mn) mn = v;
            if (mx === null || v > mx) mx = v;
          }
        }
        return {
          min: mn !== null ? Number(mn.toFixed(1)) : null,
          max: mx !== null ? Number(mx.toFixed(1)) : null
        };
      }
      var t24 = minMaxRange(tempMeanArr, nowIdx, nowIdx + 24);
      var t72 = minMaxRange(tempMeanArr, nowIdx, nowIdx + 72);
      var tNow = (nowIdx < tempMeanArr.length && typeof tempMeanArr[nowIdx] === "number")
        ? tempMeanArr[nowIdx]
        : (tempMeanArr.length ? tempMeanArr[Math.max(0, nowIdx - 1)] : null);

      return {
        lat: lat,
        lon: lon,
        snappedLat: rData.latitude,
        snappedLon: rData.longitude,
        elevationM: typeof rData.elevation === "number" ? rData.elevation : null,
        demElevM: (tData && typeof tData.elevation === "number") ? tData.elevation : null,
        hasTemp: Boolean(tData && tempMeanArr.some(function (v) { return typeof v === "number"; })),
        times: times,
        byModel: byModel,
        mean: meanArr,
        tempByModel: tempByModel,
        tempMean: tempMeanArr,
        tempNowC: typeof tNow === "number" ? Number(tNow.toFixed(1)) : null,
        tempMin24h: t24.min,
        tempMax24h: t24.max,
        tempMin72h: t72.min,
        tempMax72h: t72.max,
        nowIdx: nowIdx,
        rainLast24h: sumRange(nowIdx - 24, nowIdx),
        rainNext24h: sumRange(nowIdx, nowIdx + 24),
        rainNext72h: sumRange(nowIdx, nowIdx + 72)
      };
    });
  }

  function fetchGloFasSummary(lat, lon) {
    var url =
      FLOOD_URL +
      "?latitude=" + encodeURIComponent(lat.toFixed(4)) +
      "&longitude=" + encodeURIComponent(lon.toFixed(4)) +
      "&daily=river_discharge,river_discharge_mean,river_discharge_max,river_discharge_p25,river_discharge_p75" +
      "&models=seamless_v4&past_days=5&forecast_days=14";
    return fetchJson(url, 22000).then(function (data) {
      var d = (data && data.daily) || {};
      var times = Array.isArray(d.time) ? d.time : [];
      var mean = Array.isArray(d.river_discharge_mean) ? d.river_discharge_mean : [];
      var max = Array.isArray(d.river_discharge_max) ? d.river_discharge_max : [];
      var p25 = Array.isArray(d.river_discharge_p25) ? d.river_discharge_p25 : [];
      var p75 = Array.isArray(d.river_discharge_p75) ? d.river_discharge_p75 : [];
      var ctrl = Array.isArray(d.river_discharge) ? d.river_discharge : [];
      var pastN = Math.min(5, times.length);
      var bSum = 0, bCnt = 0;
      for (var i = 0; i < pastN; i++) {
        var bv = typeof mean[i] === "number" ? mean[i] : ctrl[i];
        if (typeof bv === "number" && isFinite(bv)) { bSum += bv; bCnt++; }
      }
      var baseMean = bCnt ? bSum / bCnt : null;
      var peak = null, peakDay = null;
      for (var j = pastN; j < times.length; j++) {
        var v = typeof mean[j] === "number" ? mean[j] : ctrl[j];
        if (typeof v === "number" && isFinite(v) && (peak === null || v > peak)) {
          peak = v; peakDay = times[j];
        }
      }
      var surge = baseMean && baseMean >= 15 && peak !== null ? Number((peak / baseMean).toFixed(2)) : null;
      return {
        snappedLat: data.latitude,
        snappedLon: data.longitude,
        model: "GloFAS v4.0 (seamless_v4)",
        times: times,
        pastCount: pastN,
        ctrl: ctrl,
        mean: mean,
        max: max,
        p25: p25,
        p75: p75,
        baseMean: baseMean !== null ? Number(baseMean.toFixed(1)) : null,
        peakMean: peak !== null ? Number(peak.toFixed(1)) : null,
        peakDay: peakDay,
        surgeRatio: surge
      };
    });
  }

  // On-demand 51-member ensemble (1 control + 50 perturbed) for 1 clicked station ONLY
  function fetchGloFasEnsemble(lat, lon) {
    var url =
      FLOOD_URL +
      "?latitude=" + encodeURIComponent(lat.toFixed(4)) +
      "&longitude=" + encodeURIComponent(lon.toFixed(4)) +
      "&daily=river_discharge&models=seamless_v4&ensemble=true&past_days=5&forecast_days=14";
    return fetchJson(url, 30000).then(function (data) {
      var d = (data && data.daily) || {};
      var times = Array.isArray(d.time) ? d.time : [];
      var memberKeys = Object.keys(d).filter(function (k) {
        return k === "river_discharge" || /^river_discharge_member\d+$/.test(k);
      });
      var p10 = [], p50 = [], p90 = [], memberPeakList = [];
      for (var i = 0; i < times.length; i++) {
        var vals = [];
        for (var m = 0; m < memberKeys.length; m++) {
          var v = d[memberKeys[m]][i];
          if (typeof v === "number" && isFinite(v)) vals.push(v);
        }
        vals.sort(function (a, b) { return a - b; });
        if (!vals.length) { p10.push(null); p50.push(null); p90.push(null); continue; }
        p10.push(Number(vals[Math.floor(vals.length * 0.10)].toFixed(1)));
        p50.push(Number(vals[Math.floor(vals.length * 0.50)].toFixed(1)));
        p90.push(Number(vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.90))].toFixed(1)));
      }
      memberKeys.forEach(function (k) {
        var arr = d[k] || [];
        var mx = -1;
        for (var j = 5; j < arr.length; j++) {
          if (typeof arr[j] === "number" && arr[j] > mx) mx = arr[j];
        }
        if (mx >= 0) memberPeakList.push(mx);
      });
      return {
        memberCount: memberKeys.length,
        times: times,
        p10: p10,
        p50: p50,
        p90: p90,
        memberPeaks: memberPeakList
      };
    });
  }

  function buildPolyVarUrl(pts, modelString, variableName, rawNoElev) {
    var lats = pts.map(function (p) { return p.lat.toFixed(4); }).join(",");
    var lons = pts.map(function (p) { return p.lon.toFixed(4); }).join(",");
    var url =
      FORECAST_URL +
      "?latitude=" + encodeURIComponent(lats) +
      "&longitude=" + encodeURIComponent(lons) +
      "&hourly=" + encodeURIComponent(variableName) +
      "&models=" + encodeURIComponent(modelString) +
      "&cell_selection=nearest&forecast_days=5" +
      "&timezone=" + encodeURIComponent("Asia/Bangkok");
    if (rawNoElev) {
      url += "&elevation=" + encodeURIComponent(pts.map(function () { return "nan"; }).join(","));
    }
    return url;
  }

  // FIXED P0 BUG: previously called undefined getData()! Now uses getConfig() cleanly.
  function fetchPolygonRainAndTemp(points) {
    if (!Array.isArray(points) || !points.length) {
      return Promise.reject(new Error("No interior sample points inside polygon."));
    }
    var ids = getModelIds();
    var modelString = ids.join(",");
    var BATCH = 25;
    var batches = [];
    for (var i = 0; i < points.length; i += BATCH) {
      batches.push(points.slice(i, i + BATCH));
    }
    var results = [];
    var chain = Promise.resolve();
    batches.forEach(function (batchPts) {
      chain = chain.then(function () {
        return Promise.all([
          fetchJson(buildPolyVarUrl(batchPts, modelString, "precipitation", true), 30000),
          fetchJson(buildPolyVarUrl(batchPts, modelString, "temperature_2m", false), 30000)
        ]).then(function (pair) {
          var pArr = Array.isArray(pair[0]) ? pair[0] : [pair[0]];
          var tArr = Array.isArray(pair[1]) ? pair[1] : [pair[1]];
          for (var k = 0; k < batchPts.length; k++) {
            var pItem = pArr[k] || {};
            var tItem = tArr[k] || {};
            var ph = pItem.hourly || {};
            var th = tItem.hourly || {};
            var rainByModel = {}, tempByModel = {};
            ids.forEach(function (id) {
              rainByModel[id] = findModelSeries(ph, "precipitation", id);
              tempByModel[id] = findModelSeries(th, "temperature_2m", id);
            });
            results.push({
              pointId: batchPts[k].id,
              reqLat: batchPts[k].lat,
              reqLon: batchPts[k].lon,
              snapLat: pItem.latitude,
              snapLon: pItem.longitude,
              demElevM: typeof tItem.elevation === "number" ? tItem.elevation : null,
              times: Array.isArray(ph.time) ? ph.time : [],
              rainByModel: rainByModel,
              tempByModel: tempByModel
            });
          }
        });
      });
    });
    return chain.then(function () { return results; });
  }

  function fetchRainViewerLatest() {
    return fetchJson(RAINVIEWER_URL, 12000).then(function (meta) {
      var past = meta && meta.radar && Array.isArray(meta.radar.past) ? meta.radar.past : [];
      var latest = past.length ? past[past.length - 1] : null;
      return latest ? { host: meta.host || "https://tilecache.rainviewer.com", path: latest.path, time: latest.time } : null;
    }).catch(function () { return null; });
  }

  // Verified live TMD synoptic URL: topchart_{DD}_{month}_{YYYY}_{HH}.jpg
  // Auto-rollback 6h steps (no silent fallback to stale 2021 HII image!)
  function getTmdSynopticCandidates(maxSteps) {
    var months = ["january","february","march","april","may","june","july","august","september","october","november","december"];
    var shortMonths = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    var steps = Math.max(1, Math.min(8, maxSteps || 6));
    var nowUtc = new Date();
    var floorHr = Math.floor(nowUtc.getUTCHours() / 6) * 6;
    var startMs = Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), nowUtc.getUTCDate(), floorHr, 0, 0);
    var out = [];
    for (var s = 0; s < steps; s++) {
      var candMs = startMs - s * 6 * 3600 * 1000;
      var u = new Date(candMs);
      var ict = new Date(candMs + 7 * 3600 * 1000);
      var dd = String(u.getUTCDate()).padStart(2, "0");
      var hh = String(u.getUTCHours()).padStart(2, "0");
      var monLower = months[u.getUTCMonth()];
      var y = u.getUTCFullYear();
      var ictDd = String(ict.getUTCDate()).padStart(2, "0");
      var ictHh = String(ict.getUTCHours()).padStart(2, "0");
      var ictMon = shortMonths[ict.getUTCMonth()];
      var utcMon = shortMonths[u.getUTCMonth()];
      var label = dd + " " + utcMon + " " + y + " " + hh + "Z (" +
        (ictDd === dd && ictMon === utcMon ? "" : ictDd + " " + ictMon + " ") + ictHh + ":00 ICT)";
      out.push({
        url: "https://www.tmd.go.th/media/forecast/airmap/topchart_" + dd + "_" + monLower + "_" + y + "_" + hh + ".jpg",
        label: label,
        slotUtc: u.toISOString().slice(0, 13) + ":00Z"
      });
    }
    return out;
  }

  function buildTmdChartUrl() {
    var list = getTmdSynopticCandidates(1);
    return list[0];
  }

  window.LaosV2API = {
    loadMrcSnapshot: loadMrcSnapshot,
    fetchSinglePointRain: fetchSinglePointRain,
    fetchGloFasSummary: fetchGloFasSummary,
    fetchGloFasEnsemble: fetchGloFasEnsemble,
    fetchPolygonRainAndTemp: fetchPolygonRainAndTemp,
    fetchRainViewerLatest: fetchRainViewerLatest,
    getTmdSynopticCandidates: getTmdSynopticCandidates,
    buildTmdChartUrl: buildTmdChartUrl
  };
})();
