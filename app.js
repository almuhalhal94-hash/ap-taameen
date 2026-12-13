(() => {
  'use strict';

  const DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
  // فسحتين: الأولى للسادس وأول إعدادي، والثانية لثاني وثالث إعدادي
  const SLOT_ORDER = ['1', '2', 'B1', '3', 'B2', '4', '5', '6', '7'];
  const BREAKS = new Set(['B', 'B1', 'B2']);
  const TEACH_SLOTS = SLOT_ORDER.filter(s => !BREAKS.has(s));
  const SLOT_NAME = { '1': 'الأولى', '2': 'الثانية', '3': 'الثالثة', 'B': 'الفسحة', 'B1': 'الفسحة الأولى', 'B2': 'الفسحة الثانية', '4': 'الرابعة', '5': 'الخامسة', '6': 'السادسة', '7': 'السابعة' };
  // التوقيت بالدقائق: الحصة الثالثة تختلف حسب المرحلة
  // ثاني وثالث إعدادي: 8:55–9:40 ثم الفسحة الثانية 9:40–10:10
  // السادس وأول إعدادي: الفسحة الأولى 8:55–9:25 ثم الحصة 9:25–10:10
  const TIMES = { '1': [445, 490], '2': [490, 535], 'B1': [535, 565], 'B2': [580, 610], 'B': [535, 610], '4': [610, 655], '5': [655, 700], '6': [700, 745], '7': [745, 790] };
  const EARLY3 = new Set(['ع2', 'ع3']);
  const ivOf = (s, code) => {
    if (s !== '3') return TIMES[s] || [0, 0];
    const gs = (code || '').split(' / ').filter(Boolean).map(c => c.slice(1));
    if (!gs.length) return [535, 610];
    const early = gs.some(g => EARLY3.has(g)), late = gs.some(g => !EARLY3.has(g));
    return early && late ? [535, 610] : early ? [535, 580] : [565, 610];
  };
  const startOf = (s, latest) => s === '3' ? (latest ? 565 : 535) : (TIMES[s] || [0])[0];
  const overlap = (a, b) => a[0] < b[1] && b[0] < a[1];
  const hm = m => `${Math.floor(m / 60) > 12 ? Math.floor(m / 60) - 12 : Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  // اسم الحصة مع وقتها لما يكون مختلف (الثالثة والفسحتين)
  const slotLabel = (s, code) => {
    if (s !== '3' && s !== 'B1' && s !== 'B2') return SLOT_NAME[s] || s;
    const iv = ivOf(s, code);
    return `${SLOT_NAME[s]} <small class="tm"><bdi dir="ltr">${hm(iv[0])}–${hm(iv[1])}</bdi></small>`;
  };
  const slotPlain = (s, code) => { const iv = ivOf(s, code); return { name: SLOT_NAME[s] || s, time: `${hm(iv[0])}–${hm(iv[1])}` }; };
  const NON_TEACHING = new Set(['مراقبة', 'اجتماع', 'اجتماع القسم', 'اجتماع التحسين', 'تطوير مهني', 'مشرف متابع']);
  const isMeeting = c => !!c && !c.swap && /^اجتماع/.test(c.t || '');
  const STORE = 'ap-taameen-v1';
  const slotIdx = s => SLOT_ORDER.indexOf(s);

  const T = window.TIMETABLE.teachers;
  const byId = Object.fromEntries(T.map(t => [t.id, t]));
  const deptOrder = [...new Set(T.map(t => t.dept))];
  // مراقبات الفسحتين من جدولها الجديد بدل مراقبة الفسحة القديمة
  (() => {
    const norm = s => s.replace(/^أ\.\s*/, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, '');
    const byNorm = Object.fromEntries(T.map(t => [norm(t.name), t]));
    T.forEach(t => Object.keys(t.cells).forEach(k => { if (k.endsWith('-B')) delete t.cells[k]; }));
    const DU = window.DUTIES;
    if (!DU) return;
    DU.days.forEach((pair, d) => pair.forEach((names, bi) => names.forEach((n, pi) => {
      const t = byNorm[norm(n)];
      if (!t) { console.warn('اسم غير موجود في جدول المراقبات:', n); return; }
      t.cells[`${d}-B${bi + 1}`] = { c: '', t: 'مراقبة', post: DU.posts[pi] };
      if (!t.days.includes(d)) t.days.push(d);
    })));
  })();
  T.forEach(t => { t.teaching = Object.values(t.cells).filter(c => !NON_TEACHING.has(c.t)).length; });
  // معلمو مراقبة الفسحة (لهم مراقبة في جدول الفسحتين)
  // مستثنون من التأمين ومراقبة الفسحة بقرار الإدارة (أ. محمود عطا تمام — ظرف خاص)
  const NO_COVER = new Set(['t23']);
  const DUTY_T = new Set(T.filter(t => Object.values(t.cells).some(c => c.t === 'مراقبة')).map(t => t.id));

  // ---------------- التخزين ----------------
  const defaults = () => ({
    settings: { principal: '', assistant: '', coverMode: 'auto', swapMode: 'auto', maxPerDay: 1, deptFirst: true, coverBreak: true, avoidConsec: true, supervise: { t30: ['1ع3', '2ع3', '3ع3', '4ع3'], t14: ['3ع2', '4ع2'], t25: ['1ع2', '2ع2'], t29: ['1ب6', '2ب6', '3ب6', '4ب6'], t31: ['1ب6', '2ب6', '3ب6', '4ب6'], t26: ['1ع1', '2ع1', '3ع1', '4ع1'] }, emergency: 'المدير المساعد\nالأخصائي الاجتماعي\nأخصائي تكنولوجيا التعليم\nأمين مصادر التعلم', manualOnly: ['t38', 't39', 't40'], coords: ['t1', 't5', 't10', 't14', 't25', 't29'] },
    avail: {},     // tid -> {released, days}
    history: {}    // 'YYYY-MM-DD' -> {absent:{tid:[slots]}, rows:[], swaps:[], savedAt}
  });
  let db = defaults();
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) {
      const p = JSON.parse(raw);
      db = { ...db, ...p, settings: { ...db.settings, ...(p.settings || {}) } };
      // دمج المسودات من النسخة السابقة
      if (p.drafts) { Object.assign(db.history, p.drafts); delete db.drafts; }
      // نسخة التسليم: يمسح سجل التجارب مرة وحدة ويبقي الإعدادات
      if (!p.clean1) { db.history = {}; db.needSave = true; }
      // مسح التجارب الثاني (8 نوفمبر): السجل وأيام الإرسال
      if (!p.clean2) { db.history = {}; db.settings.sentDays = {}; db.needSave = true; }
      if (!p.clean3) { db.history = {}; db.settings.sentDays = {}; db.needSave = true; }
      if (!p.clean4) { db.history = {}; db.settings.sentDays = {}; db.needSave = true; }
      // قائمة المنسقين والرياضة المعتمدة (9 نوفمبر) مرة وحدة
      if (!p.clean5) { db.history = {}; db.settings.sentDays = {}; db.needSave = true; }
      if (!p.roles3) { db.settings.coords = defaults().settings.coords; db.settings.manualOnly = defaults().settings.manualOnly; db.needSave = true; }
    }
    db.clean1 = true; db.clean2 = true; db.clean3 = true; db.clean4 = true; db.clean5 = true; db.roles1 = true; db.roles2 = true; db.roles3 = true;
  } catch (e) { /* يبدأ فاضي */ }
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(db)); } catch (e) { toast('تعذّر الحفظ في المتصفح'); } };
  if (db.needSave) { delete db.needSave; persist(); }

  const availOf = t => db.avail[t.id] || { released: t.teaching === 0, days: t.days.slice() };
  const presentOn = (t, d) => { const a = availOf(t); return !a.released && a.days.includes(d); };

  // ---------------- أدوات ----------------
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // رمز الصف مثل 2ع3 يُعرض حرفًا حرفًا بنفس ترتيب الجدول الأصلي
  const codeHTML = c => c ? c.split(' / ').map(x => `<span class="code">${[...x].map(ch => `<i>${esc(ch)}</i>`).join('')}</span>`).join(' / ') : '<span class="muted">—</span>';
  const arNum = n => Number(n).toLocaleString('ar-EG');
  const pad = n => String(n).padStart(2, '0');
  const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const dayIdx = iso => { const w = parseISO(iso).getDay(); return w <= 4 ? w : -1; };
  const fmtG = iso => { const d = parseISO(iso); return `${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear()}م`; };
  const gHTML = iso => { const d = parseISO(iso); return `<bdi dir="ltr">${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear()}</bdi>م`; };
  const fmtH = iso => {
    try { return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(parseISO(iso)); }
    catch (e) { return ''; }
  };
  const weekdayName = iso => new Intl.DateTimeFormat('ar', { weekday: 'long' }).format(parseISO(iso));
  const sortKey = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
  const isE = id => typeof id === 'string' && id.startsWith('E:');
  const nm = id => isE(id) ? id.slice(2) : byId[id] ? byId[id].name : id;
  // المشرفون: يأمّنون صفوف مراحلهم فقط
  const ALL_CODES = [...new Set(T.flatMap(t => Object.values(t.cells).flatMap(c => c.c ? c.c.split(' / ') : [])))].sort();
  const GRADES = [...new Set(ALL_CODES.map(c => c.slice(1)))].sort((a, b) => (a[0] === 'ب' ? -1 : 1) - (b[0] === 'ب' ? -1 : 1) || a.localeCompare(b));
  const GRADE_NAME = g => ({ 'ب6': 'السادس', 'ع1': 'أول إعدادي', 'ع2': 'ثاني إعدادي', 'ع3': 'ثالث إعدادي' }[g] || g);
  const supOf = id => (db.settings.supervise || {})[id] || [];
  const supLabel = id => {
    const list = supOf(id); if (!list.length) return '';
    return GRADES.map(g => {
      const all = ALL_CODES.filter(c => c.slice(1) === g), mine = list.filter(c => c.slice(1) === g);
      if (!mine.length) return '';
      return mine.length === all.length ? GRADE_NAME(g) : `${GRADE_NAME(g).replace(' إعدادي', '')} ${mine.map(c => arNum(c[0])).join(' و')}`;
    }).filter(Boolean).join('، ');
  };
  const BREAK_GRADES = { B1: ['ب6', 'ع1'], B2: ['ع2', 'ع3'] };
  const supAllows = (id, code, slot) => {
    const list = supOf(id); if (!list.length) return true;
    if (BREAK_GRADES[slot]) return list.some(c => BREAK_GRADES[slot].includes(c.slice(1)));  // مراقبة فسحة مرحلته
    return !!code && code.split(' / ').every(c => list.includes(c));
  };
  // قرار أ. طلال سعود (7 ديسمبر): ما يُقترح للتأمين إلا في السادس والأول إعدادي وثاني إعدادي 4 — لا تلقائي ولا يدوي
  const CLASS_ONLY = { t3: c => c.slice(1) === 'ب6' || c.slice(1) === 'ع1' || c === '4ع2' };
  const classOk = (id, code) => !CLASS_ONLY[id] || !code || code.split(' / ').every(CLASS_ONLY[id]);
  // قرار أ. طلال (8 ديسمبر): الأربعاء 9 والخميس 10 ديسمبر بس — التربية الإسلامية ما تنعرض لأي تأمين (لا تلقائي ولا يدوي ولا احتياط ولا مراقبة)، ومن الأحد يرجعون طبيعي
  const ISL_OFF_DAYS = new Set(['2026-12-09', '2026-12-10']);
  const islOffToday = t => ISL_OFF_DAYS.has(date) && t.dept === 'التربية الإسلامية';
  const emergencyList = () => (db.settings.emergency || '').split('\n').map(x => x.trim()).filter(Boolean);

  let toastTimer;
  function toast(msg) {
    const el = $('#toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }
  // نافذة تأكيد داخل الصفحة (بدل confirm)
  function ask(msg, okText = 'نعم') {
    return new Promise(res => {
      $('#modalMsg').textContent = msg; $('#modalOk').textContent = okText; $('#modal').hidden = false; $('#modalOk').focus();
      const done = v => { $('#modal').hidden = true; $('#modalOk').onclick = $('#modalNo').onclick = null; res(v); };
      $('#modalOk').onclick = () => done(true); $('#modalNo').onclick = () => done(false);
    });
  }

  // تنزيل ملف: قدرة التنزيل داخل Claude، وإلا رابط عادي
  const claudeHost = !!(window.claude && window.claude.use);
  const dlPromise = claudeHost ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null);
  async function saveFile(filename, blob, plainName = filename) {
    const dl = await dlPromise;
    if (dl) {
      try { await dl.save({ filename, data: blob }); toast('تم التنزيل'); }
      catch (e) { if (e && e.code !== 'declined') toast('تعذّر التنزيل هنا'); }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = plainName; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------------- التخزين السحابي ----------------
  // السجل والإعدادات تنحفظ في قاعدة بيانات البرنامج (لما يكون مفتوح داخل Claude)،
  // ونسخة منها في المتصفح احتياط.
  let cloud = null, cloudWarned = false;
  const writing = new Map(), pendingW = new Map();
  const earlyW = new Set();  // تعديلات صارت قبل ما يكمل تحميل السحابة
  function cloudWrite(path, body) {
    if (!cloud) { if (!claudeHost) earlyW.add(path); return; }
    if (writing.has(path)) { pendingW.set(path, body); return; }
    const run = async b => {
      writing.set(path, true);
      try { b === null ? await cloud.doc(path).delete() : await cloud.doc(path).set(b); }
      catch (e) {
        if (!cloudWarned) { cloudWarned = true; toast(e && e.code === 'invalid_argument' ? 'ما عندك صلاحية الحفظ — اطلب صلاحية «محرر» من صاحب البرنامج' : 'تعذّر الحفظ في السحابة، محفوظ في هذا الجهاز'); }
      }
      writing.delete(path);
      if (pendingW.has(path)) { const nb = pendingW.get(path); pendingW.delete(path); run(nb); }
    };
    run(body);
  }
  const cloudDay = iso => cloudWrite(`days/${iso}`, db.history[iso] ? JSON.parse(JSON.stringify(db.history[iso])) : null);
  const cloudConfig = () => cloudWrite('config/main', { settings: { ...db.settings }, avail: JSON.parse(JSON.stringify(db.avail)) });
  function setStorageNote() {
    const el = $('#storageNote'); if (!el) return;
    el.textContent = cloud ? '☁︎ السجل محفوظ في السحابة، ويطلع نفسه من أي جهاز.' : 'السجل محفوظ في هذا المتصفح فقط — خذ نسخة احتياطية بين فترة وفترة.';
  }
  // ---------------- مزامنة سجل الإدارة بين كل الأجهزة (Firebase، 26 نوفمبر) ----------------
  // كل يوم: people/_adm_d_{iso} = {json, rev, by, at} — الفهرس: people/_adm_idx = {days:{iso:rev}} — الإعدادات: people/_adm_cfg
  // آخر حفظ يكسب، والتعديل يوصل باقي الأجهزة المفتوحة خلال ثواني. نسخة في المتصفح احتياط.
  const DEVID = (() => { try { let d = localStorage.getItem('apt-dev'); if (!d) { d = 'd' + Math.random().toString(36).slice(2, 10); localStorage.setItem('apt-dev', d); } return d; } catch (e) { return 'd-anon'; } })();
  const CNS = (new URLSearchParams(location.search).get('cloudns') || '').replace(/[^a-zA-Z0-9]/g, '');  // للاختبار فقط
  const FB_LOCK = `people/_adm${CNS}_lock`;  // قفل يوم (طلب أ. طلال 30 نوفمبر): ما ينرسل ولا ينحفظ تعديل لهذا اليوم من أي جهاز
  let LOCK = {};
  function renderLock() {
    let el = document.getElementById('lockBanner');
    const why = LOCK[date];
    if (!why) { if (el) el.hidden = true; return; }
    if (!el) { el = document.createElement('div'); el.id = 'lockBanner'; el.setAttribute('style', 'background:#7a0a16;color:#fff;padding:12px 16px;font-weight:700;line-height:1.7;text-align:center;direction:rtl;position:sticky;top:0;z-index:999'); const h = document.querySelector('header.hero'); (h && h.parentNode ? h.parentNode.insertBefore(el, h.nextSibling) : document.body.prepend(el)); }
    el.innerHTML = '🔒 تأمين هذا اليوم مقفول ومعتمد — لا ترسل ولا تعدّل من هذا الجهاز.<br><span style="font-weight:500">' + esc(typeof why === 'string' ? why : '') + '</span>';
    el.hidden = false;
  }
  document.addEventListener('apt:day', renderLock);
  const FB_DAY = iso => `people/_adm${CNS}_d_${iso}`, FB_IDX = `people/_adm${CNS}_idx`, FB_CFG = `people/_adm${CNS}_cfg`, MIG = 'apt-cloud-mig' + CNS;
  const knownRev = {};
  let cfgRev = 0, fbS = null;
  function fbCloud(S) {
    const writeDay = async iso => {
      if (LOCK[iso]) {
        // اليوم مقفول: نرجّع نسخة السحابة ونتجاهل التعديل
        const d = await S.get(FB_DAY(iso));
        if (d) { knownRev[iso] = d.rev || 0; const v = d.json === 'null' ? null : JSON.parse(d.json); if (v) db.history[iso] = v; else delete db.history[iso]; persist(); if (iso === date) loadDate(date); }
        toast('🔒 تأمين هذا اليوم مقفول — التعديل ما ينحفظ');
        return;
      }
      const json = db.history[iso] ? JSON.stringify(db.history[iso]) : 'null';
      let rev = 0;
      await S.tx(FB_DAY(iso), cur => { rev = ((cur && cur.rev) || 0) + 1; return { json, rev, by: DEVID, at: Date.now() }; });
      knownRev[iso] = rev;
      await S.tx(FB_IDX, cur => { const days = { ...((cur && cur.days) || {}) }; if ((days[iso] || 0) >= rev) return null; days[iso] = rev; return { days }; });
    };
    const writeCfg = async () => {
      const json = JSON.stringify({ settings: db.settings, avail: db.avail });
      await S.tx(FB_CFG, cur => { cfgRev = ((cur && cur.rev) || 0) + 1; return { json, rev: cfgRev, by: DEVID, at: Date.now() }; });
    };
    const run = path => path === 'config/main' ? writeCfg() : writeDay(path.slice(5));
    return { doc: path => ({ set: () => run(path), delete: () => run(path) }) };
  }
  // تعارض أول مرة بين نسخة الجهاز ونسخة السحابة لنفس اليوم: نختار اللي تطابق التكليفات المرسلة للمعلمين
  const sentOf = (S, iso) => new Promise(res => { let un = null, done = false; const t = setTimeout(() => { done = true; res([]); }, 8000); un = S.watch('assign', ['date', '==', iso], list => { if (done) return; done = true; clearTimeout(t); setTimeout(() => un && un(), 0); res(list); }); });
  function matchScore(day, iso, sent) {
    const live = new Set(sent.filter(d => d.status !== 'cancelled').map(d => d.id));
    const keys = [];
    (day.rows || []).forEach(r => keys.push(`${iso}_${r.slot.startsWith('B') ? 'duty' : 'cover'}_${r.absent}_${r.slot}`));
    (day.swaps || []).forEach(sw => sw.items.forEach(it => { if (it.b) keys.push(`${iso}_swap_${sw.a}_${it.s}`); }));
    const hit = keys.filter(k => live.has(k)).length;
    return hit * 2 - (keys.length - hit) - (live.size - hit);
  }
  async function startFirebase() {
    await new Promise(r => document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', r) : r());
    if (!window.Sync) { setStorageNote(); return; }
    let S;
    try { S = await window.Sync.ready; } catch (e) { setStorageNote(); return; }
    if (S.mode !== 'firebase' && !CNS) { setStorageNote(); return; }
    fbS = S;
    try { const lk = await S.get(FB_LOCK); LOCK = (lk && lk.days) || {}; } catch (e) { }
    S.watchDoc(FB_LOCK, v => { LOCK = (v && v.days) || {}; renderLock(); document.dispatchEvent(new CustomEvent('apt:day', { detail: 'load' })); });
    try {
      const migrated = localStorage.getItem(MIG) === '1';
      const [idx, cfgDoc] = await Promise.all([S.get(FB_IDX), S.get(FB_CFG)]);
      const cloudDays = {};
      await Promise.all(Object.keys((idx && idx.days) || {}).map(async iso => {
        const d = await S.get(FB_DAY(iso));
        if (d) { knownRev[iso] = d.rev || 0; cloudDays[iso] = d.json === 'null' ? null : JSON.parse(d.json); }
      }));
      cloud = fbCloud(S);
      if (!migrated) { try { localStorage.setItem('apt-local-backup' + CNS, JSON.stringify({ at: new Date().toISOString(), history: db.history, settings: db.settings, avail: db.avail })); } catch (e) { } }
      // الإعدادات: السحابة تكسب، وأيام «انرسل» تنضم من الجهاز أول مرة
      if (cfgDoc && cfgDoc.json) {
        const v = JSON.parse(cfgDoc.json); cfgRev = cfgDoc.rev || 0;
        const cloudSent = (v.settings && v.settings.sentDays) || {};
        const sent = migrated ? cloudSent : { ...(db.settings.sentDays || {}), ...cloudSent };
        db.settings = { ...defaults().settings, ...(v.settings || {}), sentDays: sent };
        db.avail = v.avail || {};
        if (JSON.stringify(sent) !== JSON.stringify(cloudSent)) cloudWrite('config/main', 1);
      } else cloudWrite('config/main', 1);
      // الأيام
      const isos = new Set([...Object.keys(db.history), ...Object.keys(cloudDays)]);
      for (const iso of isos) {
        const loc = db.history[iso], inCloud = iso in cloudDays, cv = cloudDays[iso];
        if (!inCloud || earlyW.has(`days/${iso}`)) { if (loc || inCloud) cloudWrite(`days/${iso}`, 1); continue; }
        if (JSON.stringify(cv || null) === JSON.stringify(loc || null)) continue;
        if (!migrated && loc && cv) {
          const sent = await sentOf(S, iso);
          if (matchScore(loc, iso, sent) > matchScore(cv, iso, sent)) { cloudWrite(`days/${iso}`, 1); continue; }
        } else if (!migrated && loc && !cv) { cloudWrite(`days/${iso}`, 1); continue; }
        if (cv) db.history[iso] = cv; else delete db.history[iso];
      }
      if (earlyW.has('config/main')) cloudWrite('config/main', 1);
      earlyW.clear();
      localStorage.setItem(MIG, '1');
      persist();
      renderSettings(); loadDate(date);
      if (document.querySelector('.tab.active')?.dataset.tab === 'stats') renderStats();
      // تحديث مباشر من باقي الأجهزة
      S.watchDoc(FB_IDX, async v => {
        const days = (v && v.days) || {};
        let touched = false;
        for (const [iso, rev] of Object.entries(days)) {
          if ((knownRev[iso] || 0) >= rev || writing.has(`days/${iso}`)) continue;
          const d = await S.get(FB_DAY(iso));
          if (!d || (knownRev[iso] || 0) >= (d.rev || 0)) continue;
          knownRev[iso] = d.rev || 0;
          const val = d.json === 'null' ? null : JSON.parse(d.json);
          if (JSON.stringify(val) === JSON.stringify(db.history[iso] || null)) continue;
          if (val) db.history[iso] = val; else delete db.history[iso];
          touched = true;
          if (iso === date) { loadDate(date); toast('↻ وصل تحديث من جهاز ثاني'); }
        }
        if (touched) { persist(); if (document.querySelector('.tab.active')?.dataset.tab === 'stats') renderStats(); }
      });
      S.watchDoc(FB_CFG, v => {
        if (!v || !v.json || (v.rev || 0) <= cfgRev || writing.has('config/main')) return;
        cfgRev = v.rev || 0;
        const x = JSON.parse(v.json);
        db.settings = { ...defaults().settings, ...(x.settings || {}) };
        db.avail = x.avail || {};
        persist(); renderSettings(); loadDate(date);
      });
    } catch (e) { console.warn('cloud', e); cloud = null; toast('تعذّر تحميل السجل من السحابة — شغّال على نسخة هذا الجهاز'); }
    setStorageNote();
  }
  async function startCloud() {
    if (!claudeHost) { startFirebase(); return; }
    let c = null;
    try { c = await window.claude.use('db'); } catch (e) { c = null; }
    if (!c) { setStorageNote(); return; }
    try {
      const [cfg, days] = await Promise.all([c.doc('config/main').get(), c.collection('days').limit(1000).get()]);
      cloud = c;
      if (!cfg.exists && days.empty) {
        // أول تشغيل: ارفع اللي في المتصفح
        cloudConfig();
        Object.keys(db.history).forEach(cloudDay);
      } else {
        if (cfg.exists) {
          const v = cfg.data();
          db.settings = { ...defaults().settings, ...(v.settings || {}) };
          db.avail = JSON.parse(JSON.stringify(v.avail || {}));
        }
        db.history = {};
        days.docs.forEach(d => { if (d.exists) db.history[d.id] = JSON.parse(JSON.stringify(d.data())); });
        persist();
        renderSettings(); loadDate(date);
        if (document.querySelector('.tab.active')?.dataset.tab === 'stats') renderStats();
      }
      // تحديث مباشر لو أحد ثاني عدّل من جهاز ثاني
      c.collection('days').limit(1000).onSnapshot(snap => {
        let touched = false;
        snap.docChanges().forEach(ch => {
          if (ch.doc.metadata.hasPendingWrites || writing.has(`days/${ch.doc.id}`)) return;
          const iso = ch.doc.id;
          const val = ch.type === 'removed' ? null : JSON.parse(JSON.stringify(ch.doc.data()));
          if (JSON.stringify(val) === JSON.stringify(db.history[iso] || null)) return;
          if (val) db.history[iso] = val; else delete db.history[iso];
          touched = true;
          if (iso === date) loadDate(date);
        });
        if (touched) { persist(); if (document.querySelector('.tab.active')?.dataset.tab === 'stats') renderStats(); }
      }, () => {});
    } catch (e) { cloud = null; }
    setStorageNote();
  }

  // ---------------- حالة اليوم ----------------
  let date = isoOf(new Date());
  let state = emptyDay();
  function emptyDay() { return { absent: {}, rows: [], swaps: [] }; }
  const D = () => dayIdx(date);

  function loadDate(iso) {
    date = iso;
    const src = db.history[iso];
    state = src ? JSON.parse(JSON.stringify({ absent: src.absent || {}, rows: src.rows || [], swaps: src.swaps || [] })) : emptyDay();
    renderAll();
    document.dispatchEvent(new CustomEvent('apt:day', { detail: 'load' }));
  }
  // الحفظ تلقائي مع كل تغيير
  function commit() {
    const has = Object.keys(state.absent).length || state.swaps.length;
    if (has) db.history[date] = { ...JSON.parse(JSON.stringify(state)), savedAt: new Date().toISOString() };
    else delete db.history[date];
    persist(); cloudDay(date);
    $('#savedFlag').hidden = !has;
    document.dispatchEvent(new CustomEvent('apt:day'));
  }

  // ---------------- الجدول الفعلي لليوم (بعد التبديلات) ----------------
  function context(st = state, skipItem = null) {
    const d = D();
    const ov = new Map();   // "tid|slot" -> cell أو null
    const out = new Map();  // tid -> [فترات] خارج المدرسة (استئذان)
    // على مرحلتين: نشيل كل الحصص المتحركة أول، وبعدين نحط الداخلة — عشان «قلب حصتين» والتبديل المتسلسل
    // ما يمسح بعضه (لو تبديل حط حصة في خانة وتبديل ثاني شال الحصة الأصلية من نفس الخانة)
    const skip = it => skipItem && (skipItem instanceof Set ? skipItem.has(it) : it === skipItem);
    const rem = [], add = [];
    for (const sw of st.swaps) {
      const w = winsOf(sw);
      if (w.length) out.set(sw.a, [...(out.get(sw.a) || []), ...w]);
      for (const it of sw.items) {
        if (skip(it) || !it.b) continue;
        rem.push(`${sw.a}|${it.s}`, `${it.b}|${it.s2}`);
        add.push([`${sw.a}|${it.s2}`, { c: it.c, t: it.t, swap: true }], [`${it.b}|${it.s}`, { c: it.c, t: it.t2, swap: true }]);
      }
    }
    rem.forEach(k => ov.set(k, null));
    add.forEach(([k, v]) => ov.set(k, v));
    const cell = (tid, s) => { const k = `${tid}|${s}`; return ov.has(k) ? ov.get(k) : byId[tid].cells[`${d}-${s}`] || null; };
    const isOutIv = (tid, iv) => (out.get(tid) || []).some(w => overlap(w, iv));
    // مشغول إذا عنده أي شي يتداخل وقته مع هالفترة
    const busyIv = (tid, iv) => SLOT_ORDER.some(s => { const c = cell(tid, s); return c && overlap(ivOf(s, c.c), iv); });
    // للتبديل: الاجتماع العادي ما يمنع (طلب المدير المساعد 26 نوفمبر) — الحصة والمراقبة والتطوير المهني تمنع
    const busyIvSwap = (tid, iv) => SLOT_ORDER.some(s => { const c = cell(tid, s); return c && !isMeeting(c) && overlap(ivOf(s, c.c), iv); });
    const meetIv = (tid, iv) => SLOT_ORDER.some(s => { const c = cell(tid, s); return c && isMeeting(c) && overlap(ivOf(s, c.c), iv); });
    const absentSet = new Set(Object.keys(st.absent));
    // الغياب الجزئي: الغائب بعض الحصص يعتبر موجود بس من بداية أول حصة يحضرها لنهاية آخر حصة يحضرها، وما ينعطى شي في حصة غيابه
    const absWin = new Map();
    for (const [tid, slots] of Object.entries(st.absent)) {
      const cs = SLOT_ORDER.map(s => ({ s, c: byId[tid] && byId[tid].cells[`${d}-${s}`] })).filter(x => x.c);
      const absIv = cs.filter(x => slots.includes(x.s)).map(x => ivOf(x.s, x.c.c));
      const here = cs.filter(x => !slots.includes(x.s) && !BREAKS.has(x.s)).map(x => ivOf(x.s, x.c.c));
      const full = !here.length || cs.filter(x => coverable(x.c)).every(x => slots.includes(x.s));
      absWin.set(tid, full ? null : { absIv, span: [Math.min(...here.map(x => x[0])), Math.max(...here.map(x => x[1]))] });
    }
    // غائب وقت هالفترة؟ (الغائب اليوم كامل: دايمًا غائب)
    const absAt = (tid, iv) => {
      if (!absWin.has(tid)) return false;
      const w = absWin.get(tid);
      return !w || iv[0] < w.span[0] || iv[1] > w.span[1] || w.absIv.some(x => overlap(x, iv));
    };
    const partAbs = tid => absWin.has(tid) && !!absWin.get(tid);
    return { d, cell, isOutIv, busyIv, busyIvSwap, meetIv, absentSet, absAt, partAbs };
  }
  // وقت خروج المستأذن [بداية، نهاية]
  function winOf(sw) {
    if (sw.win) return sw.win;
    if (sw.mode === 'from' && sw.from) return [startOf(sw.from, false), sw.to && sw.to !== 'end' ? startOf(sw.to, true) : 9999];
    const ivs = (sw.slots || []).map(s => TIMES[s] || ivOf(s, ''));
    return ivs.length ? [Math.min(...ivs.map(x => x[0])), Math.max(...ivs.map(x => x[1]))] : [0, 0];
  }
  // فترات الخروج: «حصص محددة» من الإدارة = المعلم موجود، بس حصصه المختارة بس هي اللي يتركها
  // حلقات التبديل المتسلسل (mode 'chain'): المعلم باقي بالمدرسة وما له وقت خروج
  // قلب حصتين: المعلم باقي، ما يطلع إلا في الحصص اللي مو داخلة في القلب (لو اختار حصة إضافية «أي حصة تناسب»)
  const winsOf = sw => sw.mode === 'chain' ? [] : sw.reorder ? (sw.items.some(i => i.flip) ? sw.items.filter(i => !i.flip).map(it => ivOf(it.s, it.c)) : []) : sw.mode === 'pick' && sw.stay ? (sw.items || []).map(it => ivOf(it.s, it.c)) : [winOf(sw)];
  const dayCells = (ctx, tid) => SLOT_ORDER.map(s => ({ s, cell: ctx.cell(tid, s) })).filter(x => x.cell);
  const taughtToday = (ctx, tid) => { const ab = state.absent[tid] || []; return dayCells(ctx, tid).filter(x => !NON_TEACHING.has(x.cell.t) && !ab.includes(x.s)).length; };
  const coverable = cell => !NON_TEACHING.has(cell.t) || (cell.t === 'مراقبة' && db.settings.coverBreak);

  // ---------------- العدّ من السجل ----------------
  // معلمو التربية الإسلامية: 3 حصص تأمين بالأسبوع كحد أقصى
  const ISL_DEPT = 'التربية الإسلامية', ISL_WEEK_SOFT = 2, SUP_WEEK_CAP = 1, WEEK_CAP = 2; // WEEK_CAP: قرار أ. طلال 2 ديسمبر — تأمينين بالأسبوع للكل، وفوقها يدوي من المدير المساعد بس // الإسلامية: فوق حصتين بالأسبوع للضرورة · المشرف: حصة وحدة بالأسبوع
  function weekCovers(iso) {
    const d = parseISO(iso), sun = new Date(d); sun.setDate(d.getDate() - d.getDay());
    const days = [0, 1, 2, 3, 4].map(i => { const x = new Date(sun); x.setDate(sun.getDate() + i); return isoOf(x); }).filter(x => x !== iso);
    const c = {};
    days.forEach(x => (db.history[x] && db.history[x].rows || []).forEach(r => { if (r.sub && !isE(r.sub) && !BREAKS.has(r.slot)) c[r.sub] = (c[r.sub] || 0) + 1; }));
    return c;
  }
  // ISL_RULE: 'day' = يوم واحد بالأسبوع (حصتين فيه حد أقصى) · 'two' = حصتين بالأسبوع كله
  const ISL_RULE = 'two';
  function islBlocked(id, tdy) {
    const wk = weekCovers(date)[id] || 0, today = tdy[id] || 0;
    return ISL_RULE === 'day' ? (wk > 0 || today >= 2) : (wk + today >= 2);
  }
  function historyCounts(excludeDate) {
    const cnt = {}, abs = {}, last = {}, swA = {}, swB = {}, ref = {}, duty = {};
    let emg = 0;
    for (const [iso, h] of Object.entries(db.history)) {
      if (iso === excludeDate) continue;
      for (const r of h.rows || []) (r.refused || []).forEach(x => { ref[x] = (ref[x] || 0) + 1; });
      for (const r of h.rows || []) if (r.sub && isE(r.sub)) emg++;
      for (const r of h.rows || []) if (r.sub && !isE(r.sub) && BREAKS.has(r.slot)) duty[r.sub] = (duty[r.sub] || 0) + 1;
      for (const r of h.rows || []) if (r.sub && !isE(r.sub)) { cnt[r.sub] = (cnt[r.sub] || 0) + 1; if (!last[r.sub] || iso > last[r.sub]) last[r.sub] = iso; }
      for (const tid of Object.keys(h.absent || {})) abs[tid] = (abs[tid] || 0) + 1;
      for (const sw of h.swaps || []) {
        if (sw.mode !== 'chain') swA[sw.a] = (swA[sw.a] || 0) + 1;
        for (const it of sw.items) if (it.b) swB[it.b] = (swB[it.b] || 0) + 1;
      }
    }
    return { cnt, abs, last, swA, swB, ref, emg, duty };
  }

  // ---------------- التبديل ----------------
  // خيارات التبديل لحصة المعلم a في الحصة s: زميل يدرّس نفس الصف في نفس اليوم
  // قلب حصتين: الحصة المقلوبة لازم تروح لوقت الحصة الثانية بالضبط
  const flipTo = (sw, it) => { if (!it.flip) return ''; const o = sw.items.find(x => x !== it && x.flip); return o ? o.s : ''; };
  function swapOptions(sw, it, hist) {
    const ft = flipTo(sw, it);
    if (ft) return swapOptionsAll(sw, it, hist).filter(o => o.s2 === ft);
    return swapOptionsAll(sw, it, hist);
  }
  function swapOptionsAll(sw, it, hist) {
    const ctx = context(state, it);
    const a = sw.a;
    const covering = new Set(state.rows.map(r => r.sub).filter(Boolean));
    const myOut = state.swaps.filter(x => x !== sw && x.a === a).flatMap(winsOf);
    // حصة أصلية انشالت بتبديل ثاني معتمد: وقتها محجوز لذاك التبديل (ما نعطيه لتبديل جديد فيخرب القديم)
    const held = (tid, iv) => SLOT_ORDER.some(x => { const o = byId[tid].cells[`${ctx.d}-${x}`]; if (!o || isMeeting(o) || (tid === a && sw.items.some(i => i.s === x))) return false; const cur = ctx.cell(tid, x); return (!cur || cur.swap) && overlap(ivOf(x, o.c), iv); });
    const myCov = state.rows.filter(r => r.sub === a && !(r.absent === a && r.slot === it.s)).map(r => ivOf(r.slot, r.c));
    const opts = [];
    for (const b of T) {
      const ivS = ivOf(it.s, it.c);
      if (b.id === a || !presentOn(b, ctx.d) || ctx.absAt(b.id, ivS)) continue;
      if (ctx.busyIvSwap(b.id, ivS) || ctx.isOutIv(b.id, ivS) || held(b.id, ivS)) continue; // البديل لازم يكون فاضي وقت حصة صاحب الطلب (الاجتماع العادي ما يمنع)
      const meetB = ctx.meetIv(b.id, ivS);
      for (const s2 of TEACH_SLOTS) {
        if (s2 === it.s) continue;
        const bc = ctx.cell(b.id, s2);
        if (!bc || bc.swap || NON_TEACHING.has(bc.t) || bc.c !== it.c) continue;
        const iv2 = ivOf(s2, it.c);
        // «قلب حصتين»: المعلم ما يطلع، يبادل وقت حصتين عنده — فوقت حصته الثانية يعتبر فاضي لأنه بيتبدّل هو بعد
        const vac = sw.reorder ? new Set(sw.items.map(x => x.s)) : null;
        // الحصص اللي صاحب الطلب داخلها أصلًا بتبديل ثاني في نفس اليوم — ما ينعطى فيها شي ثاني
        if (state.swaps.some(x => x !== sw && x.a === a && x.items.some(i => i.b && i.s2 === s2))) continue;
        if (!sw.reorder && winsOf(sw).some(w => overlap(iv2, w))) continue;          // صاحب الطلب برا المدرسة وقتها
        // قلب حصتين: الحصة الثانية عنده بتفضى، بس أي شي ثاني يتداخل وقته (مثل مراقبة الفسحة مع الحصة الثالثة) يمنع
        const busyA = vac ? SLOT_ORDER.some(x => { if (vac.has(x)) return false; const c = ctx.cell(a, x); return c && !isMeeting(c) && overlap(ivOf(x, c.c), iv2); }) : ctx.busyIvSwap(a, iv2);
        if (busyA || ctx.isOutIv(b.id, iv2) || ctx.absAt(b.id, iv2) || ctx.absAt(a, iv2)) continue; // صاحب الطلب فاضي وقتها (الاجتماع ما يمنع)
        if (myCov.some(x => overlap(x, iv2))) continue; // صاحب الطلب عنده تأمين وقتها
        if (myOut.some(w => overlap(w, iv2)) || held(a, iv2)) continue; // صاحب الطلب طالع وقتها بطلب ثاني
        // اللي ما عنده اجتماع يتقدّم على اللي عنده اجتماع
        const meet = meetB || ctx.meetIv(a, iv2);
        opts.push({ b: b.id, s2, t2: bc.t, meet, covering: covering.has(b.id), key: [covering.has(b.id) ? 1 : 0, meet ? 1 : 0, hist.swB[b.id] || 0, Math.abs(slotIdx(s2) - slotIdx(it.s)), b.teaching] });
      }
    }
    return opts.sort((x, y) => sortKey(x.key, y.key) || nm(x.b).localeCompare(nm(y.b), 'ar'));
  }
  // ليش ما فيه تبديل؟ أسباب بسيطة من الجدول نفسه (نفس شروط swapOptions)
  function noSwapWhy(sw, it) {
    const ctx = context(state, it), a = sw.a, an = nm(a).replace(/^أ\.\s*/, ''), ivS = ivOf(it.s, it.c);
    const others = [];
    for (const b of T) {
      if (b.id === a || !presentOn(b, ctx.d)) continue;
      for (const s2 of TEACH_SLOTS) {
        if (s2 === it.s) continue;
        const bc = ctx.cell(b.id, s2);
        if (bc && !bc.swap && !NON_TEACHING.has(bc.t) && bc.c === it.c) others.push({ b: b.id, s2 });
      }
    }
    if (!others.length) return [`ما فيه معلم ثاني يدخل الصف ${it.c} اليوم غير ${an}، فما فيه أحد يتبادل معه.`];
    const vac = sw.reorder ? new Set(sw.items.map(x => x.s)) : null;
    return others.sort((x, y) => slotIdx(x.s2) - slotIdx(y.s2)).map(({ b, s2 }) => {
      const iv2 = ivOf(s2, it.c), bn = nm(b), why = [];
      if (state.swaps.some(x => x !== sw && x.a === a && x.items.some(i => i.b && i.s2 === s2))) why.push(`${an} داخل فيها بتبديل ثاني`);
      else if (sw.stay && sw.items.some(x => x.s === s2)) why.push(`${an} اختارها هي بعد للتبديل`);
      else if (!sw.reorder && winsOf(sw).some(w => overlap(iv2, w))) why.push(`${an} طالع وقتها`);
      else if (ctx.busyIvSwap(a, iv2) && !(vac && vac.has(s2))) why.push(`${an} عنده حصة وقتها`);
      if (ctx.absAt(b, ivS) || ctx.absAt(b, iv2)) why.push(`${bn} غايب`);
      else if (ctx.isOutIv(b, ivS) || ctx.isOutIv(b, iv2)) why.push(`${bn} مستأذن`);
      else if (ctx.busyIvSwap(b, ivS)) why.push(`${bn} عنده حصة في ${SLOT_NAME[it.s]}`);
      return `الحصة ${SLOT_NAME[s2]} مع ${bn}: ${why.join('، ') || 'ما ينفع'}`;
    });
  }
  // ---------------- التبديل المتسلسل (قرار أ. طلال 13 ديسمبر) ----------------
  // لما ما فيه تبديل مباشر: سلسلة تبديلات (2–4) كل وحدة بين معلمين يدرّسون نفس الصف، والنتيجة النهائية
  // لازم تكون صحيحة من الجدول: ما أحد عنده حصتين بنفس الوقت، ولا أحد ياخذ حصة وهو غايب أو مستأذن أو عنده مراقبة أو تأمين.
  // الاجتماع ما يمنع (تنبيه بس). الحركة الوحدة = {u,s,v,s2,c}: u يعطي صفه c في الحصة s لـ v، وياخذ حصة v لنفس الصف في s2.
  const chainMode = () => db.settings.chainMode || 'manual'; // الافتراضي: يدوي (زر بحث للمدير المساعد)
  const chainMax = () => Math.min(4, Math.max(2, +db.settings.chainMax || 4));
  const chainItems = cid => state.swaps.flatMap(x => x.items.filter(i => i.chain === cid));
  // أساس البحث: الجدول الفعلي بدون السلسلة القديمة لهذي الحصة وبدون الحصص اللي نبي نحركها
  function chainBase(sw, items, ignoreOwn) {
    const cids = new Set(items.map(i => i.chain).filter(Boolean));
    const skip = new Set(items);
    state.swaps.forEach(x => x.items.forEach(i => { if (i.chain && cids.has(i.chain)) skip.add(i); }));
    // قلب حصتين: المعلم ما يطلع، فوقت طلبه ما يعتبر خروج
    const ctx = context(ignoreOwn ? { absent: state.absent, swaps: state.swaps.map(x => x === sw ? { ...x, mode: 'chain' } : x) } : state, skip);
    const cov = new Map(); // المؤمّنين: وقت التأمين يعتبر مشغول وما يتحرك
    state.rows.forEach(r => { if (!r.sub || isE(r.sub) || (r.absent === sw.a && items.some(i => i.s === r.slot))) return; cov.set(r.sub, [...(cov.get(r.sub) || []), ivOf(r.slot, r.c)]); });
    // اللي داخلين في تبديل ثاني اليوم ما ندخلهم في السلسلة (عشان ما يتلخبط تبديلهم المعتمد)
    const inSwap = new Set();
    state.swaps.forEach(x => x.items.forEach(i => { if (!i.b || skip.has(i)) return; inSwap.add(x.a); inSwap.add(i.b); }));
    return { ctx, cov, inSwap };
  }
  // items: حصص صاحب الطلب اللي لازم تتحرك. want: {حصة: الحصة اللي لازم يروح لها} (قلب حصتين = إجباري)
  function findChains(sw, items, opt = {}) {
    const { ctx, cov, inSwap } = chainBase(sw, items, !!opt.force);
    const a = sw.a, max = opt.max || chainMax(), want = opt.want || {}, force = !!opt.force;
    const hist = historyCounts(date);
    const vacate = force ? [] : items.map(i => ivOf(i.s, i.c)); // الحصص اللي لازم تفضى عند صاحب الطلب
    const added = new Map(), removed = new Set(), moves = [], out = [], seen = new Set();
    let nodes = 0;
    const K = (t, s) => t + '|' + s;
    const occ = (t, s) => added.has(K(t, s)) ? added.get(K(t, s)) : removed.has(K(t, s)) ? null : ctx.cell(t, s);
    const orig = (t, s) => { if (added.has(K(t, s)) || removed.has(K(t, s))) return null; const c = ctx.cell(t, s); return c && !c.swap && !NON_TEACHING.has(c.t) ? c : null; };
    // يقدر ياخذ حصة في هالوقت؟ (حضور فقط — التعارض مع حصصه يتحسب بعدين)
    // حصة أصلية عنده انشالت بتبديل ثاني: وقتها محجوز لذاك التبديل
    const heldByOther = (t, iv) => SLOT_ORDER.some(s => { const o = byId[t].cells[`${ctx.d}-${s}`]; if (!o || isMeeting(o) || removed.has(K(t, s))) return false; const cur = ctx.cell(t, s); return (!cur || cur.swap) && overlap(ivOf(s, o.c), iv); });
    const canTake = (t, iv) => !heldByOther(t, iv) && presentOn(byId[t], ctx.d) && !ctx.absAt(t, iv) && !ctx.isOutIv(t, iv) && !(cov.get(t) || []).some(x => overlap(x, iv)) && !(t === a && vacate.some(x => overlap(x, iv)));
    // التعارضات: {dead} أو قائمة حصص أصلية لازم تتحرك + عدد الاجتماعات
    function conflicts() {
      const need = [], ks = new Set(); let meet = 0;
      for (const [k, cell] of added) {
        const [t, s] = k.split('|'), iv = ivOf(s, cell.c);
        if (!canTake(t, iv)) return null;
        for (const s3 of SLOT_ORDER) {
          if (s3 === s) { const o = removed.has(k) ? null : ctx.cell(t, s); if (o) { if (isMeeting(o)) meet++; else if (!o.swap && !NON_TEACHING.has(o.t)) { if (!ks.has(k)) { ks.add(k); need.push({ t, s, cell: o }); } } else return null; } continue; }
          const c3 = occ(t, s3); if (!c3 || !overlap(ivOf(s3, c3.c), iv)) continue;
          if (added.has(K(t, s3))) return null;           // حصتين داخلات بنفس الوقت
          if (isMeeting(c3)) { meet++; continue; }
          if (c3.swap || NON_TEACHING.has(c3.t)) return null; // مراقبة/تطوير مهني/تبديل ثاني: ما يتحرك
          if (!ks.has(K(t, s3))) { ks.add(K(t, s3)); need.push({ t, s: s3, cell: c3 }); }
        }
      }
      return { need, meet };
    }
    function partners(t, s, cell) {
      const res = [];
      for (const v of T) {
        // اللي عنده تأمين اليوم ما ندخله في السلسلة (نفس قاعدة التبديل المباشر)
        if (v.id === t || v.id === a || !presentOn(v, ctx.d) || inSwap.has(v.id) || (cov.has(v.id) && !opt.validate)) continue;
        for (const s2 of TEACH_SLOTS) {
          if (s2 === s || (t === a && want[s] && want[s] !== s2)) continue;
          const c2 = orig(v.id, s2);
          if (!c2 || c2.c !== cell.c) continue;
          res.push({ u: t, s, v: v.id, s2, c: cell.c, t: cell.t, t2: c2.t });
        }
      }
      return res;
    }
    const apply = m => { if (added.has(K(m.u, m.s2)) || added.has(K(m.v, m.s))) return false; removed.add(K(m.u, m.s)); removed.add(K(m.v, m.s2)); added.set(K(m.u, m.s2), { c: m.c, t: m.t, swap: true }); added.set(K(m.v, m.s), { c: m.c, t: m.t2, swap: true }); moves.push(m); return true; };
    const undo = m => { moves.pop(); removed.delete(K(m.u, m.s)); removed.delete(K(m.v, m.s2)); added.delete(K(m.u, m.s2)); added.delete(K(m.v, m.s)); };
    const todo0 = items.map(i => ({ t: a, s: i.s, cell: ctx.cell(a, i.s) || { c: i.c, t: i.t } }));
    function dfs() {
      if (++nodes > 40000 || out.length >= 300) return;
      const cf = conflicts(); if (!cf) return;
      const pend = todo0.filter(x => !removed.has(K(x.t, x.s)));
      const need = [...pend, ...cf.need.filter(x => !pend.some(p => p.t === x.t && p.s === x.s))];
      if (!need.length) {
        const key = moves.map(m => [m.u, m.s, m.v, m.s2].join(',')).sort().join(';');
        if (seen.has(key)) return; seen.add(key);
        const who = new Set(moves.flatMap(m => [m.u, m.v]));
        const wantMiss = items.filter(i => i.want && !moves.some(m => m.u === a && m.s === i.s && m.s2 === i.want)).length;
        out.push({ moves: moves.map(m => ({ ...m })), meet: cf.meet, key: [moves.length, wantMiss, cf.meet, who.size, [...who].filter(x => x !== a).reduce((n, x) => n + (hist.swB[x] || 0), 0), moves.reduce((n, m) => n + Math.abs(slotIdx(m.s) - slotIdx(m.s2)), 0)] });
        return;
      }
      if (moves.length >= max) return;
      // اللي لازم يتحرك وما له إلا شركاء قليلين أول
      const x = need[0];
      for (const m of partners(x.t, x.s, x.cell)) { if (!apply(m)) continue; dfs(); undo(m); if (nodes > 40000) return; }
    }
    dfs();
    return out.sort((x, y) => sortKey(x.key, y.key) || x.moves.map(m => nm(m.v)).join().localeCompare(y.moves.map(m => nm(m.v)).join(), 'ar'));
  }
  // يحذف السلسلة من اليوم. toCover: الحصة الأصلية تروح للتأمين بدل ما تنعاد تلقائي
  function dropChain(cid, toCover) {
    state.swaps = state.swaps.filter(x => !(x.mode === 'chain' && x.chain === cid));
    state.swaps.forEach(x => x.items.forEach(i => { if (i.chain === cid) { Object.assign(i, { b: '', s2: '', t2: '', m: !!toCover, none: !!toCover }); delete i.chain; delete i.chainN; if (toCover) i.noChain = true; } }));
  }
  // يطبّق سلسلة: الحركات اللي من صاحب الطلب تنحط على حصصه، والباقي سجلات «حلقة» مستقلة
  function applyChain(sw, items, ch, manual) {
    const cid = `${sw.a}_${items.map(i => i.s).join('-')}`;
    items.forEach(i => { if (i.chain) dropChain(i.chain, false); });
    dropChain(cid, false);
    for (const m of ch.moves) {
      const it = m.u === sw.a && items.find(i => i.s === m.s);
      if (it) { Object.assign(it, { b: m.v, s2: m.s2, t2: m.t2, chain: cid, chainN: ch.moves.length, m: !!manual || !!it.m, none: false }); delete it.noChain; continue; }
      state.swaps.push({ a: m.u, mode: 'chain', stay: true, chain: cid, root: sw.a, reason: `تبديل متسلسل لـ ${nm(sw.a)}`, items: [{ s: m.s, c: m.c, t: m.t, b: m.v, s2: m.s2, t2: m.t2, chain: cid, m: true }] });
    }
    return cid;
  }
  // السلسلة الحالية: صحيحة للحين؟ (بعد أي غياب أو تغيير)
  function chainOk(cid) {
    const its = chainItems(cid); if (!its.length) return false;
    const rootSw = state.swaps.find(x => x.mode !== 'chain' && x.items.some(i => i.chain === cid)); if (!rootSw) return false;
    const mine = rootSw.items.filter(i => i.chain === cid);
    const moves = state.swaps.flatMap(x => x.items.filter(i => i.chain === cid && i.b).map(i => ({ u: x.a, s: i.s, v: i.b, s2: i.s2 })));
    if (moves.length !== its.length || moves.length !== (mine[0] && mine[0].chainN)) return false;
    const want = rootSw.reorder ? Object.fromEntries(mine.map(i => [i.s, i.s2])) : {};
    const key = moves.map(m => [m.u, m.s, m.v, m.s2].join(',')).sort().join(';');
    return findChains(rootSw, mine, { max: moves.length, want, force: !!rootSw.reorder, validate: true }).some(c => c.moves.map(m => [m.u, m.s, m.v, m.s2].join(',')).sort().join(';') === key);
  }
  // نص السلسلة: الخطوات + جدول كل معلم بعدها (يوصل للمعلمين في التطبيق)
  function chainInfo(cid) {
    const rootSw = state.swaps.find(x => x.mode !== 'chain' && x.items.some(i => i.chain === cid));
    const moves = state.swaps.flatMap(x => x.items.filter(i => i.chain === cid && i.b).map(i => ({ u: x.a, s: i.s, v: i.b, s2: i.s2, c: i.c })));
    const sn = s => SLOT_NAME[s] || s, short = id => nm(id).replace(/^أ\.\s*/, '');
    const steps = moves.map((m, k) => `${arNum(k + 1)}) ${short(m.u)} ↔ ${short(m.v)} في صف ${m.c}: ${short(m.v)} يدخل الحصة ${sn(m.s)}، و${short(m.u)} يدخل الحصة ${sn(m.s2)}`);
    // جدول كل معلم: لكل حصة تغيّرت عنده — وش كان ووش صار
    const ch = {};
    const at = (t, s) => ((ch[t] = ch[t] || {})[s] = ch[t][s] || {});
    moves.forEach(m => {
      at(m.u, m.s).out = { c: m.c, who: m.v }; at(m.u, m.s2).in = { c: m.c, who: m.v };
      at(m.v, m.s2).out = { c: m.c, who: m.u }; at(m.v, m.s).in = { c: m.c, who: m.u };
    });
    const per = {};
    Object.entries(ch).forEach(([t, ss]) => {
      per[t] = Object.keys(ss).sort((x, y) => slotIdx(x) - slotIdx(y)).map(s => {
        const { in: i, out: o } = ss[s];
        if (i && o) return `الحصة ${sn(s)}: تدخل صف ${i.c} بدل صف ${o.c}`;
        if (i) return `الحصة ${sn(s)}: تدخل صف ${i.c} (كانت فاضية عندك)`;
        return `الحصة ${sn(s)}: صارت فاضية — صف ${o.c} يدخله ${short(o.who)}`;
      });
    });
    return { id: cid, n: moves.length, root: rootSw ? rootSw.a : '', rootName: rootSw ? nm(rootSw.a) : '', steps, per };
  }
  function chainHTML(ch, sw) {
    const short = id => esc(nm(id).replace(/^أ\.\s*/, ''));
    return `<ol class="ch-steps">${ch.moves.map(m => `<li><b>${short(m.u)}</b> ⇄ <b>${short(m.v)}</b> · صف ${codeHTML(m.c)}<small>${short(m.v)} يدخل ${SLOT_NAME[m.s]} — و${short(m.u)} يدخل ${SLOT_NAME[m.s2]}</small></li>`).join('')}</ol>${ch.meet ? '<p class="ch-warn">⚠️ فيها اجتماع (تنبيه بس، ما يمنع)</p>' : ''}`;
  }
  function resolveSwaps() {
    const hist = historyCounts(date);
    // السلاسل أول: اللي ما عادت صحيحة (غياب جديد، تغيير…) تنحل وترجع حصتها للتوزيع العادي
    const cids = [...new Set(state.swaps.flatMap(x => x.items.map(i => i.chain)).filter(Boolean))];
    cids.forEach(cid => { if (!chainOk(cid)) dropChain(cid, false); });
    const loose = [];
    for (const sw of state.swaps) {
      if (sw.mode === 'chain') continue;
      for (const it of sw.items) {
        if (it.chain) continue;
        const opts = swapOptions(sw, it, hist);
        const ok = it.b && opts.find(o => o.b === it.b && o.s2 === it.s2);
        if (ok) { it.t2 = ok.t2; continue; }
        if (it.b && it.m) it.m = false;   // اختيار يدوي صار غير ممكن
        if (it.none) { it.b = ''; continue; }
        if (db.settings.swapMode === 'manual' && !it.m) { Object.assign(it, { b: '', s2: '', t2: '' }); continue; }
        const best = opts[0];
        Object.assign(it, best ? { b: best.b, s2: best.s2, t2: best.t2 } : { b: '', s2: '', t2: '' });
        if (!best) loose.push([sw, it]);
      }
    }
    // «تلقائي قبل التأمين»: الحصة اللي ما لها تبديل مباشر يجرّب لها النظام تبديل متسلسل
    // الأيام اللي فاتت ما تتغيّر لحالها لو فتحها المدير المساعد
    if (chainMode() === 'auto' && date >= isoOf(new Date())) for (const [sw, it] of loose) {
      if (it.b || it.none || it.noChain || (sw.reorder)) continue;
      if (ctxAbsentFull(sw.a)) continue;
      const ch = findChains(sw, [it])[0];
      if (ch && ch.moves.length > 1) applyChain(sw, [it], ch, false);
    }
  }
  const ctxAbsentFull = a => { const c = context(); return c.absentSet.has(a) && !c.partAbs(a); };

  // ---------------- التأمين ----------------
  function needs(ctx) {
    const list = [];
    for (const [tid, slots] of Object.entries(state.absent)) {
      for (const { s, cell } of dayCells(ctx, tid)) if (slots.includes(s) && coverable(cell)) list.push({ slot: s, c: cell.c, t: cell.post ? `مراقبة — ${cell.post}` : cell.t, absent: tid, kind: 'abs' });
    }
    for (const sw of state.swaps) {
      if (ctx.absentSet.has(sw.a) && !ctx.partAbs(sw.a)) continue;
      for (const it of sw.items) if (!it.b && (it.none || db.settings.swapMode !== 'manual')) list.push({ slot: it.s, c: it.c, t: it.t, absent: sw.a, kind: 'out' });
      // مراقبة الفسحة اللي تصادف وقت خروجه
      if (db.settings.coverBreak) for (const s of ['B1', 'B2']) {
        const c = ctx.cell(sw.a, s);
        if (c && c.t === 'مراقبة' && winsOf(sw).some(w => overlap(ivOf(s, ''), w))) list.push({ slot: s, c: '', t: c.post ? `مراقبة — ${c.post}` : c.t, absent: sw.a, kind: 'out' });
      }
    }
    return list;
  }

  // أطول سلسلة متتالية: الحصص + مراقبة الفسحة (الفسحة بدون مراقبة تقطع السلسلة)
  function runAfter(ctx, tid, s, extra) {
    const ab = state.absent[tid] || [];
    const has = x => { const c = ctx.cell(tid, x); return !ab.includes(x) && (BREAKS.has(x) ? !!c && c.t === 'مراقبة' : !!c); };
    const teach = new Set(SLOT_ORDER.filter(has));
    extra.forEach(x => teach.add(x)); teach.add(s);
    let best = 0, run = 0;
    for (const x of SLOT_ORDER) { run = teach.has(x) ? run + 1 : 0; best = Math.max(best, run); }
    return best;
  }

  // كم حصة ورا بعض قبل هالحصة وبعدها (نفس طريقة runAfter: الفسحة بدون مراقبة تقطع السلسلة)
  function runAround(ctx, tid, s, extra) {
    const ab = state.absent[tid] || [];
    const has = x => { const c = ctx.cell(tid, x); return !ab.includes(x) && (BREAKS.has(x) ? !!c && c.t === 'مراقبة' : !!c); };
    const on = new Set(SLOT_ORDER.filter(has)); extra.forEach(x => on.add(x));
    const i = slotIdx(s); let before = 0, after = 0;
    for (let k = i - 1; k >= 0 && on.has(SLOT_ORDER[k]); k--) before++;
    for (let k = i + 1; k < SLOT_ORDER.length && on.has(SLOT_ORDER[k]); k++) after++;
    return { before, after, run: before + after + 1 };
  }
  const ORD_F = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة', 'التاسعة'];
  const runText = ra => ra.after === 0 ? `عنده ${arNum(ra.before)} ورا بعض، وهذي بتكون ${ORD_F[ra.run - 1] || arNum(ra.run)}`
    : ra.before === 0 ? `بعدها عنده ${arNum(ra.after)} ورا بعض، فبتصير ${arNum(ra.run)} متتالية`
    : `بتصير عنده ${arNum(ra.run)} ورا بعض (${arNum(ra.before)} قبلها و${arNum(ra.after)} بعدها)`;
  const PE = () => new Set(T.filter(t => t.dept === 'التربية الرياضية').map(t => t.id));
  const HEAVY = 19, DAY_HEAVY = 4; // 4 حصص فأكثر في نفس اليوم = للضرورة مع تنبيه للمدير المساعد
  function candidates(row, rows, hist, ctx) {
    const s = row.slot, iv = ivOf(s, row.c);
    const absT = byId[row.absent];
    const taken = new Set(rows.filter(r => r !== row && r.sub && overlap(ivOf(r.slot, r.c), iv)).map(r => r.sub));
    const isB = BREAKS.has(s);
    const tc = {}, extra = {}, all = {};
    rows.forEach(r => { if (r !== row && r.sub) { all[r.sub] = (all[r.sub] || 0) + 1; if (BREAKS.has(r.slot) === isB) tc[r.sub] = (tc[r.sub] || 0) + 1; (extra[r.sub] = extra[r.sub] || []).push(r.slot); } });
    // سقف قاطع: لا يُعطى المعلم أكثر من تأمينين في اليوم (التأمين + المراقبة معًا)
    const CAP = Math.max(2, db.settings.maxPerDay || 1);
    const list = T.filter(t => !NO_COVER.has(t.id) && (all[t.id] || 0) < CAP && presentOn(t, ctx.d) && !ctx.absAt(t.id, iv) && !ctx.isOutIv(t.id, iv) && !ctx.busyIv(t.id, iv) && !taken.has(t.id) && !(row.refused || []).includes(t.id) && supAllows(t.id, row.c, s) && classOk(t.id, row.c) && !islOffToday(t));
    const inSwap = new Set(state.swaps.flatMap(sw => [sw.a, ...sw.items.map(it => it.b)]).filter(Boolean));
    const manS = new Set(db.settings.manualOnly || []), coS = new Set(db.settings.coords || []);
    const peRow = PE().has(row.absent);
    // تأمينات الأسبوع (الأحد–الخميس) + اليوم
    const wk = weekCovers(date), tdy = {};
    rows.forEach(r => { if (r !== row && r.sub && !BREAKS.has(r.slot)) tdy[r.sub] = (tdy[r.sub] || 0) + 1; });
    const wkN = id => (wk[id] || 0) + (tdy[id] || 0);
    // المشرفون: تأمين واحد بالأسبوع كحد أقصى (وفي صفوف إشرافهم فقط)
    if (!isB) for (let i = list.length - 1; i >= 0; i--) if (supOf(list[i].id).length && wkN(list[i].id) >= SUP_WEEK_CAP) list.splice(i, 1);
    // قسم التربية الإسلامية (قرار أ. طلال 29 نوفمبر): اللي كمّل حصتين تأمين بالأسبوع ما ينعرض عليه أي تأمين لين نهاية الأسبوع
    if (!isB) for (let i = list.length - 1; i >= 0; i--) if (list[i].dept === ISL_DEPT && islBlocked(list[i].id, tdy)) list.splice(i, 1);
    // 4 حصص في اليوم حد أقصى: اللي عنده 3 (حصصه + تأميناته اليوم) ياخذ الرابعة عادي، واللي عنده 4 ما ياخذ خامسة أبد (طلب المدير المساعد)
    if (!isB) for (let i = list.length - 1; i >= 0; i--) { const id = list[i].id; if (taughtToday(ctx, id) + (tdy[id] || 0) >= DAY_HEAVY) list.splice(i, 1); }
    // غياب معلم رياضة: يغطيه معلمو الرياضة بس (تلقائي) — وغير الرياضة ما يدخل عنهم
    if (peRow) for (let i = list.length - 1; i >= 0; i--) if (!PE().has(list[i].id)) list.splice(i, 1);
    const minHist = list.length ? Math.min(...list.map(t => hist.cnt[t.id] || 0)) : 0;
    return list.map(t => {
      const h = hist.cnt[t.id] || 0, n = tc[t.id] || 0, same = t.dept === absT.dept;
      const load = taughtToday(ctx, t.id);
      const run = runAfter(ctx, t.id, s, extra[t.id] || []), ra = runAround(ctx, t.id, s, extra[t.id] || []);
      const nAll = all[t.id] || 0;
      const capW = !isB && wkN(t.id) >= WEEK_CAP;
      const man = (manS.has(t.id) && !peRow) || capW, co = coS.has(t.id), heavy = (t.total || 0) >= HEAVY, dh = load + nAll >= DAY_HEAVY, isl = !isB && t.dept === ISL_DEPT && wkN(t.id) >= ISL_WEEK_SOFT, coord = co || heavy || dh || isl;
      if (isB) {
        // بديل المراقبة: ما يكون عنده حصة قبل الفسحة أو بعدها مباشرة، ثم معلمو المراقبة، والأخف نصابًا، وواحدة باليوم
        const i = SLOT_ORDER.indexOf(s), nb = [SLOT_ORDER[i - 1], SLOT_ORDER[i + 1]].filter(Boolean);
        const ex = extra[t.id] || [];
        const adjS = nb.filter(x => ex.includes(x) || (ctx.cell(t.id, x) && !NON_TEACHING.has(ctx.cell(t.id, x).t)));
        const adj = adjS.length;
        const over = n >= 1 || nAll >= db.settings.maxPerDay, duty = DUTY_T.has(t.id), consec = db.settings.avoidConsec && run >= 4 ? 1 : 0;
        return { t, h, n, nAll, same, load, run, ra, over, duty, adj, adjS, man, capW, coord, co, heavy, dh, isl, wkn: wkN(t.id), swp: inSwap.has(t.id), key: [man ? 1 : 0, dh ? 1 : 0, isl ? 1 : 0, over ? 1 : 0, coord ? 1 : 0, adj, consec, duty ? 0 : 1, load, t.teaching, hist.duty[t.id] || 0, h] };
      }
      const over = n >= db.settings.maxPerDay || nAll >= db.settings.maxPerDay;
      const deptTier = db.settings.deptFirst && same && h - minHist <= 2 ? 0 : 1;
      const consec = db.settings.avoidConsec && run >= 4 ? 1 : 0;
      return { t, h, n, nAll, same, load, run, ra, over, man, capW, coord, co, heavy, dh, isl, wkn: wkN(t.id), swp: inSwap.has(t.id), key: [man ? 1 : 0, dh ? 1 : 0, isl ? 1 : 0, over ? 1 : 0, coord ? 1 : 0, coord && !same ? 1 : 0, nAll, inSwap.has(t.id) ? 1 : 0, consec, deptTier, h, load, t.total] };
    }).sort((a, b) => sortKey(a.key, b.key) || a.t.name.localeCompare(b.t.name, 'ar'));
  }

  function emergencyFree(row, rows) {
    const iv = ivOf(row.slot, row.c);
    const taken = new Set(rows.filter(r => r !== row && r.sub && overlap(ivOf(r.slot, r.c), iv)).map(r => r.sub));
    return emergencyList().map(n => 'E:' + n).filter(id => !taken.has(id));
  }
  // يختار للحصة الأنسب، وإذا ما فيه أحد يروح للطوارئ
  function assignOne(r, rows, hist, ctx) {
    // الأصل تأمين واحد باليوم؛ وإذا ما فيه أحد، للضرورة القصوى يُعطى تأمين ثانٍ مع تنبيه للإداري، وبعدها الإدارة
    const cs = candidates(r, rows, hist, ctx);
    // الرياضة (يدوي فقط) ما تنختار تلقائيًا أبدًا، والمنسق للضرورة قبل التأمين الثاني
    const auto = cs.filter(c => !c.man);
    const best = auto[0]; // الترتيب نفسه يطبّق الاعتبارات: العادي ← للضرورة ← التأمين الثاني ← اليوم الثقيل
    r.sub = best ? best.t.id : (emergencyFree(r, rows)[0] || '');
  }

  // يعيد بناء جدول التأمين: يحافظ على الاختيارات اليدوية الصالحة ويوزّع الباقي
  function recompute(resetManual = false) {
    if (D() === -1) return;
    resolveSwaps();
    const ctx = context();
    const hist = historyCounts(date);
    const prev = new Map(state.rows.map(r => [`${r.absent}|${r.slot}`, r]));
    const lock = !!(db.settings.sentDays || {})[date];
    const rows = needs(ctx).map(n => {
      const old = prev.get(`${n.absent}|${n.slot}`);
      // بعد إرسال اليوم: التكليفات المرسلة تنقفل (ما تتغير لو انضاف غائب جديد) — «إعادة التوزيع» بس يفكها
      const keep = !resetManual && old && old.sub && (old.m || lock);
      return { ...n, sub: keep ? old.sub : '', m: !resetManual && old ? !!old.m : false, lk: !!(keep && !old.m), refused: old && old.refused ? old.refused : [], ...(old && old.ds ? { ds: old.ds } : {}) };
    });
    // تحقق من صلاحية اليدوي والمقفول
    // اللي مطابق للتكليف المرسل فعلًا للمعلم (أسندته الإدارة) يظل مثل ما هو، حتى لو خالف قواعد التوزيع
    const sentSub = r => { try { const x = r.ds ? JSON.parse(r.ds) : null; return x ? (x[0] || (x[1] ? 'E:' + x[1] : '')) : null; } catch (e) { return null; } };
    rows.filter(r => r.m || r.lk).forEach(r => { if (r.sub && sentSub(r) === r.sub) return; if (r.sub && !(isE(r.sub) ? emergencyFree(r, rows).includes(r.sub) : candidates(r, rows, hist, ctx).some(c => c.t.id === r.sub))) { r.sub = ''; r.m = false; r.lk = false; } });
    const pending = rows.filter(r => !r.m && !r.lk);
    pending.forEach(r => { r.sub = ''; });
    while (pending.length && db.settings.coverMode !== 'manual') {
      pending.forEach(r => { const cs = candidates(r, rows, hist, ctx); r._n = cs.filter(c => !c.over && !c.man && !c.coord).length + (cs.some(c => !c.man) ? .5 : 0); });
      pending.sort((a, b) => a._n - b._n || slotIdx(a.slot) - slotIdx(b.slot));
      const r = pending.shift();
      assignOne(r, rows, hist, ctx);
    }
    rows.forEach(r => delete r._n);
    state.rows = rows;
    commit();
  }

  // ---------------- العرض: المشترك ----------------
  function renderHeroDate() {
    const now = isoOf(new Date());
    $('#heroDate').innerHTML = `<small>اليوم</small><b>${esc(weekdayName(now))}</b><small>${gHTML(now)} · ${esc(fmtH(now))}</small>`;
  }
  function renderDate() {
    $('#dateInput').value = date;
    $('#dayInfo').innerHTML = `${esc(weekdayName(date))}<small>${gHTML(date)} — ${esc(fmtH(date))}</small>`;
    $('#savedFlag').hidden = !db.history[date];
    const we = D() === -1;
    $('#weekendMsg').hidden = !we;
    $('#dayWork').hidden = we; $('#swapWork').hidden = we;
  }
  function renderAll() {
    renderDate();
    if (D() === -1) return;
    renderAbsList(); renderAbsDetail(); renderResults(); renderSwapForm(); renderSwaps();
  }

  // ---------------- العرض: الغياب ----------------
  function renderAbsList() {
    const d = D(), ctx = context();
    const q = $('#absSearch').value.trim();
    $('#absList').innerHTML = deptOrder.map(dep => {
      const ts = T.filter(t => t.dept === dep && (!q || t.name.includes(q)));
      if (!ts.length) return '';
      return `<div class="dept"><h3>${esc(dep)}</h3><div class="chips">${ts.map(t => {
        const on = !!state.absent[t.id];
        if (!presentOn(t, d)) {
          const why = availOf(t).released ? 'مفرّغ' : 'غير متواجد اليوم';
          return `<span class="chip off" title="${why}">${esc(t.name)} <span class="tag">${why}</span></span>`;
        }
        const n = dayCells(ctx, t.id).filter(x => coverable(x.cell)).length;
        return `<button class="chip ${on ? 'on' : ''}" data-abs="${t.id}" aria-pressed="${on}">${esc(t.name)} <span class="tag">${arNum(n)} حصة</span></button>`;
      }).join('')}</div></div>`;
    }).join('') || '<p class="muted">لا يوجد نتائج</p>';
  }

  function renderAbsDetail() {
    const ctx = context();
    const ids = Object.keys(state.absent);
    $('#absDetail').hidden = !ids.length;
    const outN = state.rows.filter(r => r.kind === 'out').length;
    const absN = state.rows.length - outN;
    $('#needNote').textContent = ids.length || outN
      ? `${arNum(ids.length)} غائب · ${arNum(absN)} حصة تأمين${outN ? ` · ${arNum(outN)} حصة استئذان بدون تبديل` : ''}`
      : 'اختر الغائبين، والتأمين يتوزّع تلقائيًا.';
    $('#absSlots').innerHTML = ids.map(id => {
      const t = byId[id];
      const pills = dayCells(ctx, id).map(({ s, cell }) => {
        if (!coverable(cell)) return `<span class="pill na" title="لا تحتاج تأمين">${SLOT_NAME[s]}<small>${esc(cell.post || cell.t)}</small></span>`;
        const on = state.absent[id].includes(s);
        return `<button class="pill ${on ? 'on' : ''}" data-pill="${id}" data-s="${s}" aria-pressed="${on}">${SLOT_NAME[s]}<small>${cell.c ? codeHTML(cell.c) + ' ' : ''}${esc(cell.post || cell.t)}</small></button>`;
      }).join('');
      return `<div class="abs-block"><header><div><b>${esc(t.name)}</b> <small>· ${esc(t.dept)}</small></div><div><button class="link" data-all="${id}">كل الحصص</button><button class="link" data-rm="${id}">إلغاء الغياب</button></div></header><div class="slot-pills">${pills || '<span class="muted">ما عنده حصص اليوم</span>'}</div></div>`;
    }).join('');
  }

  // مجموعات حسب المعلم الغائب
  function groupRows(rows) {
    const g = new Map();
    rows.forEach((r, i) => {
      const k = `${r.absent}|${r.kind}`;
      if (!g.has(k)) g.set(k, { absent: r.absent, kind: r.kind, rows: [] });
      g.get(k).rows.push({ r, i });
    });
    const arr = [...g.values()];
    arr.forEach(x => x.rows.sort((a, b) => slotIdx(a.r.slot) - slotIdx(b.r.slot)));
    return arr.sort((a, b) => slotIdx(a.rows[0].r.slot) - slotIdx(b.rows[0].r.slot));
  }

  const RANK = ['الأول', 'الثاني', 'الثالث', 'الرابع'];
  function renderModes() {
    document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', (db.settings[b.dataset.key] || (b.dataset.key === 'chainMode' ? 'manual' : '')) === b.dataset.mode));
    if ($('#setChainMax')) $('#setChainMax').value = String(chainMax());
    $('#coverModeNote').textContent = db.settings.coverMode === 'manual' ? 'اختر لكل حصة من المرتّبين حسب الأولوية (الأول هو الأنسب).' : 'النظام يختار الأنسب تلقائيًا، وتقدر تغيّر أي حصة بضغطة.';
    $('#swapModeNote').textContent = db.settings.swapMode === 'manual' ? 'اختر البديل لكل حصة من المرتّبين حسب الأولوية.' : 'النظام يختار أنسب بديل تلقائيًا، وتقدر تغيّره.';
  }
  // ملاحظة المرشّح بكلام بسيط
  const candNote = (c, r) => [c.same ? 'نفس القسم' : c.t.dept, c.h ? `أمّن سابقًا ${arNum(c.h)} ${c.h > 2 ? 'مرات' : 'مرة'}` : 'ما أمّن سابقًا', `نصابه اليوم ${arNum(c.load)} ${c.load > 2 && c.load < 11 ? 'حصص' : 'حصة'}`, c.swp ? 'عنده تبديل اليوم' : ''].filter(Boolean).join('، ');
  const candWarn = (c, r, all) => [c.capW ? `أمّن ${arNum(c.wkn)} حصص هذا الأسبوع — اختيار يدوي من المدير المساعد` : all && c.man ? 'معلم رياضة — اختيار يدوي من الإدارة' : '', c.co ? 'منسق القسم — للضرورة فقط' : '', c.dh ? `عنده ${arNum(c.load + c.nAll)} حصص اليوم — للضرورة` : '', c.isl ? `أمّن ${arNum(c.wkn)} حصص هذا الأسبوع — للضرورة` : '', c.heavy && !c.co && !c.dh ? `نصابه ${arNum(c.t.total)} حصة — للضرورة فقط` : '', c.coord && !c.same && !BREAKS.has(r.slot) ? 'من خارج قسمه' : '', c.over ? `${c.nAll ? 'تأمين ثانٍ اليوم' : 'مراقبة ثانية'} — للضرورة فقط` : '', c.adj ? `عنده حصة ${c.adjS.map(x => slotIdx(x) < slotIdx(r.slot) ? 'قبل' : 'بعد').join(' و')} الفسحة` : '', c.ra && c.ra.run >= 4 ? runText(c.ra) : ''].filter(Boolean);
  function rowInfo(r, i, hist, ctx) {
    const cands = candidates(r, state.rows, hist, ctx);
    const cur = cands.find(c => c.t.id === r.sub);
    const warns = cur ? candWarn(cur, r) : [];
    const st = !r.sub ? 'missing' : warns.length ? 'warn' : isE(r.sub) ? 'emg' : 'ok';
    return { cands, cur, warns, st };
  }
  function renderSummary() {
    const rows = state.rows, hist = historyCounts(date), ctx = context();
    const absN = Object.keys(state.absent).length + new Set(rows.filter(r => r.kind === 'out').map(r => r.absent)).size;
    let done = 0, need = 0, warn = 0;
    rows.forEach((r, i) => { const x = rowInfo(r, i, hist, ctx); if (r.sub) done++; if (x.st === 'missing') need++; if (x.st === 'warn') warn++; });
    const sentBtn = document.querySelector('[data-send-now]'), sent = !!(sentBtn && sentBtn.classList.contains('done'));
    const s1 = absN ? 'done' : 'cur', s2 = !rows.length ? '' : need ? 'cur' : 'done', s3 = rows.length && !need ? (sent ? 'done' : 'cur') : '';
    $('#daySum').innerHTML = `<ol class="stepper">
        <li class="${s1}" data-go="absCard"><i>١</i><span>الغائبون</span></li>
        <li class="${s2}" data-go="resultCard"><i>٢</i><span>التأمين</span></li>
        <li class="${s3}" data-go="sendBar"><i>٣</i><span>الإرسال</span></li>
      </ol>
      <div class="sumnums">
        <div><b>${arNum(absN)}</b><span>غائب</span></div>
        <div><b>${arNum(done)}<small>/${arNum(rows.length)}</small></b><span>حصة مؤمّنة</span></div>
        ${need ? `<div class="need bad" data-go="firstNeed"><b>${arNum(need)}</b><span>بدون مؤمّن</span></div>` : ''}
        ${warn ? `<div class="need" data-go="firstWarn"><b>${arNum(warn)}</b><span>للضرورة ⚠</span></div>` : ''}
        ${!need && !warn ? `<div class="calm"><b>✓</b><span>كله تمام</span></div>` : ''}
        <div class="${sent ? 'calm' : ''}"><b>${sent ? '✓' : '—'}</b><span>${sent ? 'انرسل للمعلمين' : 'لم يُرسل'}</span></div>
      </div>`;
  }
  function renderResults() {
    renderModes();
    const rows = state.rows;
    $('#resultCard').hidden = !rows.length;
    renderSummary();
    if (!rows.length) { $('#loadToday').innerHTML = ''; return; }
    const hist = historyCounts(date), ctx = context();
    const seen = {};
    $('#resTable').innerHTML = groupRows(rows).map(g => {
      const infos = g.rows.map(({ r, i }) => ({ r, i, ...rowInfo(r, i, hist, ctx) }));
      const ok = infos.filter(x => x.r.sub).length;
      const head = `<header class="cv-head"><div><b>${esc(nm(g.absent))}</b><span class="cv-kind">${g.kind === 'out' ? 'مستأذن' : 'غائب'}</span></div><small>${esc(byId[g.absent].dept)} · ${arNum(g.rows.length)} ${g.rows.length > 2 ? 'حصص' : 'حصة'}</small><span class="cv-prog ${ok === infos.length ? 'full' : ''}">${arNum(ok)}/${arNum(infos.length)}</span></header>`;
      return `<section class="cv-grp">${head}${infos.map(({ r, i, cur, warns, st }) => {
        const sp = slotPlain(r.slot, r.c);
        const duty = BREAKS.has(r.slot);
        const anchor = st === 'missing' && !seen.m ? (seen.m = 1, ' id="firstNeed"') : st === 'warn' && !seen.w ? (seen.w = 1, ' id="firstWarn"') : '';
        const who = !r.sub ? `<b class="nobody">لم يُحدَّد مؤمّن</b><small>اضغط «اختر» وحدد من القائمة</small>`
          : `<b>${esc(nm(r.sub))}</b><small>${isE(r.sub) ? 'الإدارة تؤمّن هذي الحصة' : cur ? esc(candNote(cur, r)) : ''}${r.m ? ' · اختيارك' : ''}${(r.refused || []).length ? ` · اعتذر: ${esc(r.refused.map(nm).join('، '))}` : ''}</small>`;
        return `<div class="cv-row st-${st}"${anchor}>
          <div class="cv-slot"><b>${esc(sp.name)}</b><small><bdi dir="ltr">${sp.time}</bdi></small></div>
          <div class="cv-class">${duty ? `<span class="cv-duty">مراقبة</span><small>${esc(r.t.replace(/^مراقبة\s*[—-]?\s*/, '') || '')}</small>` : `<b>${codeHTML(r.c)}</b><small>${esc(r.t)}</small>`}</div>
          <div class="cv-sub">${who}${warns.map(w => `<em class="cv-warn">⚠ ${esc(w)}</em>`).join('')}</div>
          <button class="cv-btn ${r.sub ? '' : 'pri'}" data-chg="${i}">${r.sub ? 'تغيير' : 'اختر'}</button>
        </div>`;
      }).join('')}</section>`;
    }).join('');
    const cnt = {};
    rows.forEach(r => { if (r.sub) cnt[r.sub] = (cnt[r.sub] || 0) + 1; });
    const lt = Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([id, n]) => `<span class="lt">${esc(nm(id))} <b>${arNum(n)}</b></span>`).join('');
    $('#loadToday').innerHTML = lt ? `<details><summary>عبء اليوم على المعلمين (${arNum(Object.keys(cnt).length)})</summary><div class="lt-list">${lt}</div></details>` : '';
  }

  // نافذة اختيار المؤمّن
  let pickRow = -1, pickAll = false;
  function renderPick() {
    const r = state.rows[pickRow]; if (!r) return;
    const hist = historyCounts(date), ctx = context();
    const cs = candidates(r, state.rows, hist, ctx);
    const manL = cs.filter(c => c.man), base = cs.filter(c => !c.man);
    const list = [...base]; // مرتبين بنفس الاعتبارات (العادي ← للضرورة ← التأمين الثاني ← اليوم الثقيل)
    const shown = pickAll ? list : list.slice(0, 5);
    const sp = slotPlain(r.slot, r.c);
    $('#pkHead').innerHTML = `<small>بدل ${esc(nm(r.absent))}</small><b>الحصة ${esc(sp.name)} · ${BREAKS.has(r.slot) ? 'مراقبة' : codeHTML(r.c)}</b><small>${esc(r.t)} · <bdi dir="ltr">${sp.time}</bdi></small>`;
    const item = (c, k) => {
      const w = candWarn(c, r, true);
      return `<button class="pk ${c.t.id === r.sub ? 'on' : ''} ${w.length ? 'has-w' : ''}" data-pk="${c.t.id}"><i>${arNum(k + 1)}</i><span><b>${esc(c.t.name)}${k === 0 && !w.length ? ' <u>الأنسب</u>' : ''}</b><small>${esc(candNote(c, r))}</small>${w.map(x => `<em>⚠ ${esc(x)}</em>`).join('')}</span>${c.t.id === r.sub ? '<s>✓</s>' : ''}</button>`;
    };
    const emg = emergencyFree(r, state.rows);
    if (isE(r.sub) && !emg.includes(r.sub)) emg.unshift(r.sub);
    $('#pkList').innerHTML = (shown.map(item).join('') || '<p class="muted">ما فيه معلم متاح في هذي الحصة.</p>')
      + (list.length > 5 && !pickAll ? `<button class="pk-more" data-pkall>عرض الباقين (${arNum(list.length - 5)})</button>` : '')
      + (manL.length ? `<h4>اختيار يدوي فقط (الرياضة، ومن كمّل تأمينين هذا الأسبوع)</h4>${manL.map((c, k) => item(c, list.length + k)).join('')}` : '')
      + (emg.length ? `<h4>أو الإدارة تؤمّن</h4><div class="pk-emg">${emg.map(id => `<button class="pk sm ${id === r.sub ? 'on' : ''}" data-pk="${esc(id)}"><span><b>🛡 ${esc(nm(id))}</b></span>${id === r.sub ? '<s>✓</s>' : ''}</button>`).join('')}</div>` : '');
    $('#pkRefuse').hidden = !(r.sub && !isE(r.sub));
    $('#pkRefuse').textContent = r.sub ? `${nm(r.sub)} اعتذر ← حوّل للتالي` : '';
    $('#pkNone').hidden = !r.sub;
  }
  function openPick(i) { pickRow = i; pickAll = false; renderPick(); $('#pickModal').hidden = false; }
  function closePick() { $('#pickModal').hidden = true; pickRow = -1; }

  // ---------------- العرض: التبديل ----------------
  // وقت الخروج: من بداية حصة إلى ما قبل حصة الرجوع (أو نهاية الدوام)
  let swDraft = { a: '', from: '', to: 'end', mode: 'from', picks: [] }, chainCache = null;
  const newDraft = (a = '', mode = 'from') => ({ a, from: '', to: 'end', mode, picks: [] });
  function renderSwapForm() {
    const ctx = context();
    const busyA = new Set(state.swaps.filter(s => s.mode !== 'chain').map(s => s.a));
    const opts = deptOrder.map(dep => {
      const ts = T.filter(t => t.dept === dep && presentOn(t, ctx.d) && (!ctx.absentSet.has(t.id) || ctx.partAbs(t.id)) && !busyA.has(t.id));
      return ts.length ? `<optgroup label="${esc(dep)}">${ts.map(t => `<option value="${t.id}" ${t.id === swDraft.a ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</optgroup>` : '';
    }).join('');
    if (swDraft.a && (busyA.has(swDraft.a) || (ctx.absentSet.has(swDraft.a) && !ctx.partAbs(swDraft.a)))) swDraft = newDraft();
    $('#swTeacher').innerHTML = `<option value="">— اختر المعلم —</option>${opts}`;
    $('#swTeacher').value = swDraft.a;
    const a = swDraft.a;
    $('#swModeWrap').hidden = !a;
    if (!a) { $('#btnSwap').disabled = true; return; }
    const teach = dayCells(ctx, a).filter(x => !NON_TEACHING.has(x.cell.t));
    if (!swDraft.from) swDraft.from = teach.length ? teach[teach.length - 1].s : '7';
    $('#swFrom').innerHTML = TEACH_SLOTS.map(s => `<option value="${s}">${SLOT_NAME[s]}</option>`).join('');
    $('#swFrom').value = swDraft.from;
    const later = TEACH_SLOTS.filter(s => slotIdx(s) > slotIdx(swDraft.from));
    if (swDraft.to !== 'end' && !later.includes(swDraft.to)) swDraft.to = 'end';
    $('#swTo').innerHTML = `<option value="end">ما يرجع (لنهاية الدوام)</option>` + later.map(s => `<option value="${s}">يرجع الحصة ${SLOT_NAME[s]}</option>`).join('');
    $('#swTo').value = swDraft.to;
    // طريقتين: وقت خروج ورجوع، أو حصص محددة (يختار أكثر من حصة والمعلم باقي بالمدرسة)
    const pick = swDraft.mode === 'pick';
    document.querySelectorAll('[data-swm]').forEach(b => { b.classList.toggle('on', b.dataset.swm === swDraft.mode); b.setAttribute('aria-pressed', b.dataset.swm === swDraft.mode); });
    $('#swTimeWrap').hidden = pick; $('#swPicks').hidden = !pick;
    const taken = new Set(state.swaps.filter(x => x.a === a).flatMap(x => x.items.map(i => i.s)));
    swDraft.picks = swDraft.picks.filter(s => teach.some(x => x.s === s) && !taken.has(s));
    if (pick) $('#swPicks').innerHTML = teach.length ? teach.map(({ s, cell }) => taken.has(s)
      ? `<span class="pill na" title="عليها تبديل من قبل">${SLOT_NAME[s]}<small>عليها تبديل</small></span>`
      : `<button type="button" class="pill ${swDraft.picks.includes(s) ? 'on' : ''}" data-swpk="${s}" aria-pressed="${swDraft.picks.includes(s)}">${SLOT_NAME[s]}<small>${cell.c ? codeHTML(cell.c) + ' ' : ''}${esc(cell.t)}</small></button>`).join('') : '<span class="muted">ما عنده حصص اليوم</span>';
    const n = swSlots().length;
    $('#swCount').textContent = pick ? (n ? `اخترت ${arNum(n)} ${n === 1 ? 'حصة' : 'حصص'} · تقدر تختار أكثر من حصة، والنظام يوزّع التبديل عليها تلقائيًا` : 'اضغط على الحصص اللي يبي يبدّلها (حصة أو أكثر)') : n ? `عنده ${arNum(n)} حصة في هالوقت` : 'ما عنده حصص في هالوقت';
    $('#btnSwap').disabled = !n;
  }
  // كل الأوقات اللي يكون فيها برا المدرسة (مع الفسحة)
  function swWindow() {
    return [startOf(swDraft.from || '7', false), swDraft.to === 'end' ? 9999 : startOf(swDraft.to, true)];
  }
  // حصصه التدريسية داخل وقت الخروج
  function swSlots() {
    if (!swDraft.a) return [];
    if (swDraft.mode === 'pick') return SLOT_ORDER.filter(s => swDraft.picks.includes(s));
    const win = swWindow();
    return dayCells(context(), swDraft.a).filter(x => !NON_TEACHING.has(x.cell.t) && overlap(ivOf(x.s, x.cell.c), win)).map(x => x.s);
  }
  const swWhen = sw => sw.mode === 'pick' ? (sw.stay ? `حصص محددة (${sw.items.map(it => SLOT_NAME[it.s]).join('، ')}) — باقي في المدرسة` : 'حصص محددة')
    : `يطلع من الحصة ${SLOT_NAME[sw.from]}${sw.to && sw.to !== 'end' ? ` ويرجع الحصة ${SLOT_NAME[sw.to]}` : ' لنهاية الدوام'}`;

  function renderSwaps() {
    $('#swapBar').hidden = !state.swaps.length;
    const hist = historyCounts(date);
    const cm = chainMode();
    $('#swapList').innerHTML = state.swaps.map((sw, si) => {
      if (sw.mode === 'chain') return '';
      const when = swWhen(sw);
      const rows = sw.items.map((it, ii) => {
        if (it.chain) {
          const info = chainInfo(it.chain), mv = state.swaps.flatMap(x => x.items.filter(i => i.chain === it.chain && i.b).map(i => ({ u: x.a, s: i.s, v: i.b, s2: i.s2, c: i.c })));
          if (sw.items.filter(i => i.chain === it.chain)[0] !== it) return '';
          return `<tr class="pair-a chain-row"><td data-l="الصف">${codeHTML(it.c)}</td><td class="per" data-l="الحصة">${slotLabel(it.s, it.c)}</td><td data-l="المعلم"><span class="role-tag ch">🔗 تبديل متسلسل · ${arNum(info.n)} تحريكات</span>${chainHTML({ moves: mv })}<div class="btn-row"><button class="btn sm" data-chfind="${si}|${ii}">🔎 بدائل أخرى</button><button class="btn sm danger" data-chdrop="${esc(it.chain)}">إلغاء المتسلسل (تروح للتأمين)</button></div><div class="ch-pick" id="chp-${si}-${ii}"></div></td></tr>`;
        }
        const all = swapOptions(sw, it, hist);
        const top = all.filter(o => !o.covering).slice(0, 4);
        const picks = top.length ? `<div class="picks">${top.map((o, k) => `<button class="pick ${o.b === it.b && o.s2 === it.s2 ? 'on' : ''}" data-swpick="${si}|${ii}" data-v="${o.b}|${o.s2}"><span class="rk">${RANK[k]}</span>${esc(nm(o.b).replace(/^أ\.\s*/, ''))} <small>(${SLOT_NAME[o.s2]})</small>${k === 0 ? '<i>الأنسب</i>' : ''}</button>`).join('')}</div>` : '';
        const opts = all.map(o => `<option value="${o.b}|${o.s2}" ${o.b === it.b && o.s2 === it.s2 ? 'selected' : ''}>${esc(nm(o.b))}${o.covering ? ' (عنده تأمين اليوم)' : ''}</option>`).join('');
        const sel = `<select data-sw="${si}" data-it="${ii}" aria-label="من يدخل الحصة ${SLOT_NAME[it.s]}"><option value="" ${!it.b && !it.none ? 'selected' : ''}>${db.settings.swapMode === 'manual' && !it.none ? '— اختر البديل —' : '— للتأمين —'}</option>${db.settings.swapMode === 'manual' ? `<option value="__cover" ${it.none ? 'selected' : ''}>— بدون تبديل (يدخل التأمين) —</option>` : ''}${opts}</select>`;
        const chBtn = !all.length && cm !== 'off' ? `<div class="btn-row"><button class="btn sm ch-find" data-chfind="${si}|${ii}">🔗 ابحث عن تبديل متسلسل</button></div><div class="ch-pick" id="chp-${si}-${ii}"></div>` : '';
        const why = !all.length ? `<div class="sw-why"><b>ما فيه تبديل مباشر لهذي الحصة${state.rows.some(r => r.absent === sw.a && r.slot === it.s) ? '، فدخلت جدول التأمين' : ''}.</b> السبب من الجدول:<ul>${noSwapWhy(sw, it).map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>${chBtn}` : '';
        const first = `<tr class="${it.b ? 'pair-a' : 'missing'}"><td rowspan="${it.b ? 2 : 1}" data-l="الصف">${codeHTML(it.c)}</td><td class="per" data-l="الحصة">${slotLabel(it.s, it.c)}</td><td data-l="المعلم">${it.b ? '<span class="role-tag">البديل</span>' : ''}${picks}${sel}${why}</td></tr>`;
        const second = it.b ? `<tr class="pair-b"><td class="per" data-l="الحصة">${slotLabel(it.s2, it.c)}</td><td data-l="المعلم"><span class="role-tag">المستأذن</span><b>${esc(nm(sw.a))}</b></td></tr>` : '';
        return first + second;
      }).join('');
      return `<div class="card"><div class="card-head"><h2>${esc(nm(sw.a))}</h2><button class="btn danger" data-swdel="${si}">إلغاء الطلب</button></div>
        <p class="hint">${when}${sw.reason ? ` · ${esc(sw.reason)}` : ''}${sw.items.length ? '' : ' · ما عنده حصص في هالوقت'}</p>
        ${sw.items.length ? `<div class="table-wrap"><table class="res-table swap-table"><thead><tr><th>الصف</th><th>الحصة</th><th>المعلم</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}</div>`;
    }).join('') || '<div class="card empty"><strong>ما فيه طلبات تبديل لهذا اليوم</strong></div>';
  }

  // ---------------- كشف الطباعة / PDF ----------------
  const SHEETS = {
    cover: { title: 'كشف تأمين الحصص', file: 'كشف-التأمين', plain: 'taameen', empty: 'ما فيه حصص تأمين لهذا اليوم' },
    swap: { title: 'كشف تبديل الحصص', file: 'كشف-التبديل', plain: 'tabdeel', empty: 'ما فيه تبديلات لهذا اليوم' }
  };
  const hasContent = (data, kind) => kind === 'swap' ? (data.swaps || []).some(sw => sw.items.some(it => it.b)) : (data.rows || []).length > 0;

  function buildSheet(iso, data, kind) {
    const s = db.settings;
    let body = '', note = '';
    if (kind === 'cover') {
      let n = 0;
      const tbody = groupRows(data.rows || []).map(g => `<tr class="ps-grp"><td colspan="6">${g.kind === 'out' ? 'المعلم المستأذن' : 'المعلم الغائب'}: <b>${esc(nm(g.absent))}</b> — ${esc(byId[g.absent].dept)}</td></tr>` +
        g.rows.map(({ r }) => `<tr><td>${arNum(++n)}</td><td>${slotLabel(r.slot, r.c)}</td><td>${r.c ? codeHTML(r.c) : '—'}</td><td>${esc(r.t)}</td>
          <td class="nm">${r.sub ? esc(nm(r.sub)) : '................................'}</td><td class="sig"></td></tr>`).join('')).join('');
      body = `<table class="ps-table">
        <thead><tr><th style="width:6%">م</th><th style="width:11%">الحصة</th><th style="width:10%">الصف</th><th style="width:15%">المادة</th><th>المعلم المؤمِّن</th><th style="width:26%">التوقيع بالعلم</th></tr></thead>
        <tbody>${tbody}</tbody></table>`;
      note = 'نأمل من المعلمين الأفاضل التوقيع بالعلم، والتواجد في الصف بداية الحصة. شاكرين تعاونكم.';
    } else {
      let m = 0;
      const tbody = (data.swaps || []).map(sw => {
        const its = sw.items.filter(it => it.b);
        const n = its.length;
        return its.map((it, i) => `<tr${i === 0 ? ' class="pair"' : ''}><td>${arNum(++m)}</td>
          ${i === 0 ? `<td class="nm" rowspan="${n}">${esc(nm(sw.a))}${sw.mode === 'chain' || it.chain ? '<br><small>🔗 تبديل متسلسل</small>' : sw.reorder ? '<br><small>🔁 قلب حصتين</small>' : ''}</td>` : ''}<td>${codeHTML(it.c)}</td><td class="per-cell">${slotLabel(it.s2, it.c)}</td>${i === 0 ? `<td class="sig" rowspan="${n}"></td>` : ''}
          <td class="nm side">${esc(nm(it.b))}</td><td>${codeHTML(it.c)}</td><td class="per-cell">${slotLabel(it.s, it.c)}</td><td class="sig"></td></tr>`).join('');
      }).join('');
      body = `<table class="ps-table">
        <thead><tr><th rowspan="2" style="width:5%">م</th><th colspan="4" class="side-h">المعلم المستأذن</th><th colspan="4" class="side-h side">المعلم البديل</th></tr>
        <tr><th>الاسم</th><th style="width:7%">الصف</th><th style="width:9%">الحصة</th><th style="width:11%">التوقيع</th><th class="side">الاسم</th><th style="width:7%">الصف</th><th style="width:9%">الحصة</th><th style="width:11%">التوقيع</th></tr></thead>
        <tbody>${tbody}</tbody></table>`;
      note = '';
    }
    $('#printSheet').innerHTML = `
      <div class="ps-head"><img src="assets/header.jpg" alt=""></div>
      <h1 class="ps-title">${SHEETS[kind].title}</h1>
      <div class="ps-meta"><span>اليوم: <b>${esc(weekdayName(iso))}</b></span><span>التاريخ: <b>${gHTML(iso)}</b></span><span>الموافق: <b>${esc(fmtH(iso))}</b></span></div>
      ${body}
      ${note ? `<p class="ps-note">${note}</p>` : ''}
      <div class="ps-foot">
        <div><div class="role">المدير المساعد</div><div class="pname">${esc(s.assistant || 'أ. أنور الجابري')}</div><div class="sigline">التوقيع</div></div>
        <div><div class="role">مدير المدرسة</div><div class="pname">${esc(s.principal || 'أ. خالد السيد')}</div><div class="sigline">التوقيع</div></div>
      </div>
`;
  }

  function printDay(iso, data, kind = 'cover') {
    if (!hasContent(data, kind)) { toast(SHEETS[kind].empty); return; }
    buildSheet(iso, data, kind);
    const old = document.title;
    document.title = `${SHEETS[kind].title} ${weekdayName(iso)} ${fmtG(iso)}`;
    const img = $('#printSheet img');
    const go = () => { window.print(); document.title = old; };
    if (img.complete) go(); else img.onload = img.onerror = go;
  }

  let pdfBusy = false;
  async function pdfDay(iso, data, btn, kind = 'cover') {
    if (!hasContent(data, kind)) { toast(SHEETS[kind].empty); return; }
    if (pdfBusy) return;
    pdfBusy = true;
    const label = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'جاري التجهيز…'; }
    const sheet = $('#printSheet');
    try {
      buildSheet(iso, data, kind);
      sheet.classList.add('render');
      const img = sheet.querySelector('img');
      if (!img.complete) await new Promise(r => { img.onload = img.onerror = r; });
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const SCALE = 2;
      const canvas = await window.html2canvas(sheet, { scale: SCALE, backgroundColor: '#ffffff', useCORS: true, logging: false });
      // نقاط القص بين الصفوف حتى ما ينقسم صف بين صفحتين
      const top0 = sheet.getBoundingClientRect().top;
      const cuts = [...sheet.querySelectorAll('tr, .ps-sub, .ps-note, .ps-foot, .ps-credit')].map(el => el.getBoundingClientRect().top - top0);
      const W = sheet.offsetWidth, H = sheet.offsetHeight;
      const pageH = Math.floor(W * 297 / 210);
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' });
      const pw = pdf.internal.pageSize.getWidth(), k = pw / W;
      let y = 0, first = true;
      while (y < H - 1) {
        let end = Math.min(y + pageH, H);
        if (end < H) {
          const c = cuts.filter(v => v > y + 40 && v <= end).pop();
          if (c) end = c;
        }
        const part = document.createElement('canvas');
        part.width = canvas.width; part.height = Math.ceil((end - y) * SCALE);
        const g = part.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, part.width, part.height);
        g.drawImage(canvas, 0, Math.floor(y * SCALE), canvas.width, part.height, 0, 0, canvas.width, part.height);
        if (!first) pdf.addPage();
        pdf.addImage(part.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pw, (end - y) * k);
        first = false; y = end;
      }
      await saveFile(`${SHEETS[kind].file}-${iso}.pdf`, pdf.output('blob'), `${SHEETS[kind].plain}-${iso}.pdf`);
    } catch (e) {
      console.error(e); toast('تعذّر تجهيز الـ PDF');
    } finally {
      sheet.classList.remove('render');
      pdfBusy = false;
      if (btn) { btn.disabled = false; btn.textContent = label; }
    }
  }

  // ---------------- الإحصائيات ----------------
  function renderStats() {
    const { cnt, abs, last, swA, swB, ref, emg } = historyCounts(null);
    const total = Object.values(cnt).reduce((a, b) => a + b, 0);
    const days = Object.keys(db.history).length;
    const covered = Object.keys(cnt).length;
    const topId = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    const swaps = Object.values(swB).reduce((a, b) => a + b, 0);
    const missing = Object.values(db.history).reduce((n, h) => n + (h.rows || []).filter(r => !r.sub).length, 0);
    $('#kpis').innerHTML = `
      <div class="kpi"><span>إجمالي حصص التأمين</span><b>${arNum(total)}</b><small>خلال ${arNum(days)} يوم مسجّل</small></div>
      <div class="kpi"><span>معلمون أمّنوا</span><b>${arNum(covered)}</b><small>المتوسط ${covered ? arNum(+(total / covered).toFixed(1)) : '٠'} حصة لكل معلم</small></div>
      <div class="kpi"><span>حصص تبدّلت</span><b>${arNum(swaps)}</b><small>بين المعلمين بدل التأمين</small></div>
      <div class="kpi"><span>الأكثر تأمينًا</span><b class="kpi-name">${topId ? esc(nm(topId)) : '—'}</b><small>${topId ? arNum(cnt[topId]) + ' حصة' : ''}${missing ? ` · ${arNum(missing)} حصة بلا مؤمِّن` : ''}${emg ? ` · ${arNum(emg)} بالطوارئ` : ''}</small></div>`;
    const sort = $('#statsSort').value;
    const list = T.filter(t => !availOf(t).released || cnt[t.id]);
    list.sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'ar')
      : sort === 'dept' ? deptOrder.indexOf(a.dept) - deptOrder.indexOf(b.dept) || (cnt[b.id] || 0) - (cnt[a.id] || 0)
      : (cnt[b.id] || 0) - (cnt[a.id] || 0) || a.name.localeCompare(b.name, 'ar'));
    const max = Math.max(1, ...Object.values(cnt));
    $('#statsTable').innerHTML = `<thead><tr><th>المعلم</th><th>القسم</th><th>مرات التأمين</th><th>النسبة</th><th></th><th>النصاب الأسبوعي</th><th>العبء</th><th>الغياب</th><th>اعتذار</th><th>تبديل لزميل</th><th>طلب تبديل</th><th>آخر تأمين</th></tr></thead><tbody>${list.map(t => {
      const n = cnt[t.id] || 0, pct = total ? n / total * 100 : 0;
      return `<tr><td><b>${esc(t.name)}</b></td><td class="muted">${esc(t.dept)}</td><td class="num">${arNum(n)}</td><td class="num">${arNum(pct.toFixed(1))}٪</td>
        <td><div class="bar"><i style="width:${n / max * 100}%"></i></div></td><td class="num">${arNum(t.teaching)}</td>
        <td class="num">${t.teaching ? arNum((n / t.teaching * 100).toFixed(0)) + '٪' : '—'}</td><td class="num">${arNum(abs[t.id] || 0)}</td>
        <td class="num">${arNum(ref[t.id] || 0)}</td><td class="num">${arNum(swB[t.id] || 0)}</td><td class="num">${arNum(swA[t.id] || 0)}</td><td class="muted">${last[t.id] ? gHTML(last[t.id]) : '—'}</td></tr>`;
    }).join('')}</tbody>`;
    const hs = Object.keys(db.history).sort().reverse();
    $('#historyList').innerHTML = hs.length ? hs.map(iso => {
      const h = db.history[iso];
      const names = Object.keys(h.absent || {}).map(nm).join('، ');
      const sw = (h.swaps || []).map(s => nm(s.a)).join('، ');
      return `<div class="hist-item"><div><b>${esc(weekdayName(iso))} ${gHTML(iso)}</b><small>الغائبون: ${esc(names) || '—'} · ${arNum((h.rows || []).length)} حصة${sw ? ` · تبديل: ${esc(sw)}` : ''}</small></div>
        <div class="btn-row"><button class="btn" data-open="${iso}">فتح</button><button class="btn" data-hpdf="${iso}">PDF التأمين</button>${(h.swaps || []).length ? `<button class="btn" data-hspdf="${iso}">PDF التبديل</button>` : ''}<button class="btn danger" data-del="${iso}">حذف</button></div></div>`;
    }).join('') : '<p class="muted">ما فيه أيام مسجّلة للحين. أول ما تختار غائبين أو تضيف تبديل، اليوم يتسجّل تلقائيًا.</p>';
  }

  // ---------------- المعلمون ----------------
  const openTT = new Set();
  function renderTeachers() {
    const q = $('#tSearch').value.trim();
    $('#teacherList').innerHTML = T.filter(t => !q || t.name.includes(q) || t.dept.includes(q)).map(t => {
      const a = availOf(t);
      const days = DAYS.map((n, d) => `<button class="daytog ${a.days.includes(d) ? 'on' : ''}" data-tday="${t.id}" data-d="${d}" ${a.released ? 'disabled' : ''}>${n}</button>`).join('');
      return `<div class="t-row"><div class="t-top"><div class="t-name"><b>${esc(t.name)}</b><small>${esc(t.dept)} · ${arNum(t.teaching)} حصة تدريس · المجموع ${arNum(t.total)}</small></div>
        <div class="t-ctrl">${days}<button class="relbtn ${a.released ? 'on' : ''}" data-rel="${t.id}">${a.released ? 'مفرّغ كليًا' : 'تفريغ كلي'}</button><button class="relbtn ${supOf(t.id).length ? 'sup' : ''}" data-sup="${t.id}">${supOf(t.id).length ? 'مشرف' : 'إشراف'}</button><button class="link" data-tt="${t.id}">${openTT.has(t.id) ? 'إخفاء الجدول' : 'الجدول'}</button></div></div>
        ${supOf(t.id).length ? `<p class="sup-note">مشرف على: <b>${esc(supLabel(t.id))}</b> — يأمّن هالصفوف بس</p>` : ''}
        ${openSup.has(t.id) ? supHTML(t) : ''}
        ${openTT.has(t.id) ? ttHTML(t) : ''}</div>`;
    }).join('');
  }
  const openSup = new Set();
  function supHTML(t) {
    const list = supOf(t.id);
    return `<div class="sup-box">${GRADES.map(g => {
      const codes = ALL_CODES.filter(c => c.slice(1) === g);
      const all = codes.every(c => list.includes(c));
      return `<div class="sup-grade"><label class="check"><input type="checkbox" data-supg="${t.id}" data-g="${g}" ${all ? 'checked' : ''}> <b>${GRADE_NAME(g)}</b></label>
        <span class="sup-secs">${codes.map(c => `<label class="check"><input type="checkbox" data-supc="${t.id}" data-c="${c}" ${list.includes(c) ? 'checked' : ''}> ${codeHTML(c)}</label>`).join('')}</span></div>`;
    }).join('')}<small class="muted">إذا ما اخترت شي، المعلم يأمّن أي صف عادي.</small></div>`;
  }
  function setSup(id, list) {
    const sup = { ...(db.settings.supervise || {}) };
    if (list.length) sup[id] = [...new Set(list)].sort(); else delete sup[id];
    db.settings.supervise = sup; persist(); cloudConfig();
  }
  function ttHTML(t) {
    const head = SLOT_ORDER.map(s => `<th>${SLOT_NAME[s]}</th>`).join('');
    const body = DAYS.map((n, d) => `<tr><th>${n}</th>${SLOT_ORDER.map(s => {
      const c = t.cells[`${d}-${s}`];
      if (!c) return `<td class="${BREAKS.has(s) ? 'brk' : ''}"></td>`;
      return `<td class="${BREAKS.has(s) ? 'brk' : ''} ${NON_TEACHING.has(c.t) ? 'meet' : ''}">${c.c ? codeHTML(c.c) : ''}<small>${esc(c.post || c.t)}</small></td>`;
    }).join('')}</tr>`).join('');
    return `<div class="tt table-wrap"><table><thead><tr><th></th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  // ---------------- الإعدادات ----------------
  function renderSettings() {
    const s = db.settings;
    $('#setPrincipal').value = s.principal; $('#setAssistant').value = s.assistant;
    $('#setMax').value = String(s.maxPerDay); $('#setDept').checked = s.deptFirst;
    $('#setBreak').checked = s.coverBreak; $('#setConsec').checked = s.avoidConsec;
    $('#setEmg').value = s.emergency || '';
    renderRoles();
    $('#sourceNote').textContent = `مصدر الجدول: ${window.TIMETABLE.source} — ${T.length} معلمًا`;
  }

  // أدوار خاصة: يدوي فقط (الرياضة) والمنسقون (للضرورة)
  function renderRoles() {
    const box = $('#roleList'); if (!box) return;
    const man = new Set(db.settings.manualOnly || []), co = new Set(db.settings.coords || []);
    const names = ids => ids.length ? ids.map(id => `<span class="rn">${esc(nm(id).replace(/^أ\.\s*/, ''))}</span>`).join('') : '<span class="muted">لا أحد</span>';
    const sups = Object.keys(db.settings.supervise || {}).filter(id => supOf(id).length && byId[id]);
    $('#rolesSum').innerHTML = `
      <div class="rule"><i class="r-nc">⛔</i><div><b>مستثنى من التأمين نهائيًا</b><small>لظرف صحي — ما يدخل التأمين ولا المراقبة أبدًا</small><div class="rns">${names([...NO_COVER].filter(id => byId[id]))}</div></div></div>
      <div class="rule"><i class="r-man">✋</i><div><b>يدوي فقط (التربية الرياضية)</b><small>ما ينختارون تلقائيًا ولا بعد اعتذار أحد — الإدارة تختارهم بنفسها من «تغيير» إذا بغت</small><div class="rns">${names([...man])}</div></div></div>
      <div class="rule"><i class="r-co">⚠</i><div><b>المنسقون والمعلمون الأوائل — للضرورة فقط</b><small>يُجرَّب كل المعلمين قبلهم، ولو اضطر البرنامج يعطيهم تطلع علامة برتقالية</small><div class="rns">${names([...co])}</div></div></div>
      <div class="rule"><i class="r-co">📚</i><div><b>أصحاب النصاب العالي (19 و20 حصة) — للضرورة فقط، ومن قسمهم</b><small>ما يأمّنون إلا إذا ما فيه غيرهم، وإذا اضطر البرنامج يختار من نفس قسم الغائب أول، ومن خارج القسم آخر شي مع تنبيه</small><div class="rns">${names(T.filter(t => (t.total || 0) >= HEAVY && !NO_COVER.has(t.id) && !(db.settings.manualOnly || []).includes(t.id)).map(t => t.id))}</div></div></div>
      <div class="rule"><i class="r-nc">🎯</i><div><b>تأمين في صفوف محددة فقط</b><small>أ. طلال سعود: السادس والأول إعدادي وثاني إعدادي ٤ فقط — ما ينعرض في ثاني إعدادي ١ و٢ و٣ ولا الثالث إعدادي، لا تلقائي ولا يدوي</small></div></div>
      <div class="rule"><i class="r-co">④</i><div><b>4 حصص في اليوم حد أقصى</b><small>اللي عنده 3 حصص ياخذ الرابعة تأمين عادي، واللي عنده 4 حصص (مع تأميناته) ما ياخذ خامسة أبد — لا تلقائي ولا يدوي</small></div></div>
      <div class="rule"><i class="r-co">٢</i><div><b>معلمو التربية الإسلامية — حصتين تأمين بالأسبوع، وفوقها للضرورة فقط</b><small>بعد حصتين في الأسبوع (الأحد–الخميس) ما ينختار إلا إذا ما فيه غيره، مع علامة برتقالية</small></div></div>
      <div class="rule"><i class="r-sup">١</i><div><b>المشرفون — تأمين واحد بالأسبوع كحد أقصى</b><small>وفي صفوف إشرافهم فقط؛ بعد التأمين الأول ما ينختارون لين الأسبوع الجاي</small></div></div>
      <div class="rule"><i class="r-sup">👁</i><div><b>المشرفون — صفوف إشرافهم فقط</b><small>ما يأمّنون إلا صفوف المراحل اللي يشرفون عليها (وتتعدّل من «المعلمون»)</small><div class="rns">${sups.map(id => `<span class="rn">${esc(nm(id).replace(/^أ\.\s*/, ''))} <small>${esc(supLabel(id))}</small></span>`).join('') || '<span class="muted">لا أحد</span>'}</div></div></div>
      <div class="rule"><i class="r-gen">١</i><div><b>تأمين واحد باليوم للمعلم</b><small>الثاني للضرورة فقط مع تنبيه، والثالث ممنوع نهائيًا (يروح للإدارة)</small></div></div>
      <div class="rule"><i class="r-gen">☕</i><div><b>مراقبة الفسحة</b><small>ما تُعطى لمن عنده حصة قبل الفسحة أو بعدها مباشرة</small></div></div>
      <div class="rule"><i class="r-gen">⚖</i><div><b>القسم أولًا ثم العدل</b><small>نفس قسم الغائب أولًا، ثم الأقل تأمينًا في السجل، ثم الأخف حصصًا في ذلك اليوم</small></div></div>`;
    box.innerHTML = deptOrder.map(dep => `<div class="dept"><h3>${esc(dep)}</h3><div class="chips">${T.filter(t => t.dept === dep).map(t => {
      const st = NO_COVER.has(t.id) ? 'nc' : man.has(t.id) ? 'man' : co.has(t.id) ? 'co' : '';
      const lbl = { nc: 'مستثنى', man: 'يدوي فقط', co: 'منسق — للضرورة' }[st] || '';
      return `<button class="chip role ${st}" data-role="${t.id}" ${st === 'nc' ? 'disabled' : ''}>${esc(t.name)}${lbl ? ` <span class="tag">${lbl}</span>` : ''}</button>`;
    }).join('')}</div></div>`).join('');
  }
  document.addEventListener('click', async e => {
    if (!e.target.closest('#btnRolesReset')) return;
    const nl = ids => ids.map(nm).join('، ');
    if (!(await ask(`متأكد تريد إرجاع القائمة المعتمدة؟\nالمنسقون: ${nl(defaults().settings.coords)}\nيدوي فقط: ${nl(defaults().settings.manualOnly)}`, 'نعم، أرجعها'))) return;
    db.settings.coords = defaults().settings.coords; db.settings.manualOnly = defaults().settings.manualOnly;
    persist(); cloudConfig(); renderRoles(); recompute(); toast('رجعت القائمة المعتمدة');
  });
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-role]'); if (!b) return;
    const id = b.dataset.role, s = db.settings;
    const man = new Set(s.manualOnly || []), co = new Set(s.coords || []);
    const ST = { n: 'عادي (يدخل التأمين التلقائي)', c: 'منسق — للضرورة فقط', m: 'يدوي فقط (ما ينختار تلقائيًا)' };
    const from = co.has(id) ? 'c' : man.has(id) ? 'm' : 'n', to = { n: 'c', c: 'm', m: 'n' }[from];
    if (!(await ask(`متأكد تريد تحويل ${nm(id)}\nمن: ${ST[from]}\nإلى: ${ST[to]}؟`, 'نعم، حوّله'))) return;
    // عادي ← منسق ← يدوي فقط ← عادي
    if (co.has(id)) { co.delete(id); man.add(id); } else if (man.has(id)) man.delete(id); else co.add(id);
    s.manualOnly = [...man]; s.coords = [...co]; persist(); cloudConfig();
    renderRoles(); recompute(); toast(`${nm(id)}: ${co.has(id) ? 'منسق — للضرورة فقط' : man.has(id) ? 'يدوي فقط' : 'عادي'}`);
  });

  // ---------------- الأحداث ----------------
  function showTab(name) {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === name));
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + name));
    $('#dateArea').hidden = !(name === 'today' || name === 'swaps' || name === 'app');
    document.dispatchEvent(new CustomEvent('apt:tab', { detail: name }));
    if (name === 'stats') renderStats();
    if (name === 'teachers') renderTeachers();
    if (name === 'settings') renderSettings();
    if (name === 'today' || name === 'swaps') renderAll();
    try { localStorage.setItem(STORE + '-tab', name); } catch (e) { }
  }
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));

  $('#dateInput').addEventListener('change', e => { if (e.target.value) { swDraft = newDraft(); loadDate(e.target.value); } });
  $('#absSearch').addEventListener('input', renderAbsList);

  const afterChange = () => { recompute(); renderAll(); };
  $('#absList').addEventListener('click', e => {
    const b = e.target.closest('[data-abs]'); if (!b) return;
    const id = b.dataset.abs;
    if (state.absent[id]) delete state.absent[id];
    else {
      const ctx = context();
      state.absent[id] = dayCells(ctx, id).filter(x => coverable(x.cell)).map(x => x.s);
      state.swaps = state.swaps.filter(sw => sw.a !== id); // الغياب يلغي طلب التبديل
    }
    afterChange();
  });
  $('#absSlots').addEventListener('click', e => {
    const p = e.target.closest('[data-pill]'), all = e.target.closest('[data-all]'), rm = e.target.closest('[data-rm]');
    if (p) {
      const arr = state.absent[p.dataset.pill], s = p.dataset.s;
      state.absent[p.dataset.pill] = arr.includes(s) ? arr.filter(x => x !== s) : [...arr, s];
    } else if (all) state.absent[all.dataset.all] = dayCells(context(), all.dataset.all).filter(x => coverable(x.cell)).map(x => x.s);
    else if (rm) delete state.absent[rm.dataset.rm];
    else return;
    afterChange();
  });

  $('#btnRedistribute').addEventListener('click', async () => { if (!(await ask('متأكد تريد إعادة التوزيع؟\nكل اختياراتك اليدوية في هذا اليوم تنلغي، والبرنامج يوزّع من جديد.', 'نعم، أعد التوزيع'))) return; recompute(true); renderAll(); toast('تمت إعادة التوزيع'); });
  $('#resTable').addEventListener('click', e => { const b = e.target.closest('[data-chg]'); if (b) openPick(+b.dataset.chg); });
  $('#pickModal').addEventListener('click', async e => {
    if (e.target.id === 'pickModal' || e.target.closest('[data-pkclose]')) return closePick();
    if (e.target.closest('[data-pkall]')) { pickAll = true; return renderPick(); }
    const r = state.rows[pickRow]; if (!r) return;
    const pk = e.target.closest('[data-pk]');
    if (pk) {
      const c = candidates(r, state.rows, historyCounts(date), context()).find(x => x.t.id === pk.dataset.pk);
      if (c && c.dh && !(await ask(`تأكيد: ${nm(c.t.id)} عنده ${arNum(c.load + c.nAll)} حصص اليوم.\nمتأكد تعطيه تأمين الحصة ${slotPlain(r.slot, r.c).name}؟`, 'نعم، أعطه'))) return;
      r.sub = pk.dataset.pk; r.m = true; commit(); renderResults(); closePick(); toast(`المؤمّن: ${nm(r.sub)}`); return;
    }
    if (e.target.closest('#pkNone')) { if (!(await ask(`متأكد تريد ترك الحصة ${slotPlain(r.slot, r.c).name} بدل ${nm(r.absent)} بدون تأمين؟\n(${nm(r.sub)} ينشال منها)`, 'نعم، بدون تأمين'))) return; r.sub = ''; r.m = true; commit(); renderResults(); renderPick(); return; }
    if (e.target.closest('#pkRefuse')) {
      if (!(await ask(`متأكد إن ${nm(r.sub)} اعتذر عن الحصة ${slotPlain(r.slot, r.c).name}؟\nبتنتقل للمعلم اللي بعده تلقائيًا.`, 'نعم، اعتذر'))) return;
      r.refused = [...(r.refused || []), r.sub]; r.m = false;
      assignOne(r, state.rows, historyCounts(date), context());
      commit(); renderResults(); renderPick();
      toast(isE(r.sub) ? `ما فيه معلم متاح — انتقلت للإدارة: ${nm(r.sub)}` : r.sub ? `تم التحويل إلى ${nm(r.sub)}` : 'ما فيه أحد متاح لهالحصة');
    }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#pickModal').hidden) closePick(); });
  $('#daySum').addEventListener('click', e => {
    const g = e.target.closest('[data-go]'); if (!g) return;
    const el = document.getElementById(g.dataset.go); if (el && !el.hidden) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-mode]'); if (!b) return;
    if ((db.settings[b.dataset.key] || (b.dataset.key === 'chainMode' ? 'manual' : '')) === b.dataset.mode) return;
    if (b.dataset.key === 'chainMode') {
      const M = { off: ['موقوف', 'ما يطلع زر البحث ولا يرتّب النظام أي تبديل متسلسل.'], manual: ['يدوي', 'يطلع لك زر «🔗 ابحث عن تبديل متسلسل» تحت الحصة اللي ما لها تبديل مباشر، وتختار أنت.'], auto: ['تلقائي قبل التأمين', 'الحصة اللي ما لها تبديل مباشر يرتّب لها النظام أقصر تبديل متسلسل بنفسه، وإذا ما فيه تروح للتأمين. تقدر تلغيه أو تغيّره.'] }[b.dataset.mode];
      if (!(await ask(`تحويل التبديل المتسلسل إلى «${M[0]}»؟\n${M[1]}`, 'نعم، حوّل'))) return;
      db.settings.chainMode = b.dataset.mode; persist(); cloudConfig();
      recompute(); renderAll(); renderModes(); toast(`التبديل المتسلسل: ${M[0]}`); return;
    }
    const what = b.dataset.key === 'coverMode' ? 'التأمين' : 'التبديل';
    if (!(await ask(b.dataset.mode === 'manual' ? `متأكد تريد تحويل ${what} إلى «يدوي»؟\nالتوزيع التلقائي ينشال، وتختار أنت لكل حصة.` : `متأكد تريد تحويل ${what} إلى «تلقائي»؟\nالبرنامج يوزّع الحصص اللي ما اخترتها بنفسك.`, 'نعم، حوّل'))) return;
    db.settings[b.dataset.key] = b.dataset.mode; persist(); cloudConfig();
    recompute(); renderAll(); renderModes();
    toast(b.dataset.mode === 'manual' ? 'صار الاختيار يدوي — اختر من المرتّبين' : 'صار التوزيع تلقائي');
  });
  if (!claudeHost) { $('#btnPrint').hidden = false; $('#btnSwapPrint').hidden = false; }
  $('#btnPrint').addEventListener('click', () => printDay(date, state));
  $('#btnPdf').addEventListener('click', e => pdfDay(date, state, e.currentTarget));

  // التبديل
  $('#swTeacher').addEventListener('change', e => { swDraft = newDraft(e.target.value, swDraft.mode); renderSwapForm(); });
  $('#swModeWrap').addEventListener('click', e => {
    const m = e.target.closest('[data-swm]'), pk = e.target.closest('[data-swpk]');
    if (m) { swDraft.mode = m.dataset.swm; renderSwapForm(); }
    else if (pk) { const s = pk.dataset.swpk; swDraft.picks = swDraft.picks.includes(s) ? swDraft.picks.filter(x => x !== s) : [...swDraft.picks, s]; renderSwapForm(); }
  });
  $('#swFrom').addEventListener('change', e => { swDraft.from = e.target.value; renderSwapForm(); });
  $('#swTo').addEventListener('change', e => { swDraft.to = e.target.value; renderSwapForm(); });
  $('#btnSwap').addEventListener('click', () => {
    const slots = swSlots(); if (!swDraft.a || !slots.length) return;
    const ctx = context();
    const items = slots.map(s => { const c = ctx.cell(swDraft.a, s); return { s, c: c.c, t: c.t, b: '', s2: '', t2: '' }; });
    if (swDraft.mode === 'pick') state.swaps.push({ a: swDraft.a, mode: 'pick', stay: true, slots, reason: $('#swReason').value.trim(), items });
    else state.swaps.push({ a: swDraft.a, mode: 'from', from: swDraft.from, to: swDraft.to, win: swWindow(), reason: $('#swReason').value.trim(), items });
    swDraft = newDraft('', swDraft.mode); $('#swReason').value = '';
    afterChange();
    const sw = state.swaps[state.swaps.length - 1];
    const ok = sw.items.filter(it => it.b).length;
    toast(ok === sw.items.length ? `تم ترتيب ${arNum(ok)} تبديل` : `تبدّل ${arNum(ok)} من ${arNum(sw.items.length)} — الباقي دخل جدول التأمين`);
  });
  $('#swapList').addEventListener('change', e => {
    const sel = e.target.closest('select[data-sw]'); if (!sel) return;
    const it = state.swaps[+sel.dataset.sw].items[+sel.dataset.it];
    if (sel.value === '__cover') Object.assign(it, { b: '', s2: '', t2: '', m: true, none: true });
    else if (sel.value) { const [b, s2] = sel.value.split('|'); Object.assign(it, { b, s2, m: true, none: false }); }
    else if (db.settings.swapMode === 'manual') Object.assign(it, { b: '', s2: '', t2: '', m: false, none: false });
    else Object.assign(it, { b: '', s2: '', t2: '', m: true, none: true });
    afterChange();
  });
  $('#setChainMax').addEventListener('change', e => { db.settings.chainMax = +e.target.value; persist(); cloudConfig(); recompute(); renderAll(); toast(`حد التبديل المتسلسل: ${arNum(+e.target.value)} تحريكات`); });
  $('#btnSwapPdf').addEventListener('click', e => pdfDay(date, state, e.currentTarget, 'swap'));
  $('#btnSwapPrint').addEventListener('click', () => printDay(date, state, 'swap'));
  $('#swapList').addEventListener('click', async e => {
    const cf = e.target.closest('[data-chfind]'), cd = e.target.closest('[data-chdrop]'), ca = e.target.closest('[data-chapply]');
    if (cd) { if (!(await ask('إلغاء التبديل المتسلسل؟ الحصة الأصلية تروح لجدول التأمين، وكل المعلمين في السلسلة ينلغى عنهم بعد الإرسال.', 'نعم، ألغه'))) return; dropChain(cd.dataset.chdrop, true); afterChange(); return; }
    if (cf) {
      const [si, ii] = cf.dataset.chfind.split('|').map(Number), sw = state.swaps[si], it = sw.items[ii];
      const box = document.getElementById(`chp-${si}-${ii}`); if (!box) return;
      const t0 = performance.now();
      const list = findChains(sw, [it]).filter(c => c.moves.length > 1).slice(0, 3);
      chainCache = { si, ii, list };
      box.innerHTML = list.length ? `<p class="hint">أفضل ${arNum(list.length)} ${list.length === 1 ? 'سلسلة' : 'سلاسل'} من الجدول (الأقل تحريكات أول):</p>` + list.map((c, k) => `<div class="ch-opt"><div class="ch-h"><b>${RANK[k]}: ${arNum(c.moves.length)} تحريكات</b><button class="btn sm primary" data-chapply="${k}">✓ اعتمد هذي</button></div>${chainHTML(c)}</div>`).join('')
        : `<p class="sw-why">ما فيه حتى تبديل متسلسل لين ${arNum(chainMax())} تحريكات — الحصة تظل في التأمين.</p>`;
      console.log('chain search ms', Math.round(performance.now() - t0));
      return;
    }
    if (ca && chainCache) {
      const { si, ii, list } = chainCache, sw = state.swaps[si], it = sw && sw.items[ii], ch = list[+ca.dataset.chapply];
      if (!it || !ch) return;
      applyChain(sw, [it], ch, true); chainCache = null; afterChange();
      toast(`🔗 تم ترتيب تبديل متسلسل (${arNum(ch.moves.length)} تحريكات) — يوصل المعلمين بعد «إرسال للمعلمين»`);
      return;
    }
    const p = e.target.closest('[data-swpick]');
    if (p) {
      const [si, ii] = p.dataset.swpick.split('|').map(Number), it = state.swaps[si].items[ii];
      const [b, s2] = p.dataset.v.split('|');
      Object.assign(it, { b, s2, m: true, none: false });
      afterChange(); return;
    }
    const d = e.target.closest('[data-swdel]'); if (!d) return;
    const sw = state.swaps[+d.dataset.swdel];
    if (!(await ask(`إلغاء طلب ${nm(sw.a)}؟`, 'إلغاء الطلب'))) return;
    sw.items.forEach(i => { if (i.chain) dropChain(i.chain, false); });
    state.swaps = state.swaps.filter(x => x !== sw);
    afterChange();
  });

  $('#statsSort').addEventListener('change', renderStats);
  $('#historyList').addEventListener('click', async e => {
    const o = e.target.closest('[data-open]'), p = e.target.closest('[data-hpdf]'), ps = e.target.closest('[data-hspdf]'), d = e.target.closest('[data-del]');
    if (o) { loadDate(o.dataset.open); showTab('today'); }
    if (p) pdfDay(p.dataset.hpdf, db.history[p.dataset.hpdf], p);
    if (ps) pdfDay(ps.dataset.hspdf, db.history[ps.dataset.hspdf], ps, 'swap');
    if (d && await ask(`حذف يوم ${fmtG(d.dataset.del)} من السجل؟`, 'حذف')) {
      delete db.history[d.dataset.del]; persist(); cloudDay(d.dataset.del);
      if (d.dataset.del === date) state = emptyDay();
      renderStats();
    }
  });

  $('#tSearch').addEventListener('input', renderTeachers);
  $('#teacherList').addEventListener('change', e => {
    const g = e.target.closest('[data-supg]'), c = e.target.closest('[data-supc]');
    if (!g && !c) return;
    const id = (g || c).dataset.supg || (g || c).dataset.supc;
    let list = supOf(id).slice();
    if (g) { const codes = ALL_CODES.filter(x => x.slice(1) === g.dataset.g); list = g.checked ? [...list, ...codes] : list.filter(x => !codes.includes(x)); }
    else list = c.checked ? [...list, c.dataset.c] : list.filter(x => x !== c.dataset.c);
    setSup(id, list); renderTeachers();
  });
  $('#teacherList').addEventListener('click', e => {
    const dt = e.target.closest('[data-tday]'), rel = e.target.closest('[data-rel]'), tt = e.target.closest('[data-tt]'), sp = e.target.closest('[data-sup]');
    if (sp) { openSup.has(sp.dataset.sup) ? openSup.delete(sp.dataset.sup) : openSup.add(sp.dataset.sup); renderTeachers(); return; }
    if (dt) {
      const t = byId[dt.dataset.tday], a = { ...availOf(t) }, d = +dt.dataset.d;
      a.days = a.days.includes(d) ? a.days.filter(x => x !== d) : [...a.days, d].sort();
      db.avail[t.id] = a; persist(); cloudConfig();
    } else if (rel) {
      const t = byId[rel.dataset.rel], a = { ...availOf(t) };
      a.released = !a.released; db.avail[t.id] = a; persist(); cloudConfig();
    } else if (tt) { openTT.has(tt.dataset.tt) ? openTT.delete(tt.dataset.tt) : openTT.add(tt.dataset.tt); }
    else return;
    renderTeachers();
  });

  const bindSetting = (sel, key, fn) => $(sel).addEventListener('change', e => { db.settings[key] = fn(e.target); persist(); cloudConfig(); });
  bindSetting('#setPrincipal', 'principal', el => el.value.trim());
  bindSetting('#setAssistant', 'assistant', el => el.value.trim());
  bindSetting('#setMax', 'maxPerDay', el => +el.value);
  bindSetting('#setDept', 'deptFirst', el => el.checked);
  bindSetting('#setBreak', 'coverBreak', el => el.checked);
  bindSetting('#setConsec', 'avoidConsec', el => el.checked);
  bindSetting('#setEmg', 'emergency', el => el.value);

  $('#btnExport').addEventListener('click', () => saveFile(`تأمين-نسخة-${isoOf(new Date())}.json`, new Blob([JSON.stringify(db, null, 1)], { type: 'application/json' }), `taameen-backup-${isoOf(new Date())}.json`));
  $('#fileImport').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    e.target.value = '';
    try {
      const data = JSON.parse(await f.text());
      if (!data.history || !data.settings) throw new Error('bad');
      if (!(await ask('استرجاع النسخة سيستبدل البيانات الحالية. متأكد؟', 'استرجاع'))) return;
      db = { ...defaults(), ...data, settings: { ...defaults().settings, ...data.settings } };
      if (data.drafts) { Object.assign(db.history, data.drafts); delete db.drafts; }
      const old = Object.keys(JSON.parse(localStorage.getItem(STORE) || '{}').history || {});
      persist(); cloudConfig(); old.forEach(iso => { if (!db.history[iso]) cloudWrite(`days/${iso}`, null); }); Object.keys(db.history).forEach(cloudDay);
      renderSettings(); loadDate(date); toast('تم الاسترجاع');
    } catch (err) { toast('الملف غير صالح'); }
  });
  $('#btnReset').addEventListener('click', async () => {
    if (!(await ask('مسح كل سجل التأمين والإحصائيات؟ (الإعدادات تبقى)', 'مسح'))) return;
    const gone = Object.keys(db.history); db.history = {}; persist(); gone.forEach(iso => cloudWrite(`days/${iso}`, null)); loadDate(date); toast('تم مسح السجل');
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) $('#modalNo').click(); });

  // ---------------- واجهة للتطبيق الثلاثي (sync-admin.js) ----------------
  window.APT = {
    T, byId, nm, isE, DAYS, slotPlain, supOf, supAllows, classOk, supLabel, BREAK_GRADES, weekdayName, fmtG, fmtH, isoOf, toast, ask, esc,
    get date() { return date; },
    locked(iso) { return !!LOCK[iso || date]; },
    get state() { return state; },
    get settings() { return db.settings; },
    refreshSum() { if (D() !== -1) renderSummary(); },
    saveSettings() { persist(); cloudConfig(); },
    // البدلاء بالترتيب لصف تأمين (بدون اللي عندهم الحد اليومي)
    ranked(row) { return candidates(row, state.rows, historyCounts(date), context()).filter(c => !c.man).map(c => c.t.id); },
    // اللي كمّلوا حدّهم الأسبوعي: ما ينعرضون تلقائي، بس المدير المساعد يقدر يسندهم يدوي
    rankedCap(row) { return candidates(row, state.rows, historyCounts(date), context()).filter(c => c.capW && !(db.settings.manualOnly || []).includes(c.t.id)).map(c => [c.t.id, c.wkn]); },
    // طلب تبديل من معلم (من التطبيق): يرتّبه تلقائيًا بنفس قواعد التبديل، ويفضّل الزميل المقترح إن أمكن
    swapRequest(iso, a, slots, reason, prefer, want) {
      if (iso !== date) { $('#dateInput').value = iso; swDraft = newDraft(); loadDate(iso); }
      if (D() === -1) return { err: 'هذا اليوم ما فيه دوام.' };
      // عنده تبديل من قبل في نفس اليوم؟ الطلب الجديد ينضاف، بس الحصص اللي عليها تبديل ما تتلخبط
      const before = new Set(state.swaps.filter(x => x.a === a).flatMap(x => x.items.map(i => i.s)));
      const ctx = context();
      // الغياب الجزئي (بعض الحصص): يقدر يبدّل في الحصص اللي هو موجود فيها
      if (ctx.absentSet.has(a) && !ctx.partAbs(a)) return { err: `${nm(a)} مسجّل غائب في هذا اليوم.` };
      const absS = state.absent[a] || [];
      const own = slots.filter(x => { const c = ctx.cell(a, x); return c && !NON_TEACHING.has(c.t) && !before.has(x) && !absS.includes(x); });
      if (!own.length && slots.some(x => before.has(x))) return { err: `الحصص المطلوبة (${slots.map(x => SLOT_NAME[x]).join('، ')}) عليها تبديل معتمد من قبل لـ ${nm(a)} — عدّله من «التبديل والاستئذان».` };
      if (!own.length) return { err: `${nm(a)} ما عنده حصص تدريس في الحصص المطلوبة (${slots.map(x => SLOT_NAME[x]).join('، ')}).` };
      const items = own.map(x => { const c = ctx.cell(a, x); return { s: x, c: c.c, t: c.t, b: '', s2: '', t2: '' }; });
      const reorder = Object.entries(want || {}).some(([k, w]) => own.includes(k) && own.includes(w));
      if (reorder) items.forEach(i => { if (want[i.s] && own.includes(want[i.s])) i.flip = true; });
      const sw = { a, mode: 'pick', slots: own, reason: (reorder ? 'قلب حصتين — ' : '') + 'طلب المعلم: ' + reason, items, req: true, reorder };
      state.swaps.push(sw);
      const hist = historyCounts(date), pref = (prefer || '').replace(/^أ\.?\s*/, '').trim();
      const used = new Set();
      for (const it of items) {
        const opts = swapOptions(sw, it, hist).filter(o => !o.covering && !used.has(o.b + '|' + o.s2));
        const w = want && want[it.s];
        // الأولوية: الحصة البديلة اللي اختارها المعلم (ومع الزميل المقترح لو أمكن)
        const best = (w && pref && opts.find(o => o.s2 === w && nm(o.b).includes(pref))) || (w && opts.find(o => o.s2 === w)) || (pref && opts.find(o => nm(o.b).includes(pref))) || opts[0];
        if (best && w && best.s2 !== w) it.wantMiss = w;
        if (best) { Object.assign(it, { b: best.b, s2: best.s2, t2: best.t2, m: true, none: false }); used.add(best.b + '|' + best.s2); }
      }
      // ما تيسّر مباشر والتبديل المتسلسل مفعّل: نجرّب سلسلة (2–4 تحريكات) قبل التأمين
      let chained = 0;
      // قلب حصتين لازم يكون بالضبط: صف هذي يروح لوقت تلك والعكس — غير كذا ما نعتبره نجح
      if (reorder) sw.items.forEach(it => { if (it.b && want[it.s] && own.includes(want[it.s]) && it.s2 !== want[it.s]) Object.assign(it, { b: '', s2: '', t2: '', m: false }); });
      if (reorder && sw.items.some(it => !it.b && want[it.s] && own.includes(want[it.s]))) sw.items.forEach(it => { if (want[it.s] && own.includes(want[it.s])) Object.assign(it, { b: '', s2: '', t2: '', m: false }); });
      if (chainMode() !== 'off') {
        if (reorder && sw.items.some(it => !it.b)) {
          const ks = Object.keys(want).filter(k => own.includes(k) && own.includes(want[k]));
          const its = sw.items.filter(i => ks.includes(i.s));
          its.forEach(i => Object.assign(i, { b: '', s2: '', t2: '', m: false }));
          const ch = findChains(sw, its, { want: Object.fromEntries(its.map(i => [i.s, want[i.s]])), force: true })[0];
          if (ch) { applyChain(sw, its, ch, true); chained = ch.moves.length; }
        } else if (!reorder) for (const it of sw.items.filter(i => !i.b)) {
          const ch = findChains(sw, [Object.assign(it, { want: (want && want[it.s]) || undefined })])[0];
          delete it.want;
          if (ch && ch.moves.length > 1) { applyChain(sw, [it], ch, true); chained = Math.max(chained, ch.moves.length); }
        }
      }
      // قلب حصتين: لازم ينجح كامل، وإلا ما نطبّق نصه (عشان ما يصير عند المعلم صفين بنفس الوقت)
      if (reorder && sw.items.some(it => !it.b)) {
        state.swaps = state.swaps.filter(x => x !== sw); afterChange();
        return { err: `ما تيسّر قلب الحصص لـ ${nm(a)}: ما فيه زميل يدرّس نفس الصف ويقدر يتبادل في الوقت المطلوب لكل الحصص${chainMode() === 'off' ? ' (التبديل المتسلسل موقوف من الإعدادات)' : '، ولا حتى بتبديل متسلسل'}. تقدر ترتبه بنفسك أو تعتذر عن الطلب.` };
      }
      // تعذّر التبديل: الحصة تتأمّن (للضرورة) حتى لو وضع الاختيار يدوي — ما تظل الحصة بدون أحد
      sw.items.forEach(it => { if (!it.b) Object.assign(it, { b: '', s2: '', t2: '', none: true }); });
      afterChange();
      const uncovered = [];
      const res = sw.items.map(it => {
        if (it.b && it.chain) return { ok: true, chain: true, txt: `حصتك ${SLOT_NAME[it.s]} (${it.c}) يدخلها ${nm(it.b)}، وتدخل أنت حصته ${SLOT_NAME[it.s2]} — ضمن تبديل متسلسل (${arNum(chainItems(it.chain).length)} تحريكات بين الزملاء)` };
        if (it.b) return { ok: true, txt: `حصتك ${SLOT_NAME[it.s]} (${it.c}) يدخلها ${nm(it.b)}، وتدخل أنت حصته ${SLOT_NAME[it.s2]}${it.wantMiss ? ` (ما تيسّر تبديل في ${SLOT_NAME[it.wantMiss]} اللي طلبتها)` : ''}` };
        const r = state.rows.find(x => x.absent === a && x.slot === it.s);
        if (r && r.sub && !isE(r.sub)) return { ok: true, cover: true, txt: `حصتك ${SLOT_NAME[it.s]} (${it.c}): ما تيسّر تبديل، فيؤمّنها ${nm(r.sub)}` };
        if (r && r.sub) return { ok: true, cover: true, txt: `حصتك ${SLOT_NAME[it.s]} (${it.c}): ما تيسّر تبديل، وتؤمّنها الإدارة (${r.sub.slice(2)})` };
        uncovered.push(`${SLOT_NAME[it.s]} (${it.c})`);
        return { ok: false, txt: `حصتك ${SLOT_NAME[it.s]} (${it.c}): ما تيسّر تبديل ولا تأمين للحين — الإدارة بترتّبها وتبلّغك` };
      });
      const skipped = slots.filter(x => !own.includes(x)).map(x => SLOT_NAME[x]);
      return { result: res, skipped, uncovered, chained };
    },
    // طلب تأمين حصص (غياب بعذر رسمي) من التطبيق: يسجّل المعلم غائبًا في حصصه المطلوبة ويوزّع التأمين بنفس القواعد
    absenceRequest(iso, a, slots, full) {
      if (!byId[a]) return { err: 'المعلم غير موجود في الجدول.' };
      if (iso !== date) { $('#dateInput').value = iso; swDraft = newDraft(); loadDate(iso); }
      if (D() === -1) return { err: 'هذا اليوم ما فيه دوام.' };
      const ctx = context();
      const cells = dayCells(ctx, a).filter(x => coverable(x.cell)).map(x => x.s);
      const own = full ? cells : cells.filter(x => slots.includes(x));
      if (!own.length) return { err: `${nm(a)} ما عنده حصص تحتاج تأمين في هذا اليوم.` };
      state.absent[a] = [...new Set([...(state.absent[a] || []), ...own])];
      // الغياب الجزئي ما يلغي تبديلاته في الحصص اللي هو موجود فيها
      state.swaps = state.swaps.filter(sw => sw.a !== a || (!full && !sw.items.some(i => state.absent[a].includes(i.s))));
      afterChange(); commit();
      const rows = state.rows.filter(r => r.absent === a);
      return { n: rows.length, covered: rows.filter(r => r.sub).length };
    },
    // ملخص اليوم لقروب الواتساب: الأسماء بالحصص بدون أسماء الغائبين
    groupText() {
      if (D() === -1) return '';
      const nmS = id => 'أ. ' + nm(id).replace(/^أ\.\s*/, '');
      const rows = [...state.rows].filter(r => r.sub).sort((a, b) => slotIdx(a.slot) - slotIdx(b.slot));
      const cov = rows.filter(r => !BREAKS.has(r.slot)).map(r => `▫️ الحصة ${SLOT_NAME[r.slot] || r.slot} (${r.c}) ← ${nmS(r.sub)}`);
      const brk = rows.filter(r => BREAKS.has(r.slot)).map(r => `▫️ ${SLOT_NAME[r.slot] || r.slot}${r.c ? ' (' + r.c + ')' : ''} ← ${nmS(r.sub)}`);
      const sw = [];
      state.swaps.forEach(x => x.items.filter(it => it.b && it.s2).forEach(it => sw.push(`▫️ الحصة ${SLOT_NAME[it.s]} (${it.c}) ← ${nmS(it.b)}\n      ويدخل ${nmS(x.a)} بدله حصته ${SLOT_NAME[it.s2]}`)));
      if (!cov.length && !brk.length && !sw.length) return '';
      const L = '━━━━━━━━━━━━';
      const parts = [`*🛡️ التأمين والتبديل*`, `*${weekdayName(date)} ${fmtG(date)}*`, L];
      if (cov.length) parts.push(`*📌 تأمين الحصص*`, ...cov, '');
      if (brk.length) parts.push(`*☕ مراقبة الفسحة*`, ...brk, '');
      if (sw.length) parts.push(`*⇄ تبديل الحصص*`, ...sw, '');
      // اليوم المقفول ما انرسل للتطبيق، فما نطلب منهم يضغطون «استلمت»
      if (LOCK[date] && !(db.settings.sentDays || {})[date]) parts.push(L, `شاكرين تعاونكم 🌷`);
      else parts.push(L, `📲 فضلًا افتح التطبيق واضغط *«استلمت التكليف»*`, `https://ap-taameen.web.app/app/`, '', `شاكرين تعاونكم 🌷`);
      return parts.join('\n');
    },
    dayHeavyAssigned() {
      if (D() === -1) return [];
      const ctx = context(), out = [];
      state.rows.forEach(r => { if (!r.sub || isE(r.sub)) return; const n = taughtToday(ctx, r.sub); if (n >= DAY_HEAVY) out.push(`• ${nm(r.sub)} — عنده ${arNum(n)} حصص، ويأمّن ${slotPlain(r.slot, r.c).name} (${r.c || ''})`); });
      return out;
    },
    openSwap() { document.querySelector('.tab[data-tab="swaps"]').click(); },
    // حصص السلسلة ما لها احتياط: لو انرفضت حلقة، السلسلة كلها تنحل (ما يصير عند أحد صفين بنفس الوقت)
    swapRanked(sw, it) { if (it.chain) return []; return swapOptions(sw, it, historyCounts(date)).filter(o => !o.covering).map(o => ({ b: o.b, s2: o.s2, t2: o.t2 })); },
    chainInfo,
    // يطبّق رد معلم: اعتذار (يضاف للمعتذرين) والبديل الجديد اللي اختاره التطبيق
    applyRefusal(iso, key, refused, next, sig) {
      if (iso !== date) return false;
      let changed = false;
      if (key.kind === 'swap') {
        const sw = state.swaps.find(x => x.a === key.absent && x.items.some(i => i.s === key.slot)); const it = sw && sw.items.find(x => x.s === key.slot);
        if (!it) return false;
        // حلقة من تبديل متسلسل انرفضت: السلسلة كلها تنحل والحصة الأصلية تروح للتأمين (المدير المساعد يشوفها في شريط التغييرات)
        if (it.chain && refused.includes(it.b)) { dropChain(it.chain, true); recompute(); renderAll(); return true; }
        if (sig && it.ds === sig && (it.b || '') === ((next && next.b) || '')) return false;
        if (sig) { it.ds = sig; changed = true; }
        if (next && next.b && (it.b !== next.b || it.s2 !== next.s2)) { Object.assign(it, { b: next.b, s2: next.s2, t2: next.t2 || '', m: true, none: false }); changed = true; }
        if (!next && it.b && refused.includes(it.b)) { Object.assign(it, { b: '', s2: '', t2: '', m: false, none: true }); changed = true; }
      } else {
        const r = state.rows.find(x => x.absent === key.absent && x.slot === key.slot); if (!r) return false;
        if (sig && r.ds === sig && (r.sub || '') === (next || '')) return false;
        if (sig) { r.ds = sig; changed = true; }
        const merged = [...new Set(refused)];
        if (JSON.stringify(merged) !== JSON.stringify(r.refused || [])) { r.refused = merged; changed = true; }
        if (next && r.sub !== next) { r.sub = next; r.m = true; changed = true; }
        if (!next && r.sub && merged.includes(r.sub)) { r.sub = ''; r.m = false; changed = true; }
      }
      if (changed) { recompute(); renderAll(); }
      return changed;
    }
  };

  // ---------------- البداية ----------------
  renderHeroDate();
  startCloud();
  renderSettings();
  const start = new Date();
  while (start.getDay() > 4) start.setDate(start.getDate() + 1);
  loadDate(isoOf(start));
  try {
    const tab = localStorage.getItem(STORE + '-tab');
    if (tab && document.querySelector(`.tab[data-tab="${tab}"]`)) showTab(tab);
  } catch (e) { }
})();
