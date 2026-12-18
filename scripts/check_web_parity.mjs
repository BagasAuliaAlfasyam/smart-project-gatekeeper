// Uji kesetaraan mesin inferensi browser (web/js/engine.js + web/js/model/*) terhadap keluaran backend Python (scripts/web_parity_reference.py).
// Pemakaian: node scripts/check_web_parity.mjs <acuan.json>
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadEngine, PARTS } from '../web/js/engine.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const engine = await loadEngine(Object.fromEntries(PARTS.map((k) => [k, JSON.parse(fs.readFileSync(path.join(root, `web/data/model/${k}.json`), 'utf8'))])));
const ref = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));

let n = 0, maxDiff = 0, numMismatch = 0, labelMismatch = 0, driverMismatch = 0;
const cmpNum = (a, b) => { const d = Math.abs(a - b); maxDiff = Math.max(maxDiff, d); if (d > 1.00001e-4) numMismatch++; };
for (const row of ref.rows) {
  n++;
  const js = engine.decide(row.input), py = row.decide;
  for (const k of ['ml', 'dl', 'ensemble']) {
    for (const c of engine.classes) cmpNum(js.proba[k][c], py.proba[k][c]);
    cmpNum(js.risk_score[k], py.risk_score[k]);
  }
  cmpNum(js.confidence, py.confidence);
  for (const k of ['label_ml', 'label_dl', 'label', 'decision', 'decision_label', 'models_agree']) if (js[k] !== py[k]) labelMismatch++;
  const jf = js.drivers.map((d) => d.feature).join(','), pf = py.drivers.map((d) => d.feature).join(',');
  if (jf !== pf) { driverMismatch++; if (driverMismatch <= 3) console.log('driver beda:', jf, '|', pf); }
  else js.drivers.forEach((d, i) => cmpNum(d.impact, py.drivers[i].impact));
  for (const [k, fn] of [['ml', 'predictML'], ['dl', 'predictDL']]) {
    const s = engine[fn](row.input);
    for (const c of engine.classes) cmpNum(s.proba[c], row[k].proba[c]);
    if (s.label !== row[k].label || s.algorithm !== row[k].algorithm) labelMismatch++;
  }
}
let completeMismatch = 0;
for (const c of ref.complete) {
  const js = engine.completeFeatures(c.input);
  if (JSON.stringify(js.assumed_fields) !== JSON.stringify(c.assumed)) completeMismatch++;
  for (const k of Object.keys(c.features)) if (js.features[k] !== c.features[k] && !(js.features[k] == null && c.features[k] == null)) completeMismatch++;
}
console.log(JSON.stringify({ rows: n, max_abs_diff: maxDiff, numeric_mismatch_gt_1e4: numMismatch, label_mismatch: labelMismatch, driver_order_mismatch: driverMismatch, complete_mismatch: completeMismatch }));
process.exit(labelMismatch || driverMismatch || completeMismatch || numMismatch ? 1 : 0);
