# Radio Operations

Buka **Radio Operations** dari sidebar DHOCC atau akses `/radio`. Akun dengan akses edit dapat memulai transkripsi. Pada ponsel, gunakan navigasi bawah atau tombol menu.

## Live Radio

1. Pilih site, shift, dan channel di Live Radio.
2. Gunakan mikrofon perangkat, atau sambungkan receiver melalui line-in atau USB audio interface. Pilih input dan profil audio.
3. Klik **Mulai transkripsi** dan izinkan browser mengakses input. Coba ucapkan “DT dua sembilan nol satu, EX empat nol empat nol, load tiga, material OB.”
4. Buka **Production Data** untuk melihat hasil. Jika waktu tidak disebut, kolom Jam memakai waktu penerimaan dalam WIB. Kolom yang belum terbaca ditampilkan sebagai sel kosong.

Transkripsi berjalan di perangkat. Ucapan masuk ke kolom Transkrip di Production Data saat dikenali, termasuk ucapan yang belum memuat data produksi. Hasil akhir memperbarui baris yang sama. Mikrofon tetap aktif saat membuka Production Data dan detail transmisi. Gunakan **Hentikan mikrofon** untuk mengakhiri pemantauan. Saat paket pengenalan suara belum tersedia, pengaktifan mikrofon mulai menyiapkan Whisper Tiny untuk subtitle dan Whisper Small untuk hasil akhir. Penggunaan pertama mengunduh model dan runtime yang belum tersimpan. Browser tanpa AudioWorklet menampilkan teks Whisper setelah jeda bicara.

Monitor mulai dibisukan untuk mencegah umpan balik. Profil mikrofon meminta noise suppression browser. Profil kabel memakai pengaturan input line-in. Filter Web Audio dan meter tersedia jika browser mengaktifkan pemrosesan audio. Hentikan audio sebelum mengganti profil.

Live Radio memprioritaskan model subtitle saat mulai dan menjalankan model final dengan beberapa thread CPU jika browser mendukungnya. Tambahan ucapan memicu pembaruan subtitle.

## Production Data dan ekspor

Lembar produksi memakai urutan **Jam**, **DT / Unit**, **Loading EXA**, **Ritasi**, dan **Material**. Transkrip dan status tersedia di halaman Production Data. Gunakan filter tanggal, site, shift, material, status, atau pencarian unit dan ucapan. Klik DT / Unit untuk membuka detail transmisi. Template Excel dan ekspor Excel atau CSV memakai lima kolom produksi. Excel menyimpan Jam sebagai waktu dan Ritasi sebagai angka. Contoh simulasi dikecualikan dari ekspor.

Jika hasilnya kurang tepat, buka detail baris dan pilih **Koreksi transkrip**. Koreksi memperbarui kolom produksi pada baris yang sama dan menambah kamus untuk akun, site, serta bahasa terkait di browser tersebut. Sistem memakai kosakata tambang dan kode yang pernah dikoreksi sebagai konteks pengenalan suara. Koreksi bekerja pada teks tanpa menyimpan rekaman suara atau melatih ulang bobot model.

**Export Center** menyediakan preview dan pengaturan ekspor otomatis. Jika aktif, aplikasi membuat snapshot pada pergantian jam WIB ketika data berubah. Unduh file otomatis terbaru dari Export Center. Batasnya 5.000 baris per file.

Data produksi, pengaturan, dan file otomatis tersedia selama sesi halaman. Unduh hasil sebelum memuat ulang atau menutup tab. **Radio Sources** menyimpan konfigurasi sementara. Sambungan jaringan langsung memerlukan adapter gateway.

Jalankan `npm run dev` dari `node-app`. Transkripsi Whisper di browser menggunakan Transformers.js, ONNX Runtime Web, dan bobot [Whisper Tiny](https://huggingface.co/Xenova/whisper-tiny) serta [Whisper Small](https://huggingface.co/Xenova/whisper-small).
