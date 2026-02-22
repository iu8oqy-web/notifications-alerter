/* ═══════════════════════════════════════════════════════════════
   BACKUP MONITOR — app.js v2
   Con NativeBridge per lettura automatica notifiche Gmail
   ═══════════════════════════════════════════════════════════════ */
"use strict";

// ── Rileva se siamo dentro l'APK Android (NativeBridge iniettato da Java) ──
function hasNative() { return typeof window.NativeBridge !== "undefined"; }

// ═══════════════════════════════════════
// ██  STORAGE IBRIDO (Nativo / IndexedDB)
// ═══════════════════════════════════════
const DB_NAME = "BackupMonitorDB";
const STORE = "alerts";

function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: "id" }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function loadAlerts() {
  if (hasNative()) {
    try {
      const json = window.NativeBridge.getAlerts();
      return JSON.parse(json || "[]");
    } catch { return []; }
  }
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => res(req.result.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)));
    req.onerror = () => rej(req.error);
  });
}

async function saveAlert(alert) {
  if (hasNative()) {
    try { window.NativeBridge.saveAlert(JSON.stringify(alert)); } catch {}
    return;
  }
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(alert);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

async function deleteAlertById(id) {
  if (hasNative()) {
    try { window.NativeBridge.deleteAlert(id); } catch {}
    return;
  }
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

async function clearAllAlerts() {
  if (hasNative()) {
    try { window.NativeBridge.clearAlerts(); } catch {}
    return;
  }
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

// ═══════════════════════════════════════
// ██  PARSER (identico per import manuali)
// ═══════════════════════════════════════
const S = { OK: "success", WARN: "warning", FAIL: "failed" };
const CFG = {
  [S.OK]:   { label: "Riuscito",   icon: "✓", bg: "#071f12", color: "#4ade80", accent: "#16a34a" },
  [S.WARN]: { label: "Attenzione", icon: "⚠", bg: "#1f1a07", color: "#facc15", accent: "#ca8a04" },
  [S.FAIL]: { label: "Fallito",    icon: "✕", bg: "#1f0707", color: "#f87171", accent: "#dc2626" },
};

function grab(t, ps) {
  for (const p of (Array.isArray(ps)?ps:[ps])) { const m = t.match(p); if (m?.[1]) return m[1].trim(); }
  return null;
}

function parseEmail(raw) {
  if (!raw?.trim()) return null;
  const text = raw.trim();
  const isQ = /qnap|hbs|hybrid.backup|hyper.data/i.test(text);
  const isE = /easeus|todo.backup|eztb/i.test(text);
  const source = isQ ? "QNAP" : isE ? "EaseUS" : "Generico";
  let status = S.WARN;
  if (/fail|error|abort|fallit|non.riuscit|critical|critico|unable|impossibile/i.test(text)) status = S.FAIL;
  else if (/warning|attenzione|partial|parzial|with.warning|with.error|skipped/i.test(text)) status = S.WARN;
  else if (/success|completed.success|succeeded|riuscit|completat.*successo|backup.ok|finished.success/i.test(text)) status = S.OK;

  let job = grab(text, [/(?:job|task|attivit[àa]|backup\s*(?:job|plan))\s*[:\-"]\s*["']?([^"'\n]{3,})/i,
    /(?:subject|oggetto)\s*:\s*(?:\[.*?\]\s*)?(?:hbs\s*\d?\s*[-–]\s*)?(?:backup\s*job\s*)?["']?(.+?)["']?\s*(?:completed|succeeded|failed|$)/i]);
  if (!job) { const s = grab(text, /(?:subject|oggetto)\s*:\s*(.+)/im); job = s || ("Backup " + new Date().toLocaleDateString("it-IT")); }

  let srv = grab(text, [/(?:nas|server|computer|host|device|machine|macchina|pc)\s*[:\-]\s*(.+)/i, /\[([^\]]+)\]\s*(?:hbs|backup|hyper)/i]);
  if (!srv) { const f = grab(text, /(?:from|da|mittente)\s*:\s*(.+)/im); srv = f || source; }

  const parts = [];
  const sz = grab(text, /(?:(?:total\s*)?size|dimensione|transferred|data)\s*[:\-]\s*([^\n]+)/i);
  const dr = grab(text, /(?:duration|durata|elapsed|time.elapsed|tempo)\s*[:\-]\s*([^\n]+)/i);
  const ds = grab(text, /(?:destination|destinazione|target|repository)\s*[:\-]\s*([^\n]+)/i);
  const er = grab(text, /(?:error|errore)\s*[:\-]\s*([^\n]+)/i);
  if (sz) parts.push("Dimensione: " + sz);
  if (dr) parts.push("Durata: " + dr);
  if (ds) parts.push("Destinazione: " + ds);
  if (er) parts.push("Errore: " + er);
  if (!parts.length) { parts.push(text.split("\n").filter(l => l.trim() && !/^(from|da|to|a|cc|subject|oggetto|date|data)\s*:/i.test(l.trim())).slice(0,5).join("\n").substring(0,300)); }

  let ts = new Date();
  const dm = grab(text, /(?:date|data|sent)\s*:\s*(.+)/im);
  if (dm) { const pd = new Date(dm); if (!isNaN(pd)) ts = pd; }

  return { id: Date.now() + "_" + Math.random().toString(36).substr(2,6), status, jobName: job.substring(0,150), server: srv.substring(0,100), source, timestamp: ts.toISOString(), details: parts.join("\n"), raw: text.substring(0,2000) };
}

// ═══════════════════════════════════════
// ██  DEMO DATA
// ═══════════════════════════════════════
const DEMOS = [
  `Subject: [NAS-UFFICIO] HBS 3 - Backup Job "Backup Giornaliero" Completed Successfully\nFrom: admin@nas-ufficio.local\nDate: ${new Date(Date.now()-7200000).toISOString()}\nQNAP HBS 3\nNAS: NAS-UFFICIO (TS-464)\nJob: Backup Giornaliero File Server\nStatus: Completed Successfully\nTotal Size: 284.7 GB\nDuration: 2h 15m\nDestination: USB Disk 1`,
  `Subject: [NAS-UFFICIO] HBS 3 - Backup Job "Replica Cloud" Completed with Warnings\nFrom: admin@nas-ufficio.local\nDate: ${new Date(Date.now()-28800000).toISOString()}\nQNAP HBS 3\nNAS: NAS-UFFICIO\nJob: Replica Cloud OneDrive\nStatus: Completed with Warnings\nWarning: 3 files skipped`,
  `Subject: EaseUS Todo Backup - Task "Backup PC-ADMIN01" Succeeded\nFrom: eztb@pc-admin01\nDate: ${new Date(Date.now()-14400000).toISOString()}\nEaseUS Todo Backup\nComputer: PC-ADMIN01\nTask: Backup Completo\nStatus: Succeeded\nBackup Size: 95.8 GB\nDuration: 1h 12m`,
  `Subject: EaseUS Todo Backup - Task "Backup Disco D:" Failed\nFrom: eztb@pc-cad02\nDate: ${new Date(Date.now()-3600000).toISOString()}\nEaseUS Todo Backup\nComputer: PC-CAD02\nTask: Backup Disco D: Dati CAD\nStatus: Failed\nError: Destination unreachable`,
  `Subject: [NAS-MAGAZZINO] HBS 3 - Backup "Snapshot Settimanale" Failed\nFrom: admin@nas-magazzino\nDate: ${new Date(Date.now()-86400000).toISOString()}\nQNAP HBS 3\nNAS: NAS-MAGAZZINO (TS-253D)\nJob: Snapshot Settimanale\nStatus: Failed\nError: Insufficient disk space`,
  `Subject: EaseUS Todo Backup - "Backup Documenti" Completed with warnings\nFrom: eztb@srv-file01\nDate: ${new Date(Date.now()-43200000).toISOString()}\nEaseUS Todo Backup\nComputer: SRV-FILE01\nTask: Backup Documenti Condivisi\nStatus: Completed with warnings\nWarning: 12 files locked`,
];

// ═══════════════════════════════════════
// ██  APP STATE & RENDER
// ═══════════════════════════════════════
let state = { alerts: [], filter: null, search: "", view: "dashboard", expandedId: null, shareText: "", listenerEnabled: false };

function $(sel) { return document.querySelector(sel); }
function esc(s) { const d = document.createElement("div"); d.textContent = s; return d.innerHTML; }

function badge(status, size) {
  size = size || 22;
  const c = CFG[status];
  return '<div style="width:'+size+'px;height:'+size+'px;border-radius:50%;background:'+c.bg+';border:2px solid '+c.accent+';display:flex;align-items:center;justify-content:center;font-size:'+(size*0.5)+'px;color:'+c.color+';font-weight:800;flex-shrink:0;box-shadow:0 0 16px '+c.accent+'25">'+c.icon+'</div>';
}

function getStats() {
  const a = state.alerts;
  return { total: a.length, success: a.filter(x=>x.status===S.OK).length, warning: a.filter(x=>x.status===S.WARN).length, failed: a.filter(x=>x.status===S.FAIL).length };
}

// ── Polling: controlla nuovi avvisi nativi ogni 3 secondi ──
let pollTimer = null;
function startNativePoll() {
  if (!hasNative() || pollTimer) return;
  pollTimer = setInterval(async () => {
    try {
      const count = window.NativeBridge.getAlertCount();
      if (count !== state.alerts.length) {
        state.alerts = await loadAlerts();
        render();
      }
    } catch {}
  }, 3000);
}

// ── Callback chiamata da Java quando l'app torna in foreground ──
window.onNativeResume = async function() {
  state.alerts = await loadAlerts();
  if (hasNative()) state.listenerEnabled = window.NativeBridge.isListenerEnabled();
  render();
};

// ═══════════════════════════════════════
// ██  RENDER FUNCTIONS
// ═══════════════════════════════════════
function render() {
  const s = getStats();
  const health = s.total > 0 ? Math.round(((s.success + s.warning * 0.5) / s.total) * 100) : 100;
  const hCol = health >= 80 ? "#4ade80" : health >= 50 ? "#facc15" : "#f87171";

  let list = state.filter ? state.alerts.filter(a => a.status === state.filter) : [...state.alerts];
  if (state.search.trim()) {
    const q = state.search.toLowerCase();
    list = list.filter(a => a.jobName.toLowerCase().includes(q) || a.server.toLowerCase().includes(q) || (a.source||"").toLowerCase().includes(q) || a.details.toLowerCase().includes(q));
  }
  list.sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp));

  // Health
  const he = $("#health-score");
  if (he) {
    he.style.display = state.view === "dashboard" && s.total > 0 ? "block" : "none";
    he.innerHTML = '<div style="font-size:18px;font-weight:900;color:'+hCol+';font-family:var(--mono)">'+health+'%</div><div style="font-size:8px;color:var(--text-faint);font-weight:700;letter-spacing:1px">SALUTE</div>';
  }

  // Auto-mode indicator
  const ai = $("#auto-indicator");
  if (ai) {
    if (hasNative() && state.listenerEnabled) {
      ai.style.display = "flex";
      ai.innerHTML = '<span style="width:6px;height:6px;border-radius:50%;background:#4ade80;animation:pulse 2s infinite"></span><span style="font-size:9px;color:rgba(255,255,255,0.3);font-weight:600;letter-spacing:0.5px">AUTO</span>';
    } else {
      ai.style.display = "none";
    }
  }

  // Tabs
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.view === state.view));

  const content = $("#content");
  if (state.view === "dashboard") content.innerHTML = renderDashboard(s, list);
  else if (state.view === "share") content.innerHTML = renderShare();
  else if (state.view === "settings") content.innerHTML = renderSettings();

  bindEvents();
}

function renderDashboard(s, list) {
  let html = "";

  // Banner permesso notifiche (solo su APK, solo se non abilitato)
  if (hasNative() && !state.listenerEnabled) {
    html += '<div id="perm-banner" style="padding:12px 14px;border-radius:12px;margin-bottom:12px;background:rgba(59,130,246,0.08);border:1px solid rgba(59,130,246,0.15);display:flex;align-items:center;gap:10px">';
    html += '<span style="font-size:22px">🔔</span>';
    html += '<div style="flex:1"><div style="font-size:12px;font-weight:800;color:#60a5fa">Abilita cattura automatica</div><div style="font-size:10px;color:rgba(255,255,255,0.4);margin-top:2px;line-height:1.5">Permetti a Backup Monitor di leggere le notifiche Gmail per catturare gli avvisi automaticamente.</div></div>';
    html += '<button id="enable-listener-btn" style="padding:8px 14px;border-radius:8px;border:none;background:#1d4ed8;color:#fff;font-weight:700;font-size:11px;cursor:pointer;white-space:nowrap;font-family:inherit">Attiva</button>';
    html += '</div>';
  }

  // Stats
  html += '<div class="stats">';
  for (const st of [S.FAIL, S.WARN, S.OK]) {
    const c = CFG[st], cnt = s[st=== S.OK?"success":st===S.WARN?"warning":"failed"];
    const pct = s.total>0?Math.round((cnt/s.total)*100):0, active=state.filter===st;
    html += '<div class="stat '+(active?'active':'')+'" data-filter="'+st+'" style="background:'+(active?c.bg:'var(--surface)')+';border-color:'+(active?c.accent:'var(--border)')+';'+(active?'box-shadow:0 0 20px '+c.accent+'30':'')+'">';
    html += '<div style="font-size:26px;font-weight:800;color:'+c.color+';font-family:var(--mono)">'+cnt+'</div>';
    html += '<div style="font-size:10px;color:'+c.color+';opacity:0.7;font-weight:700;letter-spacing:0.8px;margin-top:2px">'+c.label+'</div>';
    html += '<div style="margin-top:8px;height:3px;border-radius:2px;background:rgba(255,255,255,0.05);overflow:hidden"><div style="width:'+pct+'%;height:100%;background:linear-gradient(90deg,'+c.accent+','+c.color+');transition:width 0.5s"></div></div>';
    html += '<div style="font-size:9px;color:var(--text-faint);margin-top:3px;font-family:var(--mono)">'+pct+'%</div></div>';
  }
  html += '</div>';

  // Search
  html += '<div class="search-bar"><span style="font-size:13px;opacity:0.3">🔍</span>';
  html += '<input id="search-input" value="'+esc(state.search)+'" placeholder="Cerca job, server, QNAP, EaseUS...">';
  if (state.search) html += '<span class="clear-search" style="cursor:pointer;color:var(--text-faint)">✕</span>';
  html += '</div>';

  if (state.filter) {
    const c = CFG[state.filter];
    html += '<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 10px;border-radius:8px;margin-bottom:10px;background:'+c.bg+';border:1px solid '+c.accent+'"><span style="font-size:11px;color:'+c.color+';font-weight:700">Filtro: '+c.label+' ('+list.length+')</span><span class="remove-filter" style="cursor:pointer;font-size:11px;color:'+c.color+';font-weight:700">✕</span></div>';
  }

  // List
  if (list.length > 0) {
    for (const item of list) {
      const c = CFG[item.status], d = new Date(item.timestamp), exp = state.expandedId===item.id;
      const srcClass = (item.source||"")==="QNAP"?"source-qnap":(item.source||"")==="EaseUS"?"source-easeus":"";
      const autoTag = item.auto ? '<span style="font-size:7px;padding:1px 4px;border-radius:3px;background:rgba(74,222,128,0.12);color:#4ade80;font-weight:700;margin-left:4px">AUTO</span>' : '';
      html += '<div class="alert-row fade-in" style="border-left-color:'+c.accent+'">';
      html += '<div class="alert-header" data-id="'+item.id+'" style="padding:11px 12px;cursor:pointer;display:flex;align-items:center;gap:10px">';
      html += badge(item.status);
      html += '<div style="flex:1;min-width:0"><div style="font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+esc(item.jobName)+autoTag+'</div>';
      html += '<div style="font-size:10px;color:var(--text-dim);margin-top:1px;display:flex;gap:8px;align-items:center"><span>'+esc(item.server||"")+'</span>';
      if (item.source && item.source !== "Generico") html += '<span class="source-badge '+srcClass+'">'+item.source+'</span>';
      html += '</div></div>';
      html += '<div style="text-align:right;flex-shrink:0"><div style="font-size:10.5px;color:rgba(255,255,255,0.45);font-family:var(--mono)">'+d.toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit"})+'</div>';
      html += '<div style="font-size:9px;color:var(--text-faint)">'+d.toLocaleDateString("it-IT",{day:"2-digit",month:"short"})+'</div></div>';
      html += '<span style="font-size:10px;color:var(--text-faint);transform:rotate('+(exp?'180':'0')+'deg);transition:transform 0.2s">▼</span></div>';
      if (exp) {
        html += '<div style="padding:0 12px 10px;border-top:1px solid rgba(255,255,255,0.03)">';
        html += '<pre style="margin:8px 0 0;padding:10px;border-radius:8px;background:rgba(0,0,0,0.35);font-size:10px;color:rgba(255,255,255,0.45);line-height:1.7;font-family:var(--mono);white-space:pre-wrap;word-break:break-word;max-height:180px;overflow-y:auto">'+esc(item.details||"")+'</pre>';
        html += '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px">';
        html += '<span style="font-size:9px;padding:2px 8px;border-radius:5px;background:'+c.bg+';color:'+c.color+';border:1px solid '+c.accent+';font-weight:700">'+c.label.toUpperCase()+'</span>';
        html += '<button class="delete-btn" data-id="'+item.id+'" style="font-size:9px;padding:3px 10px;border-radius:6px;background:rgba(220,38,38,0.08);color:#f87171;border:1px solid rgba(220,38,38,0.15);cursor:pointer;font-weight:700">Elimina</button>';
        html += '</div></div>';
      }
      html += '</div>';
    }
  } else {
    html += '<div style="text-align:center;padding:40px 16px;color:var(--text-faint)"><div style="font-size:40px;margin-bottom:12px">📭</div>';
    html += '<div style="font-size:13px;font-weight:700;margin-bottom:6px">'+(s.total===0?'Nessun avviso':'Nessun risultato')+'</div>';
    html += '<div style="font-size:11px;line-height:1.6;margin-bottom:16px">'+(s.total===0?(hasNative()?'Abilita la cattura automatica oppure incolla un\'email':'Incolla le email di backup o carica i demo'):'Modifica filtri o ricerca')+'</div>';
    if (s.total===0) {
      html += '<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">';
      if (hasNative() && !state.listenerEnabled) html += '<button id="enable-listener-btn2" style="padding:10px 18px;border-radius:10px;border:none;background:linear-gradient(135deg,#1d4ed8,#7c3aed);color:#fff;font-weight:700;cursor:pointer;font-size:12px;font-family:inherit">🔔 Attiva Automatico</button>';
      html += '<button class="goto-share btn-primary" style="width:auto;padding:10px 18px;font-size:12px">📋 Incolla Email</button>';
      html += '<button class="load-demo" style="padding:10px 18px;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:rgba(255,255,255,0.5);font-weight:600;cursor:pointer;font-size:12px">Demo</button>';
      html += '</div>';
    }
    html += '</div>';
  }

  if (s.total > 0) {
    html += '<div style="margin-top:16px;display:flex;gap:8px">';
    html += '<button class="load-demo" style="flex:1;padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:var(--text-faint);cursor:pointer;font-size:11px;font-weight:600">+ Demo</button>';
    html += '<button class="clear-all" style="flex:1;padding:10px;border-radius:10px;border:1px solid rgba(220,38,38,0.1);background:rgba(220,38,38,0.04);color:rgba(248,113,113,0.6);cursor:pointer;font-size:11px;font-weight:600">Cancella Tutto</button>';
    html += '</div>';
  }

  return html;
}

function renderShare() {
  let h = '<h2 style="font-size:17px;font-weight:800;margin-bottom:4px">Incolla Email di Backup</h2>';
  h += '<p style="font-size:11px;color:var(--text-dim);margin-bottom:14px;line-height:1.6">Da Gmail: apri l\'email → ⋮ → Condividi → Copia negli appunti → incolla qui.</p>';
  h += '<div style="padding:12px;border-radius:10px;background:rgba(59,130,246,0.06);border:1px solid rgba(59,130,246,0.1);margin-bottom:14px">';
  if (hasNative() && state.listenerEnabled) {
    h += '<div style="font-size:10px;font-weight:800;color:#4ade80;margin-bottom:4px">✅ CATTURA AUTOMATICA ATTIVA</div>';
    h += '<div style="font-size:10.5px;color:rgba(255,255,255,0.4);line-height:1.6">Le notifiche di backup vengono catturate automaticamente. Usa questa pagina solo per importare email manualmente.</div>';
  } else {
    h += '<div style="font-size:10px;font-weight:800;color:#60a5fa;margin-bottom:8px;letter-spacing:0.5px">📱 PROCEDURA CON GMAIL</div>';
    h += '<div style="font-size:10.5px;color:rgba(255,255,255,0.45);line-height:1.8">1. Apri Gmail → tocca l\'email<br>2. Tocca "⋮" → <b style="color:#93c5fd">Condividi</b><br>3. Scegli <b style="color:#93c5fd">';
    h += hasNative() ? 'Backup Monitor' : 'Copia negli appunti';
    h += '</b><br>4. ';
    h += hasNative() ? 'L\'email viene importata automaticamente' : 'Torna qui e incolla';
    h += '</div>';
  }
  h += '</div>';
  h += '<textarea id="share-textarea" placeholder="Incolla qui il testo dell\'email di backup...">'+esc(state.shareText)+'</textarea>';
  h += '<div id="share-result"></div>';
  h += '<button id="analyze-btn" class="btn-primary" style="margin-top:12px" '+(state.shareText.trim()?'':'disabled')+'>Analizza e Salva</button>';
  return h;
}

function renderSettings() {
  let h = '<h2 style="font-size:17px;font-weight:800;margin-bottom:16px">Impostazioni</h2>';

  // Stato cattura automatica
  if (hasNative()) {
    const enabled = state.listenerEnabled;
    h += '<div style="padding:14px;border-radius:12px;margin-bottom:10px;background:'+(enabled?'rgba(74,222,128,0.06)':'rgba(248,113,113,0.06)')+';border:1px solid '+(enabled?'rgba(74,222,128,0.12)':'rgba(248,113,113,0.12)')+'">';
    h += '<div style="display:flex;align-items:center;gap:10px">';
    h += '<span style="font-size:22px">'+(enabled?'🟢':'🔴')+'</span>';
    h += '<div style="flex:1"><div style="font-size:13px;font-weight:800;color:'+(enabled?'#4ade80':'#f87171')+'">Cattura automatica: '+(enabled?'ATTIVA':'DISATTIVA')+'</div>';
    h += '<div style="font-size:10px;color:rgba(255,255,255,0.4);margin-top:2px">'+(enabled?'Le notifiche backup di Gmail vengono intercettate automaticamente in background':'Tocca il pulsante per abilitare il servizio di ascolto notifiche')+'</div></div>';
    if (!enabled) h += '<button id="enable-listener-btn3" style="padding:8px 14px;border-radius:8px;border:none;background:#1d4ed8;color:#fff;font-weight:700;font-size:11px;cursor:pointer;font-family:inherit">Attiva</button>';
    h += '</div></div>';

    // Come funziona
    h += '<div style="padding:14px;border-radius:12px;margin-bottom:10px;background:var(--surface);border:1px solid var(--border)">';
    h += '<div style="font-size:12px;font-weight:800;color:rgba(255,255,255,0.6);margin-bottom:10px">⚙️ Come funziona</div>';
    h += '<div style="font-size:11px;color:rgba(255,255,255,0.4);line-height:1.8">';
    h += '1. Gmail riceve email da QNAP/EaseUS<br>';
    h += '2. Android mostra la notifica<br>';
    h += '3. Backup Monitor la intercetta in background<br>';
    h += '4. Analizza l\'oggetto e classifica lo stato<br>';
    h += '5. Salva l\'avviso nella dashboard<br>';
    h += '<br>Le altre notifiche Gmail vengono <b style="color:rgba(255,255,255,0.6)">completamente ignorate</b>. Solo quelle con keyword di backup (QNAP, HBS, EaseUS, backup, ecc.) vengono processate.</div>';
    h += '</div>';
  }

  // Azioni
  h += '<button class="load-demo" style="width:100%;padding:14px 16px;border-radius:12px;border:1px solid var(--border);background:var(--surface);color:var(--text);cursor:pointer;text-align:left;font-size:13px;display:flex;align-items:center;gap:12px;margin-bottom:8px;font-family:inherit"><span style="font-size:20px">📊</span><div><div style="font-weight:700">Carica Dati Demo</div><div style="font-size:11px;color:var(--text-dim);margin-top:2px">Aggiunge avvisi di esempio QNAP + EaseUS</div></div></button>';
  h += '<button class="clear-all" style="width:100%;padding:14px 16px;border-radius:12px;border:1px solid rgba(220,38,38,0.12);background:rgba(220,38,38,0.04);color:#f87171;cursor:pointer;text-align:left;font-size:13px;display:flex;align-items:center;gap:12px;margin-bottom:16px;font-family:inherit"><span style="font-size:20px">🗑</span><div><div style="font-weight:700">Cancella Tutti i Dati</div><div style="font-size:11px;color:rgba(248,113,113,0.5);margin-top:2px">Rimuove tutti gli avvisi salvati</div></div></button>';

  // Sicurezza
  h += '<div style="padding:16px;border-radius:12px;background:rgba(30,64,175,0.06);border:1px solid rgba(30,64,175,0.1)">';
  h += '<div style="font-size:12px;font-weight:700;color:#60a5fa;margin-bottom:10px">🔒 Sicurezza e Privacy</div>';
  h += '<div style="font-size:11px;color:rgba(255,255,255,0.45);line-height:1.8">';
  h += '• Tutti i dati restano nel telefono<br>';
  h += '• Nessun server remoto, nessun cloud<br>';
  h += '• Solo le notifiche con keyword backup vengono lette<br>';
  h += '• Le altre notifiche Gmail sono ignorate al 100%<br>';
  h += '• Il permesso può essere revocato in qualsiasi momento<br>';
  h += '• Codice offuscato con ProGuard + JS Obfuscator</div></div>';

  h += '<div style="text-align:center;margin-top:16px;font-size:10px;color:var(--text-faint)">Backup Monitor v2.0</div>';
  return h;
}

// ═══════════════════════════════════════
// ██  EVENT BINDING
// ═══════════════════════════════════════
function bindEvents() {
  document.querySelectorAll(".tab").forEach(t => { t.onclick = () => { state.view = t.dataset.view; render(); }; });
  document.querySelectorAll(".stat").forEach(el => { el.onclick = () => { state.filter = state.filter===el.dataset.filter?null:el.dataset.filter; render(); }; });

  const si = $("#search-input");
  if (si) { si.oninput = () => { state.search = si.value; render(); si.focus(); }; requestAnimationFrame(() => { si.selectionStart = si.selectionEnd = si.value.length; }); }

  document.querySelectorAll(".clear-search").forEach(el => { el.onclick = () => { state.search = ""; render(); }; });
  document.querySelectorAll(".remove-filter").forEach(el => { el.onclick = () => { state.filter = null; render(); }; });
  document.querySelectorAll(".alert-header").forEach(el => { el.onclick = () => { state.expandedId = state.expandedId===el.dataset.id?null:el.dataset.id; render(); }; });

  document.querySelectorAll(".delete-btn").forEach(el => {
    el.onclick = async (e) => { e.stopPropagation(); await deleteAlertById(el.dataset.id); state.alerts = state.alerts.filter(a=>a.id!==el.dataset.id); render(); };
  });

  document.querySelectorAll(".load-demo").forEach(el => {
    el.onclick = async () => { const p = DEMOS.map(parseEmail).filter(Boolean); for (const a of p) await saveAlert(a); state.alerts = await loadAlerts(); state.view = "dashboard"; render(); };
  });

  document.querySelectorAll(".clear-all").forEach(el => {
    el.onclick = async () => { await clearAllAlerts(); state.alerts = []; state.filter = null; render(); };
  });

  document.querySelectorAll(".goto-share").forEach(el => { el.onclick = () => { state.view = "share"; render(); }; });

  // Enable listener buttons
  ["enable-listener-btn", "enable-listener-btn2", "enable-listener-btn3"].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.onclick = () => { if (hasNative()) window.NativeBridge.openListenerSettings(); };
  });

  // Share textarea
  const ta = $("#share-textarea");
  if (ta) { ta.oninput = () => { state.shareText = ta.value; const b = $("#analyze-btn"); if (b) b.disabled = !ta.value.trim(); }; }

  const ab = $("#analyze-btn");
  if (ab) {
    ab.onclick = async () => {
      if (!state.shareText.trim()) return;
      const p = parseEmail(state.shareText);
      if (!p) { const r = $("#share-result"); if (r) r.innerHTML = '<div style="margin-top:10px;padding:12px;border-radius:10px;background:rgba(248,113,113,0.1);border:1px solid rgba(248,113,113,0.2);color:#f87171;font-size:12.5px;font-weight:700;text-align:center">Testo non riconosciuto</div>'; return; }
      await saveAlert(p); state.alerts = await loadAlerts(); state.shareText = "";
      const c = CFG[p.status]; const r = $("#share-result");
      if (r) r.innerHTML = '<div style="margin-top:10px;padding:12px;border-radius:10px;background:'+c.bg+';border:1px solid '+c.accent+';color:'+c.color+';font-size:12.5px;font-weight:700;text-align:center">'+c.icon+' '+esc(p.jobName)+'</div>';
      setTimeout(() => { state.view = "dashboard"; render(); }, 1500);
    };
  }
}

// ═══════════════════════════════════════
// ██  INIT
// ═══════════════════════════════════════
async function init() {
  if ("serviceWorker" in navigator) { try { await navigator.serviceWorker.register("./sw.js"); } catch {} }

  try { state.alerts = await loadAlerts(); } catch { state.alerts = []; }

  // Check listener status
  if (hasNative()) {
    try { state.listenerEnabled = window.NativeBridge.isListenerEnabled(); } catch {}
    startNativePoll();
  }

  // Share Target (PWA URL)
  const params = new URLSearchParams(window.location.search);
  const shared = params.get("shared");
  if (shared) { state.shareText = decodeURIComponent(shared); state.view = "share"; window.history.replaceState({}, "", "./"); }

  // Android Share Intent
  window.addEventListener("backupShared", function(e) {
    if (e.detail) { state.shareText = e.detail; state.view = "share"; render(); }
  });

  render();
}

document.addEventListener("DOMContentLoaded", init);
