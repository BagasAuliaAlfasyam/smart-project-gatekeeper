DOKUMEN SINTETIS UNTUK DEMO — bukan dokumen atau data nyata

# Business Requirements Document (BRD) — Platform Omnichannel Ritel

Klien: PT Contoh Ritel Sejahtera (fiktif)
Vendor: PT Neuronworks Indonesia

## 1. Tujuan bisnis
Menyediakan platform omnichannel ritel sesuai KAK dengan peningkatan layanan yang terukur dan operasional yang dapat dipertanggungjawabkan.

## 2. Stabilitas requirement
- Stabilitas requirement: requirement stabil dan sudah disepakati (Stable).
- Klien menegaskan requirement sudah final dan dibekukan dalam KAK, tetapi tidak ada mekanisme resmi untuk perubahan lingkup dan detail aturan promosi belum tertulis.
- Perubahan requirement dikelola lewat mekanisme permintaan perubahan (lihat Project Mgt Assessment Matriks).

## 3. Kompleksitas dan integrasi
- Skor kompleksitas proyek: 6.49 dari 10
- Skor kompleksitas integrasi: 4.09 (skala 1-10)
- Sistem dan antarmuka yang harus diintegrasikan:
  1. Marketplace dan katalog produk
  2. Layanan logistik pengiriman
  3. Payment gateway
  4. Sistem point of sale toko yang ada

## 4. Lingkungan teknologi
- Keakraban tim dengan teknologi: teknologi sudah familiar bagi tim (Familiar). Stack Node.js, React, dan React Native di atas cloud publik; stack ini sudah dikenal tim pada proyek-proyek web sebelumnya.
- Stabilitas lingkungan teknologi: campuran sistem lama dan baru (Mixed). Sistem klien merupakan campuran: sistem inventori lama di toko dan layanan cloud baru untuk e-commerce.

## 5. Dependency
### 5.1 Dependency eksternal
- Jumlah dependency eksternal: 3 pihak:
  1. Penyedia marketplace dan integrasi katalog (fiktif)
  2. Penyedia layanan logistik pengiriman (fiktif)
  3. Penyedia payment gateway (fiktif)

### 5.2 Dependency lintas fungsi
- Jumlah dependency lintas fungsi: 1 unit/fungsi:
  1. Divisi Merchandising klien

## 6. Stakeholder
- Jumlah stakeholder: 13 pihak:
  1. Direktur Operasional klien
  2. Kepala Divisi Merchandising
  3. Kepala Divisi E-commerce
  4. Kepala Divisi Logistik
  5. Kepala Divisi Keuangan
  6. Kepala Divisi Pemasaran
  7. Kepala Toko Regional 1
  8. Kepala Toko Regional 2
  9. Kepala Toko Regional 3
  10. Tim IT klien
  11. Perwakilan penyedia logistik
  12. Project Manager PT Neuronworks Indonesia
  13. Account Director PT Neuronworks Indonesia

## 7. Kriteria penerimaan
Setiap fitur diterima setelah lulus uji penerimaan pengguna (UAT) berdasarkan skenario yang disepakati bersama klien.
