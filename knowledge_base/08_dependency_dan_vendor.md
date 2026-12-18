# Dependency dan Vendor

## Tanda risiko saat gate
Dependency adalah pekerjaan atau komponen yang bergantung pada pihak lain, baik eksternal (klien, vendor, pihak ketiga) maupun lintas fungsi di dalam perusahaan. Tanda risiko: jumlah dependency eksternal banyak (contoh ambang: lebih dari 5), vendor belum teruji, kontrak vendor tidak selaras dengan kontrak klien (bukan back-to-back), SLA vendor lebih longgar daripada SLA yang dijanjikan ke klien, dan tidak ada pemilik dependency yang jelas. Jika vendor terlambat atau gagal, penyedia tetap bertanggung jawab ke klien, sehingga denda dan biaya tambahan ditanggung sendiri. Dependency lintas unit bisnis juga perlu disepakati sejak Planning.

## Mitigasi sebelum serah terima ke delivery
- Daftarkan semua dependency eksternal dan lintas fungsi lengkap dengan pemilik, tenggat, dan dampak jika terlambat.
- Nilai kinerja vendor dari pengalaman sebelumnya dan siapkan vendor cadangan untuk komponen kritis.
- Susun kontrak vendor secara back-to-back agar syarat, jadwal, dan denda selaras dengan kontrak klien.
- Samakan SLA vendor dengan SLA ke klien atau lebih ketat.
- Sepakati jadwal serah terima dari tiap dependency dalam dokumen tertulis.

## Syarat GO Bersyarat
- Perjanjian dengan vendor utama harus sudah ditandatangani sebelum Kick-Off Project.
- Syarat vendor harus selaras dengan kontrak klien, termasuk tenggat, SLA, dan klausul denda.
- Setiap dependency kritis harus punya pemilik dan tanggal yang disepakati tertulis.
- Rencana cadangan untuk vendor kritis harus tersedia.

## Indikator yang dipantau
- Jumlah dependency eksternal dan lintas fungsi.
- Persentase dependency yang sudah punya pemilik dan tanggal.
- Rekam jejak ketepatan vendor.
- Selisih SLA vendor terhadap SLA ke klien.
