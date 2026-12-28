// ============================================================
// practice.js  —  What the student knows now, topic by topic, and tests made of one's own mistakes
// Depends on: data.js (EXAMS), topics.js (TOPICS, TOPIC_OF), ui.js, question.js, app.js, analytics.js
// ============================================================

const PRACTICE  = 'practice';   // key of the running practice test in EXAMS
const MAX_TESTS = 30;           // questions in one practice test; the others wait for the next one
const MAX_OPEN  = 10;

/* ── What the student knows now ─────────────────────────────────────────── */
// The latest result of every question met in an exam. A blank test counts as missed, as in the statistics; an open
// question counts once it is graded, and only the full points make it right. Practice results (stats.practice) only
// bring the picture up to date.
function knowledge() {
  const { sessions, practice: drilled = {} } = loadStats();
  const known = {};
  [...sessions].sort((a, b) => new Date(a.date) - new Date(b.date)).forEach(s => {
    const exam = EXAMS[s.examKey];
    if (!exam) return;
    const right = rightIn(s);
    exam.questions.forEach(q => {
      const ok = right(q);
      if (ok === undefined) return;
      const k = known[q.id] || (known[q.id] = { missed: 0, metIn: new Set(), missedIn: new Set() });
      Object.assign(k, { q, ok, at: +new Date(s.date) });
      k.metIn.add(s.year);
      if (!ok) { k.missed++; k.missedIn.add(s.year); }
    });
  });
  Object.entries(drilled).forEach(([id, [at, ok]]) => {
    const k = known[id];
    if (k && at > k.at) Object.assign(k, { ok, drilled: at });
  });
  return Object.values(known);
}

// Whether a question of a finished exam was answered right; undefined: an open answer without a grade
function rightIn(s) {
  const picked = pickedIn(s), typed = typedIn(s), words = { ok: true, part: false, bad: false };
  return q => q.type === 'mcq' ? (q.id in picked ? mcqIsCorrect(picked[q.id], q.answer) : undefined) : words[openState(q, typed, s.openGrades || {})];
}

// Mistakes made in one year ('': in any) and not corrected since
function mistakesOf(known, year) {
  return known.filter(k => !k.ok && (!year || (k.missedIn.size ? k.missedIn : k.metIn).has(year)));
}

const ofType  = (list, type) => list.filter(k => k.q.type === type);
const tooMany = list => ofType(list, 'mcq').length > MAX_TESTS || ofType(list, 'open').length > MAX_OPEN;   // for one practice test

/* ── Running a practice test ────────────────────────────────────────────── */
// The engine runs it like an exam, but loadStats()/saveStats() then work on practice.stats (analytics.js):
// the percentages, the history and a saved unfinished exam stay as they are.
function startPractice(list, title, label) {
  // not practised yet first, then the longest ago; among equals the most often missed
  const byNeed = (a, b) => (a.drilled || 0) - (b.drilled || 0) || b.missed - a.missed;
  const pick   = (type, max) => ofType(list, type).sort(byNeed).slice(0, max);
  const questions = [...pick('mcq', MAX_TESTS), ...pick('open', MAX_OPEN)].map((k, i) => ({ ...k.q, num: i + 1 }));
  if (!questions.length) return;
  const points  = type => questions.filter(q => q.type === type).reduce((sum, q) => sum + q.score, 0);
  const minutes = Math.max(10, Math.round((points('mcq') + points('open')) * 2.1 / 5) * 5);   // 70 points have two and a half hours
  EXAMS[PRACTICE] = {
    year: 'ვარჯიში', variant: '', variantLabel: label, title, date: `${questions.length} კითხვა`,
    duration: `${Math.floor(minutes / 60)} სთ ${minutes % 60} წთ`, questions, practice: true,
  };
  practice = { stats: { sessions: [] }, before: loadStats().practice || {} };
  startExam(PRACTICE);
}

function startMistakes(year) {
  startPractice(mistakesOf(knowledge(), year), 'შეცდომების ტესტი', year || 'ყველა წელი');
}

function startTopic(i) {
  const list = knowledge().filter(k => TOPIC_OF[k.q.id] === i);
  startPractice([...list.filter(k => !k.ok), ...list.filter(k => k.ok)], 'ვარჯიში თემაზე', TOPICS[i].title);
}

// All that a practice test leaves in the saved statistics: { question id: [time, right?] }
function practiceResults(session) {
  const out = {}, right = rightIn(session), picked = pickedIn(session);
  EXAMS[PRACTICE].questions.forEach(q => {
    const ok = q.type === 'mcq' && !picked[q.id] ? undefined : right(q);       // a test left blank here changes nothing
    if (ok !== undefined) out[q.id] = [session.id, ok];
  });
  return out;
}

// Another page is asked for (route() in app.js). The practice test itself is never saved, so a written answer
// that has no grade yet would be lost.
async function leavePractice() {
  const s    = practice.stats.sessions[0];
  const left = s ? computeReviewTotals(s, EXAMS[PRACTICE]).ungradedTyped : 0;
  if (left && !await ask({ title: 'გსურთ შეფასების გარეშე გასვლა?', text: `${left} ღია პასუხი შეფასებული არ არის. თუ გახვალთ, ეს პასუხები წაიშლება, კითხვები კი შეცდომების სიაში დარჩება.`, yes: 'გასვლა', no: 'დარჩენა' })) {
    return history.pushState(null, '', `#result-${s.id}`);
  }
  practice = null;
  delete EXAMS[PRACTICE];
  route();
}

/* ── The topics ─────────────────────────────────────────────────────────── */
// TOPICS[i] = { theme, title }: the 25 sections of the national programme, made by tools/build_topics.mjs
function topicResults(known) {
  return TOPICS.map((t, i) => {
    const all = known.filter(k => TOPIC_OF[k.q.id] === i), bad = all.filter(k => !k.ok);
    return { i, ...t, n: all.length, bad: bad.length, pct: Math.round((all.length - bad.length) / all.length * 100) };
  });
}

// One question says little about a topic: two right and two wrong answers are added to each before they are compared
const strength  = t => (t.n - t.bad + 2) / (t.n + 4);
const weakFirst = topics => topics.filter(t => t.bad).sort((a, b) => strength(a) - strength(b));
