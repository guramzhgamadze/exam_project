// Self-check of the question bank and of the site's scripts on made-up results: the points of every kind of open
// question, the mistakes test and the topics, the start page, the refresh of results after a change of the bank, the
// question before anything is lost, the addresses of the pages (back button, refresh), results saved by the first
// version of the site, export and import.
// usage: node tools/check_site.js [--plant [part/parts]]     --plant breaks the code in many ways; every break must be
// noticed (--plant 1/4 … 4/4 share the work between four runs side by side)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const SOURCE = ['data.js', 'topics.js', 'ui.js', 'question.js', 'app.js', 'analytics.js', 'practice.js', 'welcome.js']
  .map(f => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8').replace(/\r\n/g, '\n')).join('\n');
const STATS = 'biology_exam_stats_v1', PROGRESS = 'biology_exam_progress_v1';

// A browser as small as the scripts need: saved data, addresses with a history, one dialog, a clock that ticks by hand.
// answer: what the student presses in a question: 'yes', '' (the other button) or null (nothing yet)
// store: what the browser has saved, null for a browser that stores nothing
function app([from, to] = ['', ''], store = {}, hash = '') {
  const listeners = {}, files = [], asked = [], entries = [hash];
  let at = 0, tick = null;
  const listen = (name, f) => { (listeners[name] = listeners[name] || []).push(f); };
  const fire   = name => (listeners[name] || []).forEach(f => f());
  const element = () => new Proxy(function () {}, {
    get: (t, k) => k === 'classList' ? { toggle() {} } : k === Symbol.toPrimitive ? () => '' : k in t ? t[k] : element(),
    set: () => true, apply: () => element(),
  });
  const part = () => ({ hidden: true, innerHTML: '', focus() {}, querySelectorAll: () => [], classList: { toggle() {} } });
  const parts = Object.fromEntries(['page', 'welcome-screen', 'exam-screen', 'wlc-body', 'ex-side', 'exam-card', 'ex-body'].map(id => [id, part()]));
  const site = { answer: 'yes', asked, store, files, parts, fire, press: value => { box.returnValue = value; box.close(); } };
  const box = parts.ask = {
    open: false,
    showModal() {
      box.open = true;
      asked.push(box.innerHTML.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
      if (asked.length > 100) throw new Error('asks for ever');
      if (site.answer !== null) site.press(site.answer);
    },
    close() {
      box.open = false;
      setImmediate(() => box.onclose());      // a browser tells it a moment later
    },
  };
  const c = {
    console: { ...console, warn() {} }, scrollTo() {}, scrollY: 0, innerHeight: 800, addEventListener: listen, Image: class {},
    localStorage: store && { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    document: { getElementById: id => parts[id] || element(), querySelector: element, querySelectorAll: () => [], addEventListener: listen, removeEventListener() {},
      createElement: tag => tag === 'template' ? { innerHTML: '' } : element(), body: element() },
    setInterval: f => { tick = f; return 1; }, clearInterval: () => { tick = null; }, matchMedia: () => ({ matches: false }),
    Blob: class { constructor(content) { files.push(content.join('')); } }, URL: { createObjectURL: () => '', revokeObjectURL() {} },
    location: {
      pathname: '/', search: '',
      get hash() { return entries[at].length > 1 ? entries[at] : ''; },
      set hash(address) { entries.splice(at + 1, Infinity, '#' + address); at++; fire('hashchange'); },
    },
    history: {
      pushState: (state, title, url) => { entries.splice(at + 1, Infinity, url.startsWith('#') ? url : ''); at++; },
      replaceState: (state, title, url) => { entries[at] = url.startsWith('#') ? url : ''; },
    },
  };
  c.window = c;
  vm.createContext(c);
  vm.runInContext(SOURCE.replace(from, () => to) + `
    ;Object.assign(window, { EXAMS, TOPICS, TOPIC_OF, setAnswers: a => { answers = a; }, setTime: s => { secondsLeft = s; },
      practiceNow: () => practice, runs: () => currentExamKey, given: () => answers, level, weakFirst, partKey, unitsOf, columnsOf, optionsOf, statementsOf, listed,
      num, pointsOf, isDone });`, c);
  fire('DOMContentLoaded');
  return Object.assign(site, {
    c, EXAMS: c.EXAMS,
    run: code => vm.runInContext(code, c),
    tick: () => tick && tick(),
    back: () => { at--; fire('hashchange'); },
    hash: () => entries[at],
    entries: () => entries.slice(0, at + 1),
    screen: () => ['welcome-screen', 'page', 'exam-screen'].filter(id => !parts[id].hidden).join(),
    html: () => parts.page.innerHTML,
    stats: () => JSON.parse(store[STATS]),
    later: () => new Promise(done => setImmediate(done)),     // everything already promised has happened
  });
}

const tests = exam => exam.questions.filter(q => q.type === 'mcq');
const opens = exam => exam.questions.filter(q => q.type === 'open');
const count = (html, what) => html.split(what).length - 1;
const plain = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const json  = x => JSON.parse(JSON.stringify(x));

// A finished exam in the form of the first version of the site: everything right, except the numbers in `wrong` and
// `blank`; the written parts get the grade `grade` (undefined: none yet)
function session(EXAMS, key, date, { wrong = [], blank = [], grade } = {}) {
  const exam = EXAMS[key], openGrades = {};
  const mcqResults = tests(exam).map(q => {
    const other = ['ა', 'ბ', 'გ', 'დ'].find(l => !q.answer.includes(l));
    const selected = blank.includes(q.num) ? null : wrong.includes(q.num) ? other : q.answer.split('|')[0];
    return { qId: q.id, num: q.num, text: q.text.slice(0, 120), selected, correct: q.answer, isRight: !wrong.includes(q.num) && !blank.includes(q.num) };
  });
  const openResults = opens(exam).map(q => {
    const typed = answer => blank.includes(q.num) ? '' : q.sub_type ? (wrong.includes(q.num) ? '9' : answer) : 'ჩემი პასუხი';
    const mark  = unit => { if (!q.sub_type && grade !== undefined && !blank.includes(q.num)) openGrades[unit] = wrong.includes(q.num) ? false : grade; };
    q.items.filter(item => !item.example).forEach(item => mark(`${q.id}_${item.id}`));
    if (!q.items.length) mark(q.id);
    return { qId: q.id, num: q.num, text: q.text.slice(0, 120), typed: q.items.length ? '' : typed(''), modelAnswer: q.single_answer,
      items: q.items.map(item => ({ id: item.id, text: item.text, typed: item.example ? '' : typed(item.answer), modelAnswer: item.answer })) };
  });
  return json({ id: +new Date(date), examKey: key, year: exam.year, label: key, date, mcqResults, openResults, openGrades, rechecked: true });
}

/* ── The question bank ──────────────────────────────────────────────────── */
function checkBank(plant) {
  const { c, EXAMS } = app(plant), all = Object.values(EXAMS).flatMap(e => e.questions);
  assert.strictEqual(new Set(all.map(q => q.id)).size, all.length, 'every question has its own id');
  for (const [key, exam] of Object.entries(EXAMS)) {
    assert([70, 75].includes(c.pointsOf(exam)), `${key} has ${c.pointsOf(exam)} points`);
    assert(c.examSeconds(exam) >= 9000, `${key}: two and a half hours or more`);
    exam.questions.forEach((q, i) => {
      const at = `${key} №${q.num}`;
      assert(q.num === i + 1 && q.score > 0 && c.TOPICS[c.TOPIC_OF[q.id]], `${at}: number, points, topic`);
      if (q.img) assert(fs.existsSync(path.join(ROOT, q.img)), `${at}: no picture ${q.img}`);
      for (const tag of ['strong', 'u', 'sub', 'sup', 'b', 'i']) {
        const text = JSON.stringify(q);
        assert.strictEqual(count(text, `<${tag}>`), count(text, `</${tag}>`), `${at}: <${tag}> is not closed`);
      }
      const list = Array.from(c.statementsOf(q), ([label]) => label);
      if (q.type === 'mcq') {
        const options = c.optionsOf(q);
        assert.deepStrictEqual(Array.from(options, ([l]) => l), ['ა', 'ბ', 'გ', 'დ'], `${at}: four options`);
        assert(q.answer.split('|').every(l => 'აბგდ'.includes(l)), `${at}: key ${q.answer}`);
        assert(!q.table || !c.columnsOf(q).length || options.every(([, cells]) => cells.length === c.columnsOf(q).length), `${at}: every column has a name`);
        // „1, 3, 2“, „მხოლოდ I და II“: such options speak of a numbered list (blood groups have numbers of their own)
        const numbered = options.filter(([, cells]) => /^(მხოლოდ )?(I{1,3}|IV|[1-6])(, | და )(I{1,3}|IV|[1-6])/.test(cells[0]));
        if (numbered.length > 1 && !q.table && !q.img && !q.text.includes('ჯგუფის სისხლი')) assert(list.length > 1, `${at}: the options speak of a list that is not there`);
      } else {
        assert(q.items.length ? q.items.every(item => item.answer) : q.single_answer, `${at}: no answer`);
        if (q.sub_type === 'matching') assert(q.items.every(item => c.listed(item.answer).every(l => q.table_columns.includes(l))), `${at}: a key outside the grid`);
        if (['selection', 'select_three'].includes(q.sub_type)) assert(q.items.every(item => c.listed(item.answer).every(n => list.includes(n))), `${at}: a key outside the list`);
      }
    });
  }
}

/* ── Open questions: what is typed, how it is graded, the points ────────── */
function checkPoints(plant) {
  const { c, EXAMS } = app(plant);
  const find = id => Object.values(EXAMS).flatMap(e => e.questions).find(q => q.id === id);
  // given: what the exam saves, in the names of the first version
  const points = (id, given, grades = {}) => {
    const q = find(id), typed = c.typedOf(q, given);
    return c.openPoints(q, typed, c.gradesOf(q, typed, grades));
  };
  const state = (id, given, grades = {}) => c.openState(find(id), c.typedOf(find(id), given), grades);

  // 2010: marks on a list, a mark too many costs a point; five marks or more give nothing
  const list31 = marks => points('q2010-1-31', { 'sel_q2010-1-31': marks });
  assert.deepStrictEqual([['1', '4', '6'], ['6', '1'], ['1', '4', '6', '2'], ['2', '3'], ['1', '2', '3', '4', '6']].map(list31), [3, 2, 2, 0, 0]);
  const list32 = marks => points('q2010-1-32', { 'sel_q2010-1-32': marks });
  assert.deepStrictEqual([['3', '4', '5'], ['1', '4', '5'], ['1', '3', '4', '5']].map(list32), [3, 2, 0]);

  // grids: a point a row, or the number of right columns less one or two
  const rows = (id, ...letters) => points(id, { ['match_' + id]: Object.fromEntries(letters.map((l, i) => [i, l.split('')])) });
  assert.deepStrictEqual([rows('q2015-1-59', 'ბ', 'ა', 'ეგ', 'დ'), rows('q2015-1-59', 'ბ', 'ა', 'გ', '')], [4, 2], 'a point a row, the letters in any order');
  assert.deepStrictEqual([rows('q2010-1-33', 'გე', 'აბ', 'დ'), rows('q2010-1-33', 'გე', 'ა', 'დ'), rows('q2010-1-33', 'გე', '', '')], [3, 2, 0], '2010, 33: right columns less two');
  assert.deepStrictEqual([rows('q2010-1-34', 'აბ', 'დ', 'გ'), rows('q2010-1-34', 'აბ', 'გ', 'დ')], [3, 1], '2010, 34: right columns less one');
  assert.deepStrictEqual([rows('q2011-1-58', 'გდ', 'ვ', 'აბე'), rows('q2011-1-58', 'გ', 'ვ', 'აბე')], [4, 3], '2011, 58');
  assert.deepStrictEqual([rows('q2014-1-58', 'დ', 'ბ', 'ავ', 'გე'), rows('q2014-1-58', 'დ', 'ბვ', 'ავ', 'გე'), rows('q2014-1-58', 'დ', 'ბა', 'ავ', 'გე')], [4, 4, 3],
    '2014, 58: the official key accepts one letter more');
  assert.strictEqual(state('q2014-1-58', { 'match_q2014-1-58': { 0: ['დ'], 1: ['ბ', 'ვ'], 2: ['ა', 'ვ'], 3: ['გ', 'ე'] } }), 'ok');

  // blanks: 2013 counts the right ones less one; three numbers of a list may stand in any order
  const blanks = (id, answers) => Object.fromEntries(find(id).items.map((item, i) => [`open_${c.partKey(find(id), item)}`, answers[i]]));
  assert.deepStrictEqual([['6', '1', '3', '4'], ['6', '1', '3', '2'], ['6', '2', '2', '2']].map(a => points('q2013-1-54', blanks('q2013-1-54', a))), [3, 2, 0]);
  assert.deepStrictEqual([['5', '3', '2'], ['5', '1', '2'], ['1', '', '']].map(a => points('q2012-1-56', blanks('q2012-1-56', a))), [3, 2, 0]);
  assert.strictEqual(points('q2016-1-56', blanks('q2016-1-56', ['e', 'B', 'A', 'D'])), 1, 'a small letter is as good');

  // written parts: the student's grades; one that waits, one left blank, one given as an example
  const four = { 'open_q2010-1-38_38.1': 'x', 'open_q2010-1-38_38.2': 'x' };
  assert.strictEqual(state('q2010-1-38', {}), 'none');
  assert.strictEqual(state('q2010-1-38', four, { 'q2010-1-38_38.1': true }), 'mark');
  assert.strictEqual(state('q2010-1-38', four, { 'q2010-1-38_38.1': true, 'q2010-1-38_38.2': false }), 'part');
  assert.strictEqual(state('q2010-1-38', four, { 'q2010-1-38_38.1': false, 'q2010-1-38_38.2': false }), 'bad');
  assert.strictEqual(points('q2010-1-38', four, { 'q2010-1-38_38.1': true }), 1);
  const sample = find('q2019-1-51'), rest = sample.items.filter(item => !item.example);
  assert(rest.length === sample.items.length - 1 && c.unitsOf(sample).length === rest.length, 'the example is not graded');
  assert.strictEqual(points(sample.id, {}, Object.fromEntries(rest.map(item => [`${sample.id}_${item.id}`, true]))), sample.score, 'full points without the example');

  // a question is done when every part of it is filled in
  const q = find('q2010-1-38'), all = Object.fromEntries(q.items.map(item => [`open_${q.id}_${item.id}`, 'x']));
  assert(!c.isDone(q, four) && c.isDone(q, all) && !c.isDone(q, { ...all, 'open_q2010-1-38_38.4': '  ' }));
  assert.deepStrictEqual([c.num(56.5), c.num(5 / 3), c.num(4)], ['56,5', '1,7', '4']);
}

/* ── The mistakes test and the topics ───────────────────────────────────── */
async function checkPractice(plant) {
  const s = app(plant), { c, store, EXAMS } = s;
  const { TOPICS, TOPIC_OF } = c;
  const nums = list => Array.from(list, k => k.q.id).sort();
  const sessions = [
    session(EXAMS, '2025-1', '2026-06-01T10:00:00Z', { wrong: [3, 7, 44], blank: [9, 40], grade: true }),
    session(EXAMS, '2015-1', '2026-06-02T10:00:00Z', { wrong: [59], grade: true }),
    session(EXAMS, '2025-1', '2026-06-03T10:00:00Z', { wrong: [3], grade: true }),
    session(EXAMS, '2021-2', '2026-06-04T10:00:00Z', { wrong: [1, 2] }),                          // its written answers wait for a grade
  ];
  sessions[1].openResults.find(r => r.num === 59).items[0].typed = 'ბ';                          // one row of its grid is right
  store[STATS] = JSON.stringify({ sessions });
  store[PROGRESS] = '{"examKey":"2024-1"}';                                                      // an unfinished exam waits

  let known = c.knowledge();
  assert.deepStrictEqual(nums(c.mistakesOf(known, '')), ['q2015-1-59', 'q2021-2-1', 'q2021-2-2', 'q2025-1-3'], 'the last attempt of 2025 corrected all but №3');
  assert.deepStrictEqual(nums(c.mistakesOf(known, '2025')), ['q2025-1-3']);
  assert.strictEqual(c.mistakesOf(known, '2024').length, 0);
  assert(!known.some(k => k.q.id === 'q2021-2-45'), 'a written answer without a grade is not counted');
  store[STATS] = JSON.stringify({ sessions: sessions.slice(0, 1) });
  assert.deepStrictEqual(nums(c.mistakesOf(c.knowledge(), '')), ['q2025-1-3', 'q2025-1-44', 'q2025-1-7', 'q2025-1-9'], 'wrong, blank and ✗; a blank written answer is no known mistake');

  // the statistics and the start page offer them
  store[STATS] = JSON.stringify({ sessions });
  c.go('stats');
  assert(/startMistakes\(''\)">.*?<small>4 კითხვა/.test(s.html()) && !s.html().includes('ერთ ტესტში მაქსიმუმ'));
  c.go('stats-mistakes');
  assert(s.html().includes(`startMistakes('')`) && s.html().includes('ვარჯიში ამ შეცდომებზე: 4 კითხვა'));
  c.showYear('2021');
  assert(s.html().includes(`startMistakes('2021')`) && s.html().includes('ვარჯიში ამ შეცდომებზე: 2 კითხვა'));

  // the mistakes test: exactly its four questions, a grid among them; two right, one wrong, one blank
  c.startMistakes('');
  assert.strictEqual(s.screen(), 'exam-screen');
  const qs = EXAMS.practice.questions, q = id => qs.find(x => x.id === id);
  assert.deepStrictEqual([Array.from(qs, x => x.id).sort(), Array.from(qs, x => x.num), qs[3].type], [['q2015-1-59', 'q2021-2-1', 'q2021-2-2', 'q2025-1-3'], [1, 2, 3, 4], 'open'], 'tests first, numbered anew');
  const right = q('q2015-1-59').items;
  c.setAnswers({ 'q2025-1-3': q('q2025-1-3').answer, 'q2021-2-1': ['ა', 'ბ', 'გ', 'დ'].find(l => l !== q('q2021-2-1').answer),
    'match_q2015-1-59': Object.fromEntries(right.map((item, i) => [i, item.answer.split(', ')])) });
  await c.submitExam();
  assert.strictEqual(s.asked.length, 1, 'finishing a practice test is asked about');
  const id = c.practiceNow().stats.sessions[0].id;
  assert(s.hash() === `#result-${id}` && s.html().includes('შეცდომების ტესტი: ყველა წელი'));
  c.go('stats');
  await s.later();
  const saved = s.stats();
  assert.deepStrictEqual(saved.sessions, sessions, 'practice must not touch the exam sessions');
  assert.strictEqual(store[PROGRESS], '{"examKey":"2024-1"}', 'the unfinished exam is still there');
  assert(!('practice' in EXAMS) && c.practiceNow() === null && s.asked.length === 1, 'the practice test is gone, nothing waited for a grade');
  known = c.knowledge();
  assert.deepStrictEqual(nums(c.mistakesOf(known, '')), ['q2021-2-1', 'q2021-2-2'], 'corrected questions leave the list; the wrong and the blank one stay');

  // a later exam outweighs practice
  saved.sessions.push(session(EXAMS, '2025-1', '2099-01-01T10:00:00Z', { wrong: [3], grade: true }));
  store[STATS] = JSON.stringify(saved);
  assert.deepStrictEqual(nums(c.mistakesOf(c.knowledge(), '2025')), ['q2025-1-3']);

  // a written answer of a practice test: leaving without a grade asks first
  store[STATS] = JSON.stringify({ sessions: sessions.slice(0, 1) });
  c.startMistakes('2025');
  const part = EXAMS.practice.questions.find(x => x.id === 'q2025-1-44');
  c.setAnswers(Object.fromEntries(part.items.map(item => [`open_${part.id}_${item.id}`, 'ვარჯიშის პასუხი'])));
  await c.submitExam();
  const open = c.practiceNow().stats.sessions[0].id;
  s.answer = '';
  s.asked.length = 0;
  c.go('stats');
  await s.later();
  assert(s.asked.length === 1 && c.practiceNow() && s.hash() === `#result-${open}`, 'the ungraded answer is not lost without a question');
  part.items.forEach(item => c.gradeOpenResult(open, `${part.id}_${item.id}`, true));
  c.go('stats');
  await s.later();
  assert.strictEqual(s.asked.length, 1, 'everything is graded: nothing to ask');
  assert(!nums(c.mistakesOf(c.knowledge(), '')).includes('q2025-1-44'));

  // topics: every question met stands under its own; practice on one brings only that topic, the missed question first
  store[STATS] = JSON.stringify({ sessions });
  c.go('stats-topics');
  const topic = TOPICS[TOPIC_OF['q2025-1-3']], mine = c.knowledge().filter(k => TOPIC_OF[k.q.id] === TOPIC_OF['q2025-1-3']);
  assert(s.html().includes(`<span class="fold-name">${topic.title}<small>${mine.length} კითხვიდან ${mine.filter(k => k.ok).length} სწორი</small></span>`), 'the topic of №3 with its numbers');
  assert(s.html().includes(`<h2>${topic.theme}<small>`) && s.html().includes('ჯერ არ შეგხვედრიათ:'));
  s.answer = 'yes';
  c.startTopic(TOPIC_OF['q2025-1-3']);
  assert(EXAMS.practice.questions.every(x => TOPIC_OF[x.id] === TOPIC_OF['q2025-1-3']) && EXAMS.practice.questions[0].id === 'q2025-1-3');
  await c.exitExam();
  assert(!('practice' in EXAMS) && s.hash() === '#stats', 'left for the statistics');
  const names = Array.from(c.weakFirst([{ n: 1, bad: 1 }, { n: 20, bad: 15 }, { n: 10, bad: 0 }, { n: 20, bad: 5 }]), t => t.n + '-' + t.bad);
  assert.deepStrictEqual(names, ['20-15', '1-1', '20-5'], 'one question says little about a topic');

  // more mistakes than one test takes: 30 tests and 10 open questions at most, and the page says so
  store[STATS] = JSON.stringify({ sessions: ['2010-1', '2025-1', '2024-1'].map((key, i) =>
    session(EXAMS, key, `2026-06-0${i + 1}T10:00:00Z`, { wrong: EXAMS[key].questions.filter(x => x.num <= 20 || x.type === 'open').map(x => x.num), grade: true })) });
  c.go('stats-history');
  c.go('stats');
  assert(s.html().includes('ერთ ტესტში მაქსიმუმ 30 ტესტური და 10 ღია კითხვაა'));
  c.startMistakes('');
  assert.deepStrictEqual([tests(EXAMS.practice).length, opens(EXAMS.practice).length], [30, 10]);
}

/* ── The start page and the cover ───────────────────────────────────────── */
async function checkStartPage(plant) {
  const s = app(plant), { c, store, EXAMS, fire } = s;
  const says = paper => (c.welcomeHtml().match(new RegExp(`aria-label="${paper}: ([^"]*)"`)) || [])[1];

  // a new student: every paper is „გაუვლელი“, nothing to continue or to correct
  let html = c.welcomeHtml();
  assert(s.screen() === 'welcome-screen' && s.parts['wlc-body'].innerHTML === html, 'the site opens on it');
  assert.strictEqual(count(html, '<span>გაუვლელი</span>'), Object.keys(EXAMS).length, 'every paper once, none taken');
  assert(html.indexOf('<b>2025</b>') < html.indexOf('<b>2021 II</b>') && html.indexOf('<b>2021 II</b>') < html.indexOf('<b>2010</b>'), 'the latest first');
  assert(!html.includes('ახალი') && !html.includes('wlc-unfinished'), '„ახალი“ reads as newly added');
  assert.strictEqual(count(html, ' disabled'), 2, 'no mistakes and no topics yet');

  // results: the best finished attempt; an attempt with ungraded answers does not hide it, alone it asks for grading
  const taken = (key, date, wrong, grade) => session(EXAMS, key, date, { wrong: tests(EXAMS[key]).slice(0, wrong).map(q => q.num), grade });
  const sessions = [
    taken('2025-1', '2026-06-01T10:00:00Z', 7, true),      // 63 of 70
    taken('2025-1', '2026-06-02T10:00:00Z', 14, true),     // 56 of 70
    taken('2025-1', '2026-06-03T10:00:00Z', 0),
    taken('2021-2', '2026-06-04T10:00:00Z', 0),
    taken('2019-1', '2026-06-05T10:00:00Z', 21, true),     // 49 of 70
    taken('2018-1', '2026-06-06T10:00:00Z', 28, true),     // 42 of 70
    taken('2017-1', '2026-06-07T10:00:00Z', 35, true),     // 35 of 70
  ];
  store[STATS] = JSON.stringify({ sessions });
  html = c.welcomeHtml();
  assert.deepStrictEqual(['2025', '2021, II ვარიანტი', '2021, I ვარიანტი', '2019', '2018', '2017'].map(says), ['90%', 'შეაფასეთ', 'გაუვლელი', '70%', '60%', '50%']);
  [['2025-1', 'good'], ['2019-1', 'fair'], ['2018-1', 'weak'], ['2017-1', 'bad']].forEach(([key, colour]) =>
    assert(html.includes(`class="wlc-tile is-done lv-${colour}" onclick="openPaper('${key}')"`), `${key} is ${colour}`));
  assert(html.includes('<small>7 გავლილი გამოცდა</small>') && html.includes(`<small>${c.mistakesOf(c.knowledge(), '').length} კითხვა</small>`) && !html.includes(' disabled'));

  // every paper leads where its button says: to its cover, to the grading, back into the exam
  c.openPaper('2024-1');
  assert(s.hash() === '#start-2024-1' && s.html().includes('ივლისი, 2024'));
  c.openPaper('2021-2');
  assert(s.hash() === `#result-${sessions[3].id}` && /საბოლოო შედეგი \d+ ღია პასუხის შეფასების შემდეგ გამოჩნდება/.test(s.html()));

  // an unfinished exam: saved while it runs and when it is left; deleted, it stays deleted whatever the browser does next
  await c.startExam('2022-1');
  const [test, open] = [tests(EXAMS['2022-1']), opens(EXAMS['2022-1'])];
  c.setAnswers({ [test[0].id]: 'ა', [`open_${open[0].id}`]: 'პასუხი', [`open_${open[1].id}`]: ' ' });
  delete store[PROGRESS];
  fire('beforeunload');
  assert(store[PROGRESS], 'a refresh in the middle of an exam loses nothing');
  c.document.hidden = true;
  c.document.visibilityState = 'hidden';
  c.navigate(1);
  assert.strictEqual(JSON.parse(store[PROGRESS]).qIndex, 1, 'a background tab keeps saving');
  delete store[PROGRESS];
  fire('visibilitychange');
  assert(!store[PROGRESS], 'an exam deleted in another tab was brought back by the background one');
  c.document.hidden = false;
  c.document.visibilityState = 'visible';
  await c.exitExam();
  assert.strictEqual(s.screen(), 'welcome-screen');
  assert.strictEqual(says('2022, I ვარიანტი'), 'დაწყებული');
  const done = EXAMS['2022-1'].questions.filter(q => c.isDone(q, JSON.parse(store[PROGRESS]).answers)).length;
  assert(done >= 1 && c.welcomeHtml().includes('<strong>2022, I ვარიანტი</strong>') && c.welcomeHtml().includes(`50 კითხვიდან ${done} შევსებულია`));
  c.openPaper('2022-1');
  assert(s.screen() === 'exam-screen' && c.given()[test[0].id] === 'ა', 'the button of an unfinished paper goes on with it');
  await c.exitExam();
  await c.discardProgress();
  c.document.visibilityState = 'hidden';
  fire('visibilitychange');
  fire('beforeunload');
  assert(!store[PROGRESS], 'the deleted exam came back');
  assert.strictEqual(says('2022, I ვარიანტი'), 'გაუვლელი');
}

async function checkCover(plant) {
  const s = app(plant), { c, store, EXAMS } = s;
  c.go('start-2010-1');
  assert(s.html().includes('ტესტის მაქსიმალური ქულაა - 75.') && s.html().includes('გეძლევათ 3 სთ 30 წთ.') && s.html().includes('ივლისი, 2010'), 'the cover of 2010');
  assert(s.html().includes('ტესტური დავალება (28)') && s.html().includes('ღია დავალება (13)'));
  assert(/aria-pressed="true" aria-label="2010: გაუვლელი"/.test(s.html()) && count(s.html(), 'aria-pressed="true"') === 1, 'the open paper is marked in the list');

  // results and colours in the list; the button goes on with an unfinished exam, starting anew asks first
  store[STATS] = JSON.stringify({ sessions: [session(EXAMS, '2025-1', '2026-06-01T10:00:00Z', { wrong: tests(EXAMS['2025-1']).slice(0, 26).map(q => q.num), grade: true })] });   // 44 of 70
  store[PROGRESS] = JSON.stringify({ examKey: '2024-1', answers: { 'q2024-1-1': 'ა' }, qIndex: 0, secondsLeft: 100 });
  c.go('start-2024-1');
  assert(/class="is-done lv-weak"[^>]*aria-label="2025: 63%"/.test(s.html()) && /class="is-run "[^>]*aria-label="2024: დაწყებული"/.test(s.html()));
  assert(s.html().includes('onclick="resumeExam()"') && s.html().includes(`onclick="startExam('2024-1')">თავიდან დაწყება`));
  c.go('start-2025-1');
  assert(!s.html().includes('resumeExam()'), 'another paper simply starts');

  // „შეაფასეთ“ in the list opens the answers that wait for a grade
  const waits = session(EXAMS, '2023-1', '2026-06-02T10:00:00Z');
  store[STATS] = JSON.stringify({ sessions: [waits] });
  c.go('start-2024-1');
  assert(new RegExp(`go\\('result-${waits.id}'\\)"><b>2023</b><span>შეაფასეთ`).test(s.html()));
}

/* ── The exam ───────────────────────────────────────────────────────────── */
// Every question of every paper is drawn; the buttons of its parts save what the first version of the site saved
async function checkExam(plant) {
  const s = app(plant), { c, store, EXAMS } = s;
  const card = () => s.parts['exam-card'].innerHTML, body = () => s.parts['ex-body'].innerHTML;
  const at = id => c.goToQuestion(EXAMS[c.runs()].questions.findIndex(q => q.id === id));
  const button = { setAttribute() {} };
  for (const key of Object.keys(EXAMS)) {
    await c.startExam(key);
    EXAMS[key].questions.forEach((q, i) => {
      c.goToQuestion(i);
      const html = card();
      assert(!html.includes('undefined') && !html.includes('[object') && html.includes(q.text), `${q.id} is drawn`);
      assert.strictEqual(count(html, 'class="pic"'), q.img ? 1 : 0, `${q.id}: its picture`);
      const fields = q.type === 'mcq' ? 4 : { matching: q.items.length * (q.table_columns || []).length, selection: c.statementsOf(q).length, select_three: c.statementsOf(q).length }[q.sub_type]
        ?? (q.items.filter(item => !item.example).length || 1);
      assert.strictEqual(count(html, 'class="ex-opt"') + count(html, 'class="mt-cell"') + count(html, '<textarea') + count(html, '<select') + count(html, '<input'), fields, `${q.id}: something to press or to fill in`);
      if (!['selection', 'select_three'].includes(q.sub_type)) assert.strictEqual(count(html, '<li>'), c.statementsOf(q).length, `${q.id}: its statements, once`);
    });
    await c.exitExam();
  }

  await c.startExam('2010-1');
  at('q2010-1-31');
  ['4', '1', '2', '2'].forEach(c.markNumber);
  assert.deepStrictEqual(json(c.given()['sel_q2010-1-31']), ['1', '4'], 'a second press takes a mark back');
  assert(count(body(), 'aria-pressed="true"') === 2 && !body().includes('disabled'));
  at('q2010-1-29');
  c.markCell(0, 'გ', button);
  c.markCell(0, 'ბ', button);
  c.markCell(1, 'ა', button);
  c.markCell(1, 'გ', button);
  c.markCell(1, 'გ', button);          // a second press takes it back
  assert.deepStrictEqual(json(c.given()['match_q2010-1-29']), { 0: ['გ', 'ბ'], 1: ['ა'] });
  at('q2010-1-37');
  c.saveText('q2010-1-37_37.x', '4');
  at('q2010-1-29');
  at('q2010-1-37');
  assert(/<option value="4" selected>4\. რიბოსომებზე<\/option>/.test(card()), 'the chosen word is still there');
  await c.submitExam();
  const saved = s.stats().sessions[0], grid = saved.openResults.find(r => r.qId === 'q2010-1-29'), t = c.computeReviewTotals(saved, EXAMS['2010-1']);
  assert.deepStrictEqual(json(grid.items.map(x => [x.id, x.typed])), [['29.1', 'ბ, გ'], ['29.2', 'ა']]);
  assert.strictEqual(t.totalRight, 2 + 2 + 1, 'the grid 2, the list 2, one blank of three 1');
  assert(t.complete, 'the site has graded them itself');

  // three of a list: a fourth cannot be chosen
  await c.startExam('2012-1');
  at('q2012-1-56');
  ['5', '1', '2'].forEach(c.markNumber);
  assert(body().includes('არჩეულია 3') && count(body(), ' disabled') === c.statementsOf(EXAMS['2012-1'].questions[55]).length - 3);
  assert.deepStrictEqual(['56.1', '56.2', '56.3'].map(n => c.given()[`open_q2012-1-56_${n}`]), ['1', '2', '5']);
  c.markNumber('1');
  assert(body().includes('არჩეულია 2') && !body().includes(' disabled'));
  await c.exitExam();
  assert.strictEqual(JSON.parse(store[PROGRESS]).answers['open_q2012-1-56_56.1'], '2');
}

/* ── A question or a key changed on the site ────────────────────────────── */
async function checkRefresh(plant) {
  const s = app(plant), { c, store, EXAMS } = s;
  const saved    = () => s.stats().sessions;
  const outdated = () => saved().filter(x => c.isOutdated(x)).map(x => x.examKey);
  const see      = tab => { c.go('start-2025-1'); c.go('stats' + tab); return s.html(); };
  const button   = () => see('').includes('recheckAllSessions()');

  // every paper taken just now, by the code of the site itself: nothing to refresh
  const keys = Object.keys(EXAMS);
  let clock = 1.8e12;
  s.run('Date.now = () => window.clock');
  for (const key of keys) {
    c.clock = clock += 1000;                                                                // every result has its own number
    await c.startExam(key);
    c.setAnswers(Object.fromEntries(tests(EXAMS[key]).map(q => [q.id, 'ა'])));
    await c.submitExam(true);
  }
  assert.strictEqual(saved().length, keys.length);
  assert.deepStrictEqual(outdated(), [], 'a test taken just now has nothing to refresh');
  assert(!button(), 'the refresh button after a new test');
  // nor does a result in the form of the first version of the site
  assert(!keys.some(key => c.isOutdated(session(EXAMS, key, '2026-06-01T10:00:00Z', { grade: true }))));

  // the key of one question changes: only the test that holds it is marked and refreshed
  const stats = s.stats();
  stats.sessions.push({ ...stats.sessions[0], id: 5, examKey: '2009-1' });                  // its paper does not exist: left as it is
  store[STATS] = JSON.stringify(stats);
  const before = saved(), points = c.computeReviewTotals(before.find(x => x.examKey === '2024-1'), EXAMS['2024-1']).totalRight;
  tests(EXAMS['2024-1']).find(q => q.answer === 'ა').answer = 'ბ';
  assert.deepStrictEqual(outdated(), ['2024-1']);
  assert(button() && s.html().includes('საიტზე შეიცვალა 1 გავლილი გამოცდის'));
  assert.strictEqual(count(see('-history'), '>საიტზე შეიცვალა<'), 1);
  await c.recheckAllSessions();
  assert(s.asked.pop().includes('1 გამოცდის ქულა შეიცვალა'), 'the page says what the refresh changed');
  assert.deepStrictEqual(outdated(), []);
  assert(!button(), 'the button goes once the result is refreshed');
  assert(see('-history').includes(`${points - 1} / 70<small>ადრე: ${points} / 70</small>`), 'the points before and after');
  assert.deepStrictEqual(saved().filter(x => x.examKey !== '2024-1'), before.filter(x => x.examKey !== '2024-1'), 'the other results stay as they are');

  // the next change is noticed too: the answer of a part, then a question
  opens(EXAMS['2015-1'])[0].items[0].answer = 'ა';
  assert.deepStrictEqual(outdated(), ['2015-1']);
  await c.recheckAllSessions();
  assert(s.asked.pop().includes('ქულები არ შეცვლილა'));
  EXAMS['2019-1'].questions[0].text = 'შეცვლილი კითხვა';
  assert.deepStrictEqual(outdated(), ['2019-1']);
  await c.recheckAllSessions();
  assert(!button() && see('-history').includes(`ადრე: ${points} / 70`), 'the former points are not forgotten');
}

/* ── Nothing is deleted, cleared or finished by one press ───────────────── */
async function checkQuestions(plant) {
  const s = app(plant), { c, store, EXAMS } = s;
  const sessions = [
    session(EXAMS, '2025-1', '2026-06-01T10:00:00Z', { wrong: [3], grade: true }),
    session(EXAMS, '2021-1', '2026-07-01T10:00:00Z', { wrong: [1, 2], grade: true }),
  ];
  const five = Object.fromEntries(tests(EXAMS['2020-1']).slice(0, 5).map(q => [q.id, 'ა']));
  const reset = () => {
    store[STATS] = JSON.stringify({ sessions });
    store[PROGRESS] = JSON.stringify({ examKey: '2020-1', qIndex: 2, answers: five, secondsLeft: 3000 });
  };

  // every button of every page that speaks of deleting, clearing, finishing or starting anew, pressed with the answer „no“
  const pages = ['', 'start-2020-1', 'start-2025-1', 'stats', 'stats-topics', 'stats-history', 'stats-mistakes', `result-${sessions[0].id}`, 'exam'];
  const pressed = new Set();
  for (const address of pages) {
    reset();
    c.go('stats');
    c.go(address);
    const html = [s.parts[s.screen()], s.parts['wlc-body'], s.parts['ex-side']].map(p => p.innerHTML).join('');
    const risky = [...html.matchAll(/<button[^>]*?onclick="([^"]*)"[^>]*>(.*?)<\/button>/gs)]
      .filter(([tag, , text]) => /წაშლ|გასუფთავ|დასრულ|თავიდან/.test(plain(text) + (tag.match(/aria-label="([^"]*)"/) || [])[1]));
    for (const [, action] of risky) {
      const before = JSON.stringify(store), n = s.asked.length, runs = c.runs();
      s.answer = '';
      s.run(action);
      await s.later();
      assert.strictEqual(s.asked.length, n + 1, `no question before ${action}`);
      assert(/გაუქმება|დარჩენა|გაგრძელება/.test(s.asked[n]), 'the question has a way back');
      assert(JSON.stringify(store) === before && c.runs() === runs, `„no“ and still ${action}`);
      pressed.add(action.replace(/\d{5,}/, 'N'));
    }
    s.answer = 'yes';
    if (c.runs()) await c.exitExam();
  }
  assert.deepStrictEqual([...pressed].sort(), ['confirmReset()', 'deleteAttempt(N)', 'discardProgress()', `startExam('2020-1')`, 'submitExam()'], 'all five kinds of buttons were found and pressed');

  // „yes“ does it, and only that
  reset();
  c.go('stats-history');
  await c.deleteAttempt(sessions[1].id);
  assert(s.asked.pop().includes('2021, I ვარიანტი, 1 ივლისი'), 'the question names the exam');
  assert.deepStrictEqual(s.stats().sessions.map(x => x.examKey), ['2025-1']);
  await c.confirmReset();
  assert(/1 გამოცდის შედეგი.*ექსპორტი/.test(s.asked.pop()), 'clearing names what is lost and offers the export');
  assert(!store[STATS] && store[PROGRESS], 'the statistics are cleared, the unfinished exam is not');
  assert(s.html().includes('ჯერ ცარიელია'));
  c.go('');
  await c.discardProgress();
  assert(s.asked.pop().includes('2020: შევსებულია 5 კითხვა') && !store[PROGRESS]);

  // another exam takes the place of an unfinished one only after a question; an empty one is no loss
  reset();
  s.answer = '';
  await c.startExam('2025-1');
  assert(!c.runs() && JSON.parse(store[PROGRESS]).examKey === '2020-1' && s.asked.pop().includes('წინა გამოცდა დაუსრულებელია'));
  s.answer = 'yes';
  await c.startExam('2025-1');
  assert(c.runs() === '2025-1' && JSON.parse(store[PROGRESS]).examKey === '2025-1');
  await c.exitExam();
  s.asked.length = 0;
  await c.startExam('2024-1');
  assert(c.runs() === '2024-1' && !s.asked.length, 'nothing was filled in: no question');

  // the question before the end names what is missing
  const [a, b] = [tests(EXAMS['2024-1']), opens(EXAMS['2024-1'])];
  const written = Object.fromEntries(b.flatMap(q => Array.from(c.unitsOf(q), unit => ['open_' + unit, 'პასუხი'])));
  c.setAnswers({ ...Object.fromEntries(a.slice(2).map(q => [q.id, 'ა'])), ...written });
  s.answer = '';
  await c.submitExam();
  assert(s.asked.pop().includes('პასუხი აკლია კითხვებს: 1, 2. დასრულების შემდეგ') && c.runs());
  c.setAnswers({ ...c.given(), [a[0].id]: 'ა', [a[1].id]: 'ა' });
  await c.submitExam();
  assert(s.asked.pop().includes('ყველა კითხვას უპასუხეთ') && c.runs());

  // the time runs out while a question is open: the exam ends without an answer and is counted once
  s.answer = null;
  const waiting = c.submitExam();
  c.setTime(1);
  s.tick();
  await waiting;
  assert(!c.runs() && !s.parts.ask.open && !store[PROGRESS] && s.stats().sessions.length === 3, 'one result, no question left open');
  assert(s.html().includes('დრო ამოიწურა: '));

  // „yes“ is pressed in the very last second: still one result
  await c.startExam('2019-1');
  const last = c.submitExam();
  s.press('yes');
  c.setTime(1);
  s.tick();
  await last;
  assert.strictEqual(s.stats().sessions.length, 4);
}

/* ── The address says what is open ──────────────────────────────────────── */
async function checkAddresses(plant) {
  const s = app(plant), { c, store, EXAMS } = s;
  c.go('start-2025-1');
  await c.startExam('2025-1');
  assert.deepStrictEqual(s.entries(), ['', '#start-2025-1', '#exam']);
  c.choose('ბ');
  c.navigate(1);

  // back in the middle of an exam asks; „no“ stays, „yes“ leaves and keeps the answers
  s.answer = '';
  s.back();
  await s.later();
  assert(s.asked.length === 1 && c.runs() && s.hash() === '#exam', 'the back button must not leave an exam silently');
  const reload = app(plant, { ...store }, '#exam');
  assert(reload.screen() === 'exam-screen' && Object.values(reload.c.given()).join() === 'ბ' && JSON.parse(reload.store[PROGRESS]).qIndex === 1, 'a refresh goes on with the exam');
  s.answer = 'yes';
  s.back();
  await s.later();
  assert(!c.runs() && s.screen() === 'welcome-screen' && s.hash() === '' && JSON.parse(store[PROGRESS]).qIndex === 1);

  // a finished exam takes the place of the running one: back leads to its cover
  c.go('start-2025-1');
  c.resumeExam();
  await c.submitExam();
  const id = s.stats().sessions[0].id;
  assert.deepStrictEqual(s.entries().slice(-2), ['#start-2025-1', `#result-${id}`]);
  assert(s.html().includes('გამოცდა დასრულდა'));
  s.back();
  assert(s.hash() === '#start-2025-1' && s.html().includes('class="cv"'));
  assert(app(plant, { ...store }, `#result-${id}`).html().includes('გავლილია: '), 'a refresh shows the same result');

  // the parts of the statistics are one step in the history; a year with one attempt opens it, with two the history
  c.go('stats');
  s.run(s.html().match(/onclick="(go\('stats-history', true\))"/)[1]);
  assert(s.html().includes('class="hs"') && s.hash() === '#stats-history');
  s.back();
  assert.strictEqual(s.hash(), '#start-2025-1');
  c.go('stats');
  const year = label => s.html().match(new RegExp(`class="yr [^"]*" onclick="([^"]*)" aria-label="${label}: `))[1];
  assert.deepStrictEqual(['2025', '2024'].map(year), [`go('result-${id}')`, `go('start-2024-1')`]);
  store[STATS] = JSON.stringify({ sessions: [...s.stats().sessions, session(EXAMS, '2025-1', '2026-06-01T10:00:00Z', { grade: true }), session(EXAMS, '2020-1', '2026-06-02T10:00:00Z', { grade: true })] });
  c.go('stats-topics');
  c.go('stats');
  s.run(year('2025'));
  assert(s.hash() === '#stats-history' && count(s.html(), 'class="hs-go"') === 2, 'both attempts of 2025, not that of 2020');

  // an address of nothing opens the start page
  ['#start-constructor', '#start-2009-1', '#result-1', '#result-constructor', '#nothing', '#exam', '#', '#start-'].forEach(hash => {
    const other = app(plant, {}, hash);
    assert(other.screen() === 'welcome-screen' && other.hash() === (hash === '#' ? '#' : ''), hash);
  });
  assert(app(plant, { ...store }, '#stats-constructor').html().includes('class="sx-cols"'));
}

// A browser that stores nothing: the exam, its result and the statistics still work until the page is closed
async function checkNoStorage(plant) {
  const s = app(plant, null), { c } = s;
  await c.startExam('2025-1');
  c.choose('ა');
  await c.exitExam();
  assert(c.welcomeHtml().includes('48 კითხვიდან 1 შევსებულია'));
  c.resumeExam();
  await c.submitExam();
  assert(s.html().includes('გამოცდა დასრულდა') && count(s.html(), 'class="rv-q"') === 48, 'the result is shown');
  c.go('stats');
  assert(s.html().includes('1 გავლილი გამოცდა'));
  await c.confirmReset();
  assert(s.html().includes('ჯერ ცარიელია'));
}

function checkLevels(plant) {
  const { c } = app(plant);
  assert.deepStrictEqual([0, 54, 55, 69, 70, 79, 80, 100].map(c.level), ['lv-bad', 'lv-bad', 'lv-weak', 'lv-weak', 'lv-fair', 'lv-fair', 'lv-good', 'lv-good']);
}

/* ── The numbers of the statistics and of a result ──────────────────────── */
async function checkStatistics(plant) {
  const s = app(plant), { c, store, EXAMS } = s;
  const see = tab => { c.go('start-2025-1'); c.go('stats' + tab); return s.html(); };
  assert(see('').includes('ჯერ ცარიელია') && s.html().includes('pickStatsFile()'), 'a new student can bring the results of another device');

  const full = (key, date, wrong) => session(EXAMS, key, date, { wrong: tests(EXAMS[key]).slice(0, wrong).map(q => q.num), grade: true });
  const gone = { ...full('2010-1', '2026-06-01T10:00:00Z', 0), examKey: '2009-1' };                                          // a paper that does not exist
  const list = [gone, full('2010-1', '2026-06-02T10:00:00Z', 15), full('2025-1', '2026-06-10T10:00:00Z', 20), full('2025-1', '2026-06-11T10:00:00Z', 10),   // 60 of 75, 50 and 60 of 70
    session(EXAMS, '2021-2', '2026-06-12T10:00:00Z')];                                                                       // its written answers wait
  list[2].shift = [-1, 0];
  delete list[4].openGrades;
  store[STATS] = JSON.stringify({ sessions: list });

  let html = see('');
  assert(html.includes('4 გავლილი გამოცდა') && /<strong>2021, II ვარიანტი:<\/strong> \d+ ღია პასუხი შესაფასებელია/.test(html));
  assert(plain(html).includes('79% საშუალო შედეგი, 3 გამოცდა 170 ქულა 215-დან'), 'the three graded attempts');
  assert(plain(html).includes('სულ ქულა 170 / 215') && plain(html).includes('დაკარგული ქულა 45'));
  assert(html.includes('aria-label="2025: 79%, საშუალო 2 ცდიდან"') && html.includes('aria-label="2010: 80%"') && html.includes('aria-label="2021, II ვარიანტი: შეაფასეთ"') && html.includes('aria-label="2012: გაუვლელი"'));
  assert.strictEqual(count(html, '" style="--p:'), 3, 'a bar for every graded attempt');

  html = see('-history');
  assert.strictEqual(count(html, 'class="hs-go"'), 4);
  assert(html.indexOf('12 ივნისი') < html.indexOf('11 ივნისი') && html.indexOf('10 ივნისი') < html.indexOf('>2 ივნისი'), 'the latest first');
  assert(html.includes('<small>II ვარიანტი</small>') && html.includes('შესაფასებელი') && html.includes('ადრე: 51 / 70'));
  c.showYear('2025');
  assert.strictEqual(count(s.html(), 'class="hs-go"'), 2, 'only 2025');
  c.go(`result-${list[2].id}`);
  s.back();
  assert.strictEqual(count(s.html(), 'class="hs-go"'), 2, 'back from a result: still only 2025');
  see('');
  assert.strictEqual(count(see('-history'), 'class="hs-go"'), 4, 'opened anew: all exams');

  // the mistakes of a year, the most frequent first
  store[STATS] = JSON.stringify({ sessions: [session(EXAMS, '2025-1', '2026-06-01T10:00:00Z', { wrong: [3], blank: [5], grade: true }),
    session(EXAMS, '2025-1', '2026-06-02T10:00:00Z', { blank: [3], grade: true }), session(EXAMS, '2015-1', '2026-06-03T10:00:00Z', { wrong: [59, 60], grade: true })] });
  html = see('-mistakes');
  assert.strictEqual(count(html, 'class="fold ms"'), 4);
  assert(html.includes('<summary><b>2×</b>') && html.includes('2025, №3: 2 ცდიდან 0 სწორი') && html.includes('თქვენი პასუხი') && html.includes('პასუხი გამოტოვებულია'));
  assert(html.includes('<th scope="row">4. ეპითელური</th><td><i class="rv-ok">დ</i></td>'), 'a grid with its right letters');
  c.showYear('2015');
  assert.strictEqual(count(s.html(), 'class="fold ms"'), 2);

  // the result of an exam: every question with its mark, grading, the mistakes alone; nothing typed becomes code
  const paper = session(EXAMS, '2015-1', '2026-06-05T10:00:00Z', { wrong: [1, 2, 3], blank: [11, 60] });
  paper.openResults.find(r => r.num === 61).typed = '<img src=x onerror=alert(1)>';
  paper.openResults.find(r => r.num === 59).items[3].typed = '<img src=y>';
  store[STATS] = JSON.stringify({ sessions: [paper] });
  c.go(`result-${paper.id}`);
  assert(!/<img src=[xy]/.test(s.html()) && count(s.html(), '&lt;img src=') === 2, 'a typed answer is shown as text');
  assert.strictEqual(count(s.html(), 'class="rv-q"'), 65);
  assert(plain(s.html()).includes('54 სწორი 1 ნაწილობრივ 3 არასწორი 2 გამოტოვებული 5 შესაფასებელი') && s.html().includes('3 ქულა 4-დან'), 'three rows of the grid are right');
  assert(s.html().includes(`${54 + 3} ქულა 75-დან. საბოლოო შედეგი ${1 + 1 + 1 + 3 + 4} ღია პასუხის`));
  const units = opens(EXAMS['2015-1']).filter(q => q.num > 60).flatMap(q => Array.from(c.unitsOf(q)));
  units.forEach(unit => c.gradeOpenResult(paper.id, unit, true));
  assert(plain(s.html()).includes('89% 67 ქულა 75-დან') && s.html().includes('<strong class="lv-good">89%'));
  c.gradeOpenResult(paper.id, units[0], true);
  assert(s.html().includes('საბოლოო შედეგი 1 ღია'), 'the same grade again takes it back');
  c.gradeOpenResult(paper.id, units[0], false);
  assert(plain(s.html()).includes('88% 66 ქულა 75-დან'));
  c.showOnlyWrong(true);
  assert.strictEqual(count(s.html(), 'class="rv-q"'), 7, 'three wrong, two blank, one half right, one graded ✗');

  // a list in a result: chosen right, chosen wrong, forgotten
  const marked = session(EXAMS, '2010-1', '2026-06-06T10:00:00Z', { grade: true });
  marked.openResults.find(r => r.num === 31).items[0].typed = '1, 2';
  store[STATS] = JSON.stringify({ sessions: [marked] });
  c.go(`result-${marked.id}`);
  assert(/op-ok"><b>1<\/b><span>[^<]*<\/span><em>სწორი/.test(s.html()) && /op-bad"><b>2<\/b><span>[^<]*<\/span><em>არასწორი/.test(s.html()) && /op-miss"><b>4<\/b><span>[^<]*<\/span><em>გამოგრჩათ/.test(s.html()));
}

/* ── What the first version of the site has saved ───────────────────────── */
function checkOldResults(plant) {
  const s = app(plant), { c, store, EXAMS } = s;
  // tables whose options say „ა)“ were always counted wrong; an unfinished exam holds the same letters
  const old = session(EXAMS, '2013-1', '2026-06-01T10:00:00Z', { grade: true });
  const row = old.mcqResults.find(r => r.num === 29);
  Object.assign(row, { selected: row.correct + ')', isRight: false });
  old.mcqResults.find(r => r.num === 45).selected = 'დ)';
  delete old.openGrades;
  old.openResults.forEach(r => r.items.forEach(item => { item.typed = ''; }));
  store[STATS] = JSON.stringify({ sessions: [old] });
  assert.strictEqual(c.computeReviewTotals(old, EXAMS['2013-1']).totalRight, tests(EXAMS['2013-1']).length - 1, 'the right letter with a bracket is right');
  assert(!c.mistakesOf(c.knowledge(), '').some(k => k.q.num === 29));
  c.go(`result-${old.id}`);
  assert(!s.html().includes('undefined') && /op-bad"><b>დ<\/b>.*?<em>თქვენი პასუხი/.test(s.html()), 'the wrong letter with a bracket is marked');

  store[PROGRESS] = JSON.stringify({ examKey: '2013-1', qIndex: 28, answers: { 'q2013-1-29': 'ა)', 'match_q2013-1-55': { 0: ['ა'] }, 'open_q2013-1-57_57.1': 'დაწყებული' }, secondsLeft: 500 });
  c.resumeExam();
  assert(/data-key="ა" aria-pressed="true"/.test(s.parts['exam-card'].innerHTML), 'the chosen letter is marked again');
  assert.deepStrictEqual(json(c.given()['match_q2013-1-55']), { 0: ['ა'] });
}

/* ── Files ──────────────────────────────────────────────────────────────── */
async function checkFiles(plant) {
  const s = app(plant), { c, store, EXAMS } = s;
  const one = session(EXAMS, '2025-1', '2026-06-01T10:00:00Z', { wrong: [3], grade: true });
  const two = session(EXAMS, '2015-1', '2026-06-02T10:00:00Z', { wrong: [59], grade: true });
  store[STATS] = JSON.stringify({ sessions: [one, two], practice: { 'q2025-1-3': [5, true] } });
  c.exportStats();
  const bring = async (site, text) => { await site.c.importStats({ files: [{ text: async () => text }], value: 'x' }); await site.later(); return site.asked.pop(); };

  const other = app(plant, { [STATS]: JSON.stringify({ sessions: [two] }) }, '#stats');
  assert((await bring(other, s.files[0])).includes('დაემატა 1 გამოცდა'));
  assert.deepStrictEqual(other.stats(), json({ sessions: [one, two], practice: { 'q2025-1-3': [5, true] } }), 'the missing exam, in order, and the practice');
  assert((await bring(other, s.files[0])).includes('უკვე გაქვთ'));
  const kept = other.store[STATS];
  const broken = { id: 1, examKey: '2025-1', date: '2026-06-01', mcqResults: [], openResults: [] };
  for (const text of ['not a file', '[]', '{"sessions":5}', JSON.stringify({ sessions: [null, { ...broken, examKey: 'constructor' }, { ...broken, id: "1');alert(1)//" },
    { ...broken, date: 'x' }, { ...broken, mcqResults: [null] }, { ...broken, openGrades: 5 }, { ...broken, shift: 5 }], practice: 'x' })]) {
    assert(/ვერ მოხერხდა|უკვე გაქვთ/.test(await bring(other, text)));
    assert.deepStrictEqual(JSON.parse(other.store[STATS]).sessions, JSON.parse(kept).sessions, text.slice(0, 40));
  }

  // the file for an AI: every question of every exam in full, no HTML
  c.exportForAI();
  const text = s.files[1];
  assert.strictEqual(count(text, '\n**'), EXAMS['2025-1'].questions.length + EXAMS['2015-1'].questions.length);
  assert(text.includes('**3 [არასწორი]**') && text.includes('- ქულა: ') && text.includes('- 2015: ') && !/<\/?[a-z]/.test(text) && !text.includes('undefined'));
  assert(text.includes('  - (59.4) ეპითელური პასუხი: 9; სწორი: დ; შეფასება: არასწორი'));
}

const CHECKS = { checkBank, checkPoints, checkPractice, checkStartPage, checkCover, checkExam, checkRefresh, checkQuestions, checkAddresses, checkNoStorage, checkLevels, checkStatistics, checkOldResults, checkFiles };

const PLANTS = {
  'a list that the options speak of is lost': ['      ["1", "ცელულოზა"],\n      ["2", "გლიკოგენი"],\n      ["3", "ქიტინი"],\n      ["4", "სახამებელი"]\n', ''],
  'a key outside the grid': ['{"id": "59.4", "text": "ეპითელური", "answer": "დ"}', '{"id": "59.4", "text": "ეპითელური", "answer": "X"}'],
  'a tag left open': ['<strong><u>არ წარმოადგენს</u></strong> ბიოპოლიმერს', '<strong><u>არ წარმოადგენს</u><strong> ბიოპოლიმერს'],
  'the order of three numbers counted': ["return q.sub_type === 'select_three' ? inPlace(q, typed) : typed;", 'return typed;'],
  'the order of letters counted': ['.split(/[,\\s]+/).filter(Boolean).sort((a, b) =>', '.split(/[,\\s]+/).filter(Boolean).filter((a, b) => a ||'],
  'an extra mark costs nothing': ['- q.scoring.penalty_per_extra *', '- 0 *'],
  'too many marks still give points': ['marks.length >= q.scoring.zero_if_marked_gte ? 0 :', ''],
  'columns counted without the rule': [' - RIGHT_COLUMNS_LESS[q.id]);', ');'],
  'blanks of 2013 counted without the rule': [' - RIGHT_PARTS_LESS[q.id]);', ');'],
  'the letter that the key accepts too': [".filter(mark => mark !== ALSO_RIGHT[partKey(q, item)]);", ';'],
  'an example graded': ['(q.items || []).filter(item => !item.example)', '(q.items || [])'],
  'one part makes a question done': ['Object.values(typedOf(q, given)).every(text => text.trim())', 'Object.values(typedOf(q, given)).some(text => text.trim())'],
  'a waiting part not noticed': ["grades[unit] === undefined && (typed[unit] || '').trim())) return 'mark';", "false)) return 'mark';"],
  'points with a long tail': ['Math.round(points * 10) / 10', 'points'],
  'the bracket of an old letter kept in a result': ['r.selected && bare(r.selected)', 'r.selected'],
  'the bracket of an old letter kept in an exam': ['answers[q.id] = bare(answers[q.id]);', ';'],
  'a fourth number of three': ["${!on && chosen.length >= most ? ' disabled' : ''}", ''],
  'a mark cannot be taken back': ['if (!now.delete(letter)) now.add(letter);', 'now.add(letter);'],
  'a number cannot be taken back': ['before.includes(number) ? before.filter(n => n !== number) :', ''],
  'the statements of a question lost': ['statements(q) + examOptions(q', 'examOptions(q'],
  'the picture lost': ['    ${picture(q)}\n    <div class="ex-body"', '    <div class="ex-body"'],
  'right answers taken for mistakes': ['k => !k.ok && (!year', 'k => k.ok && (!year'],
  'blank tests forgotten': ['q.id in picked ?', 'picked[q.id] ?'],
  'practice results ignored': ['if (k && at > k.at)', 'if (false)'],
  'practice outweighs a later exam': ['if (k && at > k.at)', 'if (k)'],
  'other years mixed in': ['.has(year)));', '.size > 0));'],
  'practice not closed': ['\n  practice = null;\n', '\n'],
  'an ungraded practice answer lost silently': ['if (left && !await ask(', 'if (false && !await ask('],
  'a half right question counted as known': ['part: false, bad: false', 'part: true, bad: false'],
  'one question makes the weakest topic': ['(t.n - t.bad + 2) / (t.n + 4)', '(t.n - t.bad) / t.n'],
  'the topic of another question': ['TOPIC_OF[k.q.id] === i), bad', 'TOPIC_OF[k.q.id] !== i), bad'],
  'the worst result shown': ['Math.max(...done)', 'Math.min(...done)'],
  'an ungraded attempt counted': ['tries.filter(t => t.complete)', 'tries'],
  'the unfinished exam not marked': ['saved.examKey === key) return', 'false) return'],
  'a deleted exam comes back': ["  currentExamKey = null;\n}", '}'],
  'a background tab brings a deleted exam back': ['if (document.hidden && !store.get(PROGRESS_KEY)) return;', ''],
  'a changed key goes unnoticed': ['[r.qId, r.text, r.correct]', '[r.qId, r.text, (exam.questions.find(q => q.id === r.qId) || {}).answer]'],
  'a changed answer of a part goes unnoticed': ['(r.items || []).map(item => [String(item.id), item.modelAnswer])', '((exam.questions.find(q => q.id === r.qId) || {}).items || []).map(item => [String(item.id), item.answer])'],
  'unchanged results refreshed as well': ['outdated = stats.sessions.filter(isOutdated);', 'outdated = stats.sessions;'],
  'the former points forgotten': ['session.shift = (session.shift', 'session.moved = (session.shift'],
  'an exam finished without a question': ['if (!timeUp && !await ask(finishQuestion())) return;', ''],
  'the end of the time asks too': ['if (!timeUp && !await', 'if (!await'],
  'a question left open when the time is up': ['  stopExam();\n  closeAsk();', '  stopExam();'],
  'an exam finished twice': ["  if (!running()) return;       // the time ran out while the question was open\n", ''],
  'an unfinished exam deleted without a question': ['if (p && !await ask({', 'if (false && !await ask({'],
  'an attempt deleted without a question': ["if (!await ask({ title: 'წაიშალოს ეს გამოცდა", "if (false && !await ask({ title: 'წაიშალოს ეს გამოცდა"],
  'the statistics cleared without a question': ["if (!await ask({ title: 'გასუფთავდეს", "if (false && !await ask({ title: 'გასუფთავდეს"],
  'an unfinished exam replaced silently': ['if (!practice && !await mayReplace(key)) return;', ''],
  'a question about an empty exam': ['if (!p || !filled(p)) return true;', 'if (!p) return true;'],
  'any button means yes': ["box.returnValue === 'yes'", 'true'],
  'the wrong attempt deleted': ['s => s.id !== id', 's => s.id === id'],
  'the unfinished exam cleared with the statistics': ['store.drop(STORAGE_KEY);', 'store.drop(STORAGE_KEY); store.drop(PROGRESS_KEY);'],
  'a browser without storage loses the result': ['unsaved[key] = text;', ''],
  'the missing answers not named': ['!isDone(q, answers)).map', 'isDone(q, answers)).map'],
  'back leaves an exam silently': ["    history.pushState(null, '', '#exam');\n    return exitExam();", '    saveProgress();\n    stopExam();'],
  'a refresh loses the exam': ["if (page === 'exam') return resumeExam();", ''],
  'back leads into the finished exam': ["go('result-' + recordSession(key, answers), true)", "go('result-' + recordSession(key, answers))"],
  'every tab a step in the history': ["tab && '-' + tab}', true)", "tab && '-' + tab}')"],
  'an address of nothing breaks the page': ['isPaper(what) && !EXAMS', 'EXAMS[what] && !EXAMS'],
  'an unknown part of the statistics breaks the page': ["typeof STAT_TABS[tab] !== 'string'", '!(tab in STAT_TABS)'],
  'the chosen year forgotten after a result': ["if (tab !== statTab) statYear = '';", "statYear = '';"],
  'the chosen year stays for ever': ["if (tab !== statTab) statYear = '';", ''],
  'a year with two attempts opens one': ['mine.length === 1 ? `go(', 'true ? `go('],
  'grading not reached from the list': ['p.review ? `go(', 'false ? `go('],
  'the end of the time not said': ['outOfTime = timeUp;', ''],
  'another limit for red': ["[55, 'weak', 'სუსტი']", "[60, 'weak', 'სუსტი']"],
  'another limit for green': ["[80, 'good', 'კარგი']", "[81, 'good', 'კარგი']"],
  'ungraded exams in the average of a year': ['full = mine.filter(a => a.complete)', 'full = mine'],
  'ungraded exams in the total': ['done = list.filter(a => a.complete), missed', 'done = list, missed'],
  'a paper that is gone breaks the statistics': ['.filter(s => EXAMS[s.examKey])\n', '\n'],
  'the oldest first': ['a.exam.year === statYear).reverse()', 'a.exam.year === statYear)'],
  'a typed answer runs as code': ["escHtml((typed[unit] || '').trim())", "((typed[unit] || '').trim())"],
  'a typed letter runs as code': ["escHtml(mine) || 'გამოტოვებული'", "(mine) || 'გამოტოვებული'"],
  'a grade cannot be taken back': ['if (s.openGrades[unit] === right) delete', 'if (false) delete'],
  'right answers among the mistakes': ["if (onlyWrong && states[i] === 'ok') return '';", ''],
  'a forgotten number not shown': ["(on ? 'სწორი' : 'გამოგრჩათ')", "'სწორი'"],
  'the same exam imported twice': ['isSession(s) && !have.has(s.id)', 'isSession(s)'],
  'a damaged file imported': ['isSession(s) && !have.has(s.id)', '!have.has(s && s.id)'],
  'the practice left out of the import': ['stats.practice[id] = r;', ';'],
  'the AI file without the right answers': ["mcqIsCorrect(picked[q.id], q.answer) ? 'სწორი'", "true ? 'სწორი'"],
};

// an error in a function nobody waits for is an error of the check too
let lost = null;
process.on('unhandledRejection', e => { lost = e; });
async function run(check, plant) {
  let timer;
  lost = null;
  await Promise.race([check(plant), new Promise((done, fail) => { timer = setTimeout(() => fail(new Error('waits for ever')), 5000); })]);
  clearTimeout(timer);
  await new Promise(done => setImmediate(done));
  if (lost) throw lost;
}

(async () => {
  for (const check of Object.values(CHECKS)) await run(check);       // the code itself must pass, or every break would look noticed
  console.log(`${Object.keys(CHECKS).length} checks passed: ${Object.keys(CHECKS).map(n => n.slice(5)).join(', ')}`);
  const at = process.argv.indexOf('--plant');
  if (at < 0) return;
  const [part, parts] = (process.argv[at + 1] || '1/1').split('/').map(Number);
  const mine = Object.entries(PLANTS).filter((_, i) => i % parts === part - 1);
  let missed = 0;
  for (const [name, plant] of mine) {
    if (SOURCE.split(plant[0]).length !== 2) {
      console.log('plant applies', SOURCE.split(plant[0]).length - 1, 'times:', name);
      missed++;
      continue;
    }
    let caught = '';
    for (const [check, f] of Object.entries(CHECKS)) {
      try {
        await run(f, plant);
      } catch {
        caught = check.slice(5);
        break;
      }
    }
    console.log(caught ? `caught by ${caught}:` : 'MISSED:', name);
    if (!caught) missed++;
  }
  console.log(`${mine.length} plants, ${missed} missed`);
  process.exitCode = missed ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
