// Web Worker: training + evaluasi pipeline di luar thread UI (lihat job.js).
import { runTraining } from './job.js';

self.onmessage = (e) => {
  try {
    const result = runTraining(e.data, (ev) => self.postMessage(ev));
    self.postMessage({ type: 'done', result });
  } catch (err) {
    self.postMessage({ type: 'error', message: err.message || String(err) });
  }
};
