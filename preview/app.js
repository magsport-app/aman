/* مساعد أمان — v1 */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const fmt = n => (n == null || isNaN(n)) ? '—' : Math.round(n).toLocaleString('en-US');
const money = n => fmt(n) + ' ج.م';
const shortMoney = n => {
  if (n == null || isNaN(n)) return '—';
  const v = Math.abs(n);
  if (v >= 1e6) return (n / 1e6).toFixed(1) + ' مليون';
  if (v >= 1e5) return Math.round(n / 1000) + ' ألف';
  return fmt(n);
};
const BUILD = '2026-12-27.09';
// build guard removed (it could reload the app on launch)
(async function hardResetOnce() {
  try {
    if (localStorage.getItem('aman_reset_78') === '1') return;
    localStorage.setItem('aman_reset_78', '1');
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister().catch(() => {})));
    }
    if (window.caches && caches.keys) {
      const ks = await caches.keys();
      await Promise.all(ks.map(k => caches.delete(k).catch(() => {})));
    }
  } catch (e) {}
})();
const API = localStorage.getItem('aman_api') || 'https://aman-data.mi5544do.workers.dev';
let KEY = localStorage.getItem('aman_key') || '';
const DAYS = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
let DATA = null, RAW = null, tab = 'today';
let PENDING = null;
let GATED = false;

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2200);
}
function iso(d) { return d.toISOString().slice(0, 10); }
const dmy = s => { if (!s) return ''; const p = s.split('-'); return p[2] + '/' + p[1]; };
const monthName = s => { try { return new Date(s + 'T00:00:00').toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' }); } catch (e) { return ''; } };
function parseD(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function dayLabel(s) {
  const d = parseD(s), today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((d - today) / 86400000);
  const base = `${DAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
  if (diff === 0) return 'النهاردة ' + base;
  if (diff === 1) return 'بكرة ' + base;
  return base;
}
function relTime(isoStr) {
  const t = new Date(isoStr), m = Math.round((Date.now() - t.getTime()) / 60000);
  if (isNaN(m)) return '—';
  if (m < 1) return 'دلوقتي';
  if (m < 60) return `من ${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return `من ${h} ساعة`;
  return `من ${Math.round(h / 24)} يوم`;
}
const wa = n => { let d=(n||'').replace(/\D/g,''); if(d.startsWith('00')) d=d.slice(2); if(d.startsWith('0')) d='20'+d.slice(1); else if(d.startsWith('1')&&d.length===10) d='20'+d; return d? 'https://wa.me/'+d : ''; };
const WA_ICON = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.46 1.32 4.96L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91C21.96 6.45 17.5 2 12.04 2zm0 18.15h-.01a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.11.82.83-3.04-.2-.31a8.18 8.18 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.24-8.24 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.24 8.23zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.14-.25-.02-.39.11-.51.11-.11.25-.29.37-.43.13-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.24 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.08.14-1.18-.06-.11-.22-.17-.47-.29z"/></svg>';
const initials = n => ((n || '').trim().split(/\s+/)[0] || '')[0] || '';


/* ---------- access: name + 4-digit code ----------
   رئيس المجموعة بيفتح الفرع كله بكوده، والأخصائي بيفتح محفظته بكوده.
   الأكواد محفوظة على السيرفر (KV: ocodes) — مش جوه التطبيق. */
const MANAGER = 'محمد البشبيشي';
const VKEY = 'aman_viewer_v1';
let CODES = null;
function viewer() { try { const v = JSON.parse(localStorage.getItem(VKEY) || 'null'); return (v && v.n && v.as) ? v : null; } catch (e) { return null; } }
function serverScope() { return (RAW && RAW.viewer && RAW.viewer.scope) || ''; }
function isManager() {
  const sc = serverScope();
  if (sc) return sc === 'branch';
  const v = viewer();
  return !!v && v.as === 'manager';
}
function isBranchView() { const v = viewer(); return !!v && v.as === 'manager' && v.n === MANAGER; }
function shortName(n) { if ((n || '') === 'owner') return 'الإدارة'; return (n || '').replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).join(' '); }
function scopeFor(d, v) {
  if (!d) return d;
  const sc = serverScope();
  if (/^officer:/.test(sc)) v = { n: sc.slice(8).trim(), as: 'officer' };
  if (!v || (v.as === 'manager' && v.n === MANAGER)) return d;
  const m = s => officerMatch(s || '', v.n);
  const clients = (d.clients || []).filter(c => m(c.officer));
  const codes = new Set(clients.map(c => c.code));
  const keep = r => m(r.officer) || codes.has(r.code);
  const due = (d.due || []).filter(keep);
  const overdue = (d.overdue || []).filter(keep);
  const collected = (d.collected || []).filter(keep);
  const officers = (d.officers || []).filter(o => officerMatch(o.name, v.n));
  const o0 = officers[0] || {};
  const today = iso(new Date());
  const dt = due.filter(x => x.date === today);
  const sum = (a, k) => a.reduce((t, x) => t + (x[k] || 0), 0);
  const outAmount = clients.reduce((t, c) => t + (c.balance || 0), 0);
  let insts = d.insts, instOffs = d.instOffs;
  if (Array.isArray(d.insts) && Array.isArray(d.instOffs)) {
    const idxKeep = d.instOffs.map((n, i) => officerMatch(n, v.n) ? i : -1).filter(i => i >= 0);
    const keepSet = new Set(idxKeep);
    insts = d.insts.filter(r => keepSet.has(r[4]));
    instOffs = d.instOffs;
  }
  return Object.assign({}, d, {
    insts: insts, instOffs: instOffs,
    clients: clients, due: due, overdue: overdue, collected: collected, officers: officers,
    branch: (d.branch || 'الفرع') + ' · ' + shortName(v.n),
    viewer: { who: v.as, scope: v.n },
    totals: {
      due_today: { count: dt.length, amount: sum(dt, 'amount') },
      overdue: { count: overdue.length, amount: sum(overdue, 'amount') },
      outstanding: { clients: clients.length, amount: outAmount || o0.outstanding || 0 },
      mtd_disbursed: o0.mtd_amount != null ? { count: o0.mtd_count, amount: o0.mtd_amount } : null,
      collection_rate: null
    }
  });
}
function applyViewer() { if (RAW) DATA = scopeFor(RAW, viewer()); }

/* ---------- name + code screen ---------- */
let GATE_SEL = '', GATE_MODE = 'login';
let OFFICERS_CACHE = (function () { try { return JSON.parse(localStorage.getItem('aman_officers') || '[]'); } catch (e) { return []; } })();
function gateOfficers() {
  const src = RAW || DATA || {};
  const fromData = (src.officers || []).map(o => o.name).filter(n => n && !/مشكوك/.test(n));
  if (fromData.length) return fromData;
  return (OFFICERS_CACHE || []).filter(n => n && !/مشكوك/.test(n));
}
async function loadOfficers() {
  try {
    const r = await fetch(API.replace(/\/$/, '') + '/officers', { cache: 'no-store' });
    const j = await r.json();
    if (j && Array.isArray(j.officers) && j.officers.length) {
      OFFICERS_CACHE = j.officers;
      try { localStorage.setItem('aman_officers', JSON.stringify(j.officers)); } catch (e) {}
      return true;
    }
  } catch (e) {}
  return false;
}
function renderWhoGate() {
  const box = $('#whoList'); if (!box) return;
  const list = gateOfficers();
  const cur = GATE_SEL || '';
  let html = `<button class="whoitem${cur === MANAGER ? ' on' : ''}" data-who="${MANAGER}">
      <span class="whoav" style="background:#0b5d4b;color:#fff">م</span>
      <span class="whotx"><b>محمد البشبيشي</b><small>${GATE_MODE === 'manager' ? 'كل الفرع' : 'رئيس المجموعة — بكوده'}</small></span>
      <span class="whock">✓</span></button>`;
  html += list.map(n => {
    const res = /مستقيل/.test(n);
    return `<button class="whoitem${cur === n ? ' on' : ''}" data-who="${n.replace(/"/g, '&quot;')}">
      <span class="whoav">${(n.trim()[0] || '')}</span>
      <span class="whotx"><b>${n.replace(/\(.*?\)/g, '').trim()}</b><small>${res ? 'أخصائية — مستقيلة' : (GATE_MODE === 'manager' ? 'محفظة' : 'أخصائي — بكود')}</small></span>
      <span class="whock">✓</span></button>`;
  }).join('');
  if (!list.length) html += `<div class="note" style="margin:8px 0">بتحميل قائمة الأخصائيين…</div>`;
  box.innerHTML = html;
  syncGateChrome();
}
function syncGateChrome() {
  const isMgrName = GATE_SEL === MANAGER || !GATE_SEL;
  const wrap = $('#whoCodeWrap');
  if (wrap) wrap.hidden = (GATE_MODE === 'manager');
  const btn = $('#whoGo');
  if (btn) {
    btn.textContent = GATE_MODE === 'manager' ? (GATE_SEL === MANAGER ? 'افتح الفرع' : 'افتح المحفظة') : 'دخول';
    const code = (($('#whoCode') || {}).value || '').replace(/\D/g, '');
    const ok = GATE_MODE === 'manager' ? !!GATE_SEL : (!!GATE_SEL && code.length >= 4);
    btn.disabled = !ok;
    btn.style.opacity = ok ? '1' : '.55';
  }
  const lab = $('#whoCodeLab');
  if (lab) lab.textContent = GATE_SEL ? 'كود ' + shortName(GATE_SEL) : 'الكود';
  const t = $('#whoTitle'), sub = $('#whoSub');
  if (t) t.textContent = GATE_MODE === 'manager' ? 'تفتح محفظة مين؟' : 'مين اللي بيفتح التطبيق؟';
  if (sub) sub.textContent = GATE_MODE === 'manager' ? 'اختار الأخصائي — من غير كود، انت رئيس المجموعة' : 'اسمك + الكود بتاعك. الكود بيفتح محفظتك انت بس.';
}
function showWhoGate(mode) {
  GATED = true;
  GATE_SEL = '';
  GATE_MODE = mode || 'login';
  renderWhoGate();
  const g = $('#whoGate'); if (g) g.hidden = false;
  const c = $('#whoCode'); if (c) c.value = '';
  const e = $('#whoErr'); if (e) { e.hidden = true; e.textContent = ''; }
  syncGateChrome();
  try { document.body.style.overflow = 'hidden'; } catch (e2) {}
}
function hideWhoGate() {
  const g = $('#whoGate'); if (g) g.hidden = true;
  try { document.body.style.overflow = ''; } catch (e) {}
  GATED = false;
}
function pickWho(n) {
  GATE_SEL = n;
  $$('#whoList .whoitem').forEach(b => { const on = b.dataset.who === n; b.classList.toggle('on', on); if (on) { try { b.scrollIntoView({ block: 'center' }); } catch (e) {} } });
  const e = $('#whoErr'); if (e) { e.hidden = true; e.textContent = ''; }
  syncGateChrome();
  const c = $('#whoCode');
  if (c && !$('#whoCodeWrap').hidden) setTimeout(() => c.focus(), 60);
}
function whoErr(t) { const e = $('#whoErr'); if (e) { e.textContent = t; e.hidden = false; } }
function enter(name, as) {
  localStorage.setItem(VKEY, JSON.stringify({ n: name, as: as, at: new Date().toISOString() }));
  hideWhoGate();
  safe(maybeShowInstallBar);
  applyViewer();
  safe(render);
  safe(() => go('home'));
  toast(name === MANAGER ? 'أهلاً يا رئيس المجموعة — كل الفرع' : (as === 'manager' ? 'بتشوف محفظة ' + shortName(name) : 'أهلاً ' + shortName(name)));
  if (!DATA) loadData(false);
}
async function confirmWho() {
  if (!GATE_SEL) return;
  if (GATE_MODE === 'manager') { enter(GATE_SEL, 'manager'); return; }
  const code = (($('#whoCode') || {}).value || '').replace(/\D/g, '');
  if (code.length < 4) { whoErr('اكتب الكود'); return; }
  const btn = $('#whoGo');
  if (btn) { btn.disabled = true; btn.textContent = 'بيتأكد…'; }
  try {
    const r = await fetch(API.replace(/\/$/, '') + '/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: GATE_SEL, code: code }) });
    const j = await r.json().catch(() => ({}));
    if (j && j.ok && j.token) {
      const prev = viewer();
      if (prev && prev.n !== GATE_SEL) clearUserCaches();
      KEY = j.token;
      try { localStorage.setItem('aman_key', KEY); } catch (e) {}
      localStorage.setItem(VKEY, JSON.stringify({ n: j.name || GATE_SEL, as: j.scope === 'branch' ? 'manager' : 'officer', at: new Date().toISOString() }));
      RAW = null; DATA = null;
      hideWhoGate();
      applyViewer();
      safe(() => go('home'));
      toast(j.scope === 'branch' ? 'أهلاً يا رئيس المجموعة — كل الفرع' : 'أهلاً ' + shortName(j.name || GATE_SEL));
      loadData(true);
      return;
    }
    whoErr(j && j.error === 'no_code' ? 'الاسم ده لسه من غير كود — كلّم رئيس المجموعة' : 'الكود غلط — جرّب تاني');
  } catch (e) { whoErr('مفيش اتصال — جرّب تاني'); }
  if (btn) { btn.disabled = false; btn.textContent = 'دخول'; }
}
function switchWho() { showWhoGate(isManager() ? 'manager' : 'login'); }
function clearUserCaches() {
  ['aman_key', 'aman_cache', VKEY, 'aman_notes_v2', 'aman_notes_queue_v2', 'aman_paid', 'aman_snaps', 'aman_dues_from', 'aman_dues_to', 'aman_fetched_at'].forEach(k => { try { localStorage.removeItem(k); } catch (e) {} });
  KEY = ''; RAW = null; DATA = null; CODES = null;
  DUES_FROM = ''; DUES_TO = '';
}
function logout() {
  clearUserCaches();
  GATE_SEL = '';
  showWhoGate('login');
  loadOfficers().then(() => safe(renderWhoGate));
  toast('اتسجل خروج');
}

/* ---------- officer codes screen (manager) ---------- */
function newCode(taken) {
  let c = '';
  for (let i = 0; i < 40; i++) {
    c = String(Math.floor(1000 + Math.random() * 9000));
    if (!taken.has(c)) break;
  }
  return c;
}
async function loadCodes() {
  if (!KEY) return null;
  try {
    const r = await fetch(API.replace(/\/$/, '') + '/ocodes?k=' + encodeURIComponent(KEY), { cache: 'no-store' });
    const j = await r.json();
    if (j && j.ok) { CODES = j.codes || {}; return CODES; }
  } catch (e) {}
  return CODES;
}
async function renderCodes() {
  const el = $('#codesList'); if (!el) return;
  if (!CODES) {
    el.innerHTML = emptyHTML('بيتحميل أكواد الأخصائيين…');
    const got = await loadCodes();
    if (!got) {
      const sub0 = $('#codesSub'); if (sub0) sub0.textContent = 'مقدرتش أقرا الأكواد من السيرفر';
      el.innerHTML = `<div class="card" style="padding:12px"><div style="font-size:12.5px;font-weight:800;color:#b3261e">مقدرتش أقرا الأكواد</div>
        <div class="sub" style="margin-top:4px;font-size:11.5px">اتأكد إنك داخل بكود رئيس المجموعة، وجرّب تحديث البيانات من «المزيد».</div></div>`;
      return;
    }
  }
  const names = gateOfficers();
  const map = CODES || {};
  const missing = names.filter(n => !map[n]);
  const mgrCode = map[MANAGER] || '';
  const sub = $('#codesSub');
  if (sub) sub.textContent = names.length ? (missing.length ? `${fmt(names.length)} أخصائي · ${fmt(missing.length)} لسه من غير كود` : `${fmt(names.length)} أخصائي — كلهم عندهم أكواد`) : 'قائمة الأخصائيين مش متاحة';
  const mgrRow = `<div class="row" style="cursor:default;background:#f4f9f6;align-items:flex-start">
      <div class="av" style="background:#0b5d4b;color:#fff;margin-top:2px">م</div>
      <div class="mid"><div class="nm">محمد البشبيشي</div>
        <div class="num" style="font-size:19px;font-weight:900;letter-spacing:6px;color:#0b5d4b;margin-top:4px">${mgrCode || '—'}</div>
        <div class="mt"><span>كود رئيس المجموعة — بيفتح الفرع كله</span></div>
        ${mgrCode ? `<div style="margin-top:6px"><button class="mini" data-copy-code="${MANAGER}" style="background:#eef6f2;color:#0b5d4b;border:1px solid #cfe3d9;border-radius:9px;padding:5px 12px;font-family:inherit;font-weight:800;font-size:11px">نسخ الكود</button></div>` : ''}</div>
    </div>`;
  const rows = names.map(n => {
    const c = map[n] || '';
    return `<div class="row" style="cursor:default;align-items:flex-start">
      <div class="av" style="background:#e8efea;color:#0b5d4b;margin-top:2px">${(n.trim()[0] || '')}</div>
      <div class="mid">
        <div class="nm">${n.replace(/\(.*?\)/g, '').trim()}</div>
        <div class="num" style="font-size:19px;font-weight:900;letter-spacing:6px;color:#0b5d4b;margin-top:4px">${c || '—'}</div>
        ${c ? `<div style="margin-top:6px"><button class="mini" data-copy-code="${n.replace(/"/g, '&quot;')}" style="background:#eef6f2;color:#0b5d4b;border:1px solid #cfe3d9;border-radius:9px;padding:5px 12px;font-family:inherit;font-weight:800;font-size:11px">نسخ الكود</button></div>` : ''}
      </div>
    </div>`;
  }).join('');
  el.innerHTML = `${missing.length ? `<div style="display:flex;gap:8px;margin-bottom:10px">
      <button id="codesGen" style="flex:1;background:var(--brand);color:#fff;font-weight:800;padding:11px;border-radius:11px;font-family:inherit">توليد الأكواد الناقصة (${fmt(missing.length)})</button>
    </div>` : ''}
    <div class="rows">${mgrRow}${rows || ''}</div>
    <div class="note">الكود بيفتح محفظة صاحبه بس. ابعته لكل أخصائي بنفسك — مفيش حد بيشوفه غيرك.</div>`;
  const gen = $('#codesGen');
  if (gen) gen.addEventListener('click', async () => {
    gen.disabled = true; gen.textContent = 'بيتحفظ…';
    const taken = new Set(Object.values(map));
    const next = Object.assign({}, map);
    names.forEach(n => { if (!next[n]) { const c = newCode(taken); taken.add(c); next[n] = c; } });
    try {
      const r = await fetch(API.replace(/\/$/, '') + '/ocodes?k=' + encodeURIComponent(KEY), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ codes: next }) });
      const j = await r.json();
      if (j && j.ok) { CODES = j.codes || next; toast('اتحفظت الأكواد'); }
      else toast('مقدرتش أحفظ الأكواد');
    } catch (e) { toast('مفيش اتصال'); }
    safe(renderCodes);
  });
}
document.addEventListener('click', e => {
  const cp = e.target.closest('[data-copy-code]');
  if (!cp) return;
  const n = cp.dataset.copyCode;
  const code = (CODES || {})[n] || '';
  const txt = `كودك في تطبيق مساعد أمان: ${code}`;
  try { navigator.clipboard.writeText(txt); toast('اتنسخ: ' + code); } catch (err) { toast('الكود: ' + code); }
});
/* ---------- data ---------- */
let TOKENIZED = false;
async function ensureToken() {
  if (!KEY) return false;
  if (TOKENIZED) return true;
  try {
    const r = await fetch(API.replace(/\/$/, '') + '/enroll?k=' + encodeURIComponent(KEY), { method: 'POST' });
    if (r.ok) {
      const j = await r.json();
      if (j.token) { KEY = j.token; localStorage.setItem('aman_key', KEY); }
      TOKENIZED = true;
      return true;
    }
    return false;
  } catch (e) { return true; }
}
function showGate(err) {
  const g = $('#gate'); g.hidden = false;
  $('#gateErr').hidden = !err;
  setTimeout(() => $('#gateInput').focus(), 60);
}
function setBusy(on) {
  const bar = $('#refreshBar');
  if (bar) bar.hidden = !on;
  if (!on) { const c0 = $('#chipUpdated'); if (c0) c0.classList.remove('busy'); }
  if (on) { const c = $('#chipUpdated'); if (c) c.classList.add('busy'); if (c) c.innerHTML = '<i></i><span>بيتم التحديث…</span><svg class="chiprf spinrf" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/></svg>'; }
}
function lastFetchAt() {
  const v = localStorage.getItem('aman_fetched_at') || '';
  return v || (DATA && DATA.generated_at) || '';
}
function chipState() {
  const el = $('#chipUpdated');
  if (!el) return;
  const when = lastFetchAt();
  if (!when) return;
  const ageMin = (Date.now() - new Date(when).getTime()) / 60000;
  const stale = ageMin > 60;
  el.classList.remove('err');
  el.classList.toggle('stale', stale);
  el.classList.toggle('fresh', !stale);
  el.innerHTML = `<i></i><span>آخر تحديث ${relTime(when)}${stale ? ' · قديمة' : ''}</span><svg class="chiprf" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/></svg>`;
}
function chipError(txt) {
  const el = $('#chipUpdated');
  if (!el) return;
  el.classList.remove('fresh', 'stale');
  el.classList.add('err');
  el.innerHTML = `<i style="background:#ff9a8a"></i><span>${txt || 'فشل التحديث — جرّب تاني'}</span><svg class="chiprf" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/></svg>`;
  setTimeout(() => { safe(chipState); }, 4000);
}
async function refreshNow() {
  setBusy(true);
  const ok = await loadData(true);
  if (ok) {
    localStorage.setItem('aman_fetched_at', new Date().toISOString());
    OFFLINE_SINCE = '';
    safe(chipState);
    toast('اتحدثت البيانات');
  } else {
    chipError('فشل التحديث — جرّب تاني');
  }
  setBusy(false);
  return ok;
}
async function loadData(force) {
  const base = API.replace(/\/$/, '');
  if (force) setBusy(true);
  if (KEY && !(await ensureToken())) { showGate(true); $('#chipUpdated').innerHTML = '<i style="background:#ff9a8a"></i><span>الرمز مش صالح</span>'; return false; }
  const url = base + '/data' + (KEY ? '?k=' + encodeURIComponent(KEY) : '');
  const br0 = $('#btnRefresh'); if (br0) br0.classList.add('spin');
  try {
    const r = await fetch(url + (force ? (url.includes('?') ? '&' : '?') + 't=' + Date.now() : ''), { cache: force ? 'reload' : 'default' });
    if (r.status === 403) { showGate(!!KEY); $('#chipUpdated').innerHTML = '<i style="background:#ff9a8a"></i><span>محتاج رمز الدخول</span>'; return false; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    RAW = await r.json();
    localStorage.setItem('aman_cache', JSON.stringify(RAW));
    localStorage.setItem('aman_fetched_at', new Date().toISOString());
    applyViewer();
    if (GATED) { loadOfficers().then(() => safe(renderWhoGate)); }
    render();
    syncNotes().then(ok => { if (ok) { safe(renderDues); safe(() => renderOfficerClients($('#ocSearch') ? $('#ocSearch').value : '')); } });
    flushNotes();
    safe(pushSnapshot);
    safe(loadSnaps);
    safe(loadPaid);
    safe(weekNotify);
    safe(() => morningNotify(false));
    return true;
  } catch (e) {
    const c = localStorage.getItem('aman_cache');
    if (c) { RAW = JSON.parse(c); OFFLINE_SINCE = RAW.generated_at || ''; applyViewer(); render(); toast('مفيش اتصال — بيعرض آخر نسخة'); return false; }
    $('#chipUpdated').innerHTML = '<i style="background:#ff9a8a"></i><span>تعذّر تحميل البيانات</span>';
    toast('تعذّر تحميل البيانات');
    return false;
  } finally { const br = $('#btnRefresh'); if (br) br.classList.remove('spin'); setBusy(false); const pt = $('#ptr'); if (pt) pt.classList.remove('on'); }
}


/* ---------- self-healing shell ----------
   A stale cached index.html (older build) must never blank the app:
   every section we write into is created if the markup lacks it. */
function ensureScreen(id, html) {
  let s = document.getElementById('s-' + id);
  if (s) return s;
  s = document.createElement('section');
  s.className = 'screen';
  s.id = 's-' + id;
  s.innerHTML = html;
  (document.querySelector('main') || document.body).appendChild(s);
  return s;
}
function ensureHome() {
  let home = document.getElementById('s-home');
  if (!home) { home = ensureScreen('home', ''); home.classList.add('on'); }
  let host = document.getElementById('homeBoxes');
  if (!host) { host = document.createElement('div'); host.className = 'hgrid'; host.id = 'homeBoxes'; home.appendChild(host); }
  return host;
}
function safe(fn) { try { fn(); } catch (e) { console.error(e); } }
function ensureShell() {
  ensureHome();
  ensureScreen('codes', `<button class="backlink" data-goto="more">‹ رجوع للمزيد</button>
    <div class="card kpi wide" style="margin-bottom:12px">
      <div class="lab"><span class="dot" style="background:var(--brand)"></span>أكواد الأخصائيين</div>
      <div class="sub" id="codesSub">—</div>
      <div class="sub">كل أخصائي بيدخل اسمه + الكود بتاعه، والتطبيق بيفتح محفظته لوحدها.</div>
    </div>
    <div id="codesList"></div>`);
  ensureScreen('prod', `<button class="backlink" data-goto="home">‹ رجوع للرئيسية</button>
    <div id="prodTop"></div>
    <h2 class="sec">إنتاجية كل أخصائي — الشهر الحالي</h2>
    <div id="prodList"></div>`);
  ensureScreen('rate', `<button class="backlink" data-goto="home">‹ رجوع للرئيسية</button>
    <div id="rateTop"></div>
    <h2 class="sec">نسبة السداد لكل محفظة</h2>
    <div id="rateList"></div>`);
  ensureScreen('req', '<button class="backlink" data-goto="home">‹ رجوع للرئيسية</button>');
  ensureScreen('hidden', `<button class="backlink" data-goto="more">‹ رجوع للمزيد</button>
    <div class="card kpi wide" style="margin-bottom:12px">
      <div class="lab"><span class="dot" style="background:var(--muted)"></span>عملاء مخفيين من المتأخرات</div>
      <div class="sub" id="hiddenCount"></div>
      <div class="sub">الإخفاء على التليفون بس — مش بيغيّر أي حاجة على البوابة.</div>
    </div>
    <div id="hiddenList"></div>`);
}


/* ---------- locally hidden clients (display only, phone-side) ---------- */
try {
  localStorage.removeItem('aman_hidden');
  localStorage.removeItem('aman_notes');
  localStorage.removeItem('aman_notes_queue');
} catch (e) {}
function hiddenList() {
  try { const v = JSON.parse(localStorage.getItem('aman_hidden_v2') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
}
const instKey = (code, date) => code + '|' + date;
function notesList() { try { const v = JSON.parse(localStorage.getItem('aman_notes_v2') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function myName() { const v = viewer(); return (v && v.n) || ''; }
function noteTime(n) { return n.updated_at || n.at || ''; }
function getNote(code, date) {
  const me = myName();
  const all = notesList().filter(x => x.code === code && (x.promise || x.note));
  if (!all.length) return null;
  const pick = list => {
    const own = list.filter(x => (x.author || '') === me);
    const pool = own.length ? own : list;
    return pool.slice().sort((a, b) => noteTime(b).localeCompare(noteTime(a)))[0];
  };
  const exact = all.filter(x => x.date === date);
  if (exact.length) return pick(exact);
  const mon = (date || '').slice(0, 7);
  const sameMonth = all.filter(x => (x.date || '').slice(0, 7) === mon);
  if (sameMonth.length) return pick(sameMonth);
  return pick(all);
}
function setNote(code, date, promise, text) {
  if (!code || !date) return;
  const me = myName();
  const l = notesList().filter(x => !(x.code === code && x.date === date && (x.author || '') === me));
  if (promise || text) l.push({ code, date, promise: promise || '', note: text || '', author: me, at: new Date().toISOString() });
  localStorage.setItem('aman_notes_v2', JSON.stringify(l));
}
const notesUrl = () => API.replace(/\/$/, '') + '/notes';
async function syncNotes() {
  try {
    if (!(await ensureToken())) return false;
    const r = await fetch(notesUrl() + '?k=' + encodeURIComponent(KEY), { cache: 'no-store' });
    if (!r.ok) return false;
    const j = await r.json();
    const map = new Map();
    const keyOf = (code, date, author) => code + '|' + date + '|' + (author || '');
    notesList().forEach(n => map.set(keyOf(n.code, n.date, n.author), n));
    (j.notes || []).forEach(n => {
      const date = n.installment_date || (n.month ? n.month + '-01' : '');
      if (!n.code || !date) return;
      const author = n.author || n.updated_by || n.officer || '';
      map.set(keyOf(n.code, date, author), { code: n.code, date, promise: n.promise || '', note: n.note || '', month: n.month || date.slice(0, 7), author, updated_at: n.updated_at || '' });
    });
    localStorage.setItem('aman_notes_v2', JSON.stringify([...map.values()]));
    return true;
  } catch (e) { return false; }
}
async function pushNote(p, queueOnFail) {
  try {
    if (!(await ensureToken())) throw new Error('no token');
    const r = await fetch(notesUrl() + '?k=' + encodeURIComponent(KEY), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) });
    if (!r.ok) throw new Error('http ' + r.status);
    return true;
  } catch (e) {
    if (queueOnFail !== false) {
      const q = JSON.parse(localStorage.getItem('aman_notes_queue_v2') || '[]');
      q.push(p);
      localStorage.setItem('aman_notes_queue_v2', JSON.stringify(q));
    }
    return false;
  }
}
async function flushNotes() {
  const q = JSON.parse(localStorage.getItem('aman_notes_queue_v2') || '[]');
  if (!q.length) return 0;
  const left = [];
  for (const p of q) { const ok = await pushNote(p, false); if (!ok) left.push(p); }
  localStorage.setItem('aman_notes_queue_v2', JSON.stringify(left));
  return q.length - left.length;
}
function noteBadge(n) {
  if (!n || (!n.promise && !n.note)) return '';
  const who = n.author ? ' — ' + shortName(n.author) : '';
  const txt = n.note ? `المعاد: ${n.note}` : `المعاد: ${dmy(n.promise)}`;
  return `<div class="noteline"><span style="display:inline-block;background:rgba(15,122,61,.13);color:#0b7a3d;font-weight:900;font-size:12.5px;padding:2px 8px;border-radius:8px;margin-top:4px">${txt}${who}</span></div>`;
}
function clientMonthDate(code) {
  const ov = (DATA.overdue || []).find(r => r.code === code);
  if (ov) return ov.date;
  const todayIso = iso(new Date()), ym = todayIso.slice(0, 7);
  const du = (DATA.due || []).find(r => r.code === code && r.date && r.date.slice(0, 7) === ym && r.date >= todayIso);
  return du ? du.date : '';
}
function hiddenKeys() { return new Set(hiddenList().map(x => instKey(x.code, x.date))); }
function hideInstallment(code, name, date, amount) {
  if (!code || !date) return;
  const l = hiddenList().filter(x => instKey(x.code, x.date) !== instKey(code, date));
  l.push({ code, name: name || '', date, amount: amount || 0, at: new Date().toISOString() });
  localStorage.setItem('aman_hidden_v2', JSON.stringify(l));
  safe(() => { if (DATA) render(); });
}
function unhideInstallment(code, date) {
  localStorage.setItem('aman_hidden_v2', JSON.stringify(hiddenList().filter(x => instKey(x.code, x.date) !== instKey(code, date))));
  safe(() => { if (DATA) render(); });
}

let RENDERING = false;
function render() {
  if (!DATA || GATED) return;
  if (RENDERING) return;
  RENDERING = true;
  try { renderInner(); } finally { RENDERING = false; }
}
function renderInner() {
  const t = DATA.totals || {};
  chipState();
  $('#chipDemo').hidden = DATA.source !== 'demo';
  $('#moreUpdated').textContent = new Date(DATA.generated_at).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });
  const _v = viewer(); const _ws = $('#whoState');
  if (_ws) _ws.textContent = _v ? (_v.as === 'manager' ? (_v.n === MANAGER ? 'رئيس المجموعة — كل الفرع' : 'رئيس المجموعة · محفظة ' + shortName(_v.n)) : shortName(_v.n)) : 'مش متسجل';
  const _mc = $('#moreCodes'), _mo = $('#moreViewOff'), _mb = $('#moreBranch');
  if (_mc) _mc.style.display = isManager() ? '' : 'none';
  if (_mo) _mo.style.display = isManager() ? '' : 'none';
  if (_mb) _mb.style.display = (isManager() && !isBranchView()) ? '' : 'none';
  if (DATA.branch) $('#branchName').textContent = DATA.branch;

  /* home — six boxes, two per row, each tapping through to its section */
  const today = (DATA.due || []).filter(x => x.date === iso(new Date()));
  const _hid = hiddenKeys(), _paid = paidKeys();
  const late = (DATA.overdue || []).filter(x => !_hid.has(instKey(x.code, x.date)) && !_paid.has(instKey(x.code, x.date)));
  const lateAmount = late.reduce((s, x) => s + (x.amount || 0), 0);
  const out = t.outstanding || null;
  const offs = (DATA.officers || []).slice().sort((x, y) => (y.outstanding || 0) - (x.outstanding || 0));
  const mtd = t.mtd_disbursed || null;
  const branchRate = t.collection_rate || null;
  const rated = (DATA.officers || []).filter(o => o.collection_rate != null);
  const avgRate = rated.length ? rated.reduce((s, o) => s + o.collection_rate, 0) / rated.length : null;

  const box = o => `<div class="hbox" data-goto="${o.goto}"${o.tab ? ` data-tab="${o.tab}"` : ''}>
      <div class="hb-lab"><span class="dot" style="${o.dot ? `background:${o.dot}` : ''}"></span>${o.label}</div>
      <div class="hb-val num">${o.val}</div>
      <div class="hb-sub">${o.sub}</div>
      <div class="hb-go"><span>${o.foot}</span><i>‹</i></div>
    </div>`;

  let hbHtml = box({
    goto: 'dues', tab: 'today', label: 'أقساط النهاردة',
    val: `${fmt(today.length)} <small>قسط</small>`,
    sub: today.length ? money(t.due_today?.amount ?? 0) : 'مفيش مستحق النهاردة',
    foot: 'الأقساط'
  });
  hbHtml += box({
    goto: 'dues', tab: 'late', dot: 'var(--danger)', label: 'المتأخرات',
    val: `${fmt(late.length)} <small>قسط</small>`,
    sub: late.length ? money(lateAmount) : 'مفيش متأخرات',
    foot: 'المتأخرات'
  });
  if (out) hbHtml += box({
    goto: 'off', dot: 'var(--gold)', label: 'رصيد المحافظ',
    val: `${shortMoney(out.amount)} <small>ج.م</small>`,
    sub: `${fmt(out.clients)} عميل`,
    foot: 'المحافظ'
  });
  hbHtml += box({
    goto: 'off', dot: '#2f6f9e', label: 'محافظ الأخصائيين',
    val: offs.length ? `${fmt(offs.length)} <small>محفظة</small>` : '—',
    sub: offs.length ? `أعلى رصيد ${shortMoney(offs[0].outstanding)} ج.م` : 'البيانات مش متاحة',
    foot: 'الأخصائيين'
  });
  hbHtml += box({
    goto: 'prod', dot: 'var(--brand-2)', label: 'الإنتاجية',
    val: mtd ? `${shortMoney(mtd.amount)} <small>ج.م</small>` : '—',
    sub: mtd ? `${fmt(mtd.count)} تمويل الشهر الحالي` : 'البيانات مش متاحة',
    foot: 'الإنتاجية'
  });
  hbHtml += box({
    goto: 'req', dot: '#b3261e', label: 'الطلبات',
    val: 'طلب جديد', sub: 'تكويد عميل · رفع مرفقات', foot: 'الطلبات'
  });
  hbHtml += box({
    goto: 'rate', dot: '#8a6a1a', label: 'نسبة السداد',
    val: (branchRate || avgRate != null) ? `${(branchRate ? branchRate.pct : avgRate).toFixed(1)}%` : '—',
    sub: branchRate ? `الفرع · ${shortMoney(branchRate.paid)} من ${shortMoney(branchRate.total)} ج.م`
                    : (avgRate != null ? `متوسط ${fmt(rated.length)} من ${fmt((DATA.officers || []).length)} محفظة` : 'البيانات مش متاحة'),
    foot: 'نسب السداد'
  });
  hbHtml += box({
    goto: 'calc', dot: '#2f6f9e', label: 'حاسبة الأقساط',
    val: 'احسب القسط', sub: 'المبلغ والمدة والمنتج', foot: 'الحاسبة'
  });
  const prDue = promisesDue();
  if (prDue.length) {
    const worst = prDue[0];
    hbHtml = `<button class="hbox" data-goto="promises" style="grid-column:1/-1;width:100%;text-align:start;background:linear-gradient(160deg,#fff8e8,#fdf2d8);border:1px solid #ecdcae">
      <div class="hb-lab" style="color:#7a5a12"><span class="dot" style="background:var(--gold)"></span>وعود مستحقة</div>
      <div class="hb-val num" style="color:#6b4f10">${fmt(prDue.length)} <small style="color:#8a6a1a">وعد</small></div>
      <div class="hb-sub" style="color:#7a5a12">أقدم وعد: ${worst.name} — ${worst.note.slice(0, 30)}</div>
      <div class="hb-go" style="color:#8a6a1a"><span>شوف الوعود</span><i>‹</i></div>
    </button>` + hbHtml;
  }
  hbHtml = offlineStrip() + hbHtml;
  const host = ensureHome();
  if (host) host.innerHTML = hbHtml;
  const hq = ($('#homeSearchInput') || {}).value || '';
  if (hq) safe(() => homeSearch(hq));
  safe(renderDues);
  safe(renderHidden);
  safe(renderOfficers);
  if (PENDING) { const p = PENDING; PENDING = null; try { if (p.kind === 'officer') openOfficer(p.v); else { go('search'); openClient(p.v); } } catch (e) { toast('خطأ: ' + e.message); } }
  safe(() => renderSearch(($('#clientSearch') || {}).value || ''));
}

function emptyHTML(txt) {
  return `<div class="card empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>${txt}</div>`;
}
function rowHTML(r, late) {
  const phone = r.phone || '';
  const badge = late
    ? (r.days_late != null && r.days_late > 0
        ? `<span class="pill late">${r.days_late} يوم</span>`
        : `<span class="pill due">مستحق ${dmy(r.date)}</span>`)
    : '';
  return `<div class="row" data-client="${r.code || r.name}" style="cursor:pointer">
    <div class="av">${initials(r.name)}</div>
    <div class="mid">
      <div class="nm">${r.name}</div>
      <div class="mt"><span>${r.officer || ''}</span>${badge}</div>${noteBadge(getNote(r.code, r.date))}
    </div>
    <div class="end">
      <div class="amt num">${fmt(r.amount)} <small>ج.م</small></div>
    </div>
    ${phone ? `<a class="callbtn" href="tel:${phone}" aria-label="اتصال"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg></a>
      <a class="callbtn" style="background:#e7f6ec;color:#1f9d55" href="${wa(phone)}" target="_blank" rel="noopener" aria-label="واتساب">${WA_ICON}</a>` : ''}
  </div>`;
}

/* ---------- dues ---------- */
function setTab(t) {
  tab = t;
  $$('#duesSeg button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  renderDues();
}
let DUES_FROM = (function () { try { return localStorage.getItem('aman_dues_from') || ''; } catch (e) { return ''; } })();
let DUES_TO = (function () { try { return localStorage.getItem('aman_dues_to') || ''; } catch (e) { return ''; } })();
function duesRangeOn() { return !!(DUES_FROM || DUES_TO); }
function inDuesRange(d) {
  if (!d) return true;
  if (DUES_FROM && d < DUES_FROM) return false;
  if (DUES_TO && d > DUES_TO) return false;
  return true;
}
function allInsts() {
  if (!DATA || !Array.isArray(DATA.insts)) return [];
  const byCode = {};
  (DATA.clients || []).forEach(c => { byCode[c.code] = c; });
  const offs = DATA.instOffs || [];
  return DATA.insts.map(r => {
    const c = byCode[r[0]] || {};
    return { code: r[0], name: c.name || r[0], phone: c.phone || '', officer: offs[r[4]] || c.officer || '', date: r[1], amount: r[2], days_late: r[3] };
  });
}
function saveDuesRange() {
  try { localStorage.setItem('aman_dues_from', DUES_FROM); localStorage.setItem('aman_dues_to', DUES_TO); } catch (e) {}
}
function duesRangeCard() {
  const lab = duesRangeOn() ? `${DUES_FROM ? dmy(DUES_FROM) : 'الأول'} ← ${DUES_TO ? dmy(DUES_TO) : 'النهاردة'}` : 'كل المتأخرات';
  const inp = 'width:100%;border:1px solid var(--line);border-radius:10px;padding:9px 10px;font-family:inherit;font-size:13px;font-weight:700;background:#fbfdfb;text-align:center';
  const chip = (k, t) => `<button data-duesq="${k}" style="background:#eef6f2;color:#0b5d4b;border:1px solid #cfe3d9;border-radius:9px;padding:6px 10px;font-family:inherit;font-weight:800;font-size:11.5px">${t}</button>`;
  return `<div class="card" style="padding:11px 13px;margin-bottom:10px">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
      <div style="font-size:11.5px;color:var(--muted);font-weight:800">الفترة</div>
      <div style="font-size:11px;font-weight:800;color:var(--brand)">${lab}</div>
    </div>
    <div style="display:flex;gap:8px">
      <label style="flex:1"><span style="font-size:10.5px;color:var(--muted);font-weight:800">من</span>
        <input id="duesFrom" type="date" value="${DUES_FROM}" style="${inp}"></label>
      <label style="flex:1"><span style="font-size:10.5px;color:var(--muted);font-weight:800">إلى</span>
        <input id="duesTo" type="date" value="${DUES_TO}" style="${inp}"></label>
    </div>
    <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap">${chip('today', 'النهاردة')}${chip('7', 'آخر ٧ أيام')}${chip('month', 'الشهر ده')}${chip('clear', 'مسح')}</div>
  </div>`;
}
function renderDues() {
  if (!DATA) return;
  const q = ($('#duesSearch').value || '').trim();
  const todayIso = iso(new Date());
  const ym = todayIso.slice(0, 7);
  let sections = [];
  let summary = '';

  if (tab === 'today') {
    const list = (DATA.due || []).filter(x => x.date === todayIso);
    if (list.length) sections = [{ label: 'النهاردة', rows: list }];
  } else if (tab === 'range') {
    const g = {};
    (DATA.due || []).forEach(x => (g[x.date] = g[x.date] || []).push(x));
    sections = Object.keys(g).sort().map(k => ({ label: dayLabel(k), rows: g[k] }));
  } else {
    const hid = hiddenKeys(), pk = paidKeys();
    if (duesRangeOn() && Array.isArray(DATA.insts) && DATA.insts.length) {
      const rows = allInsts()
        .filter(x => x.date && inDuesRange(x.date) && !hid.has(instKey(x.code, x.date)) && !pk.has(instKey(x.code, x.date)))
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      const byDay = {};
      rows.forEach(x => { (byDay[x.date] = byDay[x.date] || []).push(x); });
      sections = Object.keys(byDay).sort().map(k => ({ label: dayLabel(k), rows: byDay[k] }));
      const total = rows.reduce((t, x) => t + (x.amount || 0), 0);
      summary = duesRangeCard() + `<div class="card" style="padding:11px 13px;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div><div style="font-size:11.5px;color:var(--muted);font-weight:800">أقساط الفترة المختارة</div>
            <div class="num" style="font-weight:800;font-size:17px;margin-top:3px">${money(total)}</div></div>
          <div class="num" style="font-weight:800;font-size:16px">${fmt(rows.length)} <small style="font-size:11px;color:var(--muted)">قسط</small></div>
        </div>`;
      if (q) sections = sections.map(sec => ({ label: sec.label, rows: sec.rows.filter(x => ((x.name || '') + ' ' + (x.officer || '') + ' ' + (x.phone || '')).includes(q)) })).filter(sec => sec.rows.length);
      if (!sections.length) { $('#duesBody').innerHTML = summary + emptyHTML(q ? 'مفيش نتايج' : 'مفيش أقساط في الفترة دي'); return; }
      let html = summary;
      sections.forEach(sec => {
        const rs = sec.rows;
        const tot = rs.reduce((a, x) => a + (x.amount || 0), 0);
        const byOff = {};
        rs.forEach(x => { const o = x.officer || '—'; byOff[o] = (byOff[o] || 0) + (x.amount || 0); });
        html += `<div class="daygrp"><div class="dayhead"><span class="d">${sec.label}</span><span class="t num">${rs.length} قسط · ${money(tot)}</span></div>
          <div class="rows">${rs.map(r => rowHTML(r, true)).join('')}
            <div class="offsum">${Object.entries(byOff).map(([o, v]) => `<span>&#x200F;${o} · <b class="num">${fmt(v)}</b></span>`).join('')}</div>
          </div></div>`;
      });
      $('#duesBody').innerHTML = html;
      return;
    }
    const past = (DATA.overdue || []).filter(x => !hid.has(instKey(x.code, x.date)) && !pk.has(instKey(x.code, x.date)) && inDuesRange(x.date))
      .sort((x, y) => (x.date || '').localeCompare(y.date || ''));
    const upcoming = (DATA.due || [])
      .filter(x => x.date && x.date.slice(0, 7) === ym && x.date >= todayIso && !hid.has(instKey(x.code, x.date)) && inDuesRange(x.date))
      .sort((x, y) => x.date.localeCompare(y.date));
    if (past.length) sections.push({ label: 'فات معادها', rows: past });
    if (upcoming.length) sections.push({ label: 'لسه جاي', rows: upcoming });
    const all = past.concat(upcoming);
    const total = all.reduce((s, x) => s + (x.amount || 0), 0);
    summary = duesRangeCard() + `<div class="card" style="padding:11px 13px;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:10px">
        <div><div style="font-size:11.5px;color:var(--muted);font-weight:800">${duesRangeOn() ? 'أقساط الفترة المختارة' : 'أقساط ' + monthName(todayIso) + ' لسه متدفعتش'}</div>
          <div class="num" style="font-weight:800;font-size:17px;margin-top:3px">${money(total)}</div></div>
        <div class="num" style="font-weight:800;font-size:16px">${fmt(all.length)} <small style="font-size:11px;color:var(--muted)">قسط</small></div>
      </div>`;
  }

  if (q) {
    sections = sections.map(s => ({ label: s.label, rows: s.rows.filter(x => ((x.name || '') + ' ' + (x.officer || '') + ' ' + (x.phone || '')).includes(q)) }))
      .filter(s => s.rows.length);
  }
  if (!sections.length) {
    const msg = q ? 'مفيش نتايج' : (tab === 'late' ? (duesRangeOn() ? 'مفيش أقساط في الفترة دي' : 'مفيش أقساط متبقية الشهر ده') : 'مفيش أقساط');
    $('#duesBody').innerHTML = summary + emptyHTML(msg);
    return;
  }

  let html = summary;
  sections.forEach(s => {
    const rows = s.rows;
    const total = rows.reduce((acc, x) => acc + (x.amount || 0), 0);
    const byOff = {};
    rows.forEach(x => { const o = x.officer || '—'; byOff[o] = (byOff[o] || 0) + (x.amount || 0); });
    html += `<div class="daygrp">
      <div class="dayhead"><span class="d">${s.label}</span><span class="t num">${rows.length} قسط · ${money(total)}</span></div>
      <div class="rows">${rows.map(r => rowHTML(r, tab === 'late')).join('')}
        <div class="offsum">${Object.entries(byOff).map(([o, v]) => `<span>&#x200F;${o} · <b class="num">${fmt(v)}</b></span>`).join('')}</div>
      </div></div>`;
  });
  const v = DATA.validation;
  if (v && !v.ok && !q) html = `<div class="card" style="padding:10px 12px;margin-bottom:10px;border-color:#e6d29a;background:#fdf8ec;font-size:11.5px;font-weight:700;color:#6b4f10">تحذير: إجمالي القائمة (${fmt(v.parsed_total)}) مش مطابق لإجمالي تقرير البوابة (${fmt(v.report_total)}) — ناقص ${fmt(v.missing_amount)} ج.م. البيانات مش كاملة.</div>` + html;
  $('#duesBody').innerHTML = html;
}

function offCard(o, mini) {
  const rate = o.collection_rate != null ? Math.max(0, Math.min(100, o.collection_rate)) : null;
  if (mini) {
    return `<div class="offcard" style="padding:11px 13px">
      <div class="offtop"><div class="av">${initials(o.name)}</div>
        <div><div class="nm" style="font-size:13px">${o.name}</div>
        <div class="mt">${fmt(o.clients)} عميل${o.overdue_count ? ` · ${o.overdue_count} متأخر` : ''}</div></div>
        <div class="tot"><b class="num">${fmt(o.outstanding)}</b><span>ج.م</span></div>
      </div></div>`;
  }
  const doubtful = /مشكوك/.test(o.name);
  return `<div class="offcard" data-officer="${o.name.replace(/"/g, '&quot;')}" style="cursor:pointer${doubtful ? ';border-color:#e6d29a;background:#fdfaf1' : ''}">
    <div class="offtop"><div class="av" ${doubtful ? 'style="background:#f3e7c8;color:#8a6a1a"' : ''}>${doubtful ? '؟' : initials(o.name)}</div>
      <div><div class="nm">${o.name}</div><div class="mt">${fmt(o.clients)} عميل</div></div>
      <div class="tot"><b class="num">${fmt(o.outstanding)}</b><span>رصيد ج.م</span></div>
    </div>
    ${rate != null ? `<div class="bar"><i style="width:${rate}%"></i></div>` : ''}
    <div class="offstats">
      ${rate != null ? `<div>نسبة السداد<b class="num">${rate.toFixed(0)}%</b></div>` : ''}
      <div>متأخرات<b class="num" style="color:${o.overdue_count ? 'var(--danger)' : 'var(--ink)'}">${fmt(o.overdue_count)} قسط</b></div>
      <div>قيمة المتأخر<b class="num">${fmt(o.overdue_amount)}</b></div>
      <div>صرف الشهر<b class="num">${fmt(o.mtd_amount)}</b></div>
    </div></div>`;
}

function renderOfficers() {
  if (!DATA) return;
  const t = DATA.totals || {};
  $('#branchTotal').innerHTML = `${fmt(t.outstanding?.amount)} <small>ج.م</small>`;
  $('#branchSub').textContent = `${fmt(t.outstanding?.clients)} عميل · ${(DATA.officers || []).length} أخصائي`;
  const offs2 = DATA.officers || [];
  $('#offList').innerHTML = offs2.length ? offs2.map(o => offCard(o, false)).join('')
    : `<div class="card empty" style="padding:26px 18px">بيانات المحافظ والإنتاجية لسه مش متوصلة — هتيجي في تحديث بعد كده</div>`;
  renderProd();
  renderRate();
}

const REQ_URL = () => API.replace(/\/$/, '') + '/requests';
const REQ_TEMPLATES = {
  'تكويد عميل': 'تكويد عميل جديد\nالاسم: \nالرقم القومي: \nالموبايل: \nالعنوان: \nالمهنة: \nالأخصائي المسؤول: ',
  'دراسة ائتمانية': 'دراسة ائتمانية\nاسم العميل: \nالكود (اختياري): \nمبلغ التمويل: \nالمدة: \nملاحظات: ',
  'رفع مرفقات': 'مرفقات مطلوبة\nالموضوع: \nملاحظات: '
};
function renderReqList(items) {
  const el = $('#reqList');
  if (!el) return;
  if (!items || !items.length) { el.innerHTML = emptyHTML('مفيش طلبات مبعوتة'); return; }
  el.innerHTML = items.slice(0, 20).map(r => {
    const d = new Date(r.created_at);
    const when = d.toLocaleDateString('ar-EG', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    const atts = (r.attachments || []).length;
    return `<div class="reqitem"><div class="k">${r.kind || 'عام'}</div>
      <div class="t">${(r.text || '').split('\n').slice(0, 2).join(' · ').slice(0, 140)}</div>
      <div class="m">${when}${atts ? ' · ' + atts + ' مرفق' : ''}</div></div>`;
  }).join('');
}
async function loadRequests() {
  try {
    if (!(await ensureToken())) return;
    const r = await fetch(REQ_URL() + '?k=' + encodeURIComponent(KEY), { cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    renderReqList(j.requests || []);
  } catch (e) {}
}
function shrinkImage(file) {
  return new Promise(res => {
    if (!file || !/^image\//.test(file.type || '') || file.size < 900 * 1024) return res(file);
    let url;
    try { url = URL.createObjectURL(file); } catch (e) { return res(file); }
    const img = new Image();
    img.onload = () => {
      try {
        const max = 1600;
        const sc = Math.min(1, max / Math.max(img.naturalWidth || max, img.naturalHeight || max));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round((img.naturalWidth || max) * sc));
        c.height = Math.max(1, Math.round((img.naturalHeight || max) * sc));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(b => {
          URL.revokeObjectURL(url);
          if (!b) return res(file);
          const nm = (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg';
          res(new File([b], nm, { type: 'image/jpeg' }));
        }, 'image/jpeg', 0.82);
      } catch (e) { URL.revokeObjectURL(url); res(file); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); res(file); };
    img.src = url;
  });
}
function paintFileChips() {
  const box = $('#reqChips');
  if (!box) return;
  const list = [...(($('#reqFiles') || {}).files || []), ...[...document.querySelectorAll('#codeIdFront,#codeIdBack')].map(i => i.files && i.files[0]).filter(Boolean)];
  box.innerHTML = list.map(f => `<span class="chipf">${(f.type || '').startsWith('image/') ? 'IMG' : 'FILE'} ${(f.name || 'x').slice(0, 26)} · ${Math.max(1, Math.round(f.size / 1024))}k</span>`).join('');
  const info = $('#reqFilesInfo');
  if (info) info.textContent = '';
  ['codeIdFront', 'codeIdBack'].forEach(id => {
    const el = document.getElementById(id), nm = document.getElementById(id + 'Name');
    if (nm) nm.textContent = el && el.files && el.files[0] ? 'تم اختيار: ' + el.files[0].name.slice(0, 30) : '';
  });
}
function readFileB64(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(',')[1] || '');
    fr.onerror = rej;
    fr.readAsDataURL(file);
  });
}
function codePanelState() {
  const cp = $('#codePanel');
  if (!cp || cp.hidden) return null;
  const pick = id => { const el = $(id); return el && el.files && el.files[0] ? el.files[0] : null; };
  const val = id => { const el = $(id); return el ? (el.value || '').trim() : ''; };
  const st = {
    front: pick('#codeIdFront'), back: pick('#codeIdBack'),
    phone: val('#codePhone'), addr: val('#codeAddress')
  };
  const missing = [];
  if (!st.front) missing.push('front');
  if (!st.back) missing.push('back');
  if (!/^01\d{9}$/.test(st.phone.replace(/\D/g, ''))) missing.push('phone');
  if (st.addr.length < 6) missing.push('addr');
  st.missing = missing;
  return st;
}
function paintCodePanel(st) {
  const cp = $('#codePanel');
  if (!cp || !st) return;
  cp.querySelectorAll('[data-miss]').forEach(el => {
    const k = el.dataset.miss;
    const bad = st.missing.includes(k);
    el.classList.toggle('ok', !bad);
    const labels = { front: 'مطلوبة', back: 'مطلوبة', phone: 'مطلوب', addr: 'مطلوب' };
    el.textContent = bad ? labels[k] : 'تمام';
  });
}
let REQ_KIND = 'تكويد عميل';
function setReqTab(kind) {
  REQ_KIND = kind === 'رفع مرفقات' ? 'رفع مرفقات' : 'تكويد عميل';
  $$('[data-req]').forEach(b => {
    const on = b.dataset.req === REQ_KIND;
    b.classList.toggle('primary', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const cp = $('#codePanel');
  if (cp) cp.hidden = REQ_KIND !== 'تكويد عميل';
  const t = $('#reqText');
  if (t) {
    t.value = REQ_KIND === 'تكويد عميل' ? '' : (REQ_TEMPLATES[REQ_KIND] || '');
    if (REQ_KIND !== 'تكويد عميل') t.focus();
  }
  const m = $('#reqMsg'); if (m) m.textContent = '';
}
async function sendRequest() {
  const box = $('#reqText'), msg = $('#reqMsg'), btn = $('#reqSend');
  const coding = codePanelState();
  let text = (box.value || '').trim();
  let files = [...(($('#reqFiles') || {}).files || [])];
  if (coding) {
    paintCodePanel(coding);
    if (coding.missing.length) {
      const names = { front: 'صورة البطاقة (وش)', back: 'صورة البطاقة (ضهر)', phone: 'رقم الموبايل', addr: 'العنوان التفصيلي' };
      msg.style.color = 'var(--danger)';
      msg.textContent = 'ناقص: ' + coding.missing.map(k => names[k]).join(' · ');
      return;
    }
    const lines = ['تكويد عميل جديد', 'موبايل العميل: ' + coding.phone, 'العنوان: ' + coding.addr];
    text = (text ? text + '\n' : '') + lines.join('\n');
    files = [coding.front, coding.back].concat(files);
  }
  if (!text && !files.length) { msg.style.color = 'var(--danger)'; msg.textContent = 'اكتب طلبك الأول'; return; }
  btn.disabled = true; btn.textContent = 'بيتبعت…'; msg.textContent = '';
  try {
    const attachments = [];
    for (const raw of files.slice(0, 10)) {
      const f = await shrinkImage(raw);
      if (f.size > 5 * 1024 * 1024) { msg.style.color = 'var(--danger)'; msg.textContent = 'الملف ' + f.name + ' أكبر من 5 ميجا'; btn.disabled = false; btn.textContent = 'إرسال'; return; }
      attachments.push({ name: f.name, type: f.type || 'application/octet-stream', data: await readFileB64(f) });
    }
    if (!(await ensureToken())) throw new Error('no token');
    const r = await fetch(REQ_URL() + '?k=' + encodeURIComponent(KEY), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: coding ? 'تكويد عميل' : (($('#reqKind') || {}).value || 'عام'), text, attachments }) });
    const j = await r.json();
    if (!r.ok || !j.ok) throw new Error(j.error || ('http ' + r.status));
    msg.style.color = 'var(--ok)';
    msg.textContent = 'تم الإرسال — إيلاف هترد عليك في الشات';
    box.value = ''; if ($('#reqFiles')) $('#reqFiles').value = ''; if ($('#reqFilesInfo')) $('#reqFilesInfo').textContent = ''; paintFileChips();
    ['#codeIdFront', '#codeIdBack', '#codePhone', '#codeAddress'].forEach(id => { const el = $(id); if (el) el.value = ''; });
    const cp2 = $('#codePanel'); if (cp2) { cp2.querySelectorAll('[data-miss]').forEach(e => e.classList.remove('ok')); }
    loadRequests();
  } catch (e) {
    msg.style.color = 'var(--danger)';
    msg.textContent = 'مقدرتش أبعت: ' + e.message + ' — جرّب تاني';
  } finally { btn.disabled = false; btn.textContent = 'إرسال'; }
}


/* ---------- promises: pull a date out of free text ---------- */
function arDigits(s) { return String(s == null ? '' : s).replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)); }
function parsePromiseDate(txt) {
  const t = arDigits(txt || '').replace(/\s+/g, ' ');
  const base = new Date(); base.setHours(0, 0, 0, 0);
  const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  let m;
  if ((m = t.match(/بعد\s*(\d{1,2})\s*(?:يوم|أيام|ايام)/))) { const d = new Date(base); d.setDate(d.getDate() + (+m[1])); return isoOf(d); }
  if (/بعد\s*يوم\b|بعد\s*يومين/.test(t)) { const d = new Date(base); d.setDate(d.getDate() + (/يومين/.test(t) ? 2 : 1)); return isoOf(d); }
  if (/(بكرة|بكره|غدا|غدًا)/.test(t)) { const d = new Date(base); d.setDate(d.getDate() + 1); return isoOf(d); }
  if (/(النهاردة|النهارده|اليوم)/.test(t)) return isoOf(base);
  if ((m = t.match(/يوم\s*(\d{1,2})/))) {
    const day = +m[1];
    if (day < 1 || day > 31) return '';
    let d = new Date(base.getFullYear(), base.getMonth(), day);
    if (d < base) { const nx = new Date(base.getFullYear(), base.getMonth() + 1, day); if (base.getDate() - day > 7) d = nx; }
    return isoOf(d);
  }
  if ((m = t.match(/(\d{1,2})\s*\/\s*(\d{1,2})/))) {
    const day = +m[1], mon = +m[2];
    if (day >= 1 && day <= 31 && mon >= 1 && mon <= 12) return isoOf(new Date(base.getFullYear(), mon - 1, day));
  }
  return '';
}
function promisesDue() {
  if (!DATA) return [];
  const today = iso(new Date());
  const out = [];
  notesList().forEach(n => {
    const d = parsePromiseDate(n.note || n.promise || '');
    if (!d || d > today) return;
    const c = (DATA.clients || []).find(x => (x.code || '') === n.code) || {};
    const days = Math.round((new Date(today) - new Date(d)) / 86400000);
    out.push({ code: n.code, name: c.name || n.code, officer: c.officer || '', phone: c.phone || '', note: (n.note || '').trim(), date: d, days });
  });
  return out.sort((x, y) => y.days - x.days);
}
function renderPromises() {
  const el = $('#promiseBody');
  if (!el) return;
  const list = promisesDue();
  if (!list.length) { el.innerHTML = emptyHTML('مفيش وعود مستحقة'); return; }
  el.innerHTML = `<div class="card kpi wide" style="margin-bottom:10px">
      <div class="lab"><span class="dot" style="background:var(--gold)"></span>وعود مستحقة</div>
      <div class="val num">${fmt(list.length)} <small>وعد</small></div>
      <div class="sub">الوعود اللي معادها النهاردة أو فات</div>
    </div>` + list.map(p => `<div class="row" data-client="${p.code}" style="cursor:pointer">
      <div class="av">${initials(p.name)}</div>
      <div class="mid"><div class="nm">${p.name}</div>
        <div class="mt"><span>${p.note.slice(0, 40)}</span></div>
        <div class="mt"><span class="pill ${p.days > 0 ? 'late' : ''}">${p.days > 0 ? 'فات ' + p.days + ' يوم' : 'النهاردة'}</span></div></div>
      <div class="end">${p.phone ? `<a class="callbtn" href="tel:${p.phone}" aria-label="اتصال"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg></a>
        <a class="callbtn" style="background:#e7f6ec;color:#1f9d55" href="${wa(p.phone)}" target="_blank" rel="noopener" aria-label="واتساب">${WA_ICON}</a>` : ''}</div>
    </div>`).join('');
}

/* ---------- officer scorecard ---------- */
function officerOverdueMap() {
  const m = new Map();
  const pk = paidKeys(), hid = hiddenKeys();
  (DATA.overdue || []).filter(r => !pk.has(instKey(r.code, r.date)) && !hid.has(instKey(r.code, r.date))).forEach(r => {
    const k = (r.officer || '').trim() || 'بدون أخصائي';
    const o = m.get(k) || { count: 0, amount: 0 };
    o.count++; o.amount += (r.amount || 0);
    m.set(k, o);
  });
  return m;
}
function officerMatch(a, b) {
  const n = s => norm(s).replace(/\(.*?\)/g, '');
  const x = n(a), y = n(b);
  if (!x || !y) return false;
  return x === y || x.startsWith(y) || y.startsWith(x);
}
function renderScore() {
  const el = $('#scoreList');
  if (!el) return;
  const ov = officerOverdueMap();
  const rows = (DATA.officers || []).map(o => {
    let count = 0, amount = 0;
    ov.forEach((v, k) => { if (officerMatch(k, o.name)) { count += v.count; amount += v.amount; } });
    return { name: o.name, rate: o.collection_rate, clients: o.clients, count, amount };
  });
  rows.sort((x, y) => {
    const rx = x.rate == null ? 1e9 : x.rate, ry = y.rate == null ? 1e9 : y.rate;
    if (rx !== ry) return rx - ry;
    return y.amount - x.amount;
  });
  el.innerHTML = `<div class="rows">${rows.map((r, i) => `
    <div class="row" data-officer="${r.name}" style="cursor:pointer">
      <div class="av" style="background:${r.rate != null && r.rate < 85 ? 'var(--danger-soft)' : 'var(--brand-ink)'};color:${r.rate != null && r.rate < 85 ? 'var(--danger)' : 'var(--brand)'}">${i + 1}</div>
      <div class="mid"><div class="nm">${r.name}</div>
        <div class="mt"><span class="num">${r.rate != null ? r.rate.toFixed(1) + '% تحصيل' : 'نسبة غير متاحة'}</span></div>
        <div class="mt"><span>${fmt(r.count)} متأخر</span></div></div>
      <div class="end"><div class="amt num" style="${r.amount ? 'color:var(--danger)' : ''}">${r.amount ? fmt(r.amount) + ' ج.م' : '—'}</div></div>
    </div>`).join('')}</div>`;
}

/* ---------- printable overdue report ---------- */
let REP_OFF = '';
function reportRows() {
  const _pk = paidKeys(), _hd = hiddenKeys();
  const all = (DATA.overdue || []).filter(r => !_pk.has(instKey(r.code, r.date)) && !_hd.has(instKey(r.code, r.date))).sort((x, y) => (x.date || '').localeCompare(y.date || '') || (y.amount || 0) - (x.amount || 0));
  return REP_OFF ? all.filter(r => officerMatch(r.officer || '', REP_OFF)) : all;
}
function renderReport() {
  if (!REP_OFF && !isManager()) REP_OFF = (viewer() || {}).n || '';
  const sel = $('#repOfficer');
  if (sel && !sel.dataset.done) {
    sel.innerHTML = (DATA.officers || []).map(o => `<option value="${o.name}">${o.name}</option>`).join('');
    sel.dataset.done = '1';
  }
  const rows = reportRows();
  const total = rows.reduce((s, r) => s + (r.amount || 0), 0);
  const title = REP_OFF ? 'متأخرات ' + REP_OFF : 'متأخرات ' + (DATA.branch || 'الفرع');
  $('#repBranch').classList.toggle('primary', !REP_OFF);
  $('#repPick').classList.toggle('primary', !!REP_OFF);
  if (sel) sel.style.display = REP_OFF ? 'block' : 'none';
  $('#repArea').innerHTML = `
    <div class="rep-head"><span>${title}</span><span>${fmt(rows.length)} قسط · ${fmt(total)} ج.م</span></div>
    <div style="font-size:10.5px;color:var(--muted);font-weight:700;margin-bottom:6px">المعروض: ${REP_OFF ? 'أخصائي — ' + REP_OFF.split('(')[0] : 'كل الفرع'}</div>
    <div style="font-size:10.5px;color:var(--muted);font-weight:700;margin-bottom:6px">تاريخ التقرير: ${new Date().toLocaleDateString('ar-EG')} · أمان — فريق البشبيشي</div>
    <table class="rep-tbl"><thead><tr>
      <th>اسم العميل</th><th>المبلغ</th><th>معاد القسط</th><th>الموبايل</th><th>الأخصائي</th>
    </tr></thead><tbody>
      ${rows.map(r => `<tr><td>${r.name || ''}</td><td class="num">${fmt(r.amount)}</td><td class="num">${dmy(r.date)}</td><td class="num">${r.phone || '—'}</td><td>${(r.officer || '').split('(')[0]}</td></tr>`).join('')}
      ${rows.length ? '' : '<tr><td colspan="5" style="text-align:center;color:#777">مفيش متأخرات</td></tr>'}
    </tbody></table>`;
}
function reportWhatsApp() {
  const rows = reportRows();
  const total = rows.reduce((s, r) => s + (r.amount || 0), 0);
  const head = `متأخرات ${REP_OFF ? REP_OFF : 'الفرع'} — ${fmt(rows.length)} قسط بإجمالي ${fmt(total)} ج.م\n`;
  const body = rows.slice(0, 30).map((r, i) => `${i + 1}. ${r.name} — ${fmt(r.amount)} ج.م — ${dmy(r.date)} — ${r.phone || 'بدون رقم'}`).join('\n');
  const more = rows.length > 30 ? `\n… و${rows.length - 30} عميل كمان` : '';
  const url = 'https://wa.me/?text=' + encodeURIComponent(head + body + more);
  window.open(url, '_blank', 'noopener');
}


/* ---------- morning notification ---------- */
function morningOn() { return localStorage.getItem('aman_morning_on') === '1'; }
function paintMorning() {
  const el = $('#morningState');
  if (!el) return;
  const perm = (typeof Notification !== 'undefined') ? Notification.permission : 'unsupported';
  el.textContent = morningOn() && perm === 'granted' ? 'مفعّل — كل يوم الصبح' : (perm === 'denied' ? 'التنبيهات مرفوضة من إعدادات الموقع' : 'اضغط للتفعيل');
}
async function enableMorning() {
  if (typeof Notification === 'undefined' || !('serviceWorker' in navigator)) { toast('التنبيهات مش مدعومة على المتصفح ده'); return; }
  if (morningOn() && Notification.permission === 'granted') {
    localStorage.removeItem('aman_morning_on');
    paintMorning();
    toast('اتوقف التنبيه الصباحي');
    return;
  }
  let perm = Notification.permission;
  if (perm !== 'granted') perm = await Notification.requestPermission();
  if (perm !== 'granted') { paintMorning(); toast('من غير إذن التنبيهات مش هتشتغل'); return; }
  localStorage.setItem('aman_morning_on', '1');
  paintMorning();
  toast('اتفعّل التنبيه الصباحي');
  morningNotify(true);
}
/* إشعار تجريبي — نفس أيقونة التنبيه الصباحي بالظبط، عشان تشوفها على الشريط فوق */
async function testNotif() {
  if (typeof Notification === 'undefined' || !('serviceWorker' in navigator)) { toast('الإشعارات مش مدعومة على المتصفح ده'); return; }
  let perm = Notification.permission;
  if (perm !== 'granted') { try { perm = await Notification.requestPermission(); } catch (e) {} }
  if (perm !== 'granted') { toast('لازم توافق على الإشعارات الأول'); return; }
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification('إشعار تجريبي — أيقونة التطبيق', {
      body: 'لو شفت السهمين في الشريط فوق يبقى الأيقونة ظبطت. الإشعار ده مش من الأقساط.',
      icon: './icons/notif-192-v3.png', badge: './icons/badge-96-v3.png',
      dir: 'rtl', lang: 'ar', tag: 'aman-test', data: { url: './' }
    });
    toast('اتبعت الإشعار — بص على الشريط فوق');
  } catch (e) { toast('مقدرتش أبعت الإشعار: ' + e.message); }
}

async function morningNotify(force) {
  if (!morningOn()) return;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  if (!DATA) return;
  const today = iso(new Date());
  if (!force && localStorage.getItem('aman_morning_date') === today) return;
  if (!force && new Date().getHours() < 7) return;
  const ov = (DATA.overdue || []);
  const amount = ov.reduce((s, r) => s + (r.amount || 0), 0);
  const pr = promisesDue().length;
  const body = ov.length ? `${fmt(ov.length)} قسط متأخر بإجمالي ${fmt(amount)} ج.م${pr ? ' · ' + fmt(pr) + ' وعد مستحق' : ''}` : 'مفيش متأخرات النهاردة';
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification('مساعد أمان — متأخرات النهاردة', { body, icon: './icons/notif-192-v3.png', badge: './icons/badge-96-v3.png', dir: 'rtl', lang: 'ar', tag: 'aman-morning', data: { url: './' } });
    localStorage.setItem('aman_morning_date', today);
  } catch (e) {
    try { new Notification('مساعد أمان — متأخرات النهاردة', { body, dir: 'rtl' }); localStorage.setItem('aman_morning_date', today); } catch (e2) {}
  }
}


/* ---------- offline state ---------- */
let OFFLINE_SINCE = '';
function offlineStrip() {
  if (!OFFLINE_SINCE) return '';
  return `<div class="card" style="padding:9px 12px;margin:0 0 10px;background:#fff4e5;border:1px solid #f0d9b5">
    <div style="font-size:11.5px;font-weight:800;color:#7a5312">مفيش اتصال — بيانات محفوظة، آخر تحديث ${relTime(OFFLINE_SINCE)}</div>
  </div>`;
}

/* ---------- cash payments recorded in the app ---------- */
const PAID_URL = () => API.replace(/\/$/, '') + '/paid';
function paidList() { try { const v = JSON.parse(localStorage.getItem('aman_paid') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function savePaidLocal(rec) {
  const l = paidList().filter(x => !(x.code === rec.code && x.date === rec.date));
  l.push(rec);
  localStorage.setItem('aman_paid', JSON.stringify(l));
}
function paidKeys() { return new Set(paidList().map(x => instKey(x.code, x.date))); }
function isPaid(code, date) { return paidKeys().has(instKey(code, date)); }
async function markPaid(code, name, date, amount) {
  const rec = { id: 'loc_' + Date.now().toString(36), code, name: name || '', date, amount: amount || 0, note: '', at: new Date().toISOString(), synced: 0 };
  savePaidLocal(rec);
  safe(render);
  try {
    const r = await fetch(PAID_URL() + '?k=' + encodeURIComponent(KEY), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, name, date, amount }) });
    const j = await r.json();
    if (j && j.ok && j.saved) { savePaidLocal({ ...j.saved, synced: 1 }); safe(render); }
  } catch (e) {}
  toast('اتسجل مدفوع — اتشال من المتأخرات');
}
async function unmarkPaid(code, date) {
  const rec = paidList().find(x => x.code === code && x.date === date);
  localStorage.setItem('aman_paid', JSON.stringify(paidList().filter(x => !(x.code === code && x.date === date))));
  safe(render);
  if (rec && rec.id && rec.synced) {
    try { await fetch(PAID_URL() + '?k=' + encodeURIComponent(KEY) + '&id=' + encodeURIComponent(rec.id), { method: 'DELETE' }); } catch (e) {}
  }
  toast('اتشال تسجيل الدفع');
}
async function loadPaid() {
  if (!KEY) return;
  try {
    const r = await fetch(PAID_URL() + '?k=' + encodeURIComponent(KEY), { cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    if (j && Array.isArray(j.paid)) {
      const local = paidList().filter(x => !x.synced);
      const merged = j.paid.map(x => ({ ...x, synced: 1 })).concat(local);
      localStorage.setItem('aman_paid', JSON.stringify(merged));
    }
  } catch (e) {}
}
function renderPaidScreen() {
  const el = $('#paidBody');
  if (!el) return;
  const l = paidList().slice().sort((x, y) => (y.at || '').localeCompare(x.at || ''));
  if (!l.length) { el.innerHTML = emptyHTML('مفيش مدفوعات مسجلة'); return; }
  el.innerHTML = `<div class="card" style="padding:11px 13px;margin-bottom:10px;font-size:11.5px;font-weight:700;color:var(--muted)">
      الدفعات دي متسجلة في التطبيق بس — مش بتعدّل البوابة.</div>` + l.map(p => `
    <div class="row">
      <div class="av">${initials(p.name || p.code)}</div>
      <div class="mid"><div class="nm">${p.name || p.code}</div>
        <div class="mt"><span class="num">${p.code}</span> · <span>${dmy(p.date)}</span></div></div>
      <div class="end"><div class="amt num">${fmt(p.amount)} <small>ج.م</small></div>
        <button data-unpay="${p.code}" data-date="${p.date}" style="font-size:11px;font-weight:800;color:var(--danger);margin-top:4px">تراجع</button></div>
    </div>`).join('');
}

/* ---------- weekly summary ---------- */
function weekSummary() {
  if (!DATA) return null;
  const hid = hiddenKeys(), pk = paidKeys();
  const late = (DATA.overdue || []).filter(r => !hid.has(instKey(r.code, r.date)) && !pk.has(instKey(r.code, r.date)));
  const rated = (DATA.officers || []).filter(o => o.collection_rate != null).sort((x, y) => x.collection_rate - y.collection_rate);
  const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 7);
  const snaps = snapsLocal().filter(s => s.date >= iso(weekAgo));
  const paidWeek = paidList().filter(p => (p.at || '').slice(0, 10) >= iso(weekAgo));
  return {
    late, lateAmount: late.reduce((s, r) => s + (r.amount || 0), 0),
    worst: rated[0] || null, best: rated[rated.length - 1] || null,
    rate: (DATA.totals || {}).collection_rate || null,
    snaps, paidWeek,
    promises: promisesDue().length
  };
}
function renderWeek() {
  const el = $('#weekBody');
  if (!el) return;
  const w = weekSummary();
  if (!w) { el.innerHTML = emptyHTML('البيانات لسه مش متاحة'); return; }
  const rateNow = w.rate ? w.rate.pct : null;
  const rateThen = w.snaps.length > 1 ? w.snaps[0].pct : null;
  const diff = (rateNow != null && rateThen != null) ? rateNow - rateThen : null;
  const card = (lab, val, sub, color) => `<div class="card" style="padding:12px;margin-bottom:10px">
      <div class="lab" style="font-size:11px;color:var(--muted);font-weight:800">${lab}</div>
      <div class="num" style="font-size:22px;font-weight:800;margin-top:4px${color ? ';color:' + color : ''}">${val}</div>
      <div class="sub" style="font-size:11.5px;margin-top:2px">${sub}</div></div>`;
  el.innerHTML = `
    <div class="card kpi wide" style="margin-bottom:10px">
      <div class="lab"><span class="dot" style="background:var(--brand-2)"></span>ملخص الأسبوع</div>
      <div class="sub">آخر 7 أيام — حتى ${new Date().toLocaleDateString('ar-EG', { day: '2-digit', month: '2-digit' })}</div>
    </div>
    ${card('نسبة السداد دلوقتي', rateNow != null ? rateNow.toFixed(1) + '%' : '—',
      diff != null ? `الفرق عن أول الأسبوع ${diff >= 0 ? '▲' : '▼'} ${Math.abs(diff).toFixed(1)} نقطة` : 'مفيش لقطات كفاية للمقارنة', rateNow != null && diff != null ? (diff >= 0 ? 'var(--ok)' : 'var(--danger)') : '')}
    ${card('المتأخرات', `${fmt(w.late.length)} قسط`, `${fmt(w.lateAmount)} ج.م`, w.late.length ? 'var(--danger)' : '')}
    ${card('دفعات سجلتها', `${fmt(w.paidWeek.length)} دفعة`, `${fmt(w.paidWeek.reduce((s, p) => s + (p.amount || 0), 0))} ج.م`)}
    ${card('وعود مستحقة', `${fmt(w.promises)} وعد`, w.promises ? 'معادها النهاردة أو فات' : 'مفيش وعود مستحقة')}
    ${w.best ? card('أفضل أخصائي', w.best.name.split('(')[0], `${w.best.collection_rate.toFixed(1)}% تحصيل`, 'var(--ok)') : ''}
    ${w.worst ? card('أضعف أخصائي', w.worst.name.split('(')[0], `${w.worst.collection_rate.toFixed(1)}% تحصيل — محتاج متابعة`, 'var(--danger)') : ''}`;
}
function weekNotify() {
  try {
    if (!morningOn() || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (new Date().getDay() !== 4) return;              // Thursday
    const today = iso(new Date());
    if (localStorage.getItem('aman_week_notified') === today) return;
    const w = weekSummary();
    if (!w) return;
    const body = `${fmt(w.late.length)} قسط متأخر · ${fmt(w.lateAmount)} ج.م${w.worst ? ' · أضعف أخصائي: ' + w.worst.name.split('(')[0] : ''}`;
    navigator.serviceWorker.ready.then(reg => reg.showNotification('ملخص الأسبوع — مساعد أمان', { body, icon: './icons/notif-192-v3.png', badge: './icons/badge-96-v3.png', dir: 'rtl', lang: 'ar', tag: 'aman-week' }))
      .then(() => localStorage.setItem('aman_week_notified', today)).catch(() => {});
  } catch (e) {}
}

/* ---------- installment calculator (portal products) ---------- */
const CALC_PRODUCTS = [
  { id: 'poor3', name: 'تمويل أسر فقيرة ومحدودي الدخل 3', adminPct: 5, monthPct: 2, min: null, max: null },
  { id: 'islamic50', name: 'المعاملات الاسلامية من 50 الى 100', adminPct: 5, monthPct: 2, min: 51000, max: 100000 },
  { id: 'islamic101', name: 'المعاملات الاسلامية من 101 الى 292', adminPct: 5, monthPct: 2, min: 101000, max: 292000 }
];
/* rates read straight off the portal's own calculator (/FeeAmount/CalculateAdminFees):
   المصاريف الإدارية = 5% من المبلغ · المصاريف الموزعة = 2% × عدد الشهور من المبلغ
   القسط = (المبلغ + المصاريف الموزعة) ÷ الشهور، مقرّب لفوق لأقرب 5 جنيه · الصافي = المبلغ − الإدارية */
function calcResult(prod, amount, months) {
  if (!prod || prod.monthPct == null || prod.adminPct == null) return null;
  const admin = Math.round(amount * prod.adminPct / 100);
  const profit = Math.round(amount * prod.monthPct * months / 100);
  const total = amount + profit;
  const inst = Math.ceil((total / months) / 5) * 5;
  return { admin: admin, profit: profit, total: total, inst: inst, net: amount - admin };
}
function renderCalc() {
  const el = $('#calcBody');
  if (!el) return;
  const saved = localStorage.getItem('aman_calc_product') || CALC_PRODUCTS[0].id;
  el.innerHTML = `
    <div class="card" style="padding:12px;margin-bottom:10px">
      <div class="reqfield" style="margin-bottom:10px"><label>نوع التمويل</label>
        <select id="calcProduct" style="width:100%;border:1px solid var(--line);border-radius:10px;padding:10px;font-family:inherit;font-size:13px;font-weight:700;background:#fbfdfb">
          ${CALC_PRODUCTS.map(p => `<option value="${p.id}"${p.id === saved ? ' selected' : ''}>${p.name}</option>`).join('')}
        </select></div>
      <div class="reqfield" style="margin-bottom:10px"><label>مبلغ التمويل (ج.م)</label>
        <input id="calcAmount" type="number" inputmode="numeric" placeholder="50000" style="width:100%;border:1px solid var(--line);border-radius:10px;padding:10px;font-family:inherit;font-size:14px"></div>
      <div class="reqfield" style="margin-bottom:10px"><label>المدة (شهور)</label>
        <input id="calcMonths" type="number" inputmode="numeric" placeholder="12" style="width:100%;border:1px solid var(--line);border-radius:10px;padding:10px;font-family:inherit;font-size:14px"></div>
      <button id="calcGo" style="width:100%;background:var(--brand);color:#fff;font-weight:800;padding:12px;border-radius:11px">احسب القسط</button>
    </div>
    <div id="calcOut"></div>`;
  const go = () => {
    const pid = ($('#calcProduct') || {}).value;
    const prod = CALC_PRODUCTS.find(p => p.id === pid) || CALC_PRODUCTS[0];
    localStorage.setItem('aman_calc_product', prod.id);
    const amount = parseFloat(($('#calcAmount') || {}).value || '');
    const months = parseInt(($('#calcMonths') || {}).value || '', 10);
    const out = $('#calcOut');
    if (!isFinite(amount) || amount <= 0 || !months || months < 1) { out.innerHTML = emptyHTML('اكتب المبلغ والمدة'); return; }
    const r = calcResult(prod, amount, months);
    if (!r) {
      out.innerHTML = `<div class="card" style="padding:12px">
        <div class="lab" style="font-size:11px;color:var(--muted);font-weight:800">${prod.name}</div>
        <div class="sub" style="margin-top:6px;font-size:12.5px;font-weight:700">نسب المنتج ده لسه مش متسجلة من حاسبة البوابة — مفيش تخمين.</div>
      </div>`;
      return;
    }
    const off = (prod.min != null && amount < prod.min) || (prod.max != null && amount > prod.max);
    const rangeTxt = prod.min != null ? `حدود المنتج في البوابة: من ${fmt(prod.min)} لـ ${fmt(prod.max)} ج.م` : '';
    out.innerHTML = (off ? `<div class="card" style="padding:12px;margin-bottom:10px;border-color:#e6d29a;background:#fdfaf1">
        <div style="font-size:12.5px;font-weight:800;color:#7a5a12">المبلغ خارج حدود المنتج</div>
        <div class="sub" style="margin-top:4px;font-size:11.5px;color:#7a5a12">${rangeTxt} — البوابة مش هتقبل المبلغ ده.</div>
      </div>` : '') + `<div class="card kpi wide">
      <div class="lab"><span class="dot" style="background:var(--brand-2)"></span>${prod.name}</div>
      <div class="val num">${fmt(r.inst)} <small>ج.م / شهر</small></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px">
        <div><div style="font-size:10.5px;color:var(--muted);font-weight:700">المصاريف الإدارية</div>
          <div class="num" style="font-size:15px;font-weight:800">${fmt(r.admin)} ج.م</div></div>
        <div><div style="font-size:10.5px;color:var(--muted);font-weight:700">صافي المستلم</div>
          <div class="num" style="font-size:15px;font-weight:800;color:var(--ok)">${fmt(r.net)} ج.م</div></div>
      </div>
      <div class="sub" style="margin-top:8px">إجمالي ${fmt(r.total)} ج.م على ${fmt(months)} شهر · المصاريف الموزعة ${fmt(r.profit)} ج.م</div>
      <div class="sub" style="margin-top:4px;font-size:11px">نفس حساب البوابة: إدارية 5% · موزعة 2% شهريًا</div>
    </div>`;
  };
  $('#calcGo').addEventListener('click', go);
}
function homeSearch(q) {
  const box = $('#homeResults');
  if (!box) return;
  const v = (q || '').trim();
  if (!v) { box.innerHTML = ''; return; }
  const nv = norm(v);
  const list = (DATA.clients || []).filter(c =>
    norm(c.name).includes(nv) || (c.code || '').includes(v) || (c.phone || '').includes(v)
  ).slice(0, 20);
  box.innerHTML = list.length ? `<div class="rows" style="margin-bottom:12px">${list.map(c => `
    <div class="row" data-client="${c.code || c.name}" style="cursor:pointer">
      <div class="av">${initials(c.name)}</div>
      <div class="mid"><div class="nm">${c.name}</div>
        <div class="mt"><span class="num">${c.code || ''}</span>${c.officer ? ' · ' + c.officer.split('(')[0] : ''}</div></div>
      <div class="end"><div class="amt num">${fmt(c.balance)} <small>ج.م</small></div></div>
    </div>`).join('')}</div>` : emptyHTML('مفيش نتايج');
}
document.addEventListener('input', e => {
  if (e.target && e.target.id === 'homeSearchInput') safe(() => homeSearch(e.target.value));
});

function renderHidden() {
  const l = hiddenList();
  const el = $('#hiddenList');
  if (!el) return;
  $('#hiddenCount').textContent = l.length ? `${l.length} قسط` : '';
  el.innerHTML = l.length ? l.slice().reverse().map(x => {
    const c = (DATA.clients || []).find(y => y.code === x.code);
    const nm = x.name || (c && c.name) || x.code;
    return `<div class="row" style="cursor:default">
      <div class="av">${initials(nm || '؟')}</div>
      <div class="mid"><div class="nm">${nm}</div>
        <div class="mt"><span>${x.amount ? fmt(x.amount) + ' ج.م' : ''}${x.date ? ' · ' + monthName(x.date) : ''}</span></div>${noteBadge(getNote(x.code, x.date))}</div>
      <button data-unhide="${x.code}" data-date="${x.date || ''}" style="font-size:11.5px;font-weight:800;color:var(--brand);background:var(--ok-soft);padding:8px 12px;border-radius:10px">رجّع</button>
    </div>`;
  }).join('') : emptyHTML('مفيش أقساط مخفية');
}

function renderProd() {
  if (!DATA) return;
  const t = DATA.totals || {};
  const mtd = t.mtd_disbursed || null;
  const branchRate = t.collection_rate || null;
  const prod = (DATA.officers || []).filter(o => o.mtd_count != null).sort((x, y) => (y.mtd_amount || 0) - (x.mtd_amount || 0));
  const maxMtd = Math.max(1, ...prod.map(o => o.mtd_amount || 0));
  $('#prodTop').innerHTML = mtd ? `<div class="card kpi wide">
      <div class="lab"><span class="dot" style="background:var(--brand-2)"></span>صرف الفرع الشهر الحالي</div>
      <div class="val num">${fmt(mtd.amount)} <small>ج.م</small></div>
      <div class="sub">${fmt(mtd.count)} تمويل — إجمالي الفرع الشهر الحالي · ${fmt(prod.length)} أخصائي صرفوا</div>
    </div>` : '';
  $('#prodList').innerHTML = prod.length ? prod.map(o => `
    <div class="offcard" style="padding:12px 14px">
      <div class="offtop"><div><div class="nm" style="font-size:13px">${o.name}</div>
        <div class="mt">${fmt(o.mtd_count)} تمويل · ${fmt(o.mtd_amount)} ج.م</div></div>
        <div class="tot"><b class="num">${o.collection_rate != null ? o.collection_rate.toFixed(0) + '%' : '—'}</b><span>نسبة السداد</span></div>
      </div>
      <div class="bar gold"><i style="width:${Math.round((o.mtd_amount || 0) / maxMtd * 100)}%"></i></div>
    </div>`).join('') : emptyHTML('بيانات الإنتاجية لسه مش متوصلة — هتيجي في تحديث بعد كده');
}


/* ---------- daily snapshots + month comparison ---------- */
const SNAP_URL = () => API.replace(/\/$/, '') + '/snap';
function snapsLocal() { try { const v = JSON.parse(localStorage.getItem('aman_snaps') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function pushSnapshot() {
  if (!isBranchView()) return;
  const br = RAW && RAW.totals && RAW.totals.collection_rate;
  if (!br || !KEY || !br.total) return;
  const body = { date: iso(new Date()), paid: br.paid, total: br.total, pct: br.pct };
  const l = snapsLocal().filter(s => s.date !== body.date);
  l.push({ ...body, at: new Date().toISOString() });
  localStorage.setItem('aman_snaps', JSON.stringify(l.sort((x, y) => x.date.localeCompare(y.date))));
  fetch(SNAP_URL() + '?k=' + encodeURIComponent(KEY), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .then(r => r.json())
    .then(j => { if (j && j.ok && Array.isArray(j.snaps)) localStorage.setItem('aman_snaps', JSON.stringify(j.snaps)); })
    .catch(() => {});
}
async function loadSnaps() {
  if (!KEY) return;
  try {
    const r = await fetch(SNAP_URL() + '?k=' + encodeURIComponent(KEY), { cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    if (j && Array.isArray(j.snaps)) localStorage.setItem('aman_snaps', JSON.stringify(j.snaps));
  } catch (e) {}
}
function monthCompare() {
  const br = (DATA && DATA.totals && DATA.totals.collection_rate) || null;
  if (!br) return null;
  const today = iso(new Date());
  const dom = +today.slice(8, 10);
  const y = +today.slice(0, 4), m = +today.slice(5, 7);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const cand = snapsLocal().filter(s => (s.date || '').slice(0, 7) === prev);
  if (!cand.length) return { cur: br, prev: null, prevMonth: prev };
  cand.sort((a, b) => Math.abs(+a.date.slice(8, 10) - dom) - Math.abs(+b.date.slice(8, 10) - dom));
  return { cur: br, prev: cand[0], prevMonth: prev };
}
function monthCompareHTML() {
  const c = monthCompare();
  if (!c) return isManager() ? '' : `<div class="card" style="padding:12px;margin-bottom:12px">
      <div class="lab" style="font-size:11px;color:var(--muted);font-weight:800">مقارنة الشهر</div>
      <div class="sub" style="margin-top:4px;font-size:12px">مقارنة الشهر على مستوى الفرع — متاحة لرئيس المجموعة.</div>
    </div>`;
  if (!c.prev) {
    return `<div class="card" style="padding:12px;margin-bottom:12px">
      <div class="lab" style="font-size:11px;color:var(--muted);font-weight:800">مقارنة الشهر</div>
      <div class="sub" style="margin-top:4px;font-size:12px">المقارنة بتتجمع — أول مقارنة تبقى متاحة بعد ما يكون عندنا شهرين بيانات.</div>
    </div>`;
  }
  const diff = c.cur.pct - c.prev.pct;
  const up = diff >= 0;
  return `<div class="card" style="padding:12px;margin-bottom:12px">
    <div class="lab" style="font-size:11px;color:var(--muted);font-weight:800">الشهر ده مقابل نفس الفترة من الشهر اللي فات</div>
    <div style="display:flex;align-items:center;gap:12px;margin-top:8px">
      <div style="flex:1"><div style="font-size:10.5px;color:var(--muted);font-weight:700">الشهر ده</div>
        <div class="num" style="font-size:20px;font-weight:800">${c.cur.pct.toFixed(1)}%</div>
        <div style="font-size:10.5px;color:var(--muted);font-weight:700">${fmt(c.cur.paid)} من ${fmt(c.cur.total)}</div></div>
      <div style="flex:1"><div style="font-size:10.5px;color:var(--muted);font-weight:700">${dmy(c.prev.date)}</div>
        <div class="num" style="font-size:20px;font-weight:800">${c.prev.pct.toFixed(1)}%</div>
        <div style="font-size:10.5px;color:var(--muted);font-weight:700">${fmt(c.prev.paid)} من ${fmt(c.prev.total)}</div></div>
      <div style="text-align:center"><div class="num" style="font-size:15px;font-weight:800;color:${up ? 'var(--ok)' : 'var(--danger)'}">${up ? '▲' : '▼'} ${Math.abs(diff).toFixed(1)}</div>
        <div style="font-size:10px;color:var(--muted);font-weight:700">نقطة</div></div>
    </div>
  </div>`;
}

function renderRate() {
  if (!DATA) return;
  const rated = (DATA.officers || []).filter(o => o.collection_rate != null)
    .sort((x, y) => y.collection_rate - x.collection_rate);
  const total = (DATA.officers || []).length;
  const avg = rated.length ? rated.reduce((s, o) => s + o.collection_rate, 0) / rated.length : null;
  const br = (DATA.totals || {}).collection_rate || null;
  $('#rateTop').innerHTML = br ? `<div class="card kpi wide">
      <div class="lab"><span class="dot" style="background:var(--gold)"></span>نسبة السداد — فرع سيدى غازى</div>
      <div class="val num">${br.pct.toFixed(2)}%</div>
      <div class="sub">${money(br.paid)} مسدد من ${money(br.total)} · تقرير نسبة السداد</div>
    </div>` + monthCompareHTML() : (avg != null ? `<div class="card kpi wide">
      <div class="lab"><span class="dot" style="background:var(--gold)"></span>متوسط نسبة السداد</div>
      <div class="val num">${avg.toFixed(1)}%</div>
      <div class="sub">محسوب من ${fmt(rated.length)} محفظة من ${fmt(total)} — الباقي لسه مش متوصل</div>
    </div>` : '');
  $('#rateList').innerHTML = rated.length ? rated.map(o => `
    <div class="offcard" data-officer="${o.name.replace(/"/g, '&quot;')}" style="padding:12px 14px;cursor:pointer">
      <div class="offtop"><div class="av">${initials(o.name)}</div>
        <div><div class="nm" style="font-size:13px">${o.name}</div><div class="mt">${fmt(o.clients)} عميل</div></div>
        <div class="tot"><b class="num">${o.collection_rate.toFixed(0)}%</b><span>سداد</span></div>
      </div>
      <div class="bar"><i style="width:${Math.max(0, Math.min(100, o.collection_rate))}%"></i></div>
    </div>`).join('') : emptyHTML('نسب السداد لسه مش متوصلة');
}

/* ---------- officer clients + client sheet ---------- */
let CUR_OFF = null;
function openOfficer(name) {
  CUR_OFF = name;
  go('offclients');
  renderOfficerClients('');
  $('#ocSearch').value = '';
}
function officerOverdueRows(name) {
  const n = norm(name || '');
  return (DATA.overdue || []).filter(r => norm(r.officer || '') === n)
    .sort((a, b) => (b.days_late || 0) - (a.days_late || 0) || (b.amount || 0) - (a.amount || 0));
}
function officerOverdueText(name) {
  const rows = officerOverdueRows(name);
  if (!rows.length) return '';
  const total = rows.reduce((s, r) => s + (r.amount || 0), 0);
  const lines = rows.map((r, i) => `${i + 1}) ${(r.name || '').replace(/\s+/g, ' ').trim()} — ${fmt(r.amount)} ج.م — ${fmt(r.days_late)} يوم`);
  return ['قائمة متأخرات — ' + shortName(name), dmy(iso(new Date())), '', ...lines, '', `الإجمالي: ${fmt(total)} ج.م — ${fmt(rows.length)} عميل`].join('\n');
}
function updateOcWa(off) {
  const btn = $('#ocWa'), txt = $('#ocWaTxt');
  if (!btn || !txt) return;
  const n = officerOverdueRows((off && off.name) || CUR_OFF).length;
  txt.textContent = n ? `إرسال المتأخرات واتساب (${fmt(n)})` : 'مفيش متأخرات على المحفظة دي';
  btn.style.opacity = n ? '1' : '.55';
}
function officerOverdueWaUrl() {
  const txt = officerOverdueText(CUR_OFF);
  return txt ? 'https://wa.me/?text=' + encodeURIComponent(txt) : '';
}
function sendOfficerOverdueWa() {
  const txt = officerOverdueText(CUR_OFF);
  if (!txt) { toast('مفيش متأخرات على المحفظة دي'); return; }
  if (navigator.share) {
    navigator.share({ text: txt }).then(() => {}).catch(e => { if (!e || e.name !== 'AbortError') { const u = officerOverdueWaUrl(); if (u) location.href = u; } });
    return;
  }
  const url = officerOverdueWaUrl();
  try { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }
  catch (e) { location.href = url; }
}
function copyOfficerOverdue() {
  const txt = officerOverdueText(CUR_OFF);
  if (!txt) { toast('مفيش متأخرات على المحفظة دي'); return; }
  const done = () => toast('اتنسخت — الصقها في واتساب');
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done).catch(() => fallbackCopy(txt, done));
  else fallbackCopy(txt, done);
}
function fallbackCopy(txt, done) {
  try {
    const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); done();
  } catch (e) { toast('مش عارف أنسخ — جرّب زرار واتساب'); }
}
function officerStatsCard(off) {
  const r = off && off.ratio;
  if (!r || r.total == null) return '';
  const pct = v => (v == null || isNaN(v)) ? '—' : (Math.round(v * 100) / 100).toString().replace(/\.0+$/, '') + '%';
  const cell = (lab, val, col) => `<div style="background:#f7faf8;border:1px solid #e8efeb;border-radius:12px;padding:9px 10px;text-align:center"><div style="font-size:10.5px;color:var(--muted);font-weight:800">${lab}</div><div class="num" style="font-weight:800;font-size:16px;margin-top:4px${col ? ';color:' + col : ''}">${val}</div></div>`;
  const mon = (r.month_label || '').slice(5, 7);
  const mname = ({'01':'يناير','02':'فبراير','03':'مارس','04':'أبريل','05':'مايو','06':'يونيو','07':'يوليو','08':'أغسطس','09':'سبتمبر','10':'أكتوبر','11':'نوفمبر','12':'ديسمبر'})[mon] || '';
  return `<div class="card" style="padding:12px 13px;margin-bottom:10px">
    <div style="font-size:11.5px;color:var(--muted);font-weight:800;margin-bottom:9px">تحصيل الشهر — ${mname} (تقرير نسبة السداد)</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      ${cell('الإجمالي', fmt(r.total) + ' ج.م', '')}
      ${cell('المدفوع لحد دلوقتي', fmt(r.paid_now) + ' ج.م', 'var(--ok)')}
      ${cell('الانتظام', pct(r.pct_reg), '')}
      ${cell('النسبة', pct(r.pct_now), 'var(--ok)')}
    </div>
  </div>`;
}
function renderOfficerClients(q) {
  if (!DATA) return;
  const off = (DATA.officers || []).find(o => o.name === CUR_OFF) || {};
  let list = (DATA.clients || []).filter(c => (c.officer || '') === CUR_OFF);
  if (q) { const nq = norm(q); list = list.filter(c => norm(c.name).includes(nq) || (c.code || '').includes(q)); }
  list.sort((a, b) => (b.balance || 0) - (a.balance || 0));
  $('#ocName').textContent = CUR_OFF;
  $('#ocTotal').innerHTML = `${fmt(off.outstanding)} <small>ج.م</small>`;
  $('#ocSub').textContent = `${fmt(off.clients)} عميل${off.collection_rate != null ? ' · نسبة السداد ' + off.collection_rate.toFixed(0) + '%' : ''}`;
  updateOcWa(off);
  $('#ocBody').innerHTML = officerStatsCard(off) + (list.length ? `<div class="rows">${list.map(c => `
    <div class="row" data-client="${c.code || c.name}" style="cursor:pointer">
      <div class="av">${initials(c.name)}</div>
      <div class="mid"><div class="nm">${c.name}</div><div class="mt"><span class="num">${c.code || ''}</span></div>${(() => { const d = clientMonthDate(c.code); return d ? noteBadge(getNote(c.code, d)) : ''; })()}</div>
      <div class="end"><div class="amt num">${fmt(c.balance)} <small>ج.م</small></div></div>
    </div>`).join('')}</div>` : emptyHTML('مفيش عملاء'));
}
function closeSheet() {
  const sh = $('#sheet');
  if (sh) sh.hidden = true;
  if (history.state && history.state.sheet) { try { history.back(); } catch (e) {} }
}
function clientInfo(key) {
  const c = (DATA.clients || []).find(x => (x.code || x.name) === key) || {};
  const match = r => (r.code && r.code === c.code) || (r.name && r.name === c.name);
  const dueRows = (DATA.due || []).filter(match).sort((x, y) => (x.date || '').localeCompare(y.date || ''));
  const lateRows = (DATA.overdue || []).filter(match);
  const any = lateRows[0] || dueRows[0] || null;
  const phone = c.phone || (any && any.phone) || '';
  const instAmount = c.inst_amount != null ? c.inst_amount : (any && any.amount != null ? any.amount : null);
  const nextDate = c.next_date || (dueRows[0] && dueRows[0].date) || '';
  const todayIso = iso(new Date());
  const ym = todayIso.slice(0, 7);
  const monthRows = lateRows.concat(dueRows.filter(r => r.date && r.date.slice(0, 7) === ym));
  return {
    c, dueRows, lateRows, monthRows, inInstallments: !!(dueRows.length || lateRows.length),
    phone, instAmount, nextDate,
    lateCount: lateRows.length,
    lateAmount: lateRows.reduce((s, r) => s + (r.amount || 0), 0),
    maxDays: lateRows.reduce((m, r) => Math.max(m, r.days_late || 0), 0)
  };
}

function openClient(key, noPush) {
  const info = clientInfo(key);
  const c = info.c;
  if (!c || (!c.code && !c.name)) return;
  const { dueRows, lateRows, phone, instAmount, nextDate } = info;
  const cell = (k, v) => `<div><div style="font-size:11px;color:var(--muted);font-weight:700">${k}</div><div class="num" style="font-weight:800;font-size:15px">${v}</div></div>`;
  const line = (r, late) => `<div class="row" style="padding:9px 0">
      <div class="mid"><div class="nm" style="font-size:12.5px">${dayLabel(r.date)}</div>
      <div class="mt">${late ? `<span class="pill late">${r.days_late} يوم</span>` : '<span class="pill">مستحق</span>'}</div></div>
      <div class="end"><div class="amt num">${fmt(r.amount)} <small>ج.م</small></div></div></div>`;

  const dash = '<span style="color:var(--muted)">—</span>';
  const cells = [];
  cells.push(cell('الرصيد المتبقي', c.balance != null ? fmt(c.balance) + ' ج.م' : dash));
  cells.push(cell('قيمة القسط', instAmount != null ? fmt(instAmount) + ' ج.م' : dash));
  cells.push(cell('القسط القادم', nextDate ? dayLabel(nextDate) : dash));
  cells.push(cell('الموبايل', phone || dash));
  if (c.nid) cells.push(`<div style="grid-column:1/-1"><div style="font-size:11px;color:var(--muted);font-weight:700">الرقم القومي</div><div class="num" style="font-weight:800;font-size:13px">${c.nid}</div></div>`);

  let dueBlock;
  if (dueRows.length) dueBlock = dueRows.map(r => line(r, false)).join('');
  else if (lateRows.length) dueBlock = '<div style="font-size:12px;color:var(--muted);font-weight:600;padding:6px 0">مفيش أقساط مستحقة في الفترة الجارية — عنده متأخرات تحت.</div>';
  else if (info.inInstallments) dueBlock = '<div style="font-size:12px;color:var(--muted);font-weight:600;padding:6px 0">مفيش أقساط مستحقة في الفترة الجارية.</div>';
  else dueBlock = '<div style="font-size:12px;color:var(--muted);font-weight:600;padding:6px 0">بيانات الأقساط للعميل ده مش متاحة — العميل مش في كشف الأقساط المسحوب.</div>';

  const noteDate = (info.monthRows[0] && info.monthRows[0].date) || clientMonthDate(c.code) || (iso(new Date()).slice(0, 8) + '01');
  $('#sheetBody').innerHTML = `
    <div style="display:flex;align-items:flex-start;gap:10px;margin-bottom:12px">
      <div style="flex:1"><div style="font-weight:800;font-size:16px">${c.name || key}</div>
      <div style="font-size:11.5px;color:var(--muted);font-weight:700;margin-top:2px">${c.officer || ''}${c.code ? ' · كود ' + c.code : ''}</div></div>
      <button onclick="closeSheet()" style="font-size:12px;font-weight:800;color:var(--muted)">إغلاق</button>
    </div>
    ${cells.length ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:12px;background:#f7faf7;border-radius:14px;margin-bottom:12px">${cells.join('')}</div>` : ''}
    ${phone ? `<div style="display:flex;gap:8px;margin-bottom:12px">
      <a href="tel:${phone}" style="flex:1;display:flex;align-items:center;justify-content:center;gap:7px;background:var(--ok-soft);color:var(--ok);font-weight:800;padding:11px;border-radius:12px">اتصال</a>
      <a href="${wa(phone)}" target="_blank" rel="noopener" style="flex:1;display:flex;align-items:center;justify-content:center;gap:7px;background:#e7f6ec;color:#1f9d55;font-weight:800;padding:11px;border-radius:12px"><span style="width:17px;height:17px;display:inline-block">${WA_ICON}</span>واتساب</a></div>` : ''}
    <div style="display:flex;gap:8px;margin-bottom:12px">
      <button data-stmt="1" style="flex:1;display:flex;align-items:center;justify-content:center;gap:7px;background:#f0f4f1;color:var(--ink);font-weight:800;padding:11px;border-radius:12px">بيان الحالة</button>
      ${info.monthRows.length ? `<button data-hide="${c.code}" data-date="${info.monthRows[0].date}" data-amt="${info.monthRows[0].amount || 0}" style="flex:1;display:flex;align-items:center;justify-content:center;gap:7px;background:var(--danger-soft);color:var(--danger);font-weight:800;padding:11px;border-radius:12px">إخفاء القسط</button>` : ''}
    </div>
    ${(() => {
      const n = getNote(c.code || key, noteDate) || {};
      return `<div style="padding:11px 12px;background:#fbfdf9;border:1px solid var(--line);border-radius:14px;margin-bottom:12px">
        <div style="font-size:12px;font-weight:800;margin-bottom:7px">المعاد اللي قال عليه العميل</div>
        <input id="noteText" placeholder="اكتب اللي العميل قاله… (مثال: هيدفع يوم 30)" value="${(n.note || '').replace(/"/g, '&quot;')}" style="width:100%;padding:10px;border-radius:10px;border:1px solid var(--line);font-family:inherit;font-size:13px;margin-bottom:8px">
        <button data-savenote="1" style="width:100%;background:var(--brand);color:#fff;font-weight:800;padding:10px;border-radius:11px">حفظ</button>
        ${n.note ? `<div style="font-size:12.5px;font-weight:900;color:#0b7a3d;margin-top:8px">المعاد: ${n.note}${n.author ? ` <span style="color:#0b7a3d;font-weight:900">— ${shortName(n.author)}</span>` : ''}</div>` : ''}
      </div>`;
    })()}
    <div style="display:flex;gap:8px;margin-bottom:6px">
      ${isPaid(c.code || key, noteDate)
        ? `<button data-unpay="${c.code || key}" data-date="${noteDate}" style="flex:1;background:#f0f4f1;color:var(--ink);font-weight:800;padding:11px;border-radius:12px">مسجل مدفوع — تراجع</button>`
        : `<button data-pay="${c.code || key}" data-name="${(c.name || '').replace(/"/g, '&quot;')}" data-date="${noteDate}" data-amt="${(info.monthRows[0] && info.monthRows[0].amount) || info.instAmount || 0}" style="flex:1;background:var(--brand);color:#fff;font-weight:800;padding:11px;border-radius:12px">تم الدفع</button>`}
    </div>
    <div style="font-size:10.5px;color:var(--muted);font-weight:700;margin-bottom:10px">التسجيل هنا في التطبيق بس — مش بيعدّل البوابة.</div>
    <div id="stmtBox" hidden style="padding:12px;background:#f7faf7;border-radius:14px;margin-bottom:12px"></div>
    <div style="font-weight:800;font-size:13px;margin:6px 0">الأقساط المستحقة</div>
    ${dueBlock}
    ${lateRows.length ? `<div style="font-weight:800;font-size:13px;margin:10px 0 4px;color:var(--danger)">متأخرات (${lateRows.length})</div>` + lateRows.map(r => line(r, true)).join('') : ''}`;
  $('#sheet').dataset.key = c.code || c.name;
  $('#sheet').dataset.date = noteDate;
  $('#sheet').hidden = false;
  if (!noPush) { try { history.pushState({ s: CUR_SCREEN, sheet: 1, t: Date.now() }, ''); } catch (e) {} }
}

function showStatement() {
  const box = $('#stmtBox');
  if (!box) return;
  if (!box.hidden) { box.hidden = true; return; }
  const key = $('#sheet').dataset.key;
  const info = clientInfo(key);
  const c = info.c || {};
  const row = (k, v, cls) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px dashed var(--line)"><span style="font-size:12px;color:var(--muted);font-weight:700">${k}</span><span class="num" style="font-size:12.5px;font-weight:800${cls ? ';color:' + cls : ''}">${v}</span></div>`;
  const d = '—';
  const rows = [];
  rows.push(row('كود العميل', c.code || d));
  rows.push(row('الأخصائي', c.officer || d));
  rows.push(row('الرصيد المتبقي', c.balance != null ? fmt(c.balance) + ' ج.م' : d));
  rows.push(row('قيمة القسط', info.instAmount != null ? fmt(info.instAmount) + ' ج.م' : d));
  rows.push(row('القسط القادم', info.nextDate ? dayLabel(info.nextDate) : d));
  rows.push(row('عدد الأقساط المتأخرة', info.lateRows.length ? fmt(info.lateCount) : d, info.lateRows.length ? 'var(--danger)' : ''));
  rows.push(row('قيمة المتأخرات', info.lateRows.length ? fmt(info.lateAmount) + ' ج.م' : d, info.lateRows.length ? 'var(--danger)' : ''));
  rows.push(row('أقصى تأخير', info.lateRows.length ? info.maxDays + ' يوم' : d, info.lateRows.length ? 'var(--danger)' : ''));
  rows.push(row('الموبايل', info.phone || d));
  rows.push(row('الرقم القومي', c.nid || d));
  if (info.monthRows.length) {
    const n = getNote(c.code, info.monthRows[0].date) || {};
    rows.push(row('وعد العميل', n.note || (n.promise ? dmy(n.promise) : d)));
  }
  box.innerHTML = `<div style="font-weight:800;font-size:13px;margin-bottom:6px">بيان حالة — ${c.name || key}</div>`
    + rows.join('')
    + `<div style="font-size:11px;color:var(--muted);font-weight:600;margin-top:8px">${info.inInstallments ? 'ده اللي متاح من البيانات المسحوبة. بيان الحالة الكامل من البوابة (الضامن، جدول الأقساط، السداد) لسه مش متوصل.' : 'العميل ده مش في كشف الأقساط المسحوب، فمفيش قسط أو موبايل أو متأخرات متاحة ليه دلوقتي — الرصيد جاي من كشف المحافظ.'}</div>`;
  box.hidden = false;
}

function renderOfficerClients(q) {
  if (!DATA) return;
  const off = (DATA.officers || []).find(o => o.name === CUR_OFF) || {};
  let list = (DATA.clients || []).filter(c => (c.officer || '') === CUR_OFF);
  if (q) { const nq = norm(q); list = list.filter(c => norm(c.name).includes(nq) || (c.code || '').includes(q)); }
  list.sort((a, b) => (b.balance || 0) - (a.balance || 0));
  $('#ocName').textContent = CUR_OFF;
  $('#ocTotal').innerHTML = `${fmt(off.outstanding)} <small>ج.م</small>`;
  $('#ocSub').textContent = `${fmt(off.clients)} عميل${off.collection_rate != null ? ' · نسبة السداد ' + off.collection_rate.toFixed(0) + '%' : ''}`;
  updateOcWa(off);
  $('#ocBody').innerHTML = officerStatsCard(off) + (list.length ? `<div class="rows">${list.map(c => `
    <div class="row" data-client="${c.code || c.name}" style="cursor:pointer">
      <div class="av">${initials(c.name)}</div>
      <div class="mid"><div class="nm">${c.name}</div><div class="mt"><span class="num">${c.code || ''}</span></div>${(() => { const d = clientMonthDate(c.code); return d ? noteBadge(getNote(c.code, d)) : ''; })()}</div>
      <div class="end"><div class="amt num">${fmt(c.balance)} <small>ج.م</small></div></div>
    </div>`).join('')}</div>` : emptyHTML('مفيش عملاء'));
}
function closeSheet() {
  const sh = $('#sheet');
  if (sh) sh.hidden = true;
  if (history.state && history.state.sheet) { try { history.back(); } catch (e) {} }
}
function clientInfo(key) {
  const c = (DATA.clients || []).find(x => (x.code || x.name) === key) || {};
  const match = r => (r.code && r.code === c.code) || (r.name && r.name === c.name);
  const dueRows = (DATA.due || []).filter(match).sort((x, y) => (x.date || '').localeCompare(y.date || ''));
  const lateRows = (DATA.overdue || []).filter(match);
  const any = lateRows[0] || dueRows[0] || null;
  const phone = c.phone || (any && any.phone) || '';
  const instAmount = c.inst_amount != null ? c.inst_amount : (any && any.amount != null ? any.amount : null);
  const nextDate = c.next_date || (dueRows[0] && dueRows[0].date) || '';
  const todayIso = iso(new Date());
  const ym = todayIso.slice(0, 7);
  const monthRows = lateRows.concat(dueRows.filter(r => r.date && r.date.slice(0, 7) === ym));
  return {
    c, dueRows, lateRows, monthRows, inInstallments: !!(dueRows.length || lateRows.length),
    phone, instAmount, nextDate,
    lateCount: lateRows.length,
    lateAmount: lateRows.reduce((s, r) => s + (r.amount || 0), 0),
    maxDays: lateRows.reduce((m, r) => Math.max(m, r.days_late || 0), 0)
  };
}

function showStatement() {
  const box = $('#stmtBox');
  if (!box) return;
  const key = $('#sheet').dataset.key;
  const c = (DATA.clients || []).find(x => (x.code || x.name) === key);
  if (!c) return;
  if (!box.hidden) { box.hidden = true; return; }
  const lateRows = (DATA.overdue || []).filter(r => r.code === c.code || r.name === c.name);
  const lateAmt = lateRows.reduce((s, r) => s + (r.amount || 0), 0);
  const maxDays = lateRows.reduce((m, r) => Math.max(m, r.days_late || 0), 0);
  const row = (k, v, cls) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px dashed var(--line)"><span style="font-size:12px;color:var(--muted);font-weight:700">${k}</span><span class="num" style="font-size:12.5px;font-weight:800${cls ? ';color:' + cls : ''}">${v}</span></div>`;
  box.innerHTML = `<div style="font-weight:800;font-size:13px;margin-bottom:6px">بيان حالة — ${c.name}</div>`
    + row('كود العميل', c.code || '—')
    + row('الأخصائي', c.officer || '—')
    + row('الرصيد المتبقي', fmt(c.balance) + ' ج.م')
    + row('قيمة القسط', c.inst_amount ? fmt(c.inst_amount) + ' ج.م' : '—')
    + row('القسط القادم', c.next_date ? dayLabel(c.next_date) : '—')
    + row('عدد الأقساط المتأخرة', lateRows.length ? fmt(lateRows.length) : '0', lateRows.length ? 'var(--danger)' : '')
    + (lateRows.length ? row('قيمة المتأخرات', fmt(lateAmt) + ' ج.م', 'var(--danger)') + row('أقصى تأخير', maxDays + ' يوم', 'var(--danger)') : '')
    + row('الموبايل', c.phone || '—')
    + row('الرقم القومي', c.nid || '—')
    + `<div style="font-size:11px;color:var(--muted);font-weight:600;margin-top:8px">ده اللي متاح من البيانات المسحوبة. بيان الحالة الكامل من البوابة (الضامن، جدول الأقساط، السداد) لسه مش متوصل.</div>`;
  box.hidden = false;
}

/* ---------- search ---------- */
function norm(s) { return (s || '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[ًٌٍَُِّْـ]/g, '').toLowerCase(); }
function renderSearch(q) {
  if (!DATA) return;
  const body = $('#searchBody');
  if (!q) {
    body.innerHTML = `<div class="empty" style="padding-top:40px">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      اكتب اسم العميل أو كوده أو رقم موبايله</div>`;
    return;
  }
  const nq = norm(q);
  const hits = (DATA.clients || []).filter(c =>
    norm(c.name).includes(nq) || (c.code || '').includes(q.trim()) || (c.phone || '').includes(q.trim()) || (c.nid || '').includes(q.trim())
  ).slice(0, 40);
  if (!hits.length) { body.innerHTML = emptyHTML('مفيش عميل بالاسم أو الكود ده'); return; }
  body.innerHTML = hits.map(c => `<div class="client" data-client="${c.code || c.name}" style="cursor:pointer">
    <div class="top"><div class="nm">${c.name}</div>
      <span class="pill ${c.paid ? 'ok' : 'warn'}">${c.paid ? 'مسدد' : 'مستحق'}</span></div>
    <div class="grid">
      <div>الكود<b class="num">${c.code || '—'}<button class="copybtn" data-copy="${c.code || ''}">نسخ</button></b></div>
      <div>الموبايل<b class="num">${c.phone || '—'}</b></div>
      <div>الأخصائي<b>${c.officer || '—'}</b></div>
      <div>قيمة القسط<b class="num">${fmt(c.inst_amount)} ج.م</b></div>
      <div>القسط القادم<b class="num">${c.next_date ? dayLabel(c.next_date) : '—'}</b></div>
      <div>الرصيد المتبقي<b class="num">${fmt(c.balance)} ج.م</b></div>
      ${c.nid ? `<div style="grid-column:1/-1">الرقم القومي<b class="num">${c.nid}</b></div>` : ''}
    </div></div>`).join('');
}

/* ---------- nav ---------- */
let CUR_SCREEN = 'home';
let NAV_LOCK = false;
function navTo(s) {
  if (NAV_LOCK) return;
  try { history.pushState({ s, t: Date.now() }, ''); } catch (e) {}
}
function go(s, noPush) {
  CUR_SCREEN = s;
  $$('.screen').forEach(x => x.classList.toggle('on', x.id === 's-' + s));
  if (s === 'hidden') safe(renderHidden);
  if (s === 'req') { safe(loadRequests); safe(() => setReqTab(REQ_KIND)); }
  if (s === 'score') safe(renderScore);
  if (s === 'week') safe(renderWeek);
  if (s === 'paid') safe(renderPaidScreen);
  if (s === 'calc') safe(renderCalc);
  if (s === 'codes') safe(renderCodes);
  if (s === 'promises') safe(renderPromises);
  if (s === 'report') { REP_OFF = ''; const s0 = $('#repOfficer'); if (s0) s0.selectedIndex = 0; safe(renderReport); }
  if (s === 'more') safe(paintMorning);
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.s === s));
  window.scrollTo({ top: 0, behavior: 'instant' });
  if (!noPush) navTo(s);
}
window.addEventListener('popstate', e => {
  const st = e.state || { s: 'home' };
  const sh = $('#sheet');
  if (!st.sheet && sh && !sh.hidden) { sh.hidden = true; }
  NAV_LOCK = true;
  try { go(st.s || 'home', true); } finally { setTimeout(() => { NAV_LOCK = false; }, 0); }
});

/* ---------- events ---------- */
$('#tabs') && $('#tabs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (b) go(b.dataset.s);
});
$('#duesSeg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (b) setTab(b.dataset.tab);
});
$('#duesSearch').addEventListener('input', renderDues);
document.addEventListener('change', e => {
  if (e.target && (e.target.id === 'duesFrom' || e.target.id === 'duesTo')) {
    DUES_FROM = ($('#duesFrom') || {}).value || '';
    DUES_TO = ($('#duesTo') || {}).value || '';
    saveDuesRange();
    renderDues();
  }
});
document.addEventListener('click', e => {
  const q = e.target.closest('[data-duesq]');
  if (!q) return;
  const k = q.dataset.duesq;
  const t = iso(new Date());
  if (k === 'clear') { DUES_FROM = ''; DUES_TO = ''; }
  else if (k === 'today') { DUES_FROM = t; DUES_TO = t; }
  else if (k === '7') { const d = new Date(Date.now() - 6 * 86400000); DUES_FROM = iso(d); DUES_TO = t; }
  else if (k === 'month') { DUES_FROM = t.slice(0, 8) + '01'; DUES_TO = t; }
  saveDuesRange();
  renderDues();
});
$('#clientSearch').addEventListener('input', e => renderSearch(e.target.value));
document.addEventListener('click', e => {
  const oc = e.target.closest('[data-officer]');
  if (oc) { openOfficer(oc.dataset.officer); return; }
  const sv = e.target.closest('[data-savenote]');
  if (sv) {
    const code = $('#sheet').dataset.key, date = $('#sheet').dataset.date;
    const pr = '';
    const tx = ($('#noteText') || {}).value || '';
    setNote(code, date, pr, tx.trim());
    const info = clientInfo(code);
    const row = info.monthRows[0] || {};
    pushNote({
      code, name: (info.c && info.c.name) || '', officer: (info.c && info.c.officer) || '',
      amount: row.amount || 0, month: (row.date || date || '').slice(0, 7), installment_date: date,
      promise: pr, note: tx.trim()
    }).then(ok => { if (!ok) toast('اتحفظ على التليفون — هيتبعت للسيرفر أول ما الشبكة ترجع'); });
    toast(pr || tx.trim() ? 'اتحفظ الوعد' : 'اتشال الوعد');
    renderDues();
    renderOfficerClients($('#ocSearch') ? $('#ocSearch').value : '');
    openClient(code, true);
    return;
  }
  const pay = e.target.closest('[data-pay]');
  if (pay) { safe(() => markPaid(pay.dataset.pay, pay.dataset.name, pay.dataset.date, +pay.dataset.amt || 0)); setTimeout(() => { if (!$('#sheet').hidden) closeSheet(); }, 250); return; }
  const unpay = e.target.closest('[data-unpay]');
  if (unpay) { safe(() => unmarkPaid(unpay.dataset.unpay, unpay.dataset.date)); setTimeout(() => { if (!$('#sheet').hidden) closeSheet(); }, 250); return; }
  const st = e.target.closest('[data-stmt]');
  if (st) { showStatement(); return; }
  const hd = e.target.closest('[data-hide]');
  if (hd) {
    const code = hd.dataset.hide, date = hd.dataset.date, amt = Number(hd.dataset.amt || 0);
    const c = (DATA.clients || []).find(x => (x.code || x.name) === code);
    hideInstallment(code, c ? c.name : '', date, amt);
    closeSheet();
    renderDues();
    toast('اتخفي القسط — تلاقيه في «المخفيين»');
    return;
  }
  const un = e.target.closest('[data-unhide]');
  if (un) { unhideInstallment(un.dataset.unhide, un.dataset.date); renderHidden(); renderDues(); toast('رجع القسط للقايمة'); return; }
  const cl = e.target.closest('[data-client]');
  if (cl) { openClient(cl.dataset.client); return; }
  const g = e.target.closest('[data-goto]');
  if (g) { go(g.dataset.goto); if (g.dataset.tab) setTab(g.dataset.tab); }
  const c = e.target.closest('[data-copy]');
  if (c) { navigator.clipboard?.writeText(c.dataset.copy); toast('اتنسخ الكود'); }
});

$('#repBranch').addEventListener('click', () => {
  REP_OFF = '';
  const s = $('#repOfficer');
  if (s) s.selectedIndex = 0;
  safe(renderReport);
});
$('#repPick').addEventListener('click', () => { REP_OFF = $('#repOfficer').value || ''; safe(renderReport); });
$('#repOfficer').addEventListener('change', () => { REP_OFF = $('#repOfficer').value || ''; safe(renderReport); });
$('#repPrint').addEventListener('click', () => { window.print(); });
$('#repWa').addEventListener('click', () => { safe(reportWhatsApp); });
$('#moreMorning') && $('#moreMorning').addEventListener('click', () => { safe(enableMorning); });
$('#moreRefresh').addEventListener('click', () => loadData(true).then(ok => ok && toast('اتحدثت البيانات')));
$('#moreAbout').addEventListener('click', () => toast('مساعد أمان — بيانات البوابة، للقراءة فقط · نسخة 93'));
$('#ocBack').addEventListener('click', () => go('off'));
$('#ocSearch').addEventListener('input', e => renderOfficerClients(e.target.value));
$('#gateBtn').addEventListener('click', () => {
  const v = $('#gateInput').value.trim();
  if (!v) return;
  KEY = v; TOKENIZED = false; localStorage.setItem('aman_key', v);
  loadData(true).then(ok => { if (ok) { $('#gate').hidden = true; toast('تمام، البيانات وصلت'); } });
});
$('#gateInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('#gateBtn').click(); });

/* install prompt */
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; safe(maybeShowInstallBar); });
window.addEventListener('appinstalled', () => { try { localStorage.setItem('aman_install_done', '1'); } catch (e) {} hideInstallBar(); });
$('#moreInstall').addEventListener('click', () => { runInstall(); });

/* ---------- install prompt: ask once, on the first screen, never nag ---------- */
const INSTALL_DISMISS_DAYS = 14;
function isStandalone() {
  try { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; } catch (e) { return false; }
}
function installDismissedRecently() {
  try {
    const t = +localStorage.getItem('aman_install_dismiss') || 0;
    return t && (Date.now() - t) < INSTALL_DISMISS_DAYS * 86400000;
  } catch (e) { return false; }
}
function isIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream; }
function installBarEl() {
  let bar = document.getElementById('installBar');
  if (bar) return bar;
  bar = document.createElement('div');
  bar.id = 'installBar';
  bar.style.cssText = 'position:fixed;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom));z-index:70;background:#0b5d4b;color:#fff;border-radius:16px;padding:12px 14px;display:none;align-items:center;gap:10px;box-shadow:0 8px 24px rgba(11,93,75,.28)';
  bar.innerHTML = '<img src="./icons/icon-192-v2.png" alt="" style="width:38px;height:38px;border-radius:11px;flex:0 0 auto;background:#fff">'
    + '<div style="flex:1;min-width:0"><div style="font-size:13.5px;font-weight:900">ثبّت مساعد أمان على شاشتك</div>'
    + '<div id="installBarSub" style="font-size:11px;font-weight:700;opacity:.85;margin-top:2px">يفتح زي أي تطبيق — من غير متصفح</div></div>'
    + '<button id="installBarGo" style="background:#fff;color:#0b5d4b;border:0;border-radius:11px;padding:9px 14px;font-family:inherit;font-weight:900;font-size:12.5px;flex:0 0 auto">تثبيت</button>'
    + '<button id="installBarX" aria-label="close" style="background:transparent;border:0;color:#fff;opacity:.8;font-size:20px;line-height:1;padding:2px 4px;flex:0 0 auto">×</button>';
  document.body.appendChild(bar);
  bar.querySelector('#installBarGo').addEventListener('click', () => { runInstall(); });
  bar.querySelector('#installBarX').addEventListener('click', () => {
    try { localStorage.setItem('aman_install_dismiss', String(Date.now())); } catch (e) {}
    hideInstallBar();
  });
  return bar;
}
function hideInstallBar() { const b = document.getElementById('installBar'); if (b) b.style.display = 'none'; }
function placeInstallBar(bar, inGate) {
  const go = $('#whoGo');
  if (inGate && go && go.parentNode) {
    if (bar.parentNode !== go.parentNode) go.parentNode.insertBefore(bar, go);
    bar.style.position = 'relative'; bar.style.left = 'auto'; bar.style.right = 'auto';
    bar.style.bottom = 'auto'; bar.style.margin = '8px 0 0'; bar.style.zIndex = '95';
  } else {
    if (bar.parentNode !== document.body) document.body.appendChild(bar);
    bar.style.position = 'fixed'; bar.style.left = '10px'; bar.style.right = '10px';
    bar.style.bottom = 'calc(10px + env(safe-area-inset-bottom))'; bar.style.margin = '0'; bar.style.zIndex = '95';
  }
}
function maybeShowInstallBar() {
  if (isStandalone()) { hideInstallBar(); return; }
  try { if (localStorage.getItem('aman_install_done') === '1') { hideInstallBar(); return; } } catch (e) {}
  if (installDismissedRecently()) { hideInstallBar(); return; }
  const can = !!deferredPrompt || isIOS();
  if (!can) { hideInstallBar(); return; }
  const bar = installBarEl();
  placeInstallBar(bar, GATED && !!document.querySelector('#whoGate') && !document.querySelector('#whoGate').hidden);
  const sub = bar.querySelector('#installBarSub');
  if (sub) sub.textContent = deferredPrompt ? 'يفتح زي أي تطبيق — من غير متصفح' : 'من سفاري: زر المشاركة ← إضافة إلى الشاشة الرئيسية';
  const go = bar.querySelector('#installBarGo');
  if (go) go.textContent = deferredPrompt ? 'تثبيت' : 'إزاي';
  bar.style.display = 'flex';
}
async function runInstall() {
  if (!deferredPrompt) {
    toast(isIOS() ? 'من سفاري: زر المشاركة ← إضافة إلى الشاشة الرئيسية' : 'من قائمة المتصفح: إضافة إلى الشاشة الرئيسية');
    return;
  }
  try {
    const p = deferredPrompt;
    deferredPrompt = null;
    p.prompt();
    const choice = await p.userChoice;
    if (choice && choice.outcome === 'accepted') {
      try { localStorage.setItem('aman_install_done', '1'); } catch (e) {}
      hideInstallBar();
      toast('اتثبت — افتحه من الشاشة الرئيسية');
    } else {
      try { localStorage.setItem('aman_install_dismiss', String(Date.now())); } catch (e) {}
      hideInstallBar();
    }
  } catch (e) { toast('مقدرتش أفتح نافذة التثبيت'); }
}

/* service worker */
/* pull to refresh */
(function pullToRefresh() {
  let startY = 0, pulling = false, dist = 0;
  const ptr = () => $('#ptr');
  window.addEventListener('touchstart', e => {
    if (window.scrollY > 0 || e.touches.length !== 1) { pulling = false; return; }
    startY = e.touches[0].clientY; pulling = true; dist = 0;
  }, { passive: true });
  window.addEventListener('touchmove', e => {
    if (!pulling) return;
    dist = e.touches[0].clientY - startY;
    const p = ptr();
    if (dist > 24 && window.scrollY === 0) { if (p) p.classList.add('on'); }
  }, { passive: true });
  window.addEventListener('touchend', () => {
    if (!pulling) return;
    pulling = false;
    const p = ptr();
    if (dist > 70) {
      if (p) p.classList.add('on');
      setBusy(true);
      loadData(true).then(ok => {
        if (p) p.classList.remove('on');
        if (ok) toast('اتحدثت البيانات');
      });
    } else if (p) p.classList.remove('on');
  });
})();
document.addEventListener('click', e => {
  const rb = e.target.closest('[data-req]');
  if (rb) { e.preventDefault(); setReqTab(rb.dataset.req); return; }
});
$('#reqSend') && $('#reqSend').addEventListener('click', sendRequest);
$('#reqPick') && $('#reqPick').addEventListener('click', e => {
  e.preventDefault(); e.stopPropagation();
  const f = $('#reqFiles');
  if (f) { f.value = ''; f.click(); }
});
$('#reqFiles') && $('#reqFiles').addEventListener('change', e => { paintFileChips(); });
document.addEventListener('click', e => {
  const pf = e.target.closest('.pickf');
  if (pf) { e.preventDefault(); const t = document.getElementById(pf.dataset.for); if (t) { t.value = ''; t.click(); } }
});
['#codeIdFront', '#codeIdBack'].forEach(id => { const el = $(id); if (el) el.addEventListener('change', paintFileChips); });
$('#chipUpdated').addEventListener('click', e => { e.preventDefault(); if ($('#chipUpdated').classList.contains('busy')) return; refreshNow(); });
window.addEventListener('online', () => { flushNotes(); syncNotes(); });
document.addEventListener('click', e => {
  const wi = e.target.closest('#whoList .whoitem');
  if (wi) { pickWho(wi.dataset.who); return; }
});
$('#whoGo') && $('#whoGo').addEventListener('click', confirmWho);
$('#whoCode') && $('#whoCode').addEventListener('input', syncGateChrome);
$('#whoCode') && $('#whoCode').addEventListener('keydown', e => { if (e.key === 'Enter') confirmWho(); });
$('#ocWa') && $('#ocWa').addEventListener('click', sendOfficerOverdueWa);
$('#ocWaCopy') && $('#ocWaCopy').addEventListener('click', copyOfficerOverdue);
$('#moreWho') && $('#moreWho').addEventListener('click', switchWho);
$('#moreViewOff') && $('#moreViewOff').addEventListener('click', () => showWhoGate('manager'));
$('#moreBranch') && $('#moreBranch').addEventListener('click', () => enter(MANAGER, 'manager'));
$('#moreCodes') && $('#moreCodes').addEventListener('click', () => go('codes'));
$('#moreTestNotif') && $('#moreTestNotif').addEventListener('click', testNotif);
$('#moreLogout') && $('#moreLogout').addEventListener('click', logout);
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js?v=97', { updateViaCache: 'none' }).catch(() => {});
  });
}
/* pick up a newly published build once the app comes back to the foreground */
async function checkVer() {
  try {
    const cur = (document.querySelector('meta[name=app-ver]') || {}).content;
    if (!cur) return;
    const r = await fetch('./index.html?ts=' + Date.now(), { cache: 'no-store' });
    const t = await r.text();
    const m = t.match(/name="app-ver" content="(\d+)"/);
    if (m && m[1] && m[1] !== cur && sessionStorage.getItem('aman_ver_reload') !== m[1]) {
      sessionStorage.setItem('aman_ver_reload', m[1]);
      location.reload();
    }
  } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkVer(); });
window.addEventListener('focus', () => checkVer());

/* deep links: #dues/range , #search/محمد */
function applyHash() {
  const qs = new URLSearchParams(location.search);
  const clParam0 = qs.get('client');
  if (clParam0) {
    PENDING = { kind: 'client', v: clParam0 };
    if (DATA) { go('search'); openClient(clParam0); }
    setTimeout(() => { try { go('search'); openClient(clParam0); } catch (e) { toast('خطأ: ' + e.message); } }, 2500);
  }
  const h = qs.get('s') || decodeURIComponent(location.hash.replace(/^#/, ''));
  if (!h) return;
  const [s, ...rest0] = h.split('/');
  const rest = qs.get('q') ? [qs.get('q')] : rest0;
  const map = { home: 'home', dues: 'dues', off: 'off', prod: 'prod', rate: 'rate', hidden: 'hidden', req: 'req', search: 'search', more: 'more', offclients: 'offclients' };
  if (map[s]) go(map[s]);
  const offParam = qs.get('off') || rest[0];
  if (s === 'off' && offParam) { PENDING = { kind: 'officer', v: offParam }; if (DATA) openOfficer(offParam); }
  const clParam = qs.get('client');
  if (clParam) {
    PENDING = { kind: 'client', v: clParam };
    if (DATA) { go('search'); openClient(clParam); }
    setTimeout(() => { try { go('search'); openClient(clParam); } catch (e) { toast('خطأ: ' + e.message); } }, 2500);
  }
  if (s === 'dues' && rest[0]) setTab(rest[0]);
  if (s === 'search' && rest[0]) { $('#clientSearch').value = rest[0]; renderSearch(rest[0]); }
}
window.addEventListener('hashchange', applyHash);

/* boot */
(function migrateSecurity() {
  try {
    if (localStorage.getItem('aman_sec_v2') === '1') return;
    localStorage.setItem('aman_sec_v2', '1');
    ['aman_key', 'aman_cache', 'aman_viewer_v1'].forEach(k => localStorage.removeItem(k));
  } catch (e) {}
})();
(function boot() {
  if (location.hash.startsWith('#k=')) {
    const k = decodeURIComponent(location.hash.slice(3));
    if (k) { KEY = k; TOKENIZED = false; localStorage.setItem('aman_key', k); }
    history.replaceState(null, '', location.pathname + location.search);
  }
  ensureShell();
  const c = localStorage.getItem('aman_cache');
  if (c) { try { RAW = JSON.parse(c); DATA = RAW; } catch (e) {} }
  applyViewer();
  if (!viewer()) { showWhoGate('login'); loadOfficers().then(() => safe(renderWhoGate)); }
  else if (DATA) safe(render);
  safe(maybeShowInstallBar);
  setTimeout(() => safe(maybeShowInstallBar), 2500);
  applyHash();
  if (viewer()) loadData(false);
})();
