(function(){
'use strict';
/* ภาพรวมการทำงาน
   1) state  = ตัวแปร items (อาร์เรย์ของงาน) เก็บใน localStorage
   2) render = ฟังก์ชัน renderHero() และ renderList() วาดหน้าจอใหม่จาก items ทุกครั้งที่ข้อมูลเปลี่ยน
   3) events = ผู้ใช้กดปุ่ม -> แก้ items -> save() -> render()  (วนเป็นวงจรเดียวกันทุกฟีเจอร์) */

const $ = (s, r) => (r || document).querySelector(s);
const KEY = 'meetask.v1';

/* ---------- เครื่องมือเกี่ยวกับวันที่ ---------- */
const pad = n => String(n).padStart(2, '0');
const toISO = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const todayISO = () => toISO(new Date());
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return toISO(d); };
/* dayDiff: วันที่กำหนด - วันนี้ (ติดลบ = เลยกำหนดแล้ว) ใช้ UTC กันปัญหาเวลาออมแสง */
function dayDiff(iso){
  const p = iso.split('-').map(Number), t = new Date();
  return Math.round((Date.UTC(p[0], p[1] - 1, p[2]) - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5);
}
const MONTHS = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const WEEK = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
function fmtDate(iso){ const p = iso.split('-').map(Number); return pad(p[2]) + ' ' + MONTHS[p[1] - 1] + ' ' + pad((p[0] + 543) % 100); }
function dueLabel(t){
  if(!t.due) return '';
  const d = dayDiff(t.due);
  if(t.done) return fmtDate(t.due);
  if(d < 0) return 'เกินกำหนด ' + (-d) + ' วัน';
  if(d === 0) return 'วันนี้';
  if(d === 1) return 'พรุ่งนี้';
  return fmtDate(t.due);
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---------- ข้อมูลพื้นฐาน ---------- */
const CATS = [
  {id:'study',  name:'เรียน',   c:1},
  {id:'code',   name:'โค้ด',    c:2},
  {id:'life',   name:'ส่วนตัว', c:3},
  {id:'other',  name:'อื่นๆ',   c:4}
];
const catOf = id => CATS.find(c => c.id === id) || CATS[CATS.length - 1];
const PRI = [{name:'ปกติ'}, {name:'สำคัญ'}, {name:'ด่วน'}];
const ICON = {
  check:'<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4 10-10"/></svg>',
  trash:'<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 11v6M14 11v6M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12"/></svg>'
};

/* ---------- จัดเก็บข้อมูล (localStorage) ---------- */
let storageOk = true;
try{ localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); }catch(e){ storageOk = false; }
function load(){
  try{
    const raw = localStorage.getItem(KEY);
    if(raw){ const d = JSON.parse(raw); if(d && Array.isArray(d.items)) return d.items; }
  }catch(e){}
  return null;
}
function save(){ try{ localStorage.setItem(KEY, JSON.stringify({v:1, items:items})); }catch(e){} }
/* งานตัวอย่างสำหรับเปิดครั้งแรก (วันที่คิดจากวันนี้ จึงดูสมจริงเสมอ) */
function seed(){
  const now = Date.now();
  const rows = [
    ['ทบทวนบทที่ 3 คณิตศาสตร์','เน้นโจทย์ท้ายบท','study',2,-1,false],
    ['ส่งรายงานวิทยาศาสตร์','','study',2,0,false],
    ['ฝึกโจทย์โค้ด 2 ข้อ','ลองเขียนเองก่อนดูเฉลย','code',1,0,false],
    ['ซื้อสมุดและปากกา','','life',0,1,false],
    ['อ่านบทความเรื่อง Big-O','','code',1,3,false],
    ['จัดโต๊ะทำงาน','','life',0,null,false],
    ['สรุปสูตรตรีโกณ','','study',1,-2,true],
    ['นัดเพื่อนติวหนังสือ','','other',0,-1,true]
  ];
  return rows.map((r, i) => ({
    id:'demo' + i, title:r[0], note:r[1], cat:r[2], pri:r[3],
    due:r[4] === null ? '' : addDays(r[4]), done:r[5], doneAt:r[5] ? now - (rows.length - i) * 1000 : 0,
    created:now - (rows.length - i) * 1000, demo:true
  }));
}
let items = load();
if(!items){ items = seed(); save(); }

/* ---------- สถานะหน้าจอ ---------- */
let filter = 'all';
let undoSnap = null, toastT = 0;

/* ---------- วาดส่วนบน (วงโค้ง + การ์ดสรุป) ---------- */
function stats(){
  let done = 0, od = 0, td = 0;
  items.forEach(t => {
    if(t.done){ done++; return; }
    if(t.due){ const d = dayDiff(t.due); if(d < 0) od++; if(d <= 0) td++; }
  });
  return {total:items.length, done:done, pend:items.length - done, od:od, td:td};
}
function renderHero(){
  const s = stats(), ratio = s.total ? s.done / s.total : 0, pct = Math.round(ratio * 100);
  const arc = $('#gArc');
  arc.style.strokeDasharray = (ratio * 100) + ' 100';
  arc.style.opacity = ratio > 0 ? '1' : '0';
  arc.style.stroke = (s.total && s.pend === 0) ? 'var(--in)' : 'var(--accent)';
  if(!s.total){
    $('#gLbl').textContent = 'ยังไม่มีงาน';
    $('#gVal').innerHTML = '0<small>งาน</small>';
    $('#gSub').textContent = 'กดปุ่ม + เพื่อเพิ่มงานแรก';
  }else if(s.pend === 0){
    $('#gLbl').textContent = 'เสร็จครบแล้ว';
    $('#gVal').innerHTML = s.done + '<small>งาน</small>';
    $('#gSub').textContent = 'ไม่มีงานค้าง พักได้เลย';
  }else{
    $('#gLbl').textContent = 'เหลือต้องทำ';
    $('#gVal').innerHTML = s.pend + '<small>งาน</small>';
    $('#gSub').textContent = 'เสร็จแล้ว ' + pct + '% ของทั้งหมด ' + s.total + ' งาน';
  }
  $('#doneVal').innerHTML = s.done + '<small>งาน</small>';
  $('#odVal').innerHTML = s.od + '<small>งาน</small>';
  $('#todayCnt').textContent = s.td;
  $('#todayPill').setAttribute('aria-label', 'งานที่ต้องทำวันนี้และเกินกำหนด ' + s.td + ' งาน');
}

/* ---------- วาดรายการ ---------- */
/* แบ่งงานเป็นกลุ่มตามวัน แล้วเรียงในกลุ่มด้วยความสำคัญ (ด่วนอยู่บน) */
function buildGroups(){
  const pend = items.filter(t => !t.done), done = items.filter(t => t.done);
  const byPri = (a, b) => (b.pri - a.pri) || (a.created - b.created);
  const byDue = (a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : byPri(a, b));
  const dd = t => dayDiff(t.due);
  const groups = [
    {k:'od',    label:'เกินกำหนด', list:pend.filter(t => t.due && dd(t) < 0).sort(byDue)},
    {k:'td',    label:'วันนี้',     list:pend.filter(t => t.due && dd(t) === 0).sort(byPri)},
    {k:'tm',    label:'พรุ่งนี้',   list:pend.filter(t => t.due && dd(t) === 1).sort(byPri)},
    {k:'later', label:'ถัดไป',      list:pend.filter(t => t.due && dd(t) > 1).sort(byDue)},
    {k:'none',  label:'ไม่มีกำหนด', list:pend.filter(t => !t.due).sort(byPri)},
    {k:'done',  label:'เสร็จแล้ว',  list:done.sort((a, b) => b.doneAt - a.doneAt)}
  ];
  const keep = {
    all:['od','td','tm','later','none','done'],
    today:['od','td'],
    pending:['od','td','tm','later','none'],
    done:['done']
  }[filter];
  return groups.filter(g => keep.indexOf(g.k) >= 0 && g.list.length);
}
function rowHtml(t){
  const c = catOf(t.cat), late = !t.done && t.due && dayDiff(t.due) < 0, dl = dueLabel(t);
  let sub = '<span class="cat"><i class="dot" style="background:var(--c' + c.c + ')"></i>' + esc(c.name) + '</span>';
  if(dl) sub += '<span class="' + (late ? 'late' : '') + '">' + esc(dl) + '</span>';
  if(!t.done && t.pri === 2) sub += '<span class="tag p2">ด่วน</span>';
  if(!t.done && t.pri === 1) sub += '<span class="tag p1">สำคัญ</span>';
  if(t.note) sub += '<span>' + esc(t.note) + '</span>';
  return '<div class="row' + (t.done ? ' done' : '') + ' pri' + t.pri + '" data-id="' + esc(t.id) + '">' +
    '<button type="button" class="chk" role="checkbox" aria-checked="' + t.done + '" aria-label="ทำเสร็จ: ' + esc(t.title) + '" data-act="toggle"><span>' + ICON.check + '</span></button>' +
    '<button type="button" class="body" data-act="edit" aria-label="แก้ไข ' + esc(t.title) + '"><span class="r-title">' + esc(t.title) + '</span><span class="r-sub">' + sub + '</span></button>' +
    '<button type="button" class="del" data-act="del" aria-label="ลบ ' + esc(t.title) + '">' + ICON.trash + '</button>' +
  '</div>';
}
function renderList(){
  const groups = buildGroups();
  let n = 0; groups.forEach(g => { n += g.list.length; });
  let h = '<div class="l-head"><h2>รายการงาน</h2><span>' + n + ' งาน</span></div>';
  if(items.some(t => t.demo)) h += '<div class="note"><span>กำลังแสดงงานตัวอย่าง</span><button type="button" data-act="clearDemo">ล้างตัวอย่าง</button></div>';
  if(!storageOk) h += '<div class="note"><span>เบราว์เซอร์นี้ไม่ให้บันทึกถาวร ข้อมูลจะหายเมื่อรีเฟรช</span></div>';
  if(!groups.length){
    const msg = {
      all:['ยังไม่มีงาน','กดปุ่ม + มุมขวาล่างเพื่อเพิ่มงานแรก'],
      today:['ไม่มีงานที่ต้องทำวันนี้','งานที่กำหนดวันนี้และงานเกินกำหนดจะแสดงที่นี่'],
      pending:['ไม่มีงานค้าง','เสร็จครบทุกงานแล้ว'],
      done:['ยังไม่มีงานที่เสร็จ','ติ๊กวงกลมหน้างานเพื่อทำเครื่องหมายว่าเสร็จ']
    }[filter];
    h += '<div class="empty"><b>' + msg[0] + '</b>' + msg[1] + '</div>';
  }
  groups.forEach(g => {
    h += '<div class="gh ' + g.k + '"><b>' + g.label + '</b>' +
      (g.k === 'done' ? '<button type="button" data-act="clearDone">ล้างที่เสร็จแล้ว</button>' : '<span class="num">' + g.list.length + '</span>') + '</div>';
    g.list.forEach(t => { h += rowHtml(t); });
  });
  $('#listSec').innerHTML = h;
}
function renderAll(){ renderHero(); renderList(); }

/* ---------- toast + เลิกทำ ---------- */
function toast(msg, withUndo){
  $('#toastMsg').textContent = msg;
  $('#toastUndo').hidden = !withUndo;
  $('#toast').classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => { $('#toast').classList.remove('on'); undoSnap = null; }, withUndo ? 5000 : 2200);
}
/* ก่อนลบอะไร ให้ถ่ายสำเนา items ไว้ก่อน เพื่อกด "เลิกทำ" ย้อนกลับได้ */
function snapshotForUndo(){ undoSnap = JSON.stringify(items); }
$('#toastUndo').addEventListener('click', () => {
  if(!undoSnap) return;
  items = JSON.parse(undoSnap); undoSnap = null;
  save(); renderAll();
  $('#toast').classList.remove('on');
});

/* ---------- เปิด/ปิด sheet ---------- */
const layer = $('#sheetLayer');
let lastFocus = null;
function openLayer(focusEl){
  lastFocus = document.activeElement;
  layer.hidden = false;
  document.documentElement.style.overflow = 'hidden';
  requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add('show')));
  if(focusEl) focusEl.focus({preventScroll:true});
}
function closeLayer(){
  if(layer.hidden) return;
  layer.classList.remove('show');
  document.documentElement.style.overflow = '';
  setTimeout(() => { layer.hidden = true; }, 220);
  if(lastFocus && lastFocus.focus) lastFocus.focus({preventScroll:true});
}

/* ---------- ฟอร์มเพิ่ม/แก้ไขงาน ---------- */
const fTitle = $('#fTitle'), fNote = $('#fNote'), fDue = $('#fDue');
let sheet = {id:null, pri:0, due:'', cat:'study'};

$('#chips').innerHTML = CATS.map((c, i) =>
  '<label class="chip"><input type="radio" name="cat" value="' + c.id + '"' + (i === 0 ? ' checked' : '') + '><span><i class="dot" style="background:var(--c' + c.c + ')"></i>' + esc(c.name) + '</span></label>'
).join('');

function setDue(iso){
  sheet.due = iso || '';
  fDue.value = sheet.due;
  $('#dueText').textContent = sheet.due ? fmtDate(sheet.due) : 'ไม่กำหนด';
  const diff = sheet.due ? dayDiff(sheet.due) : null;
  document.querySelectorAll('[data-q]').forEach(b => {
    const q = b.getAttribute('data-q');
    b.setAttribute('aria-pressed', q === 'none' ? diff === null : diff === Number(q));
  });
}
function setPri(p){
  sheet.pri = p;
  document.querySelectorAll('#priSeg [data-p]').forEach(b => b.setAttribute('aria-pressed', Number(b.getAttribute('data-p')) === p));
}
function setCat(id){
  sheet.cat = id;
  const r = document.querySelector('#chips input[value="' + id + '"]');
  if(r) r.checked = true;
}
function openSheet(id){
  const t = id ? items.find(x => x.id === id) : null;
  sheet = {id:t ? t.id : null, pri:0, due:'', cat:'study'};
  fTitle.value = t ? t.title : '';
  fNote.value = t ? t.note : '';
  fTitle.classList.remove('bad'); $('#titleErr').textContent = '';
  setDue(t ? t.due : ''); setPri(t ? t.pri : 0); setCat(t ? t.cat : 'study');
  $('#sheetTitle').textContent = t ? 'แก้ไขงาน' : 'เพิ่มงานใหม่';
  $('#saveBtn').textContent = t ? 'บันทึกการแก้ไข' : 'เพิ่มงาน';
  openLayer(fTitle);
}
$('#fab').addEventListener('click', () => openSheet(null));
$('#sheetClose').addEventListener('click', closeLayer);
layer.addEventListener('mousedown', e => { if(e.target === layer) closeLayer(); });
fDue.addEventListener('change', () => setDue(fDue.value));
document.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => {
  const q = b.getAttribute('data-q');
  setDue(q === 'none' ? '' : addDays(Number(q)));
}));
document.querySelectorAll('#priSeg [data-p]').forEach(b => b.addEventListener('click', () => setPri(Number(b.getAttribute('data-p')))));
$('#chips').addEventListener('change', e => { if(e.target.name === 'cat') sheet.cat = e.target.value; });
fTitle.addEventListener('input', () => { fTitle.classList.remove('bad'); $('#titleErr').textContent = ''; });

$('#taskForm').addEventListener('submit', e => {
  e.preventDefault();
  const title = fTitle.value.trim();
  if(!title){
    fTitle.classList.add('bad');
    $('#titleErr').textContent = 'ใส่ชื่องานก่อนบันทึก';
    fTitle.focus();
    return;
  }
  const note = fNote.value.trim();
  if(sheet.id){
    const t = items.find(x => x.id === sheet.id);
    if(t){ t.title = title; t.note = note; t.cat = sheet.cat; t.pri = sheet.pri; t.due = sheet.due; t.demo = false; }
  }else{
    items.push({
      id:Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title:title, note:note, cat:sheet.cat, pri:sheet.pri, due:sheet.due,
      done:false, doneAt:0, created:Date.now()
    });
  }
  const wasEdit = !!sheet.id;
  save(); renderAll(); closeLayer();
  toast(wasEdit ? 'บันทึกการแก้ไขแล้ว' : 'เพิ่มงานแล้ว', false);
});

/* ---------- การกดในรายการ ---------- */
$('#listSec').addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if(!b) return;
  const act = b.getAttribute('data-act'), row = b.closest('.row');
  const t = row ? items.find(x => x.id === row.getAttribute('data-id')) : null;
  if(act === 'toggle' && t){
    t.done = !t.done; t.doneAt = t.done ? Date.now() : 0;
    save(); renderAll();
  }else if(act === 'edit' && t){
    openSheet(t.id);
  }else if(act === 'del' && t){
    snapshotForUndo();
    items = items.filter(x => x.id !== t.id);
    save(); renderAll(); toast('ลบงานแล้ว', true);
  }else if(act === 'clearDone'){
    snapshotForUndo();
    items = items.filter(x => !x.done);
    save(); renderAll(); toast('ล้างงานที่เสร็จแล้ว', true);
  }else if(act === 'clearDemo'){
    snapshotForUndo();
    items = items.filter(x => !x.demo);
    save(); renderAll(); toast('ล้างงานตัวอย่างแล้ว', true);
  }
});

/* ---------- แท็บกรอง + ปุ่ม "วันนี้" ---------- */
function setFilter(f){
  filter = f;
  document.querySelectorAll('#filters [data-f]').forEach(b => b.setAttribute('aria-selected', b.getAttribute('data-f') === f));
  renderList();
}
document.querySelectorAll('#filters [data-f]').forEach(b => b.addEventListener('click', () => setFilter(b.getAttribute('data-f'))));
$('#todayPill').addEventListener('click', () => setFilter('today'));

document.addEventListener('keydown', e => { if(e.key === 'Escape') closeLayer(); });

/* ---------- เริ่มต้น + คืนค่าเมื่อหน้าถูกโหลดใหม่ ---------- */
function start(data){
  const n = new Date();
  $('#todayText').textContent = 'วัน' + WEEK[n.getDay()] + 'ที่ ' + fmtDate(todayISO());
  if(data && data.filter) filter = data.filter;
  document.querySelectorAll('#filters [data-f]').forEach(b => b.setAttribute('aria-selected', b.getAttribute('data-f') === filter));
  renderAll();
  if(data && data.draft){
    const d = data.draft;
    openSheet(d.id || null);
    fTitle.value = d.title || ''; fNote.value = d.note || '';
    setDue(d.due || ''); setPri(d.pri || 0); setCat(d.cat || 'study');
  }
}
if(window.claude && window.claude.hot){
  window.claude.hot.snapshot(() => ({
    filter:filter,
    draft:layer.hidden ? null : {id:sheet.id, title:fTitle.value, note:fNote.value, due:sheet.due, pri:sheet.pri, cat:sheet.cat}
  }));
}
if(window.claude && window.claude.hot && window.claude.hot.ready) window.claude.hot.ready(start);
else start((window.claude && window.claude.hot && window.claude.hot.data) || {});
})();
