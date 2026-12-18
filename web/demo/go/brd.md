DOKUMEN SINTETIS UNTUK DEMO — bukan dokumen atau data nyata

# Business Requirements Document (BRD) — Portal Layanan Terpadu Warga

Klien: Dinas Komunikasi dan Informatika Kota Contoh Raya (fiktif)
Vendor: PT Neuronworks Indonesia

## 1. Tujuan bisnis
Menyediakan portal layanan terpadu warga sesuai KAK dengan peningkatan layanan yang terukur dan operasional yang dapat dipertanggungjawabkan.

## 2. Stabilitas requirement
- Stabilitas requirement: requirement cukup stabil, sebagian area masih berkembang (Moderate).
- Alur layanan inti sudah dibakukan dalam peraturan daerah, tetapi sebagian formulir dan aturan persetujuan masih disempurnakan oleh bidang terkait selama sprint berjalan.
- Perubahan requirement dikelola lewat mekanisme permintaan perubahan (lihat Project Mgt Assessment Matriks).

## 3. Kompleksitas dan integrasi
- Skor kompleksitas proyek: 6.73 dari 10
- Skor kompleksitas integrasi: 3.58 (skala 1-10)
- Sistem dan antarmuka yang harus diintegrasikan:
  1. Basis data kependudukan daerah (read-only via API)
  2. Sistem keuangan daerah untuk rekonsiliasi retribusi
  3. Gateway notifikasi dan tanda tangan elektronik

## 4. Lingkungan teknologi
- Keakraban tim dengan teknologi: tim ahli pada teknologi yang dipakai (Expert). Stack Java dan Vue.js di atas cloud privat daerah; tim sudah memakai stack ini pada proyek portal sebelumnya.
- Stabilitas lingkungan teknologi: lingkungan modern dan stabil (Modern/Stable). Infrastruktur klien sudah berbasis virtualisasi modern dengan pipeline CI/CD yang stabil.

## 5. Dependency
### 5.1 Dependency eksternal
- Jumlah dependency eksternal: 5 pihak:
  1. Penyedia pusat data pemerintah daerah (fiktif) untuk hosting produksi
  2. Penyedia gateway notifikasi SMS dan WhatsApp (fiktif)
  3. Penyedia tanda tangan elektronik tersertifikasi (fiktif)
  4. Penyedia kanal pembayaran retribusi daerah (fiktif)
  5. Mitra subkontraktor digitalisasi arsip dokumen (fiktif)

### 5.2 Dependency lintas fungsi
- Jumlah dependency lintas fungsi: 4 unit/fungsi:
  1. Bidang Layanan Publik klien
  2. Bidang Infrastruktur dan Keamanan Informasi klien
  3. Bagian Keuangan dan Perbendaharaan klien
  4. Bagian Hukum klien

## 6. Stakeholder
- Jumlah stakeholder: 15 pihak:
  1. Kepala Dinas (sponsor)
  2. Sekretaris Dinas
  3. Kepala Bidang Layanan Publik
  4. Kepala Bidang Infrastruktur
  5. Kepala Bidang Keamanan Informasi
  6. Bagian Keuangan dan Perbendaharaan
  7. Bagian Hukum
  8. Bagian Pengadaan
  9. Unit pengawas internal klien
  10. Perwakilan kantor wilayah 1
  11. Perwakilan kantor wilayah 2
  12. Perwakilan kantor wilayah 3
  13. Perwakilan komunitas pengguna layanan
  14. Project Manager PT Neuronworks Indonesia
  15. Account Director PT Neuronworks Indonesia

## 7. Kriteria penerimaan
Setiap fitur diterima setelah lulus uji penerimaan pengguna (UAT) berdasarkan skenario yang disepakati bersama klien.
