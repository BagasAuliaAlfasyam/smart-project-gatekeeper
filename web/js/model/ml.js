// ML di browser: Logistic Regression (imputer median -> standard scaler -> softmax multinomial).
// Terjemahan dari backend/app/ml; parameter dari data/model/ml.json.
import { softmax } from './math.js';

export class MLModel {
  constructor(p) {
    this.p = p;
    this.algorithm = p.algorithm;
    this.displayName = p.display_name;
  }

  /** Probabilitas per kelas dari vektor fitur hasil preprocessing. */
  proba(x) {
    const { imputer_median: med, scaler_mean: mu, scaler_scale: sc, coef, intercept } = this.p;
    const z = x.map((v, i) => ((Number.isNaN(v) ? med[i] : v) - mu[i]) / sc[i]);
    return softmax(coef.map((w, k) => w.reduce((s, wi, i) => s + wi * z[i], intercept[k])));
  }
}
