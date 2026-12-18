// Alamat backend. Kosong = backend di origin yang sama (FastAPI menyajikan frontend).
// Saat frontend di-host terpisah (Vercel), panggil backend publik di pc-ai.
// Origin frontend itu harus ada di CORS_ORIGINS pada .env backend.
window.GATEKEEPER_API_ORIGIN = location.hostname.endsWith('.vercel.app')
  ? 'https://pc-ai.taila59f00.ts.net'
  : '';
