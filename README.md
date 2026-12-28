# 🧬 ბიოლოგია — ეროვნული გამოცდები 2010–2025

An interactive practice app for Georgia's National Exams (ერთიანი ეროვნული გამოცდები) in **Biology**. Take past exam papers in a faithful, exam-like interface, get instant MCQ scoring, grade your own open-ended answers, and track your progress over time.

🔗 **Live:** https://guramzhgamadze.github.io/exam_project/

> The interface and all content are in Georgian (ქართული). The app is fully client-side — no server, no accounts, no tracking. Everything is stored locally in your browser.

---

## ✨ Features

- **📄 18 official exam papers** spanning **2010–2025** (including the second variants for 2021 & 2022) — **983 questions** in total. The start page shows every paper with your best result in one of four colours.
- **📝 Exam mode** — one question at a time, the picture beside the answers (press it to enlarge), a live countdown timer, all question numbers in view, keyboard (↑ ↓ ← → and 1–4) and swipe navigation.
- **💾 Autosave & resume** — close the tab mid-exam and pick up exactly where you left off (answers + remaining time are restored). A refresh or the browser's back button loses nothing.
- **✅ Automatic grading** — tests, matching grids, lists and fill-in blanks are checked by the site with the scoring rules of the official answer sheets.
- **🖊️ Self-graded written answers** — mark each written part ✓/✗ against the right answer. The final mark is withheld until every written answer is graded.
- **📊 Statistics** — overall result, every year at a glance, full history, all mistakes with the options you picked.
- **🎯 Weak topics** — results by the sections of the national programme, with practice on a chosen topic.
- **🔁 Mistakes test** — a test made of the questions you got wrong (all years or one year). Practice never changes your exam results.
- **🛟 Nothing is lost by accident** — deleting, clearing, finishing and starting anew always ask first.
- **🤖 AI report export** — a Markdown report of all your answers vs. the correct ones, ready to paste into an AI for personalised study advice.
- **📤 Backup / restore** — export and import your statistics as JSON.
- **📱 Responsive** — from a small phone to a large monitor.

---

## 🧮 How scoring works

- Every question has the points of the official paper: 75 per paper in 2010–2015, 70 since then.
- A question with several parts gives its points part by part. Where the examination centre has its own rule (for example "the number of right columns less two" in 2010, 2011 and 2014), the site follows it. Totals are rounded to half a point.
- An exam is counted in your statistics **only once all written answers are graded**. Until then it is marked „შესაფასებელი“.
- If a question or a key is corrected on the site, the statistics offer to refresh the results that contain it.

---

## 🗂️ Project structure

```
exam_project/
├── index.html           # Page skeleton
├── css/styles.css       # All styling (no framework)
├── js/
│   ├── data.js          # The question bank (EXAMS), the single source of truth
│   ├── topics.js        # The topic of every question — made by tools/build_topics.mjs
│   ├── ui.js            # Icons, dates, colours of a result, the question before something is lost
│   ├── question.js      # The parts of a question: options, grids, lists, blanks, pictures, points
│   ├── app.js           # Pages and their addresses, the cover of a paper, the exam
│   ├── analytics.js     # Saved results, statistics, the result of an exam, export and import
│   ├── practice.js      # The mistakes test and practice by topic
│   └── welcome.js       # The start page
├── images/              # NAEC logos and question illustrations
└── tools/
    ├── check_site.js    # Self-check of the bank and the scripts
    └── build_topics.mjs # Writes js/topics.js
```

**Data model (localStorage):**
- `biology_exam_stats_v1` — completed sessions, answers, and grades of written answers.
- `biology_exam_progress_v1` — the in-progress exam for autosave/resume.

**After any change** run the self-check. With `--plant` it also breaks the code on purpose in 80 ways and reports every break that goes unnoticed (`--plant 1/4` … `4/4` share the work):

```bash
node tools/check_site.js
node tools/check_site.js --plant
```

---

## 🚀 Running locally

No build step and no dependencies — it's plain HTML/CSS/JS.

```bash
# clone, then either open index.html directly,
# or serve it (recommended, so images load consistently):
python -m http.server 8000
# → http://localhost:8000
```

> Static assets are cache-busted via a `?v=` query string in `index.html`. Bump it when you change `css/` or `js/` so browsers fetch the new files.

---

## 🛠️ Tech

Vanilla **HTML + CSS + JavaScript** — no frameworks, no build tooling, no external runtime dependencies. State persists in the browser via `localStorage`.

---

## 🔒 Privacy

All data (your answers, grades, and statistics) stays in **your browser only**. Nothing is uploaded anywhere. Clearing your browser storage erases it — use the export button to keep a backup.

---

## 🙏 Credits

Exam content © National Assessment and Examinations Center (შეფასებისა და გამოცდების ეროვნული ცენტრი). This is an unofficial study tool created for practice purposes.
