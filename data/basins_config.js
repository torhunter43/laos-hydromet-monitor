/* Clean, verified configuration for Laos Hydromet & Mekong Flood Monitor v2
 * Single-point rainfall per basin (dual town/ridge removed per user request).
 * Tributary GloFAS pixels verified via 5x5 live scan (no Mekong contamination).
 * MRC 13 stations: Chiang Saen (TH) -> Stung Treng (KH) via scripts/fetch_mrc.py.
 */
(function () {
  "use strict";

  window.LAOS_V2_CONFIG = {
    FORECAST_MODELS: [
      { id: "ecmwf_ifs025", label: "ECMWF IFS", color: "#2563eb" },
      { id: "jma_gsm", label: "JMA GSM", color: "#7c3aed" },
      { id: "icon_seamless", label: "DWD ICON", color: "#059669" },
      { id: "gfs_seamless", label: "NOAA GFS", color: "#d97706" }
    ],

    GIBS_BAND13_URL:
      "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Himawari_AHI_Band13_Clean_Infrared/default/{date}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png",

    // Quick-search places (Laos provinces/cities + Thai Mekong border towns)
    QUICK_PLACES: [
      { name_th: "เวียงจันทน์", name_en: "Vientiane", lat: 17.9667, lon: 102.6000, basin: "mekong_main" },
      { name_th: "หนองคาย (ไทย)", name_en: "Nong Khai (TH)", lat: 17.8783, lon: 102.7420, basin: "mekong_main" },
      { name_th: "หลวงพระบาง", name_en: "Luang Prabang", lat: 19.8833, lon: 102.1347, basin: "nam_suong_khan" },
      { name_th: "เชียงแสน (ไทย)", name_en: "Chiang Saen (TH)", lat: 20.2730, lon: 100.0890, basin: "mekong_main" },
      { name_th: "เชียงคาน (ไทย)", name_en: "Chiang Khan (TH)", lat: 17.8960, lon: 101.6620, basin: "mekong_main" },
      { name_th: "บ่อแก้ว / ห้วยทราย", name_en: "Bokeo / Huay Xai", lat: 20.2770, lon: 100.4130, basin: "nam_tha" },
      { name_th: "หลวงน้ำทา", name_en: "Luang Namtha", lat: 20.9500, lon: 101.4000, basin: "nam_tha" },
      { name_th: "อุดมไซ (เมืองไซ)", name_en: "Oudomxay (Muang Xai)", lat: 20.6900, lon: 101.9800, basin: "nam_beng" },
      { name_th: "พงสาลี", name_en: "Phongsaly", lat: 21.6833, lon: 102.1000, basin: "nam_ou" },
      { name_th: "วังเวียง", name_en: "Vang Vieng", lat: 18.9235, lon: 102.4478, basin: "nam_ngum" },
      { name_th: "ไชยสมบูรณ์", name_en: "Xaisomboun", lat: 18.8833, lon: 102.9833, basin: "nam_ngum" },
      { name_th: "โพนสะหวัน (เชียงขวาง)", name_en: "Phonsavan (Xiangkhouang)", lat: 19.4500, lon: 103.2000, basin: "nam_neun" },
      { name_th: "ซำเหนือ (หัวพัน)", name_en: "Xam Neua (Houaphanh)", lat: 20.4170, lon: 104.0500, basin: "nam_ma" },
      { name_th: "ปากซัน (บอลิคำไซ)", name_en: "Paksane (Bolikhamxai)", lat: 18.3720, lon: 103.6670, basin: "nam_nhiep" },
      { name_th: "ท่าแขก (คำม่วน)", name_en: "Thakhek (Khammouane)", lat: 17.3933, lon: 104.8067, basin: "mekong_main" },
      { name_th: "นครพนม (ไทย)", name_en: "Nakhon Phanom (TH)", lat: 17.4070, lon: 104.7820, basin: "mekong_main" },
      { name_th: "มหาไซ (เซบั้งไฟ)", name_en: "Mahaxai (Xe Bang Fai)", lat: 17.4180, lon: 105.1980, basin: "xe_bang_fai" },
      { name_th: "สะหวันนะเขต", name_en: "Savannakhet", lat: 16.5617, lon: 104.7467, basin: "xe_bang_hieng" },
      { name_th: "มุกดาหาร (ไทย)", name_en: "Mukdahan (TH)", lat: 16.5440, lon: 104.7280, basin: "mekong_main" },
      { name_th: "สาละวัน", name_en: "Salavan", lat: 15.7167, lon: 106.4167, basin: "xe_don" },
      { name_th: "โขงเจียม (ไทย)", name_en: "Khong Chiam (TH)", lat: 15.3200, lon: 105.5020, basin: "mekong_main" },
      { name_th: "ปากเซ (จำปาสัก)", name_en: "Pakse (Champasak)", lat: 15.1167, lon: 105.8000, basin: "mekong_main" },
      { name_th: "เซกอง (ละมาม)", name_en: "Sekong (Lamam)", lat: 15.3440, lon: 106.7180, basin: "sekong" },
      { name_th: "อัตตะปือ", name_en: "Attapeu", lat: 14.8108, lon: 106.8318, basin: "sekong" },
      { name_th: "สตึงแตรง (กัมพูชา)", name_en: "Stung Treng (KH)", lat: 13.5330, lon: 105.9500, basin: "mekong_main" }
    ],

    // Approximate Mekong flood-wave travel times (MRC / IWLEARN reference ranges)
    // Always shown with a prominent dam-regulation caveat.
    MRC_TRAVEL_TIME: {
      CHIANG_SAEN:   { th: "จุดรับน้ำเข้าจากจีน (จากจิ่งหง ~21 ชม. ตามค่าเฉลี่ยเดิม)", en: "Entry gateway from China (~21h from Jinghong, historical avg)" },
      LUANG_PRABANG: { th: "จากเชียงแสน ~1–2 วัน (ค่าเฉลี่ยเดิม ~17–36 ชม.)", en: "From Chiang Saen: ~1–2 days (historical avg)" },
      CHIANG_KHAN:   { th: "จากเชียงแสน ~1.5–2.5 วัน • จากหลวงพระบาง ~12–20 ชม.", en: "From Chiang Saen: ~1.5–2.5d • Luang Prabang: ~12–20h" },
      VIENTIANE:     { th: "จากเชียงแสน ~2–3 วัน • จากหลวงพระบาง ~1 วัน", en: "From Chiang Saen: ~2–3 days • Luang Prabang: ~1 day" },
      NONG_KHAI:     { th: "จากเชียงแสน ~2–3 วัน • จากหลวงพระบาง ~1 วัน", en: "From Chiang Saen: ~2–3 days • Luang Prabang: ~1 day" },
      PAKSANE:       { th: "จากเชียงแสน ~2.5–3.5 วัน • จากเวียงจันทน์ ~12–24 ชม.", en: "From Chiang Saen: ~2.5–3.5d • Vientiane: ~12–24h" },
      NAKHON_PHANOM: { th: "จากเชียงแสน ~3–4.5 วัน • จากเวียงจันทน์ ~1–1.5 วัน", en: "From Chiang Saen: ~3–4.5d • Vientiane: ~1–1.5d" },
      THAKHEK:       { th: "จากเชียงแสน ~3–4.5 วัน • จากเวียงจันทน์ ~1–1.5 วัน", en: "From Chiang Saen: ~3–4.5d • Vientiane: ~1–1.5d" },
      MUKDAHAN:      { th: "จากเชียงแสน ~3.5–5 วัน • จากเวียงจันทน์ ~1.5–2 วัน", en: "From Chiang Saen: ~3.5–5d • Vientiane: ~1.5–2d" },
      SAVANNAKHET:   { th: "จากเชียงแสน ~3.5–5 วัน • จากเวียงจันทน์ ~1.5–2 วัน", en: "From Chiang Saen: ~3.5–5d • Vientiane: ~1.5–2d" },
      KHONG_CHIAM:   { th: "จากเชียงแสน ~4–6 วัน • จากเวียงจันทน์ ~2–3 วัน", en: "From Chiang Saen: ~4–6d • Vientiane: ~2–3d" },
      PAKSE:         { th: "จากเชียงแสน ~4–6 วัน • จากเวียงจันทน์ ~2–3 วัน", en: "From Chiang Saen: ~4–6d • Vientiane: ~2–3d" },
      STUNG_TRENG:   { th: "จากเชียงแสน ~7–10 วัน • จากปากเซ ~2–3 วัน", en: "From Chiang Saen: ~7–10d • Pakse: ~2–3d" }
    },

    // Groups for top selector cards (Vietnam-Floodcaster style)
    BASIN_GROUPS: [
      { id: "overview", label_th: "ภาพรวมทั้งหมด", label_en: "Overview" },
      { id: "mainstem", label_th: "แม่น้ำโขงสายหลัก (MRC)", label_en: "Mekong Mainstem (MRC)" },
      { id: "north", label_th: "ลุ่มน้ำสาขาเหนือ", label_en: "Northern Tributaries" },
      { id: "central", label_th: "ลุ่มน้ำสาขากลาง", label_en: "Central Tributaries" },
      { id: "south", label_th: "ลุ่มน้ำสาขาใต้", label_en: "Southern Tributaries" },
      { id: "east", label_th: "ไหลออกเวียดนาม (ตะวันออก)", label_en: "East-Draining (Vietnam)" }
    ],

    BASINS: [
      {
        id: "all",
        group: "overview",
        name_th: "ทั่วลาว & แม่น้ำโขง",
        name_en: "All Laos & Mekong",
        sub_th: "13 สถานี MRC + 13 ลุ่มน้ำ",
        sub_en: "13 MRC + 13 Basins",
        area_km2: 262168,
        mode: "overview",
        rain_point: { lat: 17.9667, lon: 102.6000, label_th: "เวียงจันทน์", label_en: "Vientiane" },
        glofas_point: null,
        dam_note_th: "แม่น้ำโขงตอนบน (จีน) และลุ่มน้ำสาขาหลักในลาว (น้ำอู, น้ำงึม, น้ำเทิน/กะดิ่ง, เซกอง) มีเขื่อนขนาดใหญ่ควบคุมการระบายน้ำ ทั้ง MRC (ระยะไกล), GloFAS และ Google ไม่ทราบตารางเดินเครื่องเขื่อนแบบเรียลไทม์",
        dam_note_en: "Major dams regulate the upper Mekong (China) and key Lao tributaries (Nam Ou, Nam Ngum, Nam Theun/Kading, Sekong). Real-time reservoir release schedules are not known by GloFAS or external models."
      },
      {
        id: "mekong_main",
        group: "mainstem",
        name_th: "แม่น้ำโขงสายหลัก",
        name_en: "Mekong Mainstem",
        sub_th: "เชียงแสน → สตึงแตรง (ไทย+ลาว+กัมพูชา)",
        sub_en: "Chiang Saen → Stung Treng",
        area_km2: 72418,
        mode: "mrc",
        default_mrc: "VIENTIANE",
        rain_point: { lat: 17.9667, lon: 102.6000, label_th: "เวียงจันทน์ (จุดเลือก)", label_en: "Vientiane (Focus)" },
        glofas_point: { lat: 17.8750, lon: 102.6250, label_th: "แม่น้ำโขง @ เวียงจันทน์", label_en: "Mekong @ Vientiane" },
        dam_note_th: "ระดับน้ำโขงช่วงเชียงแสน–สตึงแตรงได้รับอิทธิพลโดยตรงจากการระบายน้ำของเขื่อนล้านช้าง (จีน) และเขื่อนไซยะบุรี/ดอนสะโฮง ข้อมูลจิ่งหง (Jinghong) ต้องใช้ MRC Api-Key เพิ่มเติม (กดลิงก์ออกเพื่อดูบน MRC Portal)",
        dam_note_en: "Mainstem levels from Chiang Saen to Stung Treng are heavily influenced by Lancang cascade dams (China) plus Xayaburi & Don Sahong. Live Jinghong telemetry requires an MRC Api-Key."
      },
      {
        id: "nam_ou",
        group: "north",
        name_th: "ลุ่มน้ำอู",
        name_en: "Nam Ou",
        sub_th: "พงสาลี – หลวงพระบาง",
        sub_en: "Phongsaly – Luang Prabang",
        area_km2: 25987,
        mode: "glofas",
        rain_point: { lat: 21.0800, lon: 102.4800, label_th: "เมืองขวา (ลุ่มน้ำอู)", label_en: "Muang Khoua (Nam Ou)" },
        glofas_point: { lat: 21.0750, lon: 102.4750, label_th: "แม่น้ำอู @ เมืองขวา", label_en: "Nam Ou @ Muang Khoua" },
        dam_note_th: "ลุ่มน้ำอูมีเขื่อนขั้นบันได 7 แห่ง (Nam Ou 1–7) ควบคุมการไหลตลอดสาย การพยากรณ์ GloFAS เป็นการไหลแบบธรรมชาติ ไม่ทราบตารางระบายน้ำเขื่อนจริง",
        dam_note_en: "7 cascade dams (Nam Ou 1–7) regulate flow along the river. GloFAS simulates natural flow without live dam release schedules."
      },
      {
        id: "nam_tha",
        group: "north",
        name_th: "ลุ่มน้ำทา",
        name_en: "Nam Tha",
        sub_th: "หลวงน้ำทา – บ่อแก้ว",
        sub_en: "Luang Namtha – Bokeo",
        area_km2: 8902,
        mode: "glofas",
        rain_point: { lat: 20.9500, lon: 101.4000, label_th: "หลวงน้ำทา", label_en: "Luang Namtha" },
        glofas_point: { lat: 20.2250, lon: 100.6750, label_th: "แม่น้ำทาตอนล่าง", label_en: "Lower Nam Tha" },
        dam_note_th: "มีเขื่อนน้ำทา 1 (Nam Tha 1) บริเวณตอนล่าง กรุณาใช้ข้อมูลฝนร่วมกับระดับน้ำท้ายเขื่อนจริง — ลุ่มน้ำขนาดเล็กอาจเกิดน้ำหลากเร็วกว่ากรอบรายวันของ GloFAS",
        dam_note_en: "Nam Tha 1 dam regulates the lower reach. Pair with 24h rainfall forecasts as flashy rises occur faster than GloFAS daily steps."
      },
      {
        id: "nam_beng",
        group: "north",
        name_th: "ลุ่มน้ำแบง / น้ำเงิน",
        name_en: "Nam Beng / Ngeun",
        sub_th: "อุดมไซ – ปากแบง",
        sub_en: "Oudomxay – Pak Beng",
        area_km2: 9229,
        mode: "glofas",
        rain_point: { lat: 20.6900, lon: 101.9800, label_th: "เมืองไซ (อุดมไซ)", label_en: "Muang Xai (Oudomxay)" },
        glofas_point: { lat: 19.7750, lon: 101.1750, label_th: "น้ำแบง / น้ำเงินตอนล่าง", label_en: "Lower Nam Beng" },
        dam_note_th: "ลุ่มน้ำภูเขาชัน ตอบสนองฝนหนักเร็วกว่ากริดรายวัน GloFAS (5 กม.) ควรเฝ้าระวังปริมาณฝน 24 ชม. เป็นสัญญาณนำ",
        dam_note_en: "Steep mountainous catchment responding faster than daily GloFAS steps; prioritize 24h rainfall forecast as leading cue."
      },
      {
        id: "nam_suong_khan",
        group: "north",
        name_th: "น้ำเซือง & น้ำคาน",
        name_en: "Nam Suong & Khan",
        sub_th: "หลวงพระบาง",
        sub_en: "Luang Prabang",
        area_km2: 14037,
        mode: "glofas",
        rain_point: { lat: 19.8900, lon: 102.1400, label_th: "หลวงพระบาง", label_en: "Luang Prabang" },
        glofas_point: { lat: 19.8750, lon: 102.1750, label_th: "น้ำคาน / โขง @ หลวงพระบาง", label_en: "Nam Khan / LPB" },
        dam_note_th: "มีเขื่อนน้ำคาน 2–3 และน้ำเซืองตอนบน ควรดูคู่กับสถานี MRC หลวงพระบาง (011201) บนแม่น้ำโขงสายหลัก",
        dam_note_en: "Includes Nam Khan 2–3 dams. Cross-check directly with MRC Luang Prabang (011201) on the Mekong mainstem."
      },
      {
        id: "nam_ngum",
        group: "central",
        name_th: "ลุ่มน้ำงึม / น้ำลีก",
        name_en: "Nam Ngum / Lik",
        sub_th: "เวียงจันทน์ – ไชยสมบูรณ์",
        sub_en: "Vientiane – Xaisomboun",
        area_km2: 16756,
        mode: "glofas",
        rain_point: { lat: 18.5300, lon: 102.5500, label_th: "หินเหิบ / น้ำงึมตอนล่าง", label_en: "Hinheub / Lower Nam Ngum" },
        glofas_point: { lat: 18.5250, lon: 102.5750, label_th: "แม่น้ำงึมตอนกลาง-ล่าง", label_en: "Lower Nam Ngum" },
        dam_note_th: "เขื่อนน้ำงึม 1 และ 2 มีอ่างเก็บน้ำขนาดใหญ่ ควบคุมปริมาณน้ำท้ายเขื่อนได้อย่างมีนัยสำคัญ GloFAS ไม่รับรู้การระบายน้ำจริงจากเขื่อน",
        dam_note_en: "Large Nam Ngum 1 & 2 reservoirs dominate downstream flow; GloFAS does not incorporate live reservoir operations."
      },
      {
        id: "nam_nhiep",
        group: "central",
        name_th: "น้ำเงียบ / น้ำซัน",
        name_en: "Nam Nhiep / Sane",
        sub_th: "บอลิคำไซ – ไชยสมบูรณ์",
        sub_en: "Bolikhamxai – Xaisomboun",
        area_km2: 11455,
        mode: "glofas",
        rain_point: { lat: 18.5000, lon: 103.5800, label_th: "ปากเงียบ / ปากซัน", label_en: "Nam Nhiep / Paksane" },
        glofas_point: { lat: 18.4250, lon: 103.6250, label_th: "น้ำเงียบตอนล่าง", label_en: "Lower Nam Nhiep" },
        dam_note_th: "มีเขื่อนน้ำเงียบ 1 และเขื่อนน้ำซัน ควบคุมน้ำหลากบางส่วน ดูคู่กับสถานี MRC ปากซัน (012703)",
        dam_note_en: "Nam Nhiep 1 dam regulates part of the basin. Cross-check with MRC Paksane (012703)."
      },
      {
        id: "nam_kading",
        group: "central",
        name_th: "น้ำกะดิ่ง / น้ำเทิน",
        name_en: "Nam Kading / Theun",
        sub_th: "บอลิคำไซ – คำม่วน (NT2)",
        sub_en: "NT2 / Kading",
        area_km2: 14760,
        mode: "glofas",
        rain_point: { lat: 18.3200, lon: 104.0300, label_th: "น้ำกะดิ่งตอนกลาง", label_en: "Middle Nam Kading" },
        glofas_point: { lat: 18.3250, lon: 104.0250, label_th: "แม่น้ำกะดิ่ง (แยกจากโขง)", label_en: "Nam Kading Channel" },
        dam_note_th: "เขื่อนน้ำเทิน 2 (NT2) ผันน้ำข้ามลุ่มน้ำไปยังเซบั้งไฟ (XBF) และการระบายผ่านเขื่อนเทิน-หินบุน ทำให้การไหลจริงต่างจากโมเดล GloFAS อย่างชัดเจน",
        dam_note_en: "Nam Theun 2 diverts water into the Xe Bang Fai basin; combined with Theun-Hinboun, actual flows diverge strongly from natural GloFAS simulations."
      },
      {
        id: "xe_bang_fai",
        group: "central",
        name_th: "ลุ่มน้ำเซบั้งไฟ",
        name_en: "Xe Bang Fai",
        sub_th: "คำม่วน – มหาไซ (XBF)",
        sub_en: "Khammouane – Mahaxai",
        area_km2: 10676,
        mode: "glofas",
        rain_point: { lat: 17.4180, lon: 105.1980, label_th: "มหาไซ (XBF)", label_en: "Mahaxai (XBF)" },
        glofas_point: { lat: 17.3250, lon: 105.1250, label_th: "เซบั้งไฟ @ มหาไซ (แยกจากโขง)", label_en: "Xe Bang Fai @ Mahaxai" },
        dam_note_th: "รับน้ำผันท้ายโรงไฟฟ้า NT2 และมีปรากฏการณ์น้ำโขงหนุนย้อน (Backwater) ช่วงปลายฤดูฝน ควรดูคู่กับสถานี MRC ท่าแขก/นครพนม (ระดับน้ำโขงหนุน)",
        dam_note_en: "Receives NT2 inter-basin transfer and experiences severe Mekong backwater hysteresis; cross-check MRC Thakhek / Nakhon Phanom stages."
      },
      {
        id: "xe_bang_hieng",
        group: "south",
        name_th: "ลุ่มน้ำเซบั้งเหียง",
        name_en: "Xe Bang Hieng",
        sub_th: "สะหวันนะเขต",
        sub_en: "Savannakhet",
        area_km2: 24812,
        mode: "glofas",
        rain_point: { lat: 16.2200, lon: 105.5300, label_th: "สองคอน (เซบั้งเหียง)", label_en: "Songkhon (XBH)" },
        glofas_point: { lat: 16.2250, lon: 105.5250, label_th: "เซบั้งเหียงตอนล่าง (แยกจากโขง)", label_en: "Lower Xe Bang Hieng" },
        dam_note_th: "พื้นที่ราบน้ำท่วมขังกว้างและอาจเกิดน้ำโขงหนุนตอนล่าง ดูคู่กับสถานี MRC สะหวันนะเขต/มุกดาหาร และโขงเจียม",
        dam_note_en: "Wide floodplains prone to Mekong backwater effects; cross-check MRC Savannakhet/Mukdahan and Khong Chiam."
      },
      {
        id: "xe_don",
        group: "south",
        name_th: "ลุ่มน้ำเซโดน",
        name_en: "Xe Don",
        sub_th: "สาละวัน – ปากเซ",
        sub_en: "Salavan – Pakse",
        area_km2: 7322,
        mode: "glofas",
        rain_point: { lat: 15.7167, lon: 106.4167, label_th: "เมืองสาละวัน", label_en: "Salavan Town" },
        glofas_point: { lat: 15.4250, lon: 105.9250, label_th: "เซโดนตอนล่าง (แยกจากโขง)", label_en: "Lower Xe Don" },
        dam_note_th: "มีเขื่อนเซละบำ/เซโดนตอนล่าง และได้รับอิทธิพลน้ำโขงหนุนที่ปากเซ ดูคู่กับสถานี MRC ปากเซ (013901)",
        dam_note_en: "Regulated by lower Xe Don dams and Mekong backwater at Pakse; cross-check MRC Pakse (013901)."
      },
      {
        id: "sekong",
        group: "south",
        name_th: "ลุ่มน้ำเซกอง (3S)",
        name_en: "Sekong (3S)",
        sub_th: "เซกอง – อัตตะปือ",
        sub_en: "Sekong – Attapeu",
        area_km2: 28689,
        mode: "glofas",
        rain_point: { lat: 15.3440, lon: 106.7180, label_th: "ละมาม (เซกอง)", label_en: "Sekong (Lamam)" },
        glofas_point: { lat: 14.8250, lon: 106.7750, label_th: "เซกอง-เซกะหมาน @ อัตตะปือ", label_en: "Sekong @ Attapeu" },
        dam_note_th: "ลุ่มน้ำเซกอง–เซกะหมาน–เซเปียน มีเขื่อนหลายแห่ง (Xe Kaman 1, Xe Pian-Xe Namnoy) และรับมรสุมหนัก ไหลลงบรรจบโขงที่สตึงแตรง (MRC Stung Treng)",
        dam_note_en: "Heavily regulated 3S sub-basin with intense monsoon rainfall, joining the Mekong at Stung Treng (Cambodia)."
      },
      {
        id: "nam_ma",
        group: "east",
        name_th: "น้ำม้า / น้ำซำ",
        name_en: "Nam Ma / Sam",
        sub_th: "หัวพัน (ไหลออกเวียดนาม)",
        sub_en: "Houaphanh → Gulf of Tonkin",
        area_km2: 11197,
        mode: "glofas",
        rain_point: { lat: 20.4170, lon: 104.0500, label_th: "ซำเหนือ (หัวพัน)", label_en: "Xam Neua (Houaphanh)" },
        glofas_point: { lat: 20.5250, lon: 104.6750, label_th: "แม่น้ำม้า (ชายแดนเวียดนาม)", label_en: "Nam Ma Outlet" },
        dam_note_th: "ลุ่มน้ำนี้อยู่นอกลุ่มน้ำโขง — ไหลไปทางตะวันออกลงอ่าวตังเกี๋ย (เวียดนาม) ไม่มีสถานี MRC บนสายนี้",
        dam_note_en: "Outside the Mekong Basin — drains eastward into Vietnam (Gulf of Tonkin). No MRC gauge exists on this river."
      },
      {
        id: "nam_neun",
        group: "east",
        name_th: "น้ำเนิร์น / น้ำหมัด",
        name_en: "Nam Neun / Mat",
        sub_th: "เชียงขวาง (ไหลลงแม่น้ำก๋า)",
        sub_en: "Xiangkhouang → Ca River (VN)",
        area_km2: 5928,
        mode: "glofas",
        rain_point: { lat: 19.4500, lon: 103.2000, label_th: "โพนสะหวัน (เชียงขวาง)", label_en: "Phonsavan (Xiangkhouang)" },
        glofas_point: { lat: 19.4250, lon: 104.0750, label_th: "แม่น้ำเนิร์น (ชายแดนเวียดนาม)", label_en: "Nam Neun Outlet" },
        dam_note_th: "ลุ่มน้ำนี้อยู่นอกลุ่มน้ำโขง — ไหลไปทางตะวันออกลงแม่น้ำก๋า/ลัม (Cả/Lam) ประเทศเวียดนาม ไม่มีสถานี MRC บนสายนี้",
        dam_note_en: "Outside the Mekong Basin — drains eastward into Vietnam's Ca/Lam River. No MRC gauge exists on this river."
      }
    ]
  };
})();
