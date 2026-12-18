# Kesiapan Teknologi dan Kompleksitas

## Tanda risiko saat gate
Risiko teknologi muncul ketika proyek memakai teknologi baru bagi tim, skor kompleksitas tinggi, atau banyak integrasi dengan sistem lain. Tanda lain: lingkungan klien berupa sistem lama (legacy) atau tidak stabil, dokumentasi API tidak tersedia, dan proposal solusi teknis dibuat tanpa percobaan teknis. Contoh ambang: lebih dari 3 integrasi dengan sistem eksternal, atau teknologi inti yang belum pernah dipakai tim di produksi. Tim yang belajar sambil mengerjakan cenderung mengestimasi terlalu rendah, sehingga waktu dan biaya membengkak. Lingkungan legacy sering menimbulkan kejutan teknis yang baru terlihat saat pengerjaan.

## Mitigasi sebelum serah terima ke delivery
- Lakukan proof of concept (PoC) atau spike pada bagian paling berisiko sebelum harga dan jadwal dikunci.
- Minta arsitek atau teknisi senior meninjau kelayakan teknis proposal solusi dan estimasi.
- Inventarisasi semua titik integrasi: pemilik sistem, format data, dan ketersediaan lingkungan uji.
- Rencanakan pelatihan atau pendampingan ahli untuk teknologi yang baru bagi tim.
- Minta akses ke lingkungan klien dan dokumentasi sistem lama sebelum kontrak ditandatangani.

## Syarat GO Bersyarat
- PoC atau spike untuk komponen berisiko tinggi harus selesai dan hasilnya didokumentasikan sebelum Handover Clarification atau sebelum milestone pertama.
- Estimasi harus ditinjau ulang teknisi senior dan memuat cadangan waktu untuk teknologi baru.
- Akses ke lingkungan uji klien dan dokumentasi integrasi harus dijamin tertulis oleh klien.
- Rencana pendampingan ahli harus disetujui delivery head.

## Indikator yang dipantau
- Skor kompleksitas proyek dan jumlah integrasi eksternal.
- Jumlah teknologi baru bagi tim.
- Status PoC: selesai, berhasil, atau gagal.
- Selisih estimasi awal dengan hasil tinjauan teknis.
