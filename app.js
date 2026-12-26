/* مساعد أمان — v1 */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const fmt = n => (n == null || isNaN(n)) ? '—' : Math.round(n).toLocaleString('en-US');
const money = n => fmt(n) + ' ج.م';
const API = localStorage.getItem('aman_api') || 'https://aman-data.mi5544do.workers.dev';
let KEY = localStorage.getItem('aman_key') || '';
const DAYS = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
let DATA = null, tab = 'today';
let PENDING = null;

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2200);
}
function iso(d) { return d.toISOString().slice(0, 10); }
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
async function loadData(force) {
  const base = API.replace(/\/$/, '');
  if (KEY && !(await ensureToken())) { showGate(true); $('#chipUpdated').innerHTML = '<i style="background:#ff9a8a"></i><span>الرمز مش صالح</span>'; return false; }
  const url = base + '/data' + (KEY ? '?k=' + encodeURIComponent(KEY) : '');
  $('#btnRefresh').classList.add('spin');
  try {
    const r = await fetch(url + (force ? '?t=' + Date.now() : ''), { cache: force ? 'reload' : 'default' });
    if (r.status === 403) { showGate(!!KEY); $('#chipUpdated').innerHTML = '<i style="background:#ff9a8a"></i><span>محتاج رمز الدخول</span>'; return false; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    DATA = await r.json();
    localStorage.setItem('aman_cache', JSON.stringify(DATA));
    render();
    return true;
  } catch (e) {
    const c = localStorage.getItem('aman_cache');
    if (c) { DATA = JSON.parse(c); render(); toast('مفيش اتصال — بيعرض آخر نسخة'); return false; }
    $('#chipUpdated').innerHTML = '<i style="background:#ff9a8a"></i><span>تعذّر تحميل البيانات</span>';
    toast('تعذّر تحميل البيانات');
    return false;
  } finally { $('#btnRefresh').classList.remove('spin'); }
}

function render() {
  if (!DATA) return;
  const t = DATA.totals || {};
  $('#chipUpdated').innerHTML = `<i></i><span>آخر تحديث ${relTime(DATA.generated_at)}</span>`;
  $('#chipDemo').hidden = DATA.source !== 'demo';
  $('#moreUpdated').textContent = new Date(DATA.generated_at).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });
  if (DATA.branch) $('#branchName').textContent = DATA.branch;

  /* home KPIs — only what the snapshot actually carries */
  let k = `<div class="kpi k-due"><div class="lab"><span class="dot"></span>أقساط النهاردة</div>
      <div class="val num">${fmt(t.due_today?.count ?? 0)} <small>قسط</small></div>
      <div class="sub num">${money(t.due_today?.amount ?? 0)}</div></div>`;
  if (t.collected_yesterday) k += `<div class="kpi k-col"><div class="lab"><span class="dot"></span>تحصيل أمس</div>
      <div class="val num ok">${fmt(t.collected_yesterday.amount)}</div>
      <div class="sub">${fmt(t.collected_yesterday.count)} قسط مسدد</div></div>`;
  k += `<div class="kpi k-late"><div class="lab"><span class="dot"></span>متأخرات</div>
      <div class="val num danger">${fmt(t.overdue?.count ?? 0)} <small>قسط</small></div>
      <div class="sub num">${money(t.overdue?.amount ?? 0)}</div></div>`;
  if (t.outstanding) k += `<div class="kpi k-out wide" data-goto="off" style="cursor:pointer">
      <div class="lab"><span class="dot"></span>رصيد المحافظ</div>
      <div class="val num">${fmt(t.outstanding.amount)}</div>
      <div class="sub">${fmt(t.outstanding.clients)} عميل</div>
      <div style="margin-top:9px;padding-top:8px;border-top:1px dashed var(--line);display:flex;align-items:center;justify-content:space-between;font-size:11.5px;font-weight:800;color:var(--brand)">
        <span>محافظ الأخصائيين</span><span style="color:#a8b8b0;font-size:15px;line-height:1">‹</span></div></div>`;
  $('#homeKpis').innerHTML = k;

  /* home today */
  const today = (DATA.due || []).filter(x => x.date === iso(new Date()));
  $('#todayCnt').textContent = today.length ? `${today.length} قسط` : '';
  $('#homeToday').innerHTML = today.length
    ? `<div class="rows">${today.slice(0, 6).map(r => rowHTML(r)).join('')}</div>
       ${today.length > 6 ? `<button class="item" data-goto="dues" style="width:100%;margin-top:8px;border-radius:12px;background:#fff;border:1px solid var(--line)"><span class="tx">كل أقساط النهاردة (${today.length})</span><span class="go">‹</span></button>` : ''}`
    : emptyHTML('مفيش أقساط مستحقة النهاردة');

  const late = (DATA.overdue || []);
  $('#lateCnt').textContent = late.length ? `${late.length} قسط · ${money(t.overdue?.amount)}` : '';
  $('#homeLate').innerHTML = late.length
    ? `<div class="rows">${late.slice(0, 4).map(r => rowHTML(r, true)).join('')}</div>
       ${late.length > 4 ? `<button class="item" data-goto="dues" data-tab="late" style="width:100%;margin-top:8px;border-radius:12px;background:#fff;border:1px solid var(--line)"><span class="tx">كل المتأخرات (${late.length})</span><span class="go">‹</span></button>` : ''}`
    : emptyHTML('مفيش متأخرات');

  const offs = DATA.officers || [];
  $('#homeOfficers').innerHTML = offs.length ? offs.slice(0, 4).map(o => offCard(o, true)).join('') : '';
  $('#homeOffSec').hidden = !offs.length;

  renderDues();
  renderOfficers();
  if (PENDING) { const p = PENDING; PENDING = null; try { if (p.kind === 'officer') openOfficer(p.v); else { go('search'); openClient(p.v); } } catch (e) { toast('خطأ: ' + e.message); } }
  renderSearch($('#clientSearch').value || '');
}

function emptyHTML(txt) {
  return `<div class="card empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>${txt}</div>`;
}
function rowHTML(r, late) {
  const phone = r.phone || '';
  const badge = late && r.days_late != null ? `<span class="pill late">${r.days_late} يوم</span>` : '';
  return `<div class="row" data-client="${r.code || r.name}" style="cursor:pointer">
    <div class="av">${initials(r.name)}</div>
    <div class="mid">
      <div class="nm">${r.name}</div>
      <div class="mt"><span>${r.officer || ''}</span>${badge}</div>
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
function renderDues() {
  if (!DATA) return;
  const q = ($('#duesSearch').value || '').trim();
  let list, late = false;
  if (tab === 'today') list = (DATA.due || []).filter(x => x.date === iso(new Date()));
  else if (tab === 'range') list = (DATA.due || []);
  else { list = (DATA.overdue || []); late = true; }
  if (q) list = list.filter(x => (x.name + ' ' + (x.officer || '') + ' ' + (x.phone || '')).includes(q));

  if (!list.length) { $('#duesBody').innerHTML = emptyHTML(q ? 'مفيش نتايج' : (tab === 'late' ? 'مفيش متأخرات' : 'مفيش أقساط')); return; }

  const groups = {};
  list.forEach(x => { const k = late ? 'late' : x.date; (groups[k] = groups[k] || []).push(x); });
  const keys = Object.keys(groups).sort((a, b) => a === 'late' ? -1 : b === 'late' ? 1 : a.localeCompare(b));
  let html = '';
  keys.forEach(k => {
    const rows = groups[k];
    const total = rows.reduce((s, x) => s + (x.amount || 0), 0);
    const byOff = {};
    rows.forEach(x => byOff[x.officer || '—'] = (byOff[x.officer || '—'] || 0) + (x.amount || 0));
    html += `<div class="daygrp">
      <div class="dayhead"><span class="d">${k === 'late' ? 'متأخرات' : dayLabel(k)}</span><span class="t num">${rows.length} قسط · ${money(total)}</span></div>
      <div class="rows">${rows.map(r => rowHTML(r, late)).join('')}
        <div class="offsum">${Object.entries(byOff).map(([o, v]) => `<span>&#x200F;${o} · <b class="num">${fmt(v)}</b></span>`).join('')}</div>
      </div></div>`;
  });
  const v = DATA.validation;
  if (v && !v.ok && !q) html = `<div class="card" style="padding:10px 12px;margin-bottom:10px;border-color:#e6d29a;background:#fdf8ec;font-size:11.5px;font-weight:700;color:#6b4f10">تحذير: إجمالي القائمة (${fmt(v.parsed_total)}) مش مطابق لإجمالي تقرير البوابة (${fmt(v.report_total)}) — ناقص ${fmt(v.missing_amount)} ج.م. البيانات مش كاملة.</div>` + html;
  $('#duesBody').innerHTML = html;
}

/* ---------- officers ---------- */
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
  return `<div class="offcard" data-officer="${o.name.replace(/"/g,'&quot;')}" style="cursor:pointer${doubtful?';border-color:#e6d29a;background:#fdfaf1':''}">
    <div class="offtop"><div class="av" ${doubtful?'style="background:#f3e7c8;color:#8a6a1a"':''}>${doubtful?'؟':initials(o.name)}</div>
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
  const prod = (DATA.officers || []).filter(o => o.mtd_count != null);
  const maxMtd = Math.max(1, ...prod.map(o => o.mtd_amount || 0));
  $('#prodList').innerHTML = prod.length ? prod.map(o => `
    <div class="offcard" style="padding:12px 14px">
      <div class="offtop"><div><div class="nm" style="font-size:13px">${o.name}</div>
        <div class="mt">${fmt(o.mtd_count)} تمويل · ${fmt(o.mtd_amount)} ج.م</div></div>
        <div class="tot"><b class="num">${o.collection_rate != null ? o.collection_rate.toFixed(0) + '%' : '—'}</b><span>نسبة السداد</span></div>
      </div>
      <div class="bar gold"><i style="width:${Math.round((o.mtd_amount || 0) / maxMtd * 100)}%"></i></div>
    </div>`).join('') : emptyHTML('مفيش بيانات إنتاجية');

  const t2 = DATA.totals || {};
  if (t2.mtd_disbursed) {
    $('#prodList').insertAdjacentHTML('afterbegin', `<div class="card" style="padding:12px 14px;margin-bottom:10px">
      <div class="lab" style="font-size:11.5px;color:var(--muted);font-weight:700">إجمالي صرف الفرع الشهر الحالي</div>
      <div class="val num" style="font-size:19px;font-weight:800;margin-top:4px">${money(t2.mtd_disbursed.amount)} <small style="font-size:11px;color:var(--muted)">${fmt(t2.mtd_disbursed.count)} تمويل</small></div>
    </div>`);
  }
}

/* ---------- officer clients + client sheet ---------- */
let CUR_OFF = null;
function openOfficer(name) {
  CUR_OFF = name;
  go('offclients');
  renderOfficerClients('');
  $('#ocSearch').value = '';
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
  $('#ocBody').innerHTML = list.length ? `<div class="rows">${list.map(c => `
    <div class="row" data-client="${c.code || c.name}" style="cursor:pointer">
      <div class="av">${initials(c.name)}</div>
      <div class="mid"><div class="nm">${c.name}</div><div class="mt"><span class="num">${c.code || ''}</span></div></div>
      <div class="end"><div class="amt num">${fmt(c.balance)} <small>ج.م</small></div></div>
    </div>`).join('')}</div>` : emptyHTML('مفيش عملاء');
}
function closeSheet() { $('#sheet').hidden = true; }
function openClient(key) {
  const c = (DATA.clients || []).find(x => (x.code || x.name) === key);
  if (!c) return;
  const dueRows = (DATA.due || []).filter(r => r.code === c.code || r.name === c.name);
  const lateRows = (DATA.overdue || []).filter(r => r.code === c.code || r.name === c.name);
  const line = (r, late) => `<div class="row" style="padding:9px 0">
      <div class="mid"><div class="nm" style="font-size:12.5px">${dayLabel(r.date)}</div>
      <div class="mt">${late ? `<span class="pill late">${r.days_late} يوم</span>` : '<span class="pill">مستحق</span>'}</div></div>
      <div class="end"><div class="amt num">${fmt(r.amount)} <small>ج.م</small></div></div></div>`;
  $('#sheetBody').innerHTML = `
    <div style="display:flex;align-items:flex-start;gap:10px;margin-bottom:12px">
      <div style="flex:1"><div style="font-weight:800;font-size:16px">${c.name}</div>
      <div style="font-size:11.5px;color:var(--muted);font-weight:700;margin-top:2px">${c.officer || ''}${c.code ? ' · كود ' + c.code : ''}</div></div>
      <button onclick="closeSheet()" style="font-size:12px;font-weight:800;color:var(--muted)">إغلاق</button>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:12px;background:#f7faf7;border-radius:14px;margin-bottom:12px">
      <div><div style="font-size:11px;color:var(--muted);font-weight:700">الرصيد المتبقي</div><div class="num" style="font-weight:800;font-size:15px">${fmt(c.balance)} ج.م</div></div>
      <div><div style="font-size:11px;color:var(--muted);font-weight:700">قيمة القسط</div><div class="num" style="font-weight:800;font-size:15px">${c.inst_amount ? fmt(c.inst_amount) + ' ج.م' : '—'}</div></div>
      <div><div style="font-size:11px;color:var(--muted);font-weight:700">القسط القادم</div><div style="font-weight:700;font-size:13px">${c.next_date ? dayLabel(c.next_date) : '—'}</div></div>
      <div><div style="font-size:11px;color:var(--muted);font-weight:700">الموبايل</div><div class="num" style="font-weight:700;font-size:13px">${c.phone || '—'}</div></div>
      ${c.nid ? `<div style="grid-column:1/-1"><div style="font-size:11px;color:var(--muted);font-weight:700">الرقم القومي</div><div class="num" style="font-weight:700;font-size:13px">${c.nid}</div></div>` : ''}
    </div>
    ${c.phone ? `<div style="display:flex;gap:8px;margin-bottom:12px">
      <a href="tel:${c.phone}" style="flex:1;display:flex;align-items:center;justify-content:center;gap:7px;background:var(--ok-soft);color:var(--ok);font-weight:800;padding:11px;border-radius:12px">اتصال</a>
      <a href="${wa(c.phone)}" target="_blank" rel="noopener" style="flex:1;display:flex;align-items:center;justify-content:center;gap:7px;background:#e7f6ec;color:#1f9d55;font-weight:800;padding:11px;border-radius:12px"><span style="width:17px;height:17px;display:inline-block">${WA_ICON}</span>واتساب</a></div>` : ''}
    <div style="font-weight:800;font-size:13px;margin:6px 0">الأقساط المستحقة</div>
    ${dueRows.length ? dueRows.map(r => line(r, false)).join('') : '<div style="font-size:12px;color:var(--muted);font-weight:600;padding:6px 0">مفيش أقساط في الفترة الحالية</div>'}
    ${lateRows.length ? `<div style="font-weight:800;font-size:13px;margin:10px 0 4px;color:var(--danger)">متأخرات</div>` + lateRows.map(r => line(r, true)).join('') : ''}`;
  $('#sheet').hidden = false;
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
function go(s) {
  $$('.screen').forEach(x => x.classList.toggle('on', x.id === 's-' + s));
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.s === s));
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/* ---------- events ---------- */
$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (b) go(b.dataset.s);
});
$('#duesSeg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (b) setTab(b.dataset.tab);
});
$('#duesSearch').addEventListener('input', renderDues);
$('#clientSearch').addEventListener('input', e => renderSearch(e.target.value));
document.addEventListener('click', e => {
  const oc = e.target.closest('[data-officer]');
  if (oc) { openOfficer(oc.dataset.officer); return; }
  const cl = e.target.closest('[data-client]');
  if (cl) { openClient(cl.dataset.client); return; }
  const g = e.target.closest('[data-goto]');
  if (g) { go(g.dataset.goto); if (g.dataset.tab) setTab(g.dataset.tab); }
  const c = e.target.closest('[data-copy]');
  if (c) { navigator.clipboard?.writeText(c.dataset.copy); toast('اتنسخ الكود'); }
});
$('#btnRefresh').addEventListener('click', () => loadData(true).then(ok => ok && toast('اتحدثت البيانات')));
$('#moreRefresh').addEventListener('click', () => loadData(true).then(ok => ok && toast('اتحدثت البيانات')));
$('#moreAbout').addEventListener('click', () => toast('مساعد أمان — بيانات البوابة، للقراءة فقط'));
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
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; });
$('#moreInstall').addEventListener('click', async () => {
  if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt = null; }
  else toast('من قائمة المتصفح: إضافة إلى الشاشة الرئيسية');
});

/* service worker */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js?v=3').catch(() => {}));
}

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
  const map = { home: 'home', dues: 'dues', off: 'off', search: 'search', more: 'more', offclients: 'offclients' };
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
(function boot() {
  if (location.hash.startsWith('#k=')) {
    const k = decodeURIComponent(location.hash.slice(3));
    if (k) { KEY = k; TOKENIZED = false; localStorage.setItem('aman_key', k); }
    history.replaceState(null, '', location.pathname + location.search);
  }
  const c = localStorage.getItem('aman_cache');
  if (c) { try { DATA = JSON.parse(c); render(); } catch (e) {} }
  applyHash();
  loadData(false);
})();
