// ============================================================
// analytics.js  —  Saved results, the statistics and the result of one exam
// Depends on: data.js (EXAMS), ui.js, question.js, app.js, practice.js
// ============================================================

const STORAGE_KEY = 'biology_exam_stats_v1';   // the name and the form of the first version; the WordPress plugin reads the same form

/* ── Storage ────────────────────────────────────────────────────────────── */

// A running practice test (practice.js): { stats: its own session, before: practice results saved earlier }.
// Its session is never saved; only which questions were answered right or wrong is (stats.practice).
let practice = null;

function loadStats() { return practice ? practice.stats : readStats(); }

function readStats() {
  try {
    return JSON.parse(store.get(STORAGE_KEY)) || { sessions: [] };
  } catch {
    return { sessions: [] };
  }
}

function saveStats(stats) {
  if (practice) {
    practice.stats = stats;
    stats = { ...readStats(), practice: { ...practice.before, ...practiceResults(stats.sessions[0]) } };
  }
  store.set(STORAGE_KEY, JSON.stringify(stats));
}

/* ── A finished exam ────────────────────────────────────────────────────── */

// A session keeps a copy of its questions and right answers, so a later change of the site is noticed
const testCopies = (exam, picked) => exam.questions.filter(q => q.type === 'mcq').map(q => ({
  qId: q.id, num: q.num, text: q.text.slice(0, 120),
  selected: picked[q.id] ?? null,
  correct:  q.answer ?? null,
  isRight:  q.answer ? mcqIsCorrect(picked[q.id], q.answer) : null,
}));
const openCopies = (exam, typed) => exam.questions.filter(q => q.type === 'open').map(q => ({
  qId: q.id, num: q.num, text: q.text.slice(0, 120),
  typed: typed[q.id] || '',
  modelAnswer: q.single_answer ?? null,
  items: (q.items || []).map(item => ({ id: item.id, text: item.text, typed: typed[partKey(q, item)] || '', modelAnswer: item.answer ?? null })),
}));

let justFinished = null;   // its result says „დასრულდა“ and opens the answers that wait for a grade

function recordSession(examKey, answers) {
  const exam  = EXAMS[examKey];
  const typed = Object.assign({}, ...exam.questions.filter(q => q.type === 'open').map(q => typedOf(q, answers)));
  const session = {
    id: Date.now(),
    examKey,
    year: exam.year,
    variant: exam.variant,
    label: `${exam.year} · ${exam.variantLabel}`,
    date: new Date().toISOString(),
    mcqResults: testCopies(exam, answers),
    openResults: openCopies(exam, typed),
    openGrades: {},          // { unit: true | false }, given by the student (question.js)
  };
  const stats = loadStats();
  stats.sessions.push(session);
  saveStats(stats);
  justFinished = session.id;
  return session.id;
}

// { question id: letter } and { unit: text } of a finished exam
const pickedIn = s => Object.fromEntries((s.mcqResults || []).map(r => [r.qId, r.selected && bare(r.selected)]));

function typedIn(s) {
  const typed = {};
  (s.openResults || []).forEach(r => {
    if (!(r.items || []).length) typed[r.qId] = String(r.typed || '');
    else r.items.forEach(item => { typed[`${r.qId}_${item.id}`] = String(item.typed || ''); });
  });
  EXAMS[s.examKey].questions.filter(q => q.sub_type === 'select_three').forEach(q => Object.assign(typed, inPlace(q, typed)));
  return typed;
}

// The points of a session by today's paper. An open answer that was typed but not graded yet keeps the result
// incomplete; an empty one counts as wrong. The examination centre counts in halves of a point.
function computeReviewTotals(s, exam) {
  const picked = pickedIn(s), typed = typedIn(s), grades = s.openGrades || {};
  const t = { correct: 0, wrong: 0, skipped: 0, openUnits: 0, openCorrect: 0, ungradedTyped: 0, totalRight: 0, totalQ: 0 };
  exam.questions.forEach(q => {
    if (q.type === 'mcq') {
      const right = mcqIsCorrect(picked[q.id], q.answer);
      t.totalQ += q.score;
      if (right) t.totalRight += q.score;
      t[right ? 'correct' : picked[q.id] ? 'wrong' : 'skipped']++;
    } else {
      const parts = gradesOf(q, typed, grades);
      t.totalQ        += q.score;
      t.totalRight    += openPoints(q, typed, parts);
      t.openUnits     += Object.keys(parts).length;
      t.openCorrect   += Object.values(parts).filter(Boolean).length;
      t.ungradedTyped += Object.keys(parts).filter(unit => parts[unit] === undefined && (typed[unit] || '').trim()).length;
    }
  });
  t.totalRight = Math.round(t.totalRight * 2) / 2;
  t.totalWrong = t.totalQ - t.totalRight;
  t.finalPct   = t.totalQ ? Math.round(t.totalRight / t.totalQ * 100) : null;
  t.complete   = t.ungradedTyped === 0;
  return t;
}

// Every finished exam with its points, the oldest first
function attempts() {
  return loadStats().sessions
    .filter(s => EXAMS[s.examKey])
    .map(s => ({ s, exam: EXAMS[s.examKey], ...computeReviewTotals(s, EXAMS[s.examKey]) }));
}
const sumOf = (list, key) => list.reduce((n, a) => n + a[key], 0);

/* ── A question or a key changed on the site ────────────────────────────── */

function isOutdated(session) {
  const exam = EXAMS[session.examKey];
  if (!exam) return false;
  const copy = [...session.mcqResults.map(r => [r.qId, r.text, r.correct]),
    ...(session.openResults || []).map(r => [r.qId, r.text, r.modelAnswer, (r.items || []).map(item => [String(item.id), item.modelAnswer])])];
  const now  = ['mcq', 'open'].flatMap(type => exam.questions.filter(q => q.type === type).map(q => type === 'mcq'
    ? [q.id, q.text.slice(0, 120), q.answer] : [q.id, q.text.slice(0, 120), q.single_answer, (q.items || []).map(item => [String(item.id), item.answer])]));
  return JSON.stringify(copy) !== JSON.stringify(now);
}

async function recheckAllSessions() {
  const stats = loadStats(), outdated = stats.sessions.filter(isOutdated);
  const right = tests => tests.filter(r => r.isRight).length, known = tests => tests.filter(r => r.correct !== null).length;
  let changed = 0;
  outdated.forEach(session => {
    const exam = EXAMS[session.examKey], before = session.mcqResults, typed = typedIn(session);
    session.mcqResults  = testCopies(exam, pickedIn(session));
    session.openResults = openCopies(exam, typed);
    const shift = [right(session.mcqResults) - right(before), known(session.mcqResults) - known(before)];
    if (!shift[0] && !shift[1]) return;
    changed++;
    session.shift = (session.shift || [0, 0]).map((n, i) => n + shift[i]);   // the history shows the former points
  });
  saveStats(stats);
  showStats(true);
  await tell('შედეგები განახლდა', changed ? `${changed} გამოცდის ქულა შეიცვალა. ძველი ქულა ისტორიაში წერია.` : 'ქულები არ შეცვლილა.');
}

/* ════════════════════════════════════════════════════════════
   STATISTICS
═══════════════════════════════════════════════════════════════ */
const STAT_TABS = {   // address: name (<i>: left out on a phone)
  '':        'მიმოხილვა',
  topics:    '<i>სუსტი </i>თემები',
  history:   'ისტორია',
  mistakes:  '<i>ხშირი </i>შეცდომები',
};
let statTab  = '';
let statYear = '';   // the history and the mistakes of one exam, '' means all of them

function openStats(tab) {
  if (typeof STAT_TABS[tab] !== 'string') tab = '';
  if (tab !== statTab) statYear = '';      // the back button keeps the chosen exam
  statTab = tab;
  showStats();
}

function showStats(stay = false) {
  showPage(statsPage(), 'სტატისტიკა', stay);
}

function showYear(year) {
  statYear = year;
  showStats(true);
}

function statsPage() {
  const list = attempts();
  if (!list.length) {
    return `<div class="pg"><main class="pg-card">
      ${pageHead('სტატისტიკა', 'თქვენი შედეგები', [HOME])}
      <div class="sx-list">
        <h2>ჯერ ცარიელია</h2>
        <p class="sx-lead">გაიარეთ ერთი ტესტი და აქ თქვენი შედეგები გამოჩნდება. სხვა მოწყობილობაზე შენახული შედეგებიც შეგიძლიათ ჩატვირთოთ.</p>
        <button class="btn btn-main" onclick="go('')">ტესტის არჩევა</button>
        <button class="btn" onclick="pickStatsFile()">${icon('down')}იმპორტი</button>
      </div>
    </main></div>`;
  }
  const amount = { topics: weakFirst(topicResults(knowledge())).length, history: list.length, mistakes: frequentMistakes().length };
  const part   = { '': statsOverview, topics: statsTopics, history: statsHistory, mistakes: statsMistakes }[statTab];
  return `<div class="pg"><main class="pg-card">
    ${pageHead('სტატისტიკა', `${list.length} გავლილი გამოცდა`, [HOME])}
    ${statTab ? '' : careOf(list)}
    <div class="pg-tabs" role="group" aria-label="სტატისტიკის ნაწილი">${Object.entries(STAT_TABS).map(([tab, name]) =>
      `<button aria-pressed="${tab === statTab}" onclick="go('stats${tab && '-' + tab}', true)">${name}${amount[tab] ? `<small>${amount[tab]}</small>` : ''}</button>`).join('')}</div>
    ${part(list)}
  </main></div>`;
}

// What waits for the student: open answers without a grade, results that a change of the site has made old
function careOf(list) {
  const strip = (text, action, name) => `<div class="pg-care"><p>${text}</p><button class="btn btn-main" onclick="${action}">${name}</button></div>`;
  const todo  = list.filter(a => !a.complete), last = todo[todo.length - 1];
  const old   = list.filter(a => isOutdated(a.s)).length;
  return (last ? strip(`<strong>${nameOf(last.exam)}:</strong> ${last.ungradedTyped} ღია პასუხი შესაფასებელია. შედეგი სტატისტიკაში მხოლოდ შეფასების შემდეგ ჩაითვლება.${todo.length > 1 ? ` კიდევ ${todo.length - 1} ასეთი გამოცდა ისტორიაშია.` : ''}`,
      `go('result-${last.s.id}')`, 'შეფასება') : '')
    + (old ? strip(`საიტზე შეიცვალა ${old} გავლილი გამოცდის კითხვა ან პასუხი.`, 'recheckAllSessions()', 'შედეგების განახლება') : '');
}

/* ── Overview: the whole, then every year ───────────────────────────────── */
function statsOverview(list) {
  const known = knowledge(), done = list.filter(a => a.complete), missed = mistakesOf(known, '');
  const row = (action, name, text, note = '', off = false) => `<button class="row" onclick="${action}"${off ? ' disabled' : ''}>${icon(name)}<span>${text}</span>${note && `<small>${note}</small>`}</button>`;
  const points = sumOf(done, 'totalRight'), all = sumOf(done, 'totalQ'), pct = all ? Math.round(points / all * 100) : null;

  const bar = a => `<button onclick="go('result-${a.s.id}')" aria-label="${nameOf(a.exam)}, ${dayOf(a.s.date)}: ${a.finalPct}%" title="${nameOf(a.exam)}, ${dayOf(a.s.date)}: ${num(a.totalRight)} / ${a.totalQ}">
      <b>${a.finalPct}%</b><i class="${level(a.finalPct)}" style="--p:${a.finalPct}"></i><span>${a.exam.year}</span></button>`;
  // a year: the average of its finished attempts; pressed, it opens the attempt, the list of several or the paper itself
  const tile = ({ key, exam }) => {
    const mine = list.filter(a => a.s.examKey === key), full = mine.filter(a => a.complete);
    const mark = full.length ? Math.round(sumOf(full, 'totalRight') / sumOf(full, 'totalQ') * 100) : null;
    const text = mark !== null ? `${mark}%` : mine.length ? 'შეაფასეთ' : 'გაუვლელი';
    const open = !mine.length ? `go('start-${key}')` : mine.length === 1 ? `go('result-${mine[0].s.id}')` : `openYear('${exam.year}')`;
    return `<button class="yr ${mark !== null ? level(mark) : mine.length ? 'lv-todo' : ''}" onclick="${open}" aria-label="${nameOf(exam)}: ${text}${full.length > 1 ? `, საშუალო ${full.length} ცდიდან` : ''}"><b>${shortOf(exam)}</b><span>${text}</span></button>`;
  };

  const weak  = weakFirst(topicResults(known));
  const topic = t => `<article>
      <h3>${t.title}</h3>
      ${meter(t.pct)}
      <p class="sx-note">${t.n} კითხვიდან ${t.n - t.bad} სწორი (${t.pct}%)</p>
      ${row(`startTopic(${t.i})`, 'target', 'ვარჯიში ამ თემაზე')}
    </article>`;
  const scale = [...LEVELS].reverse().map(([from, name, word], i, up) => `<span><i class="lv-${name}"></i>${word}: ${from}–${up[i + 1] ? up[i + 1][0] - 1 : 100}%</span>`).join('');

  return `<div class="sx-cols">
      <section class="sx-exam">
        <h2>საერთო შედეგი</h2>
        ${pct === null ? '<p class="sx-note sx-none">შედეგი ღია პასუხების შეფასების შემდეგ გამოჩნდება.</p>'
          : `<div class="sx-sum"><strong class="${level(pct)}">${pct}%</strong>
               <p class="sx-note">${done.length === 1 ? 'ერთი გამოცდა' : `საშუალო შედეგი, ${done.length} გამოცდა`}<br>${num(points)} ქულა ${all}-დან</p></div>
             <div class="sx-bars" role="group" aria-label="ბოლო შედეგები">${done.slice(-9).map(bar).join('')}</div>`}
        ${row(`startMistakes('')`, 'redo', 'შეცდომების ტესტი', missed.length ? `${missed.length} კითხვა` : 'შეცდომა არ გაქვთ', !missed.length)}
      </section>
      <section class="sx-exam">
        <h2>წლების მიხედვით</h2>
        <div class="yr-grid">${examGroups().flatMap(g => g.variants).map(tile).join('')}</div>
      </section>
    </div>
    <p class="sx-scale">${scale}</p>
    <p class="sx-scale">შეცდომების ტესტში ის კითხვებია, რომლებსაც ბოლო ცდაზე არასწორად უპასუხეთ ან გამოტოვეთ.${tooMany(missed) ? ` ერთ ტესტში მაქსიმუმ ${MAX_TESTS} ტესტური და ${MAX_OPEN} ღია კითხვაა, დანარჩენი შემდეგ ტესტში მოვა.` : ''}</p>
    ${weak.length ? `<section class="sx-weak">
      <header><h2>ყველაზე სუსტი თემები</h2><button class="link" onclick="go('stats-topics', true)">ყველა თემა</button></header>
      <div>${weak.slice(0, 3).map(topic).join('')}</div>
    </section>` : ''}
    <dl class="sx-total">
      <div><dt>სულ ქულა</dt><dd>${num(points)} / ${all}</dd></div>
      <div><dt>დაკარგული ქულა</dt><dd>${num(sumOf(done, 'totalWrong'))}</dd></div>
      <div><dt>გამოტოვებული ტესტი</dt><dd>${sumOf(done, 'skipped')}</dd></div>
      <div><dt>სწორი პასუხი ღია კითხვებში</dt><dd>${sumOf(done, 'openCorrect')} / ${sumOf(done, 'openUnits')}</dd></div>
    </dl>
    <div class="sx-tools">
      <button onclick="exportForAI()">${icon('page')}AI ანალიზისთვის</button>
      <button onclick="exportStats()">${icon('save')}ექსპორტი</button>
      <button onclick="pickStatsFile()">${icon('down')}იმპორტი</button>
      <button class="del" onclick="confirmReset()">${icon('trash')}გასუფთავება</button>
    </div>`;
}

// The history of one year
function openYear(year) {
  statTab  = 'history';
  statYear = year;
  go('stats-history');
}

/* ── The topics of the programme ────────────────────────────────────────── */
function statsTopics() {
  const topics = topicResults(knowledge());
  const row = t => t.n ? `<li>
      <span class="fold-name">${t.title}<small>${t.n} კითხვიდან ${t.n - t.bad} სწორი</small></span>
      ${meter(t.pct)}<b class="${level(t.pct)}">${t.pct}%</b>
      <button class="btn" onclick="startTopic(${t.i})" aria-label="ვარჯიში: ${t.title}">${icon('target')}<span>ვარჯიში</span></button>
    </li>` : '';
  const theme = name => {
    const mine = topics.filter(t => t.theme === name), n = sumOf(mine, 'n'), rest = mine.filter(t => !t.n);
    if (!n) return '';
    return `<section class="tp">
      <h2>${name}<small>${Math.round((n - sumOf(mine, 'bad')) / n * 100)}%</small></h2>
      <ul>${[...mine].sort((a, b) => a.pct - b.pct).map(row).join('')}</ul>
      ${rest.length ? `<p class="sx-line"><strong>ჯერ არ შეგხვედრიათ:</strong> ${rest.map(t => t.title).join(', ')}.</p>` : ''}
    </section>`;
  };
  return `<div class="sx-list">
    <p class="sx-lead">თემები ეროვნული პროგრამის მიხედვითაა დალაგებული, თითოეულში სუსტი პირველია. ვარჯიშში ჯერ ის კითხვები მოდის, რომლებიც შეგეშალათ; გამოცდების შედეგებს ვარჯიში არ ცვლის.</p>
    <div class="sx-two">${[...new Set(TOPICS.map(t => t.theme))].map(theme).join('')}</div>
  </div>`;
}

/* ── History ────────────────────────────────────────────────────────────── */
// The years as a filter; yearsOf: for every entry of the list the years it belongs to
function yearFilter(yearsOf) {
  const amount = year => yearsOf.filter(years => years.has(year)).length;
  const chip   = (year, name, n) => `<button aria-pressed="${statYear === year}" onclick="showYear('${year}')">${name}<small>${n}</small></button>`;
  return `<div class="chips" role="group" aria-label="წელი">${chip('', 'ყველა', yearsOf.length)}${examGroups()
    .filter(g => amount(g.year)).map(g => chip(g.year, g.year, amount(g.year))).join('')}</div>`;
}

function statsHistory(list) {
  const row = a => {
    const [right, all] = a.s.shift || [0, 0];   // what a corrected answer key changed in this result
    return `<li>
      <button class="hs-go" onclick="go('result-${a.s.id}')">
        <span class="hs-name">${a.exam.year}${hasTwo(a.exam.year) ? `<small>${a.exam.variant} ვარიანტი</small>` : ''}</span>
        <span class="hs-date">${dayOf(a.s.date)}, ${timeOf(a.s.date)}</span>
        ${a.complete ? `<span class="hs-res">${meter(a.finalPct)}<b class="${level(a.finalPct)}">${a.finalPct}%</b></span>` : '<span class="hs-mark">შესაფასებელი</span>'}
        <span class="hs-pts">${num(a.totalRight)} / ${a.totalQ}${right || all ? `<small>ადრე: ${num(a.totalRight - right)} / ${a.totalQ - all}</small>` : ''}${isOutdated(a.s) ? '<small class="hs-old">საიტზე შეიცვალა</small>' : ''}</span>
        <span class="hs-open">${a.openUnits ? `${a.openCorrect} / ${a.openUnits}` : ''}</span>
        ${icon('right')}
      </button>
      <button class="hs-del" onclick="deleteAttempt(${a.s.id})" title="წაშლა" aria-label="წაშლა: ${nameOf(a.exam)}, ${dayOf(a.s.date)}">${icon('trash')}</button>
    </li>`;
  };
  return `<div class="sx-list">
    ${yearFilter(list.map(a => new Set([a.exam.year])))}
    <div class="hs-head" aria-hidden="true"><span>გამოცდა</span><span>თარიღი</span><span>შედეგი</span><span>ქულა</span><span>ღია პასუხები</span></div>
    <ul class="hs">${list.filter(a => !statYear || a.exam.year === statYear).reverse().map(row).join('')}</ul>
  </div>`;
}

async function deleteAttempt(id) {
  const a = attempts().find(x => x.s.id === id);
  if (!await ask({ title: 'წაიშალოს ეს გამოცდა ისტორიიდან?', text: `${nameOf(a.exam)}, ${dayOf(a.s.date)}: ${num(a.totalRight)} / ${a.totalQ}. წაშლილს ვეღარ დააბრუნებთ.`, yes: 'წაშლა' })) return;
  const stats = loadStats();
  stats.sessions = stats.sessions.filter(s => s.id !== id);
  saveStats(stats);
  showStats(true);
}

/* ── Frequent mistakes ──────────────────────────────────────────────────── */
function frequentMistakes() {
  const met = {};
  attempts().forEach(({ s, exam }) => {
    const picked = pickedIn(s), right = rightIn(s);
    exam.questions.forEach(q => {
      const ok = right(q);
      if (ok === undefined) return;
      const m = met[q.id] || (met[q.id] = { q, met: 0, wrong: 0, picks: {}, years: new Set([exam.year]) });
      m.met++;
      if (ok) return;
      m.wrong++;
      if (q.type === 'mcq') m.picks[picked[q.id] || ''] = (m.picks[picked[q.id] || ''] || 0) + 1;
    });
  });
  return Object.values(met).filter(m => m.wrong).sort((a, b) => b.wrong - a.wrong || b.wrong / b.met - a.wrong / a.met);
}

function statsMistakes() {
  const all   = frequentMistakes(), shown = all.filter(m => !statYear || m.years.has(statYear));
  const often = shown.filter(m => m.wrong > 1), once = shown.filter(m => m.wrong === 1);
  const left  = mistakesOf(knowledge(), statYear).length;       // not corrected since
  const card  = m => `<details class="fold ms">
      <summary><b>${m.wrong}×</b><span class="fold-name"><span class="clip">${tidy(m.q.text)}</span><small>${[...m.years].join()}, №${m.q.num}: ${m.met} ცდიდან ${m.met - m.wrong} სწორი</small></span>${icon('more')}</summary>
      <div class="fold-in">${picture(m.q)}${gradesItself(m.q) ? markedParts(m.q) : statements(m.q) + (m.q.type === 'mcq' ? markedOptions(m.q, m.picks) : rightParts(m.q))}</div>
    </details>`;
  const cards = list => `<div class="sx-two">${list.map(card).join('')}</div>`;
  return `<div class="sx-list">
    ${yearFilter(all.map(m => m.years))}
    ${left ? `<button class="btn btn-main" onclick="startMistakes('${statYear}')">${icon('redo')}ვარჯიში ამ შეცდომებზე: ${left} კითხვა</button>` : ''}
    ${shown.length ? '' : '<p class="sx-lead">შეცდომა არ გაქვთ.</p>'}
    ${often.length ? `<h2>რამდენჯერმე შეგეშალათ</h2>${cards(often)}` : ''}
    ${once.length ? `<details class="more"${often.length ? '' : ' open'}><summary>ერთხელ შეგეშალათ <small>${once.length} კითხვა</small>${icon('more')}</summary>${cards(once)}</details>` : ''}
  </div>`;
}

/* ════════════════════════════════════════════════════════════
   THE RESULT OF ONE EXAM
═══════════════════════════════════════════════════════════════ */
let onlyWrong = false;

function openResult(id) {
  onlyWrong = false;
  showResult(id);
}

const RESULT_WORDS = { ok: 'სწორი', part: 'ნაწილობრივ', bad: 'არასწორი', none: 'გამოტოვებული', mark: 'შესაფასებელი' };

// kept: the cards that stay open when the page is drawn again after a grade
function resultPage(s, kept) {
  const exam   = EXAMS[s.examKey], t = computeReviewTotals(s, exam);
  const picked = pickedIn(s), typed = typedIn(s), grades = s.openGrades || {};
  const fresh  = s.id === justFinished;
  const stateOf = q => {
    if (q.type === 'open') return openState(q, typed, grades);
    return mcqIsCorrect(picked[q.id], q.answer) ? 'ok' : picked[q.id] ? 'bad' : 'none';
  };
  const states = exam.questions.map(stateOf);
  const count  = (...which) => states.filter(x => which.includes(x)).length;

  // the student's answer of every part beside the right one and the buttons to grade it
  const compared = (unit, right) => {
    const press = (value, name, cls) => `<button class="btn ${cls}" aria-pressed="${grades[unit] === value}" onclick="gradeOpenResult(${s.id}, '${unit}', ${value})">${name}</button>`;
    return `<div class="rv-two">
        <section><p class="sub">თქვენი პასუხი</p><div class="answer">${escHtml((typed[unit] || '').trim()) || 'არ შეგიყვანიათ'}</div></section>
        <section><p class="sub">სწორი პასუხი</p><div class="answer model">${tidy(right)}</div></section>
      </div>
      <div class="rv-grade"><span>თქვენი შეფასება:</span>${press(true, 'სწორია', 'ok')}${press(false, 'არასწორია', 'bad')}</div>`;
  };
  const inside = q => gradesItself(q) ? markedParts(q, typed)
    : statements(q) + (q.type === 'mcq' ? markedOptions(q, { [picked[q.id] || '']: 1 }) : rightParts(q, compared));
  const word   = (q, state) => state === 'part' ? `${num(openPoints(q, typed, gradesOf(q, typed, grades)))} ქულა ${q.score}-დან` : RESULT_WORDS[state];
  const card = (q, i) => {
    if (onlyWrong && states[i] === 'ok') return '';
    const open = kept ? kept.includes(`q-${q.num}`) : onlyWrong || (fresh && states[i] === 'mark');
    return `<details class="rv-q" id="q-${q.num}"${open ? ' open' : ''}>
      <summary><b>${q.num}</b><span class="clip">${tidy(q.text)}</span><em class="rv-${states[i]}">${word(q, states[i])}</em>${icon('more')}</summary>
      <div class="rv-in">${q.note ? `<p class="note">${tidy(q.note)}</p>` : ''}${picture(q)}${inside(q)}</div>
    </details>`;
  };
  const tally = ['ok', 'part', 'bad', 'none', 'mark'].filter(x => count(x)).map(x => `<li><b>${count(x)}</b> ${RESULT_WORDS[x]}</li>`).join('');

  return `<div class="pg"><main class="pg-card">
    ${pageHead(exam.practice ? `${exam.title}: ${exam.variantLabel}` : `${exam.title}, ${nameOf(exam)}`,
      `${!fresh ? 'გავლილია' : outOfTime ? 'დრო ამოიწურა' : `${exam.practice ? 'ვარჯიში' : 'გამოცდა'} დასრულდა`}: ${dayOf(s.date)}, ${timeOf(s.date)}`,
      [['stats' + (statTab && !fresh ? '-' + statTab : ''), 'chart', 'სტატისტიკა'], HOME])}
    <div class="rv">
      <div class="rv-side"><div>
        ${t.complete ? `<p class="rv-score"><strong class="${level(t.finalPct ?? 0)}">${t.finalPct ?? 0}%</strong><span>${num(t.totalRight)} ქულა ${t.totalQ}-დან</span></p>${meter(t.finalPct ?? 0)}`
          : `<p class="rv-wait">${num(t.totalRight)} ქულა ${t.totalQ}-დან. საბოლოო შედეგი ${t.ungradedTyped} ღია პასუხის შეფასების შემდეგ გამოჩნდება.</p>`}
        <ul class="rv-counts">${tally}</ul>
        <p class="nb-name">კითხვები</p>
        <div class="nb-grid">${exam.questions.map((q, i) => `<button class="rv-nb rv-${states[i]}" onclick="showQuestion(${q.num})" aria-label="კითხვა ${q.num}: ${RESULT_WORDS[states[i]]}">${q.num}</button>`).join('')}</div>
      </div></div>
      <div class="rv-list">
        <div class="chips" role="group" aria-label="რომელი კითხვები">
          <button aria-pressed="${!onlyWrong}" onclick="showOnlyWrong(false)">ყველა<small>${states.length}</small></button>
          <button aria-pressed="${onlyWrong}" onclick="showOnlyWrong(true)">მხოლოდ შეცდომები<small>${count('part', 'bad', 'none', 'mark')}</small></button>
        </div>
        ${exam.questions.map(card).join('')}
      </div>
    </div>
  </main></div>`;
}

let shownResult = null;

function showResult(id, stay = false, kept = null) {
  shownResult = id;
  const s = loadStats().sessions.find(x => x.id === id), exam = EXAMS[s.examKey];
  showPage(resultPage(s, kept), exam.practice ? exam.title : `შედეგი: ${nameOf(exam)}`, stay);
}

function showOnlyWrong(on) {
  onlyWrong = on;
  showResult(shownResult, true);
}

function showQuestion(num) {
  if (onlyWrong) showOnlyWrong(false);
  const card = document.getElementById(`q-${num}`);
  card.open = true;
  card.scrollIntoView({ block: 'start', behavior: scrollCalmly() });
}

// The student grades an open answer or a part of it; the same grade pressed again is taken back
function gradeOpenResult(id, unit, right) {
  const stats = loadStats(), s = stats.sessions.find(x => x.id === id);
  s.openGrades = s.openGrades || {};
  if (s.openGrades[unit] === right) delete s.openGrades[unit];
  else s.openGrades[unit] = right;
  saveStats(stats);
  showResult(id, true, [...document.querySelectorAll('.rv-q[open]')].map(card => card.id));
}

/* ════════════════════════════════════════════════════════════
   EXPORT, IMPORT, CLEARING
═══════════════════════════════════════════════════════════════ */
function saveFile(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a   = document.createElement('a');
  a.href = url;
  a.download = `${name}_${new Date().toISOString().slice(0, 10)}.${type === 'application/json' ? 'json' : 'md'}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function exportStats() {
  saveFile('biology_stats', 'application/json', JSON.stringify(loadStats(), null, 2));
}

// Every question that was answered, in full, for an AI to look for weak topics and patterns
function exportForAI() {
  const list = attempts(), done = list.filter(a => a.complete), out = [];
  const share = of => {
    const right = sumOf(of, 'totalRight'), all = sumOf(of, 'totalQ');
    return `${num(right)} / ${all} (${all ? Math.round(right / all * 100) : 0}%)`;
  };
  out.push('# ბიოლოგია, ეროვნული გამოცდები: შედეგები', '',
    `თარიღი: ${dayOf(new Date().toISOString())}`, `გავლილი გამოცდები: ${list.length}`, '',
    '> ფაილში მოსწავლის ყველა ნაპასუხები კითხვაა სრული ტექსტით, არჩეულ და სწორ პასუხთან ერთად. გადაეცით AI-ს ანალიზისთვის (სუსტი თემები, შეცდომების ნიმუშები, რჩევები).', '',
    '## საერთო შედეგი (მხოლოდ სრულად შეფასებული გამოცდები)', `- ქულა: ${share(done)}`, `- სწორი პასუხი ღია კითხვებში: ${sumOf(done, 'openCorrect')} / ${sumOf(done, 'openUnits')}`);
  if (done.length < list.length) out.push(`- შესაფასებელი გამოცდა (არ ითვლება): ${list.length - done.length}`);
  out.push('', '## წლების მიხედვით');
  examGroups().forEach(({ year }) => {
    const of = done.filter(a => a.exam.year === year);
    if (of.length) out.push(`- ${year}: ${share(of)}, ${of.length} გამოცდა`);
  });
  out.push('', '## თემების მიხედვით (სუსტი თემა პირველია)',
    ...weakFirst(topicResults(knowledge())).map(t => `- ${t.theme}: ${t.title}: ${t.n} კითხვიდან ${t.n - t.bad} სწორი (${t.pct}%)`));
  out.push('', '## ყველაზე ხშირი შეცდომები',
    ...frequentMistakes().slice(0, 20).map((m, i) => `${i + 1}. [${m.q.type === 'open' ? 'ღია' : 'ტესტური'}] ${m.wrong} შეცდომა ${m.met} ცდიდან: ${htmlToPlain(m.q.text)}`),
    '', '## კითხვა-პასუხი');
  const listOf = q => statementsOf(q).map(([key, text]) => `  - ${key ? key + '. ' : ''}${htmlToPlain(text)}`);
  list.forEach(({ s, exam }) => {
    const picked = pickedIn(s), typed = typedIn(s), grades = s.openGrades || {};
    out.push('', `### ${nameOf(exam)}, ${dayOf(s.date)}`);
    exam.questions.forEach(q => {
      if (q.type === 'mcq') {
        const text = letter => {
          const c = optionsOf(q).find(([l]) => l === letter);
          return c ? `${letter}) ${c[1].map((cell, i) => (q.table ? `${htmlToPlain(columnsOf(q)[i])}: ` : '') + htmlToPlain(cell)).join('; ')}` : 'გამოტოვებული';
        };
        const mark = mcqIsCorrect(picked[q.id], q.answer) ? 'სწორი' : picked[q.id] ? 'არასწორი' : 'გამოტოვებული';
        out.push(`**${q.num} [${mark}]** ${htmlToPlain(q.text)}`, ...listOf(q), `  - არჩეული: ${text(picked[q.id])}`, `  - სწორი: ${q.answer.split('|').map(text).join(' / ')}`);
      } else {
        const parts = gradesOf(q, typed, grades);
        const part  = (unit, right) => `პასუხი: ${(typed[unit] || '').trim() || 'არ უპასუხია'}; სწორი: ${htmlToPlain(right)}${parts[unit] === undefined ? '' : `; შეფასება: ${parts[unit] ? 'სწორი' : 'არასწორი'}`}`;
        out.push(`**${q.num} [ღია]** ${htmlToPlain(q.text)}`, ...listOf(q), ...(q.items.length
          ? partsOf(q).map(item => `  - (${item.id}) ${htmlToPlain(item.text)} ${part(partKey(q, item), item.answer)}`) : [`  - ${part(q.id, q.single_answer)}`]));
      }
    });
  });
  saveFile('biology_stats_AI', 'text/markdown', out.join('\n'));
}

function pickStatsFile() {
  document.getElementById('stats-file').click();
}

// Adds the sessions of a saved file to those of this browser. The file comes from outside: what is not a session is left out.
const areResults = list => Array.isArray(list) && list.every(r => r && typeof r.qId === 'string');
const isSession  = s => !!s && Number.isFinite(s.id) && isPaper(s.examKey) && !Number.isNaN(Date.parse(s.date))
  && areResults(s.mcqResults) && areResults(s.openResults || []) && typeof (s.openGrades || {}) === 'object' && Array.isArray(s.shift || []);

async function importStats(input) {
  const file = input.files[0];
  input.value = '';                    // the same file can be chosen again
  if (!file) return;
  let imported;
  try {
    imported = JSON.parse(await file.text());
  } catch { /* told below */ }
  if (!imported || !Array.isArray(imported.sessions)) {
    return tell('იმპორტი ვერ მოხერხდა', 'ეს ფაილი ამ საიტის სტატისტიკა არ არის.');
  }
  const stats = loadStats(), have = new Set(stats.sessions.map(s => s.id));
  const added = imported.sessions.filter(s => isSession(s) && !have.has(s.id));
  stats.sessions = [...stats.sessions, ...added].sort((a, b) => a.id - b.id);
  Object.entries(imported.practice || {}).forEach(([id, r]) => {
    stats.practice = stats.practice || {};
    if (Array.isArray(r) && (!stats.practice[id] || stats.practice[id][0] < r[0])) stats.practice[id] = r;
  });
  saveStats(stats);
  showStats(true);
  tell('იმპორტი დასრულდა', added.length ? `დაემატა ${added.length} გამოცდა.` : 'ამ ფაილის ყველა გამოცდა აქ უკვე გაქვთ.');
}

async function confirmReset() {
  const n = loadStats().sessions.length;
  if (!await ask({ title: 'გასუფთავდეს მთელი სტატისტიკა?', text: `წაიშლება ${n} გამოცდის შედეგი და შეცდომების სია. ვეღარ დააბრუნებთ; თუ გჭირდებათ, ჯერ ექსპორტი გააკეთეთ.`, yes: 'გასუფთავება' })) return;
  store.drop(STORAGE_KEY);
  showStats();
}
