DOKUMEN SINTETIS UNTUK DEMO — bukan dokumen atau data nyata

# Business Requirements Document (BRD) — Platform Pembayaran dan Settlement Merchant

Klien: PT Contoh Finansial Nusantara (fiktif)
Vendor: PT Neuronworks Indonesia

## 1. Tujuan bisnis
Menyediakan platform pembayaran dan settlement merchant sesuai KAK dengan peningkatan layanan yang terukur dan operasional yang dapat dipertanggungjawabkan.

## 2. Stabilitas requirement
- Stabilitas requirement: requirement cukup stabil, sebagian area masih berkembang (Moderate).
- Alur transaksi inti sudah jelas, tetapi aturan fee, skema settlement mitra baru, dan fitur dasbor anomali masih akan didetailkan selama sprint awal.
- Perubahan requirement dikelola lewat mekanisme permintaan perubahan (lihat Project Mgt Assessment Matriks).

## 3. Kompleksitas dan integrasi
- Skor kompleksitas proyek: 7.23 dari 10
- Skor kompleksitas integrasi: 7.94 (skala 1-10)
- Sistem dan antarmuka yang harus diintegrasikan:
  1. Jaringan switching pembayaran (ISO 8583 dan API)
  2. Bank mitra settlement (file dan API)
  3. Layanan e-KYC
  4. Sistem core billing klien yang ada
  5. Sistem akuntansi klien

## 4. Lingkungan teknologi
- Keakraban tim dengan teknologi: teknologi baru bagi tim (New). Event streaming (Kafka), API gateway baru, dan arsitektur microservices berbasis Kubernetes; teknologi ini belum pernah dipakai tim pada proyek produksi sebelumnya.
- Stabilitas lingkungan teknologi: lingkungan modern dan stabil (Modern/Stable). Lingkungan target berupa cloud modern dengan pipeline CI/CD yang stabil.

## 5. Dependency
### 5.1 Dependency eksternal
- Jumlah dependency eksternal: 4 pihak:
  1. Penyedia jaringan switching pembayaran (fiktif)
  2. Penyedia layanan e-KYC dan verifikasi identitas (fiktif)
  3. Bank mitra settlement (fiktif)
  4. Penyedia layanan cloud dan API gateway terkelola (fiktif)

### 5.2 Dependency lintas fungsi
- Jumlah dependency lintas fungsi: 5 unit/fungsi:
  1. Divisi Risiko dan Kepatuhan klien
  2. Divisi Operasi dan Settlement klien
  3. Divisi Keamanan Informasi klien
  4. Divisi Produk klien
  5. Divisi Keuangan klien

## 6. Stakeholder
- Jumlah stakeholder: 9 pihak:
  1. Direktur Teknologi klien (sponsor)
  2. Kepala Divisi Produk klien
  3. Kepala Divisi Operasi klien
  4. Kepala Divisi Risiko dan Kepatuhan klien
  5. Kepala Divisi Keamanan Informasi klien
  6. Kepala Divisi Keuangan klien
  7. Perwakilan bank mitra settlement
  8. Project Manager PT Neuronworks Indonesia
  9. Account Director PT Neuronworks Indonesia

## 7. Kriteria penerimaan
Setiap fitur diterima setelah lulus uji penerimaan pengguna (UAT) berdasarkan skenario yang disepakati bersama klien.
