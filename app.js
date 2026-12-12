// Tongue แดชบอร์ดผู้เชี่ยวชาญ
// ข้อมูลใน report มาจากเครื่องของคนไข้ (ไม่น่าเชื่อถือ) -> สร้าง DOM ด้วย textContent เท่านั้น ห้ามใช้ innerHTML กับข้อมูล
(() => {
  "use strict";
  const cfg = window.TONGUE_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const KPA = Number(cfg.kpaPerRaw) || 1;

  const STAGES = [
    { id: "Patongko", name: "ปาท่องโก๋", action: (n, s) => `ทอด${s} ${n} ตัว` },
    { id: "ThaiTea", name: "ชาไทย", action: (n, s) => `ชง${s} ${n} แก้ว` },
    { id: "SoyMilk", name: "น้ำเต้าหู้", action: (n, s) => `ตัก${s} ${n} ถ้วย` },
    { id: "Ferry", name: "เรือข้ามฟาก", action: (n, s) => `พาย${s}ได้ ${n} เที่ยว` },
    { id: "Market", name: "ตลาดผลไม้", action: (n, s) => `ขายของที่${s}ได้ ${n} คน` },
  ];
  const stageOf = (id) => STAGES.find((s) => s.id === id) || { id, name: id, action: (n, s) => `ฝึก${s} ${n}` };
  const TH_DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

  let sb = null;
  let patients = [];
  let current = null;       // แถวจาก patient_overview
  let submissions = [];
  let currentReport = null;

  // ---------- helpers ----------
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  const num = (v, d = 1) => {
    const n = Number(v);
    if (!isFinite(n)) return "–";
    return n.toFixed(d).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
  };
  const force = (raw) => (Number(raw) > 0 ? num(Number(raw) * KPA, Number(raw) * KPA >= 100 ? 0 : 1) : "–");
  const pct = (v) => (typeof v === "number" && v >= 0 ? `${Math.round(v * 100)}%` : "–");
  function clock(sec) { const t = Math.round(Number(sec) || 0); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; }
  function duration(sec) {
    const t = Math.round(Number(sec) || 0);
    if (t < 60) return `${t} วินาที`;
    if (t < 3600) return `${Math.floor(t / 60)} นาที`;
    return `${Math.floor(t / 3600)} ชม. ${Math.floor((t % 3600) / 60)} นาที`;
  }
  function parseDate(s) { const d = new Date(s); return isNaN(d) ? null : d; }
  function dayLabel(iso) {
    const [y, m, d] = String(iso).split("-").map(Number);
    if (!y) return String(iso);
    const dt = new Date(y, m - 1, d);
    return `${TH_DAYS[dt.getDay()]} ${d} ${TH_MONTHS[m - 1]} ${String(y + 543).slice(2)}`;
  }
  function ago(ts) {
    const d = parseDate(ts);
    if (!d) return "ยังไม่เคยส่ง";
    const min = (Date.now() - d.getTime()) / 60000;
    if (min < 1) return "เมื่อสักครู่";
    if (min < 60) return `${Math.floor(min)} นาทีที่แล้ว`;
    if (min < 1440) return `${Math.floor(min / 60)} ชม.ที่แล้ว`;
    return `${Math.floor(min / 1440)} วันที่แล้ว`;
  }
  function freshness(ts) {
    const d = parseDate(ts);
    if (!d) return "bad";
    const days = (Date.now() - d.getTime()) / 86400000;
    return days < 2 ? "ok" : days < 7 ? "warn" : "bad";
  }
  const fullTime = (ts) => { const d = parseDate(ts); return d ? d.toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : "–"; };
  function randomPin() {
    const a = new Uint32Array(1); crypto.getRandomValues(a);
    return String(a[0] % 1000000).padStart(6, "0");
  }
  const normalizeHn = (s) => String(s || "").trim().toUpperCase().replace(/\s+/g, "");
  const hashHn = () => { const m = location.hash.match(/hn=([^&]+)/); return m ? normalizeHn(decodeURIComponent(m[1])) : ""; };

  // ---------- auth ----------
  async function init() {
    if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase) {
      $("login").classList.remove("hidden");
      $("configError").classList.remove("hidden");
      $("loginForm").querySelector("button").disabled = true;
      return;
    }
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    const { data } = await sb.auth.getSession();
    if (data.session) await enterApp(data.session.user); else showLogin();

    $("loginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("loginError").textContent = "";
      const btn = e.target.querySelector("button"); btn.disabled = true;
      const { data: d, error } = await sb.auth.signInWithPassword({
        email: $("loginEmail").value.trim(), password: $("loginPassword").value,
      });
      btn.disabled = false;
      if (error) { $("loginError").textContent = "อีเมลหรือรหัสผ่านไม่ถูกต้อง"; return; }
      $("loginPassword").value = "";
      await enterApp(d.user);
    });
    $("logoutBtn").addEventListener("click", async () => { await sb.auth.signOut(); location.hash = ""; showLogin(); });
    window.addEventListener("hashchange", () => { const hn = hashHn(); if (hn) selectByHn(hn); });
  }

  function showLogin() { $("app").classList.add("hidden"); $("login").classList.remove("hidden"); }

  async function enterApp(user) {
    const { data: me } = await sb.from("specialists").select("display_name,email").eq("id", user.id).maybeSingle();
    if (!me) {
      await sb.auth.signOut();
      showLogin();
      $("loginError").textContent = "บัญชีนี้ไม่ใช่บัญชีผู้เชี่ยวชาญ";
      return;
    }
    $("whoami").textContent = me.display_name || me.email;
    $("login").classList.add("hidden");
    $("app").classList.remove("hidden");
    await loadPatients();
    const hn = hashHn();
    if (hn) selectByHn(hn);
  }

  // ---------- รายชื่อคนไข้ ----------
  async function loadPatients() {
    const { data, error } = await sb.from("patient_overview").select("*").order("hn");
    if (error) { alert("โหลดรายชื่อไม่สำเร็จ: " + error.message); return; }
    patients = data || [];
    renderPatientList();
  }

  function renderPatientList() {
    const q = normalizeHn($("search").value);
    const list = $("patientList");
    list.replaceChildren();
    const shown = patients.filter((p) => !q || p.hn.includes(q));
    $("patientEmpty").classList.toggle("hidden", patients.length > 0);
    for (const p of shown) {
      const li = el("li");
      if (current && current.id === p.id) li.classList.add("active");
      if (!p.active) li.classList.add("inactive");
      const top = el("div", "p-top");
      top.append(el("span", null, "HN " + p.hn));
      const dot = el("i", "dot " + freshness(p.last_submitted_at));
      dot.title = p.last_submitted_at ? "ส่งล่าสุด " + fullTime(p.last_submitted_at) : "ยังไม่เคยส่ง";
      top.append(dot);
      li.append(top);
      li.append(el("div", "p-sub", p.last_submitted_at ? `ส่งล่าสุด ${ago(p.last_submitted_at)}` : "ยังไม่เคยส่ง"));
      if (p.last_submitted_at)
        li.append(el("div", "p-sub", `มาฝึก ${p.days_played_7d ?? 0}/7 วัน · ${p.sets_7d ?? 0} เซ็ต · Max ${force(p.latest_max)}`));
      if (p.note) li.append(el("div", "p-sub", p.note));
      li.addEventListener("click", () => selectPatient(p));
      list.append(li);
    }
  }

  function selectByHn(hn) { const p = patients.find((x) => x.hn === hn); if (p) selectPatient(p); }

  // ---------- รายละเอียดคนไข้ ----------
  async function selectPatient(p) {
    current = p;
    if (hashHn() !== p.hn) history.replaceState(null, "", "#hn=" + encodeURIComponent(p.hn));
    renderPatientList();
    $("noSelection").classList.add("hidden");
    $("detail").classList.remove("hidden");
    $("dHn").textContent = p.hn;
    $("dInactive").classList.toggle("hidden", p.active);
    $("toggleActiveBtn").textContent = p.active ? "ปิดใช้งาน" : "เปิดใช้งาน";
    $("noteInput").value = p.note || "";
    $("dSubmitted").textContent = p.last_submitted_at
      ? `ส่งล่าสุด ${fullTime(p.last_submitted_at)} (${ago(p.last_submitted_at)}) · ส่งทั้งหมด ${p.submission_count} ครั้ง`
      : "ยังไม่เคยส่งผลการฝึก";

    const { data, error } = await sb.from("submissions")
      .select("id,submitted_at,app_version")
      .eq("patient_id", p.id).order("submitted_at", { ascending: false }).limit(50);
    if (error) { alert("โหลดผลไม่สำเร็จ: " + error.message); return; }
    submissions = data || [];
    const sel = $("submissionSelect");
    sel.replaceChildren();
    submissions.forEach((s, i) => {
      const o = el("option", null, (i === 0 ? "ล่าสุด · " : "") + fullTime(s.submitted_at));
      o.value = s.id; sel.append(o);
    });
    sel.disabled = submissions.length < 2;
    $("noReport").classList.toggle("hidden", submissions.length > 0);
    $("report").classList.toggle("hidden", submissions.length === 0);
    $("csvBtn").disabled = submissions.length === 0;
    if (submissions.length) await loadReport(submissions[0].id);
  }

  async function loadReport(id) {
    const { data, error } = await sb.from("submissions").select("*").eq("id", id).single();
    if (error || !data) { alert("โหลดผลไม่สำเร็จ"); return; }
    currentReport = data;
    renderReport(data);
  }

  function renderReport(row) {
    const r = row.report || {};
    const days = Array.isArray(r.days) ? r.days.slice() : [];
    days.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    // KPI
    const kpis = $("kpis"); kpis.replaceChildren();
    const k = (cls, v, l) => { const d = el("div", "kpi " + cls); d.append(el("div", "v", v), el("div", "l", l)); kpis.append(d); };
    k("c1", `${row.streak_days} วัน`, "ฝึกต่อเนื่อง");
    k("c2", `${row.days_played_7d}/7 วัน`, "มาฝึกใน 7 วัน");
    k("c4", `${row.sets_7d} เซ็ต`, "เซ็ตใน 7 วัน");
    k("c3", duration(row.seconds_7d), "เวลาฝึก 7 วัน");
    k("c5", force(row.latest_max), "Max ล่าสุด");
    k("c6", pct(row.fatigue_today), "ความล้าวันนี้");

    // กราฟ 14 วันปฏิทินล่าสุดของ snapshot นี้ (วันที่ไม่ได้เล่น = ช่องว่าง)
    const last = calendarRange(days, 14);
    $("chartRange").textContent = last.length ? `${dayLabel(last[0].date)} – ${dayLabel(last[last.length - 1].date)}` : "";
    renderChart(last);

    // ตารางรายวัน (ใหม่ -> เก่า)
    const t = $("dayTable"); t.replaceChildren();
    const head = el("tr");
    ["วันที่", "Max", "เซ็ต", "รอบครบ", "เวลาฝึก", ...STAGES.map((s) => s.name), "ความล้า", "เหรียญ"].forEach((h) => head.append(el("th", null, h)));
    t.append(head);
    for (const d of days.slice().reverse()) {
      const stages = Array.isArray(d.stages) ? d.stages : [];
      const played = d.goal > 0 || d.sets > 0 || d.seconds > 0;
      const tr = el("tr", played ? "" : "empty");
      tr.append(el("td", null, dayLabel(d.date)), el("td", null, force(d.goal)), el("td", null, d.sets || 0),
        el("td", null, d.rounds || 0), el("td", null, d.seconds > 0 ? clock(d.seconds) : "–"));
      const fat = [];
      for (const st of STAGES) {
        const s = stages.find((x) => x.id === st.id);
        const done = s && (s.sets > 0 || s.completions > 0 || s.bestDistance > 0 || s.enduranceAverage > 0);
        let txt = "–";
        if (done) {
          if (st.id === "Ferry") txt = `${num(s.bestDistance)} เที่ยว`;
          else if (st.id === "Market") txt = `${num(s.bestDistance, 0)} คน`;
          else txt = `✓ ${force(s.bestPeak)}${s.completions > 1 ? ` ×${s.completions}` : ""}`;
          if (typeof s.fatigue === "number" && s.fatigue > 0) fat.push(s.fatigue);
        }
        const td = el("td", done ? "yes" : "no", txt);
        if (done) td.title = `ค้างนานสุด ${num(s.bestHold)} วิ · เวลา ${clock(s.seconds)}`;
        tr.append(td);
      }
      tr.append(el("td", null, fat.length ? pct(fat.reduce((a, b) => a + b, 0) / fat.length) : "–"), el("td", null, d.coins || 0));
      t.append(tr);
    }

    // บันทึกล่าสุด
    const logs = Array.isArray(r.logs) ? r.logs : [];
    $("logCount").textContent = logs.length ? `${logs.length} รายการ` : "";
    const ul = $("logList"); ul.replaceChildren();
    if (!logs.length) ul.append(el("li", null, "ไม่มีบันทึก"));
    for (const e of logs) {
      const li = el("li", e.kind === "set" && !e.counted ? "replay" : String(e.kind || ""));
      li.append(el("div", "log-title", logTitle(e)));
      const det = logDetail(e);
      if (det) li.append(el("div", "log-detail", det));
      li.append(el("div", "log-time", e.fromHistory ? `${dayLabel(String(e.time).slice(0, 10))} · สรุปจากข้อมูลรายวัน` : fullTime(e.time)));
      ul.append(li);
    }
  }

  function logTitle(e) {
    const st = stageOf(e.id);
    switch (e.kind) {
      case "calibrate": return `วัดแรงกดสูงสุดประจำวัน ได้ ${force(e.peak)}`;
      case "set": return st.action(e.items, st.name) + (e.counted ? "" : " (เล่นซ้ำ)");
      case "endurance": return st.action(num(e.value), st.name);
      case "daydone": return e.items > 1 ? `ฝึกครบ 3/3 เซ็ต (รอบที่ ${e.items})` : "ฝึกครบ 3/3 เซ็ตของวัน";
      case "newround": return `เริ่มรอบใหม่ (รอบที่ ${e.items})`;
      default: return String(e.kind || "");
    }
  }
  function logDetail(e) {
    const p = [];
    if (e.kind === "set") {
      if (e.peak > 0) p.push(`แรงสูงสุด ${force(e.peak)}`);
      if (e.hold > 0) p.push(`ค้างนานสุด ${num(e.hold)} วิ`);
      if (e.fatigue >= 0) p.push(`ล้า ${pct(e.fatigue)}`);
      if (e.seconds > 0) p.push(`ใช้เวลา ${clock(e.seconds)} นาที`);
      if (e.plays > 1) p.push(`เล่น ${e.plays} ครั้ง`);
    } else if (e.kind === "endurance") {
      if (e.items > 0) p.push(`${e.items} รอบ`);
      if (e.average > 0 && e.goal > 0) p.push(`แรงเฉลี่ย ${Math.round((e.average / e.goal) * 100)}% ของเป้า`);
      if (e.fatigue >= 0) p.push(`ล้า ${pct(e.fatigue)}`);
      if (e.seconds > 0) p.push(`ใช้เวลา ${clock(e.seconds)} นาที`);
    } else if (e.kind === "calibrate" && e.peak > 0) {
      p.push(`ช่วงเป้าหมาย ${force(e.peak * 0.6)}–${force(e.peak * 0.8)}`);
    }
    if (e.coins > 0) p.push(`+${e.coins} เหรียญ`);
    return p.join(" · ");
  }

  function calendarRange(days, n) {
    if (!days.length) return [];
    const byDate = new Map(days.map((d) => [d.date, d]));
    const [y, m, dd] = String(days[days.length - 1].date).split("-").map(Number);
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const dt = new Date(y, m - 1, dd - i);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      out.push(byDate.get(key) || { date: key, goal: 0, sets: 0, seconds: 0 });
    }
    return out;
  }

  function renderChart(days) {
    const box = $("chart"); box.replaceChildren();
    if (!days.length) { box.append(el("p", "muted", "ไม่มีข้อมูล")); return; }
    const NS = "http://www.w3.org/2000/svg";
    const W = 900, H = 260, L = 46, R = 40, T = 20, B = 44;
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("preserveAspectRatio", "none");
    const mk = (tag, attrs, text) => {
      const n = document.createElementNS(NS, tag);
      for (const [a, v] of Object.entries(attrs)) n.setAttribute(a, v);
      if (text !== undefined) n.textContent = String(text);
      svg.append(n); return n;
    };
    const maxV = Math.max(1, ...days.map((d) => Number(d.goal) || 0)) * KPA;
    const maxS = Math.max(3, ...days.map((d) => Number(d.sets) || 0));
    const cw = (W - L - R) / days.length;
    const y = (v) => T + (H - T - B) * (1 - v / maxV);
    for (let i = 0; i <= 4; i++) {
      const v = (maxV / 4) * i, yy = y(v);
      mk("line", { x1: L, x2: W - R, y1: yy, y2: yy, stroke: "#ecdfc8", "stroke-width": 1 });
      mk("text", { x: L - 8, y: yy + 4, "text-anchor": "end", "font-size": 12, fill: "#8b7b66" }, num(v, 0));
    }
    const pts = [];
    days.forEach((d, i) => {
      const cx = L + cw * i + cw / 2;
      const s = Number(d.sets) || 0;
      if (s > 0) {
        const h = (H - T - B) * (s / maxS) * 0.6;
        mk("rect", { x: cx - cw * 0.3, y: H - B - h, width: cw * 0.6, height: h, rx: 4, fill: "#e9c88f", opacity: 0.8 });
        mk("text", { x: cx, y: H - B - h - 4, "text-anchor": "middle", "font-size": 11, fill: "#9a7a45" }, s);
      }
      if (Number(d.goal) > 0) pts.push([cx, y(Number(d.goal) * KPA), d.goal]);
      const parts = dayLabel(d.date).split(" ");
      mk("text", { x: cx, y: H - B + 18, "text-anchor": "middle", "font-size": 12, fill: "#5b544c" }, parts[0] + " " + parts[1]);
    });
    if (pts.length > 1) mk("polyline", { points: pts.map(([px, py]) => `${px},${py}`).join(" "), fill: "none", stroke: "#b83a72", "stroke-width": 3 });
    for (const [px, py, v] of pts) {
      mk("circle", { cx: px, cy: py, r: 5, fill: "#fff", stroke: "#b83a72", "stroke-width": 3 });
      mk("text", { x: px, y: py - 10, "text-anchor": "middle", "font-size": 12, fill: "#8e2656", "font-weight": 700 }, force(v));
    }
    box.append(svg);
  }

  // ---------- การกระทำ ----------
  $("search").addEventListener("input", renderPatientList);
  $("submissionSelect").addEventListener("change", (e) => loadReport(e.target.value));

  $("saveNoteBtn").addEventListener("click", async () => {
    if (!current) return;
    const note = $("noteInput").value.slice(0, 500);
    const { error } = await sb.from("patients").update({ note }).eq("id", current.id);
    if (error) { alert("บันทึกไม่สำเร็จ: " + error.message); return; }
    current.note = note; renderPatientList();
  });

  $("toggleActiveBtn").addEventListener("click", async () => {
    if (!current) return;
    const next = !current.active;
    if (!next && !confirm(`ปิดใช้งาน HN ${current.hn}? คนไข้จะส่งผลเพิ่มไม่ได้จนกว่าจะเปิดอีกครั้ง (ข้อมูลเดิมยังอยู่)`)) return;
    const { error } = await sb.from("patients").update({ active: next }).eq("id", current.id);
    if (error) { alert("เปลี่ยนสถานะไม่สำเร็จ: " + error.message); return; }
    await loadPatients(); selectByHn(current.hn);
  });

  $("csvBtn").addEventListener("click", () => {
    if (!currentReport || !current) return;
    const days = (currentReport.report?.days || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const header = ["date", "max", "sets", "rounds", "seconds", "coins",
      ...STAGES.flatMap((s) => [`${s.id}_done`, `${s.id}_bestPeak`, `${s.id}_bestHold`, `${s.id}_fatigue`, `${s.id}_distance`])];
    const lines = [header.join(",")];
    const cell = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    for (const d of days) {
      const row = [d.date, (Number(d.goal) || 0) * KPA, d.sets, d.rounds, Math.round(d.seconds || 0), d.coins];
      for (const st of STAGES) {
        const s = (d.stages || []).find((x) => x.id === st.id) || {};
        row.push(s.sets > 0 || s.completions > 0 ? 1 : 0, (Number(s.bestPeak) || 0) * KPA, s.bestHold ?? 0, s.fatigue ?? "", s.bestDistance ?? 0);
      }
      lines.push(row.map(cell).join(","));
    }
    const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = el("a"); a.href = URL.createObjectURL(blob);
    a.download = `tongue_HN${current.hn.replace(/[^A-Z0-9-]/g, "_")}_${String(currentReport.submitted_at).slice(0, 10)}.csv`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  // กล่องเพิ่มคนไข้ / ตั้ง PIN ใหม่
  let dialogMode = "create";
  function openDialog(mode) {
    dialogMode = mode;
    $("pdTitle").textContent = mode === "create" ? "เพิ่มคนไข้" : `ตั้ง PIN ใหม่ · HN ${current.hn}`;
    $("pdHn").value = mode === "create" ? "" : current.hn;
    $("pdHn").readOnly = mode !== "create";
    $("pdNoteLabel").classList.toggle("hidden", mode !== "create");
    $("pdNote").value = "";
    $("pdPin").value = randomPin();
    $("pdError").textContent = "";
    $("pdDone").classList.add("hidden");
    $("pdSubmit").classList.remove("hidden");
    $("pdSubmit").textContent = mode === "create" ? "สร้าง" : "ตั้ง PIN ใหม่";
    $("patientDialog").showModal();
  }
  $("addPatientBtn").addEventListener("click", () => openDialog("create"));
  $("resetPinBtn").addEventListener("click", () => current && openDialog("reset-pin"));
  $("pdGen").addEventListener("click", () => { $("pdPin").value = randomPin(); });
  $("pdCancel").addEventListener("click", () => $("patientDialog").close());
  $("patientForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const hn = normalizeHn($("pdHn").value), pin = $("pdPin").value.trim();
    if (!/^[A-Z0-9/-]{1,32}$/.test(hn)) { $("pdError").textContent = "HN ใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข / และ -"; return; }
    if (!/^\d{6}$/.test(pin)) { $("pdError").textContent = "PIN ต้องเป็นตัวเลข 6 หลัก"; return; }
    $("pdSubmit").disabled = true; $("pdError").textContent = "";
    const { data, error } = await sb.functions.invoke("manage-patient", {
      body: { action: dialogMode, hn, pin, note: $("pdNote").value },
    });
    $("pdSubmit").disabled = false;
    let msg = data?.error;
    if (error && !msg) {
      try { msg = (await error.context.json()).error; } catch { msg = error.message; }
    }
    if (msg) { $("pdError").textContent = msg; return; }
    $("pdDoneHn").textContent = hn; $("pdDonePin").textContent = pin;
    $("pdDone").classList.remove("hidden"); $("pdSubmit").classList.add("hidden");
    await loadPatients();
    selectByHn(hn);
  });

  init();
})();
