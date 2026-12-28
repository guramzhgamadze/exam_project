// ============================================================
// welcome.js  —  The start page: every paper with the student's best result, the mistakes test and the topics
// Depends on: data.js, topics.js, ui.js, question.js, app.js, analytics.js, practice.js
// ============================================================

// The best finished attempt, or that the open answers still wait for the student's own marks
function bestResult(sessions) {
  const tries = sessions.map(s => ({ id: s.id, ...computeReviewTotals(s, EXAMS[s.examKey]) }));
  const done  = tries.filter(t => t.complete).map(t => t.finalPct);
  if (!done.length) return { state: 'mark', text: 'შეაფასეთ', review: tries[tries.length - 1].id };
  const pct = Math.max(...done);
  return { state: 'done', text: `${pct}%`, pct };
}

// What the button of a paper says: unfinished, its result, or not taken yet (not „ახალი“: that reads as newly added)
function paperState(key, sessions, saved) {
  if (saved && saved.examKey === key) return { state: 'run', text: 'დაწყებული' };
  const tries = sessions.filter(s => s.examKey === key);
  return tries.length ? bestResult(tries) : { state: 'new', text: 'გაუვლელი' };
}

function openPaper(key) {
  const paper = paperState(key, loadStats().sessions, savedExam());
  if (paper.state === 'run') return resumeExam();
  go(paper.review ? `result-${paper.review}` : `start-${key}`);
}

/* ── The page ───────────────────────────────────────────────────────────── */
function unfinished(saved) {
  const exam = EXAMS[saved.examKey];
  return `<div class="wlc-unfinished">
    <p><strong>${nameOf(exam)}</strong>
      <span>დაუსრულებელია: ${exam.questions.length} კითხვიდან ${filled(saved)} შევსებულია</span></p>
    <button class="wlc-resume" onclick="resumeExam()">გაგრძელება</button>
    <button class="wlc-discard" onclick="discardProgress()">წაშლა</button>
  </div>`;
}

function welcomeHtml() {
  const { sessions } = loadStats(), saved = savedExam(), known = knowledge();
  const tile = ({ key, exam }) => {
    const p = paperState(key, sessions, saved);
    return `<button class="wlc-tile is-${p.state} ${p.pct === undefined ? '' : level(p.pct)}" onclick="openPaper('${key}')" aria-label="${nameOf(exam)}: ${p.text}"><b>${shortOf(exam)}</b><span>${p.text}</span></button>`;
  };
  const missed = mistakesOf(known, '').length, weak = weakFirst(topicResults(known))[0];
  const tool = (action, name, title, sub, off) => `<button class="wlc-tool" onclick="${action}"${off ? ' disabled' : ''}>${icon(name)}<span><strong>${title}</strong><small>${sub}</small></span></button>`;
  const later = 'გამოჩნდება პირველი ტესტის შემდეგ';
  return `${saved ? unfinished(saved) : ''}
    <section class="wlc-years">
      <h2>აირჩიეთ გამოცდის წელი</h2>
      <div class="wlc-tiles">${examGroups().flatMap(g => g.variants).map(tile).join('')}</div>
    </section>
    <div class="wlc-tools">
      ${tool(`startMistakes('')`, 'redo', 'შეცდომების ტესტი', !sessions.length ? later : missed ? `${missed} კითხვა` : 'შეცდომა არ გაქვთ', !missed)}
      ${tool(`go('stats-topics')`, 'target', 'სუსტი თემები', !sessions.length ? later : weak ? weak.title : 'შეცდომა არ გაქვთ', !sessions.length)}
      ${tool(`go('stats')`, 'chart', 'სტატისტიკა', sessions.length ? `${sessions.length} გავლილი გამოცდა` : 'ჯერ ცარიელია')}
    </div>`;
}

function renderWelcome() {
  document.getElementById('wlc-body').innerHTML = welcomeHtml();
}
