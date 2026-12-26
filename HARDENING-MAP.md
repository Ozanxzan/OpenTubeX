# Peta Wilayah dan Buku Catatan Pengerasan yt.nazuaf.com

Perintah Zan 26 Desember 2026: pengerasan tidak boleh mengerjakan tempat
yang sama yang dulu pernah dibuat. File ini peta wilayah tetap sekaligus
buku catatan tiap penemuan. Berlaku untuk semua pekerja pengerasan repo
ini (branch `cloudflare-pages`, produksi https://yt.nazuaf.com/).

## Aturan wajib

1. Sebelum mulai, pekerja **wajib membaca file ini** dan mengambil wilayah
   berstatus `belum disentuh`, atau yang paling lama tidak disentuh bila
   semua sudah pernah dikeraskan.
2. Satu wilayah hanya dikerjakan satu pekerja pada satu waktu. Koordinator
   menandai status `sedang dikerjakan <siapa> <tanggal>` di tabel sebelum
   pekerja mulai, supaya tidak tabrakan.
3. Wilayah yang baru selesai **tidak diambil lagi**, kecuali ada regresi
   yang terbukti (kasus konkret: input/situasi yang menghasilkan hasil
   salah). Regresi dicatat sebagai penemuan baru di wilayah itu.
4. Tiap penemuan dicatat di buku catatan di bawah: tanggal, wilayah,
   kasus konkret, perbaikan, dan commit-nya. Tanpa commit, penemuan
   belum selesai.
5. Sesudah ronde selesai, koordinator mengubah status wilayah menjadi
   `sudah dikeraskan <tanggal>` dan commit perubahan file ini bersama
   atau sesudah commit perbaikan.
6. Wilayah tetap di bawah tidak diubah namanya. Wilayah baru boleh
   ditambah sebagai baris baru bila cakupannya belum terwakili.
7. **Berhenti di 100% (perintah Zan 26 Desember 2026).** Bila semua
   wilayah statusnya selesai dikeraskan 100%, pengerasan berhenti total:
   jangan buat ronde baru, laporkan selesai ke agen utama untuk Zan, dan
   jadwal pantau tiap jam dihapus sesudahnya. Berlaku juga bila 100%
   tercapai di tengah ronde: selesaikan commit yang sedang jalan, lalu
   berhenti. Wilayah berstatus "sudah dikeraskan sebagian" belum 100%.

## Peta wilayah

Kemajuan: 0 dari 10 wilayah selesai 100% (4 wilayah dikeraskan sebagian
ronde 1, 6 belum disentuh). Pengerasan lanjut sampai 100%, lalu berhenti
total sesuai aturan 7.

| Wilayah | Cakupan | Status |
| --- | --- | --- |
| player-watch-download | `views/Watch/`, `FtShakaVideoPlayer/`, `WatchVideoInfo`, `helpers/webDownloads.js`, `helpers/player/`, captions/playback | sudah dikeraskan 2026-12-26 (ronde 1, sebagian: menu download, nama file, urutan caption; playback live/SABR belum diuji browser) |
| ui-mobile-pc | TopNav, side/bottom nav, Home, Trending, Search, Subscriptions, kartu/daftar video, CSS responsif | sudah dikeraskan 2026-12-26 (ronde 1, sebagian: target sentuh chip; overflow diaudit tanpa temuan) |
| settings-about | `views/Settings/`, `views/About/`, komponen setting | sudah dikeraskan 2026-12-26 (ronde 1, sebagian: target sentuh chip setting dan tautan About) |
| platform-lain | `views/ExternalMedia/`, PlatformFilters, daftar platform | sudah dikeraskan 2026-12-26 (ronde 1, sebagian: target sentuh tombol hapus tag dan chat Twitch) |
| data-storage | datastore, settings migrations, profiles, history, playlists, subscriptions data, sync | belum disentuh |
| search-feeds-api | pencarian, feed, parsing respons Invidious/Innertube/RSS | belum disentuh |
| i18n-locale | `static/locales`, string terjemahan, format tanggal/angka | belum disentuh |
| build-deploy | `_scripts/`, konfigurasi rspack/web, Cloudflare Pages, service worker | belum disentuh |
| a11y-keyboard | fokus keyboard, aria, navigasi gamepad/remote | belum disentuh |
| performa | daftar panjang, windowing, observer, animasi, beban library besar | belum disentuh |

Catatan ronde 1: keempat wilayah pertama baru dikeraskan sebagian
(target sentuh dan logika download/caption). Ronde berikutnya mengambil
wilayah `belum disentuh` dulu sebelum kembali ke wilayah itu, kecuali
regresi.

## Buku catatan penemuan

### 2026-12-26 ronde 1, commit `f6d3e86d8`

Pekerja 1 (player-watch-download):

1. Menu Download web mengurutkan format gabungan dari itag terbesar,
   jadi 360p WebM (itag 43) tampil di atas 720p MP4 (itag 22); video-only
   1080p tampil di atas 1080p60. Diperbaiki: urut tinggi, fps, bitrate;
   label audio tanpa bitrate tidak lagi `Audio 0 kbps`.
2. Nama file unduhan bisa melewati 255 byte (judul 100 emoji = 415 byte),
   container dari instance dipakai mentah (`mp4/../../evil` masuk ke nama
   file dan parameter relay), judul berisi CRLF lolos ke
   `Content-Disposition` relay. Diperbaiki: container hanya ekstensi
   polos, karakter kontrol dibuang, nama file maks 240 byte tanpa
   memotong karakter multibyte.
3. `sortCaptions` comparator tidak konsisten (mengembalikan -1 dua arah
   bila dua caption sama-sama cocok region atau sama-sama tanpa kode
   negara) dan peka huruf besar/kecil (`pt-BR` tidak cocok locale
   `pt-br`). Diperbaiki: region hanya menentukan bila tepat satu sisi
   cocok, perbandingan kode bahasa lowercase.
   Test: 20 lulus (`web-downloads`, `caption-sort`, `caption-tracks`,
   `legacy-format-quality`), ESLint file berubah bersih.

Pekerja 2 (ui-mobile-pc, settings-about, platform-lain), semua target
sentuh HP di bawah standar rumah 48px / DESIGN.md 44px, diperbaiki CSS
saja mengikuti pola `@media (any-pointer: coarse), (width <= 680px)`:

4. FtSettingChips 32px tanpa aturan sentuh, jadi 48px.
5. FtFilterChips coarse 40px, jadi 48px.
6. PlatformFilters tombol hapus tag 24x24px, area sentuh diperluas
   `::after` jadi 48x48 tanpa mengubah layout.
7. About tautan bertumpuk sekitar 24px gap 0, jadi min 48px.
8. Twitch chat tombol reply/translate 26x26px di layar sentuh, jadi
   44x44 dengan padding/offset disesuaikan.
9. Twitch composer tombol kirim 36x36px, jadi 48px.
   Test: stylelint 7 file berubah lolos. Tidak dicek visual di
   browser/HP sungguhan; perlu Zan sesudah deploy.

Diaudit tanpa temuan ronde 1: overflow/teks terpotong TopNav, SideNav,
FtAutoGrid, FtListVideo, Home, Trending, SearchPage, daftar platform,
Settings kosong. Dicatat, sengaja dibiarkan: Subscriptions view-toggle
dan mark-all-seen 36px (komentar sengaja menyamakan tinggi header
sticky), FtIconButton default 40px (komponen bersama termasuk player,
perlu keputusan koordinator).

### 2026-12-26 review ronde 1, commit `5bfc76ef0`

Peninjau (subagen ke-3, dipindah Zan dari pengerasan Rust) menganalisa
hasil 2 pekerja ronde 1 dan menyempurnakannya:

10. Judul berisi lone surrogate membuat Download melempar `URIError`;
    container `exe`/`html` dari instance lolos jadi nama file; judul
    `CON` terlarang di Windows; kontrol bidi U+202E bisa menyamarkan
    ekstensi. Semua diperbaiki di `webDownloads.js`.
11. `sortCaptions` salah urut script/kode lama: locale `zh-TW` menaruh
    `zh-Hans` di atas `zh-Hant`, caption `iw`/`no` tidak dikenali bahasa
    pengguna `he-IL`/`nb-NO`, kode `pt_BR` tidak dikenali. Diperbaiki
    dengan alias bahasa yang sudah ada dan subtag script/region dari
    locale yang dimaksimalkan.
12. Regresi ronde 1: area sentuh hapus tag PlatformFilters tumpang
    tindih antarbaris (ketuk bisa menghapus tag salah); tombol
    reply/translate Twitch 44px menggantung menutupi pesan berikutnya;
    FtSettingChips jadi 60px bukan 48px (tidak `border-box`); tautan
    lisensi About terlewat dari aturan 48px. Semua diperbaiki.
    Test: 22/22 lulus, ESLint dan stylelint file berubah bersih.
    Konsekuensi visual: pesan Twitch yang bisa dibalas di HP kini
    minimal 44px tinggi, teks bergeser saat tombol translate muncul;
    perlu dilihat Zan di HP.

Belum terverifikasi ronde 1: playback live/SABR/Shaka di browser
sungguhan, menu Download saat autoplay berganti video, audio multi-track
se-itage yang sama, dan suite unit penuh (`node --test tests/unit/*.test.mjs`
tidak selesai dalam 4 menit di VM, dihentikan; test wilayah 20/20 lulus).
