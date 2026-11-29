# Radio Operations

Buka **Radio Operations** di sidebar DHOCC atau akses `/radio` setelah login. Halaman ini memakai akun dan hak akses edit DHOCC. Pada ponsel, buka navigasi lengkap lewat tombol menu atau pindah ke halaman utama melalui navigasi bawah.

- **Live Radio** memutar input receiver yang terhubung melalui line-in atau USB audio interface. Pilih **Dengarkan langsung**, izinkan akses input di browser, lalu gunakan **Hentikan audio** sebelum mengganti perangkat. Monitor berhenti saat keluar dari Live Radio atau saat memutar rekaman. Audio diputar di perangkat tanpa disimpan.
- **Import data** membaca CSV atau sheet pertama XLSX, maksimal 1.000 baris per batch. Pilih tanggal, site, dan shift, lalu petakan kolom, periksa preview, dan konfirmasi. Waktu Excel berupa pecahan hari dinormalisasi dan duplikat diabaikan dalam cakupan tanggal, site, dan shift yang sama.
- **Import audio** menerima sampai 10 rekaman per batch. Pemutar, input transkrip manual, ekstraksi field umum, serta validasi tersedia tanpa provider. Rekaman contoh berisi suara sintetis. Contoh di dashboard dan file yang dipilih lewat tombol contoh dikecualikan dari ekspor produksi.
- **Export Center** membuat XLSX dan CSV dari record operasional berstatus Valid. Pilih tanggal, site, atau shift, lalu periksa preview. Saat pembuatan otomatis aktif, perubahan pada data valid menghasilkan file baru yang bisa diunduh dari **File History** selama workspace terbuka. File ekspor yang gagal bisa dicoba ulang.
- **File History**, **Audit Log**, pengaturan, rekaman, dan data radio tersedia selama sesi halaman. Muat ulang atau keluar dari workspace akan mengakhiri sesi tersebut. **Radio Sources** menyimpan konfigurasi sementara untuk DMR, analog, SIP/RTP, atau PoC. Audio dari gateway jaringan dan uji koneksi perangkat membutuhkan adapter gateway.

Jalankan `npm run dev` dari `node-app`. Batas file adalah 10 MB lokal dan 4 MB pada Vercel. Atur `RADIO_STT_URL` dan `RADIO_STT_TOKEN` di server untuk transkripsi otomatis. Adapter menerima multipart `file` dan `language` (`id` atau `en`) dengan autentikasi Bearer, lalu mengembalikan JSON `{"text":"..."}`. Di Settings, **Uji koneksi STT** mengirim rekaman contoh setelah konfirmasi.

[Acuan Figma DH Radio Voice to Text](https://www.figma.com/design/0c7Fdmx3yfZHEqQgZWo60w/DH-Radio-Voice-to-Text)
