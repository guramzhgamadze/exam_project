// ============================================================
// question.js  —  The parts of a question: its text, picture and statements, the options of a test, what the student
//                 fills in under an open question and how that is graded; the same parts in the exam and in a result
// Depends on: ui.js
// ============================================================

// A tag left open in the question bank must not reach into what stands after it
function tidy(html) {
  const box = document.createElement('template');
  box.innerHTML = html;
  return box.innerHTML;
}

// The bank writes with a few tags (sup, sub, strong, u, br): the same as plain text
function htmlToPlain(s) {
  return String(s ?? '')
    .replace(/<sup>(.*?)<\/sup>/gi, '^$1').replace(/<sub>(.*?)<\/sub>/gi, '_$1')
    .replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

/* ── Statements and pictures ────────────────────────────────────────────── */
// [number or letter, text]; some statements have no number, some have everything in the first place
const statementsOf = q => (q.stmts || []).map(s => Array.isArray(s) ? (s[1] ? s : ['', s[0]]) : ['', s]);

function statements(q) {
  const rows = statementsOf(q).map(([key, text]) => `<li>${key ? `<b>${key}</b>` : ''}<span>${tidy(text)}</span></li>`);
  return rows.length ? `<ul class="st">${rows.join('')}</ul>` : '';
}

const picture = q => q.img
  ? `<button class="pic" onclick="enlarge('${q.img}')" aria-label="სურათის გადიდება"><img src="${q.img}" alt="ილუსტრაცია" loading="lazy"></button>` : '';

function enlarge(src) {
  const box = document.getElementById('big-picture');
  box.innerHTML = `<button class="sheet-x" onclick="this.closest('dialog').close()" aria-label="დახურვა">${icon('close')}</button><div><img src="${src}" alt="ილუსტრაცია"></div>`;
  box.showModal();
  box.lastElementChild.scrollLeft = (box.lastElementChild.scrollWidth - innerWidth) / 2;      // on a phone it is wider than the screen
}

/* ── A test ─────────────────────────────────────────────────────────────── */
// The letter of an option without its bracket: some tables of the bank say "ა)", their key says "ა"
const bare = letter => String(letter).replace(/[)\s]+$/, '');

// answerKey is one letter ("ა") or several right ones ("ა|გ")
function mcqIsCorrect(selected, answerKey) {
  if (!selected || !answerKey) return false;
  return answerKey.split('|').map(s => s.trim()).includes(bare(selected));
}

// The options as [letter, cells]: one cell of text each, several in a table
const optionsOf = q => q.table
  ? q.table.rows.map(([letter, ...cells]) => [bare(letter), cells])
  : q.choices.map(splitChoice).map(([letter, text]) => [letter, [text]]);
const columnsOf = q => q.table ? (q.table.cols || q.table.columns || []).slice(1) : [];      // 2011 №53 has no names

const tableHead = q => columnsOf(q).length ? `<p class="tb-head" aria-hidden="true"><b></b>${columnsOf(q).map(c => `<span>${tidy(c)}</span>`).join('')}</p>` : '';
const cellsOf   = (q, cells) => cells.map((cell, i) => `<span>${columnsOf(q)[i] ? `<i class="sr">${columnsOf(q)[i]}: </i>` : ''}${tidy(cell)}</span>`).join('');
const optionBox = (q, name) => `<div class="${name}${q.table ? ' is-table' : ''}" style="--n:${optionsOf(q)[0][1].length}"`;

function examOptions(q, chosen) {
  const option = ([letter, cells]) => `<button class="ex-opt" data-key="${letter}" aria-pressed="${chosen === letter}" onclick="choose('${letter}')"><b>${letter}</b>${cellsOf(q, cells)}</button>`;
  return `${optionBox(q, 'ex-opts')} role="group" aria-labelledby="ex-text">${tableHead(q)}${optionsOf(q).map(option).join('')}</div>`;
}

// The options with the right one and the wrong choices marked; picks: { letter: times, '': times left blank }
function markedOptions(q, picks) {
  const option = ([letter, cells]) => {
    const right = mcqIsCorrect(letter, q.answer), n = picks[letter];
    const mine  = n ? `თქვენი პასუხი${n > 1 ? `, ${n}-ჯერ` : ''}` : '';
    return `<div class="op${right ? ' op-ok' : n ? ' op-bad' : ''}"><b>${letter}</b>${cellsOf(q, cells)}<em>${right ? 'სწორი' : mine}</em></div>`;
  };
  return `${optionBox(q, 'ops')}>${tableHead(q)}${optionsOf(q).map(option).join('')}</div>`
    + (picks[''] ? `<p class="sx-note">პასუხი გამოტოვებულია${picks[''] > 1 ? ` ${picks['']}-ჯერ` : ''}.</p>` : '');
}

/* ── An open question: what the student fills in ────────────────────────── */
// Most open questions have parts; what is graded is every part or, without parts, the question itself (a „unit“).
// A part given as an example is not graded.
const partKey = (q, item) => `${q.id}_${item.id}`;
const partsOf = q => (q.items || []).filter(item => !item.example);
const unitsOf = q => (q.items || []).length ? partsOf(q).map(item => partKey(q, item)) : [q.id];

// "ბ, გ" → [ბ, გ]; numbers in their order
const listed = text => String(text || '').split(/[,\s]+/).filter(Boolean).sort((a, b) => a.localeCompare(b, 'ka', { numeric: true }));

// { unit: the student's answer }. The names inside `given` are those of the first version of the site, so an exam that
// was begun there goes on here.
function typedOf(q, given) {
  if (q.sub_type === 'matching') {
    const rows = given['match_' + q.id] || {};
    return Object.fromEntries(q.items.map((item, i) => [partKey(q, item), listed((rows[i] || []).join()).join(', ')]));
  }
  if (q.sub_type === 'selection') return { [partKey(q, q.items[0])]: listed((given['sel_' + q.id] || []).join()).join(', ') };
  const typed = Object.fromEntries(unitsOf(q).map(unit => [unit, given['open_' + unit] || '']));
  return q.sub_type === 'select_three' ? inPlace(q, typed) : typed;
}

// Three numbers chosen from a list: their order means nothing, so a right one goes to its own place
function inPlace(q, typed) {
  const chosen = partsOf(q).map(item => (typed[partKey(q, item)] || '').trim()).filter(Boolean);
  const others = chosen.filter(number => !q.items.some(item => item.answer === number));
  return Object.fromEntries(q.items.map(item => [partKey(q, item), chosen.includes(item.answer) ? item.answer : others.shift() || '']));
}

function examParts(q, given) {
  if (q.sub_type === 'matching') return matchingGrid(q, given['match_' + q.id] || {});
  if (q.sub_type === 'selection') return numberList(q, given['sel_' + q.id] || [], Infinity);
  if (q.sub_type === 'select_three') return numberList(q, chosenOf(q, given), q.items.length);
  if (q.sub_type === 'fill_in') return blanks(q, given);
  const field = (unit, more) => `<textarea id="ta-${unit}" ${more} rows="2" placeholder="ჩაწერეთ პასუხი..." oninput="saveText('${unit}', this.value)">${escHtml(given['open_' + unit] || '')}</textarea>`;
  if (!(q.items || []).length) {
    return `<p class="ex-ask">ყურადღებით გაეცანით დავალების პირობას და გაეცით კონკრეტული, ამომწურავი პასუხი.</p>${field(q.id, 'class="is-whole" aria-labelledby="ex-text"')}`;
  }
  return q.items.map(item => {
    const name = `<b>${item.id}</b><span>${tidy(item.text)}</span>`, unit = partKey(q, item);
    return item.example
      ? `<div class="pt"><p>${name}</p><div class="answer model">${tidy(item.answer)} <em>ნიმუში</em></div></div>`
      : `<div class="pt"><label for="ta-${unit}">${name}</label>${field(unit, '')}</div>`;
  }).join('');
}

// Rows against letters: any number of letters in a row
function matchingGrid(q, rows) {
  const row = (item, i) => {
    const cell = letter => `<button class="mt-cell" aria-pressed="${(rows[i] || []).includes(letter)}" aria-label="${escHtml(item.text)}: ${letter}" onclick="markCell(${i}, '${letter}', this)">${letter}</button>`;
    return `<div class="mt-row"><p>${rowName(item, i)}</p><div>${q.table_columns.map(cell).join('')}</div></div>`;
  };
  return `${statements(q)}<div class="mt">${q.items.map(row).join('')}</div>`;
}

const rowName = (item, i) => `${/^\d/.test(item.text) ? '' : `${i + 1}. `}${tidy(item.text)}`;

// Statements to choose from, no more than `most` of them
function numberList(q, chosen, most) {
  const option = ([number, text]) => {
    const on = chosen.includes(number);
    return `<button class="ex-opt" data-key="${number}" aria-pressed="${on}" onclick="markNumber('${number}')"${!on && chosen.length >= most ? ' disabled' : ''}><b>${number}</b><span>${tidy(text)}</span></button>`;
  };
  return `${most < Infinity ? `<p class="ex-ask">აირჩიეთ ${most} პასუხი. არჩეულია ${chosen.length}.</p>` : ''}
    <div class="ex-opts" role="group" aria-labelledby="ex-text">${statementsOf(q).map(option).join('')}</div>`;
}
const chosenOf = (q, given) => q.items.map(item => given['open_' + partKey(q, item)]).filter(Boolean);

// A number of the list for every letter of the text; where the numbers stand in the picture, they are typed
function blanks(q, given) {
  const list = statementsOf(q), inList = q.items.every(item => list.some(([number]) => number === item.answer));
  const field = item => {
    const unit = partKey(q, item), now = (given['open_' + unit] || '').trim();
    if (!inList) return `<input id="ta-${unit}" maxlength="3" autocomplete="off" value="${escHtml(now)}" oninput="saveText('${unit}', this.value)">`;
    return `<select id="ta-${unit}" onchange="saveText('${unit}', this.value)"><option value="">აირჩიეთ</option>${list.map(([number, text]) =>
      `<option value="${number}"${now === number ? ' selected' : ''}>${number}. ${escHtml(htmlToPlain(text))}</option>`).join('')}</select>`;
  };
  return `${statements(q)}<div class="fi">${q.items.map(item => `<label for="ta-${partKey(q, item)}"><b>${blankName(item)}</b>${field(item)}</label>`).join('')}</div>`;
}
const blankName = item => String(item.id).split('.').pop().toUpperCase();        // "37.x" → "X"

/* ── An open question: grades and points ────────────────────────────────── */
// Grids, lists and blanks have one exact answer: the site grades them itself, a written answer is graded by the student
const gradesItself = q => !!q.sub_type;

// The official key of 2014 №58 accepts this letter too, without asking for it
const ALSO_RIGHT = { 'q2014-1-58_58.2': 'ვ' };
const marksOf = (q, item, typed) => listed((typed[partKey(q, item)] || '').toLowerCase()).filter(mark => mark !== ALSO_RIGHT[partKey(q, item)]);

// { unit: right? } of every unit; undefined: nothing to grade or not graded yet
function gradesOf(q, typed, given) {
  if (!gradesItself(q)) return Object.fromEntries(unitsOf(q).map(unit => [unit, given[unit]]));
  return Object.fromEntries(partsOf(q).map(item => [partKey(q, item), (typed[partKey(q, item)] || '').trim()
    ? marksOf(q, item, typed).join() === listed(item.answer.toLowerCase()).join() : undefined]));
}

// Questions that the examination centre does not score part by part; the rules stand in its answers
const RIGHT_COLUMNS_LESS = { 'q2010-1-33': 2, 'q2010-1-34': 1, 'q2011-1-58': 2, 'q2014-1-58': 2 };
const RIGHT_PARTS_LESS   = { 'q2013-1-54': 1 };

function openPoints(q, typed, grades) {
  const parts = Object.values(grades), right = parts.filter(Boolean).length;
  if (q.id in RIGHT_PARTS_LESS) return Math.max(0, right - RIGHT_PARTS_LESS[q.id]);
  if (q.id in RIGHT_COLUMNS_LESS) {
    const isRight = letter => q.items.every(item => marksOf(q, item, typed).includes(letter) === listed(item.answer).includes(letter));
    return Math.max(0, q.table_columns.filter(isRight).length - RIGHT_COLUMNS_LESS[q.id]);
  }
  if (q.scoring) {                                    // 2010 №31 and 32: a point for every right mark, less for too many
    const marks = marksOf(q, q.items[0], typed), hits = marks.filter(mark => listed(q.items[0].answer).includes(mark)).length;
    return marks.length >= q.scoring.zero_if_marked_gte ? 0 : Math.max(0, hits - q.scoring.penalty_per_extra * (marks.length - hits));
  }
  return right / parts.length * q.score;
}

// ok, part (some of the points), bad, none (left blank) or mark (something waits for the student's grade)
function openState(q, typed, given) {
  const grades = gradesOf(q, typed, given), points = openPoints(q, typed, grades);
  if (unitsOf(q).some(unit => grades[unit] === undefined && (typed[unit] || '').trim())) return 'mark';
  if (points >= q.score) return 'ok';
  if (points > 0) return 'part';
  return Object.values(grades).every(grade => grade === undefined) ? 'none' : 'bad';
}

// A grid, a list or blanks with the right answers and, in a result, with those of the student (typed)
function markedParts(q, typed) {
  if (['selection', 'select_three'].includes(q.sub_type)) {
    const right  = q.items.flatMap(item => listed(item.answer)), mine = typed ? q.items.flatMap(item => listed(typed[partKey(q, item)])) : right;
    const option = ([number, text]) => {
      const ok = right.includes(number), on = mine.includes(number);
      return `<div class="op${ok ? (on ? ' op-ok' : ' op-miss') : on ? ' op-bad' : ''}"><b>${number}</b><span>${tidy(text)}</span><em>${ok ? (on ? 'სწორი' : 'გამოგრჩათ') : on ? 'არასწორი' : ''}</em></div>`;
    };
    return `<div class="ops">${statementsOf(q).map(option).join('')}</div>`;
  }
  const grades = typed && gradesOf(q, typed, {}), name = q.sub_type === 'fill_in' ? blankName : rowName;
  const row = (item, i) => {
    const unit = partKey(q, item), mine = typed && (typed[unit] || '').trim();
    return `<tr><th scope="row">${name(item, i)}</th>${typed ? `<td><i class="rv-${mine ? (grades[unit] ? 'ok' : 'bad') : 'none'}">${escHtml(mine) || 'გამოტოვებული'}</i></td>` : ''}<td><i class="rv-ok">${tidy(item.answer)}</i></td></tr>`;
  };
  return `${statements(q)}<table class="mk"><thead><tr><td></td>${typed ? '<th scope="col">თქვენი პასუხი</th>' : ''}<th scope="col">სწორი პასუხი</th></tr></thead>
    <tbody>${q.items.map(row).join('')}</tbody></table>`;
}

// The right answers part by part; mine(unit, right answer): what a result shows in their place
function rightParts(q, mine = (unit, right) => `<div class="answer model">${tidy(right)}</div>`) {
  if (!(q.items || []).length) return mine(q.id, q.single_answer);
  return q.items.map(item => `<section class="pt">
      <p><b>${item.id}</b><span>${tidy(item.text)}${item.example ? ' <em>ნიმუში</em>' : ''}</span></p>
      ${item.example ? `<div class="answer model">${tidy(item.answer)}</div>` : mine(partKey(q, item), item.answer)}
    </section>`).join('');
}
