# Radio Operations

Buka **Radio Operations** dari sidebar DHOCC atau akses `/radio`. Akun dengan akses edit dapat memulai transkripsi. Pada ponsel, gunakan navigasi bawah atau tombol menu.

## Live Radio

1. Pilih site, shift, dan channel di Live Radio.
2. Gunakan mikrofon perangkat, atau sambungkan receiver melalui line-in atau USB audio interface. Pilih input dan profil audio.
3. Klik **Mulai transkripsi** dan izinkan browser mengakses input. Coba ucapkan “DT dua sembilan nol satu, EX empat nol empat nol, load tiga, material OB.”
4. Buka **Production Data** untuk melihat hasil. Jika waktu tidak disebut, kolom Time memakai waktu penerimaan dalam WIB. Kolom yang belum terbaca tetap kosong dan tersedia di lembar produksi serta hasil ekspor.

Transkripsi berjalan di perangkat. Subtitle diperbarui saat bicara. Setelah jeda, kolom yang terbaca muncul di Production Data dan dilengkapi pada baris yang sama saat transkrip final siap. Saat paket pengenalan suara belum tersedia, pengaktifan mikrofon mulai menyiapkan Whisper Tiny untuk subtitle dan Whisper Base untuk hasil akhir. Penggunaan pertama mengunduh model dan runtime yang belum tersimpan. Browser tanpa AudioWorklet menampilkan teks Whisper setelah jeda bicara. Proses audio berhenti saat meninggalkan Live Radio.

Monitor mulai dibisukan untuk mencegah umpan balik. Profil mikrofon meminta noise suppression browser. Profil kabel memakai pengaturan input line-in. Filter Web Audio dan meter tersedia jika browser mengaktifkan pemrosesan audio. Hentikan audio sebelum mengganti profil.

## Production Data dan ekspor

Lembar produksi menampilkan kolom Unit, EXC, Load, Material, Time, Valid, dan Notifikasi. Gunakan filter tanggal, site, shift, material, status, atau pencarian Unit / EXC. Klik Unit untuk membuka transkrip sumber. Tombol **Export Excel** dan **Export CSV** mengunduh hasil sesuai filter. Contoh simulasi dikecualikan dari ekspor.

**Export Center** menyediakan preview dan pengaturan ekspor otomatis. Jika aktif, aplikasi membuat snapshot pada pergantian jam WIB ketika data berubah. Unduh file otomatis terbaru dari Export Center. Batasnya 5.000 baris per file.

Data produksi, pengaturan, dan file otomatis tersedia selama sesi halaman. Unduh hasil sebelum memuat ulang atau menutup tab. **Radio Sources** menyimpan konfigurasi sementara. Sambungan jaringan langsung memerlukan adapter gateway.

Jalankan `npm run dev` dari `node-app`. Transkripsi Whisper di browser menggunakan Transformers.js, ONNX Runtime Web, dan bobot [Whisper Tiny](https://huggingface.co/Xenova/whisper-tiny), [Whisper Base](https://huggingface.co/Xenova/whisper-base), atau [Whisper Small](https://huggingface.co/Xenova/whisper-small) pada jalur cadangan.
