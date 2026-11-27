# Dashboard DHSM

Menu **DHSM → Dashboard** menampilkan tiket, Pareto gangguan, tren harian, status, site, kategori, dan rincian tiket. Pilihan tanggal mulai/akhir, site, status, kategori, prioritas, dan pencarian diterapkan otomatis. Ekspor Excel memuat seluruh hasil filter, termasuk tiket di halaman tabel berikutnya.

Pengguna dengan akses edit membuka **Impor laporan mingguan**, memilih Excel `.xlsx` maksimal 10 MB, lalu mengimpor. Format mengikuti `Report Pareto DHSM.xlsx`: sheet **Incidents Management** untuk tiket dan **Pareto Analysis** untuk referensi Pareto. Tab bantu **Pareto Lists** tidak dihitung sebagai data tiket. Data awal mencakup 104 tiket dengan Created Date 18–27 November 2026; Pareto sumber memakai 26 November dan 22 tiket.

Tanggal laporan otomatis memakai tanggal tiket terakhir. Isi tanggal ekspor jika laporan baru hanya memperbarui tiket lama. Setiap impor menyimpan snapshot lengkap. Tampilan **Gabungan · tiket unik** memakai satu tiket per nomor Ticket, dengan status dari tanggal laporan terbaru; laporan yang lebih lama tidak menimpa status terbaru ketika diunggah belakangan. Pemilihan satu laporan menampilkan snapshot ekspor tersebut. File identik tidak diimpor dua kali; nomor tiket berulang dengan isi berbeda dalam satu file ditolak.

Filter tanggal selalu memakai **Created Date**, bukan tanggal impor atau tanggal penyelesaian. Tiket selesai adalah **Closed + Resolved**. Tiket terbuka adalah status lainnya. **SLA terpenuhi = Met ÷ (Met + Breached) × 100%**; Not Started dan Paused tidak masuk pembagi. Tanpa tiket yang dinilai, SLA ditampilkan sebagai tanda kosong, bukan 0%. Aging dipertahankan sebagai usia tiket pada ekspor dan tidak digunakan sebagai MTTR.

Pareto dihitung ulang dari judul tiket sesuai filter. Hasil tersimpan di sheet Pareto dibandingkan dengan tiket pada rentang/status sumber; perbedaan ditampilkan untuk diperiksa. Titik tren, batang Pareto, site, kategori, serta status dapat dipilih untuk membuka rincian terkait. Perbesar grafik tersedia di desktop dan ponsel.

Penyimpanan menggunakan `fleetsync.dhsm_imports` dan `fleetsync.dhsm_tickets`, dengan transaksi impor, hash file, versi per tiket, identitas pengimpor, serta audit. Nilai asli setiap baris disimpan sebagai JSON. Berkas unggahan sementara dihapus sesudah diproses. Instalasi baru menjalankan `node-app/database/dhsm.sql` melalui initializer; database yang sudah berjalan perlu menjalankan migrasi tersebut sebelum deploy kode baru. Dokumen sumber tidak diubah dan tidak dikirim ke repositori publik.
