// Ensemble di browser: gabungan probabilitas ML + DL, skor risiko, keputusan gate, dan penjelasan.
// Terjemahan dari backend/app/ensemble; parameter dari data/model/ensemble.json.
import { isMissing, r2, r4 } from './math.js';

export class Ensemble {
  constructor(p) {
    this.p = p;
    this.classes = p.classes;
    this.weights = p.weights;
    this.decisionMap = p.decision_map;
    this.topK = p.explain.top_k;
    this.setRiskClasses(p.risk_classes);
  }

  setRiskClasses(list) { this.riskClasses = list; this.riskIdx = list.map((c) => this.classes.indexOf(c)); }

  combine(ml, dl) { return ml.map((v, i) => this.weights.ml * v + this.weights.dl * dl[i]); }
  risk(p) { return this.riskIdx.reduce((s, i) => s + p[i], 0); }
  argmaxLabel(p) { return this.classes[p.indexOf(Math.max(...p))]; }
  probaObj(p) { return Object.fromEntries(this.classes.map((c, i) => [c, r4(p[i])])); }
  decision(label) { return this.decisionMap[label]; }
  decisionLabel(decision) { return this.p.decision_labels[decision]; }

  /** Occlusion: ganti satu atribut dengan nilai tipikal, ukur perubahan skor risiko ensemble.
   *  riskOf(record) menghitung skor risiko ensemble untuk record lain (preprocessing -> ML + DL -> gabung). */
  explain(features, baseRisk, riskOf, pre) {
    const ex = this.p.explain;
    const drivers = [];
    for (const col of ex.perturbed_features) {
      const value = features[col];
      const typical = pre.typical[col];
      if (!isMissing(value) && value === typical) continue;
      const impact = baseRisk - riskOf({ ...features, [col]: typical });
      drivers.push({
        feature: col,
        label: pre.labels[col] ?? col,
        value: isMissing(value) ? pre.missingLabel : (typeof value === 'number' ? r2(value) : value),
        typical_value: typical,
        impact: r4(impact),
        direction: impact > 0 ? ex.increase_label : ex.decrease_label,
      });
    }
    drivers.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
    return drivers.slice(0, this.topK);
  }
}
