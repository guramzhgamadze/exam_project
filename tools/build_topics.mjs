// js/topics.js: the 25 sections of the national programme and the section of every question.
// The map is that of the WordPress plugin (biology-exam/data/themes.map.json); the names stand here.
// usage: node tools/build_topics.mjs [--check]     --check compares js/topics.js with the map and with js/data.js
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = name => fs.readFileSync(path.join(ROOT, name), 'utf8');
const THEMES = {
  ujredi: ['უჯრედი', {
    1.1: 'უჯრედი, სიცოცხლის ძირითადი ერთეული',
    1.2: 'უჯრედის სტრუქტურული კომპონენტები',
    1.3: 'უჯრედის ქიმიური შედგენილობა',
    1.4: 'პლასტიკური და ენერგეტიკული ცვლა',
    1.5: 'უჯრედის გაყოფა',
  }],
  gamravleba: ['ორგანიზმთა გამრავლება', {
    2.1: 'უსქესო გამრავლება',
    2.2: 'სქესობრივი გამრავლება',
  }],
  adamiani: ['ადამიანი', {
    3.1: 'ქსოვილები',
    3.2: 'საყრდენ-მამოძრავებელი სისტემა',
    3.3: 'საჭმლის მომნელებელი სისტემა',
    3.4: 'ნივთიერებათა ტრანსპორტი: სისხლი და სუნთქვა',
    3.5: 'შარდგამომყოფი სისტემა',
    3.6: 'მფარავი სისტემა',
    3.7: 'მარეგულირებელი სისტემები',
    3.8: 'შეგრძნების ორგანოები',
    3.9: 'რეპროდუქციული სისტემა',
  }],
  genetika: ['გენეტიკა', {
    4.1: 'მემკვიდრეობითობის კანონზომიერებები',
    4.2: 'სქესის გენეტიკა',
    4.3: 'ადამიანის გენეტიკა',
    4.4: 'ცვალებადობა',
  }],
  ekologia: ['ეკოლოგია', {
    5.1: 'ეკოლოგიური ფაქტორები',
    5.2: 'ეკოლოგიური სისტემა',
  }],
  evolucia: ['ევოლუციური მოძღვრება', {
    6.1: 'ევოლუციური თეორია',
    6.2: 'მიკროევოლუცია',
    6.3: 'მაკროევოლუცია',
  }],
};

const map = JSON.parse(read('biology-exam/data/themes.map.json'));
const box = {};
vm.runInNewContext(`${read('js/data.js')};this.EXAMS = EXAMS;`, box);
const ids = Object.values(box.EXAMS).flatMap(exam => exam.questions.map(q => q.id));
const lost = ids.filter(id => !map[id] || !THEMES[map[id].t]);
if (lost.length) throw new Error(`questions without a topic: ${lost.join(' ')}`);

const topics = [], place = {};
for (const [key, [theme, sections]] of Object.entries(THEMES)) {
  for (const code of [...Object.keys(sections).sort(), null]) {              // null: the question fits no single section
    if (!ids.some(id => map[id].t === key && map[id].s === code)) continue;
    place[`${key} ${code}`] = topics.length;
    topics.push({ theme, title: code ? sections[code] : `${theme}, სხვა კითხვები` });
  }
}
const out = `// Made by tools/build_topics.mjs, not by hand
const TOPICS = ${JSON.stringify(topics, null, 1)};
// question id: its place in TOPICS
const TOPIC_OF = {
${ids.map(id => `  '${id}': ${place[`${map[id].t} ${map[id].s}`]},`).join('\n')}
};
`;
if (process.argv.includes('--check')) {
  const same = read('js/topics.js').replace(/\r\n/g, '\n') === out;
  console.log(`${topics.length} topics, ${ids.length} questions, js/topics.js ${same ? 'is up to date' : 'IS OLD'}`);
  process.exitCode = same ? 0 : 1;
} else {
  fs.writeFileSync(path.join(ROOT, 'js', 'topics.js'), out);
  console.log(`${topics.length} topics, ${ids.length} questions written`);
}
