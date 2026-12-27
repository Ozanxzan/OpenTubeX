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
8. **2 ronde perbaikan dianggap selesai (keputusan Zan 27 Desember 2026
   16.29 MYT: "oke lakukan ke semua pengerasan 2 ronde perbaikan
   dianggap selesai").** Wilayah dianggap selesai sesudah 2 ronde
   perbaikan di wilayah itu, bukan menunggu tanpa sisa. Sisa temuan
   kecil dicatat saja, tidak menghalangi selesai. Pengerasan berhenti
   total bila semua wilayah selesai menurut aturan ini.

## Peta wilayah

Kemajuan: 10 dari 10 wilayah selesai menurut aturan 8 (keputusan Zan
27 Desember 2026). Tiap wilayah sudah mendapat minimal 2 ronde
perbaikan sejak ronde 1-10, dan pengerasan berlanjut sampai ronde 178.
Pengerasan BERHENTI TOTAL 27 Desember 2026, jangan buat ronde baru
kecuali Zan menyuruh lagi. Sisa temuan kecil di buku catatan tidak
menghalangi selesai.

| Wilayah | Cakupan | Status |
| --- | --- | --- |
| player-watch-download | `views/Watch/`, `FtShakaVideoPlayer/`, `WatchVideoInfo`, `helpers/webDownloads.js`, `helpers/player/`, captions/playback | selesai menurut aturan 8, minimal 2 ronde perbaikan (ronde 1+5 dan ronde-ronde berikutnya sampai 178; sisa dicatat: download/caption/live chat/manifest; playback live SABR dan relay audio se-itage butuh browser/HP)
| ui-mobile-pc | TopNav, side/bottom nav, Home, Trending, Search, Subscriptions, kartu/daftar video, CSS responsif | selesai menurut aturan 8, minimal 2 ronde perbaikan (ronde 1+5 dan ronde-ronde berikutnya sampai 178; sisa dicatat: target sentuh, FtSelect aksen, paging emote/playlist; FtIconButton global 40px dan tab tablet Capacitor dicatat)
| settings-about | `views/Settings/`, `views/About/`, komponen setting | selesai menurut aturan 8, minimal 2 ronde perbaikan (ronde 1+6 dan ronde-ronde berikutnya sampai 178; sisa dicatat: URL instance/add-on, locale picker, cleanup, dialog restore, Escape, sentuh; section async dan merge playlist snapshot dicatat)
| platform-lain | `views/ExternalMedia/`, PlatformFilters, daftar platform | selesai menurut aturan 8, minimal 2 ronde perbaikan (ronde 1+6 dan ronde-ronde berikutnya sampai 178; sisa dicatat: auto-page dan verifikasi live)
| data-storage | datastore, settings migrations, profiles, history, playlists, subscriptions data, sync | selesai menurut aturan 8, minimal 2 ronde perbaikan (ronde 2+7 dan ronde-ronde berikutnya sampai 178; sisa dicatat: merge impor playlist, compact profil, atomik cache/stats, sync paging/auth, cap sesi; antrian tonton snapshot dan sync live dicatat)
| search-feeds-api | pencarian, feed, parsing respons Invidious/Innertube/RSS | selesai menurut aturan 8, minimal 2 ronde perbaikan (ronde 2+7 dan ronde-ronde berikutnya sampai 178; sisa dicatat: Popular per instance, handle %40, parser komunitas/RSS, kontinuitas terfilter, cap query; verifikasi live dicatat)
| i18n-locale | `static/locales`, string terjemahan, format tanggal/angka | selesai menurut aturan 8, minimal 2 ronde perbaikan (ronde 3+8 dan ronde-ronde berikutnya sampai 178; sisa dicatat: region br/cy/eo, format kustom gregory, validator placeholder, plural; tooltip modifier 47 locale dan plural manusia tidak lengkap dicatat)
| build-deploy | `_scripts/`, konfigurasi rspack/web, Cloudflare Pages, service worker | selesai menurut aturan 8, minimal 2 ronde perbaikan (ronde 3+8 dan ronde-ronde berikutnya sampai 178; sisa dicatat: 404 aset, Vary proxy; Docker/Caddy/Electron/Capacitor dan chunk Settings dicatat)
| a11y-keyboard | fokus keyboard, aria, navigasi gamepad/remote | selesai menurut aturan 8, minimal 2 ronde perbaikan (ronde 4+9 dan ronde-ronde berikutnya sampai 178; sisa dicatat: skip link, fokus navigasi, auto-page, tab, tablet, link metadata; FtIconButton global dan verifikasi perangkat dicatat)
| performa | daftar panjang, windowing, observer, animasi, beban library besar | selesai menurut aturan 8, minimal 2 ronde perbaikan (ronde 4+9+10 dan ronde-ronde berikutnya sampai 178; sisa dicatat: section Settings async chunk 881KB jadi 267KB JS; antrian tonton dan verifikasi browser dicatat)

Catatan: hitung ulang 27 Desember 2026 dari riwayat ronde, semua
10 wilayah sudah 2 ronde perbaikan atau lebih, jadi semua selesai
menurut aturan 8 dan pengerasan berhenti total sesudah ronde 178.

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

### 2026-12-26 ronde 2, commit `3c668832a`

Pekerja 1 (data-storage):

13. Setting write tracker menampilkan nilai basi bila write selesai
    selama pembacaan saved value. Diperbaiki generation per setting dan
    baca ulang.
14. Unset last-viewed playlist melewati antrean history, save tertunda
    bisa mengembalikan ID playlist terhapus. Kini seantre.
15. Retensi search history bisa dihidupkan lagi save tertunda. Kini
    lantai `removedBefore` per scope menolak entry di bawah cutoff.
16. Backup/ekspor search history menerima waktu rusak/NaN dan ID kosong
    di beberapa section. Kini divalidasi, legacy tanpa waktu tetap boleh.
17. Impor history FreeTube menerima tipe rusak dan menyimpannya apa
    adanya. Kini record tidak valid di-skip.
18. Impor history LibreTube menerima ID dan teks non-string apa pun.
    Kini ID diparse `parseYouTubeVideoId`, teks rusak jadi kosong.
19. ZIP NewPipe tanpa batas ukuran, zip bomb bisa menghabiskan memori.
    Kini batas database 256 MB, declared dan dekompresi dihitung.
20. Restore data profil terpisah yang tidak bisa dipulihkan hilang
    diam-diam di balik toast sukses. Kini restore berhenti dengan error
    menyebut ID profil sebelum menulis.
21. Mark penghapusan sync bertanggal masa depan jauh tidak pernah
    kedaluwarsa. Skew masa depan kini dibatasi 1 hari.
    Test wilayah inti 467 lulus, ESLint 18 file bersih.

Pekerja 2 (search-feeds-api):

22. Redirect Innertube tanpa skema membuat parsing deskripsi/komentar/
    post crash, URL mentah masuk HTML. Kini dilengkapi https/origin,
    hanya http/https/mailto, semua sisipan HTML di-escape.
23. Lockup playlist/show tanpa thumbnail/badge crash satu halaman
    feed/search. Kini optional chaining dan nilai kosong aman.
24. ID Invidious/Yattee masuk path API tanpa encoding, hashtag `#`
    memotong query dan `../` bisa pindah path dengan Authorization
    instance. Kini satu segmen ter-encode, segmen titik dinetralkan.
25. Param search Invidious tak dikenal terkirim sebagai teks
    `undefined`/nilai ditolak instance. Kini divalidasi builder murni.
26. Hashtag di-decode dua kali, `/hashtag/100%25` crash URIError.
    Kini parameter router dipakai apa adanya.
    Test wilayah luas 249 lulus, ESLint 6 file bersih.

Peninjau ronde 2:

27. Param search `constructor`/`toString` lolos sebagai fungsi bawaan
    objek terkirim ke instance. Lookup kini hanya kunci milik sendiri.
28. Merge sync bisa membatalkan retensi search history. `mergeSynced`
    kini mencatat cutoff dan menyaring kept/added.
29. Redirect host:port tanpa skema dibuang sebagai skema asing. Kini
    dibaca `https://host:port/...`, `javascript:` tetap ditolak.
30. Restore backup terlalu ketat: search legacy tanpa `query` menolak
    seluruh arsip, dan seksi profil kosong ikut memblokir. Kini query
    boleh absen dan hanya seksi berisi data yang memblokir; pesan error
    menyebut profil harus separate.
31. Impor search `query: ''` menyimpan query kosong yang cocok semua
    saran. Kini jatuh ke `_id`.
    Test peninjau 124 + 12 lulus, ESLint bersih.

Diaudit tanpa temuan ronde 2: settings migrations, sync snapshot,
secret settings, SQLite datastore inti, SearchPage race/pagination,
Trending race, RSS parser, search continuation/correction.
Belum terverifikasi: handle `%40` di instance sungguhan, rute hashtag
di browser, suite unit penuh, sync-server utuh. Catatan dibiarkan:
cache Popular tidak dikunci per instance, `normalizeInvidiousInstanceUrl`
tidak membuang query/hash (wilayah settings), cleanup subscriptions
profil utama dari snapshot, impor playlist existing dari snapshot,
`compactAllDatastores` melewati profil terpisah.

### 2026-12-26 ronde 3, commit `b6b540c16`

Pekerja 1 (i18n-locale):

32. Locale tersimpan tidak valid dari impor/sync membuat formatter
    Intl crash dan jadi nama file locale di proses utama. Kini
    `resolveSupportedLocale` memetakan ke locale aktif atau fallback.
33. Tanggal di luar rentang Date crash `Invalid time value`. Kini
    format tanggal/waktu mengembalikan kosong.
34. Durasi negatif/NaN/Infinity tampil `-1:-2:-1`/`NaN:NaN:NaN`. Kini
    dinormalkan `0:00`.
35. Waktu relatif tak hingga crash Intl. Kini guard finite.
36. Placeholder terjemahan manusia rusak di 11 locale: literal
    `{filePath}`, jumlah video selalu 1, batas karakter tanpa angka,
    label tanpa nama player/hari. 15 entri diperbaiki.
37. Pemisah plural tanpa spasi tidak terpisah di jalur proses utama.
    Split kini `/\s*\|\s*/`, 11 entri dirapikan.
    Test wilayah 16 + AI translations lulus, tsc dan unused strings lolos.

Pekerja 2 (build-deploy), Context7 untuk `_headers` dan Caddy:

38. `no-cache` self-hosted.js/register SW/pwabuilder-sw kalah aturan
    `/*.js` immutable 1 tahun, terbukti live. Kini detach
    `! Cache-Control`, icon/favicon no-cache.
39. `Permissions-Policy: camera=()` mematikan QR scanner sync pairing
    di web. Kini `camera=(self)`.
40. Build Docker gagal karena `public/` tidak disalin; sesudah disalin
    self-hosted.js statis akan menimpa handler dinamis Caddy. Dockerfile
    menyalin public lalu menghapus file statis dan `_headers` dari dist.
41. dist/web menumpuk 2.528 file JS basi 280 MB tanpa output.clean.
    Kini clean untuk web produksi, hasil 243 file 39 MB.
42. Gambar/font tanpa contenthash bisa basi dan saling menimpa senama.
    Kini ber-hash plus aturan immutable, lisensi font no-cache.
43. Offline sesudah kunjungan pertama gagal karena precache respons
    redirect `/index.html` 308. SW kini menyalin respons redirected
    jadi respons biasa di fallback navigasi.
44. Proxy Invidious mengirim Authorization/Cookie ke origin redirect
    lain dan meng-echo nilai env salah konfigurasi. Kini dibuang di
    lintas origin dan tidak di-echo.
    Test baru web-deploy 3, wilayah 12 lulus, build web penuh sukses.

Peninjau ronde 3:

45. Format tanggal menyembunyikan string numerik sah, tetap crash
    string ISO, null tampil epoch. Kini satu pembaca waktu untuk
    Date/angka/string, nilai hilang kosong; relatif meng-coerce string.
46. Hashing gambar mematahkan regex nama placeholder di e2e/Android.
    Regex disesuaikan nama ber-hash.
47. SW cleanRedirect menyalin header encoding/length ke body decode
    dan status null-body bisa melempar. Header dibuang, body null.
48. Proxy membuang kredensial permanen walau redirect kembali ke origin
    upstream. Kini dipasang lagi hanya di origin upstream, Content-Type
    dibuang saat body dibuang.
    Test peninjau 39 lulus, ESLint dan lint-locales bersih.

Belum terverifikasi: `_headers`/SW sesudah deploy live, build Docker
sungguhan, e2e/Android regex baru, build Electron/Capacitor hashing.
Dicatat: setting locale invalid tidak ditulis ulang, nama region
br/cy/eo jatuh Inggris, format tanggal kustom fa/th kalender lokal,
pencarian FtSelect tidak melipat aksen.

### 2026-12-26 ronde 3 lanjutan, commit `a2aafdc9e`

49. Verifikasi live: `no-cache` saja kalah Browser Cache TTL zona 4 jam,
    self-hosted.js menjawab `max-age=14400`. File bernama tetap kini
    `private, no-cache`, terbukti live sesudah deploy.

### 2026-12-26 ronde 4, commit `55e85445b`

Pekerja 1 (a11y-keyboard):

50. Prompt destruktif fokus ke tombol hapus saat terbuka, Enter tertahan
    bisa mengonfirmasi. Fokus awal kini melewati opsi destruktif ke Cancel.
51. Dropdown FtIconButton modal tidak terjangkau keyboard, divider
    ber-role option. Kini opsi aktif fokusabel, divider separator.
52. Dropdown listbox tidak bisa panah/Home/End. Kini bisa.
53. Tombol ikon tanpa dropdown mengaku `aria-expanded=false`. Kini hanya
    bila ada dropdown, plus aria-haspopup.
54. Link navigasi utama SideNav ber-role button. Kini link sungguhan.
55. Remote/gamepad kiri/kanan terjebak di combobox terbuka, caret tidak
    bisa digeser. Combobox kini hanya mengambil atas/bawah.
56. Progress bar playlist hanya mouse dan label menunjuk id tidak ada.
    Kini slider keyboard/remote sungguhan dengan pratinjau dan Enter.
57. Toast actionable fokusabel tapi role status. Kini role button +
    aria-live.
    Test wilayah 15 lulus, ESLint/stylelint/tsc bersih.

Pekerja 2 (performa):

58. Observer polyfill warna relatif tidak pernah unobserve, elemen
    terbuang menumpuk di WebView lama. Kini antrean unobserve.
59. Swiper dan editor tema ikut chunk galeri tema walau belum dibuka.
    Kini async component, chunk Settings 880 KB bebas swiper-slide.
60. Library QR ikut chunk sync settings. Scanner async, encoder dinamis.
61. Removed Videos tanpa batas mount ribuan baris dan timer latar
    memfilter ulang. Kini paging 100 dan clock bersama berhenti di latar.
    Build web sukses, test wilayah 41 lulus.

Peninjau ronde 4:

62. Prompt semua-destruktif tetap fokus opsi destruktif. Kini fokus
    kontainer, Enter berarti batal.
63. Dropdown semua opsi tabindex 0 jadi puluhan tab stop dan panah
    menyapu menu bersarang. Kini roving tabindex dan handler terbatas.
64. Chunk async tema gagal membuat subpage tidak pernah terbuka. Kini
    retry lalu reset dan toast, klik berikutnya mencoba lagi.
65. Chunk scanner QR gagal area kosong, chunk QR gagal membatalkan sesi
    pairing. Kini jatuh ke entri manual/kode teks.
66. Load More RemovedVideos menghancurkan tombol terfokus. Kini fokus
    pindah ke judul pertama halaman baru.
    Test peninjau 29 lulus, ESLint/stylelint bersih.

Belum terverifikasi: browser/HP/screen reader/remote fisik, slider
playlist saat fokus, subpage async visual. Dicatat: fokus sesudah
navigasi, skip link, section Settings async, FtEmotePicker ribuan
tombol, FtAddToPlaylistDropdown tanpa paging, antrian tonton menulis
JSON penuh tiap mutasi, map sesi kecil tanpa eviksi.

### 2026-12-26 ronde 5, commit `4ad0d3e3a`

Pekerja 1 (player-watch-download): manifest bahasa invalid crash,
live chat author tanpa thumbnail crash batch, poller replay kehilangan
rerun sesudah seek+error, menu Download baris combined dobel dan label
audio se-itage milik dub, subtitle lokal bisa terpasang di video
berikutnya, menu caption menandai pilihan basi. Sisa lama tertutup dari
kode/test: menu Download tertutup saat autoplay, audio multi-track
terpisah di playback. Belum 100%: playback live SABR dan bahasa file
relay audio se-itage butuh browser/HP/instance sungguhan.

Pekerja 2 (ui-mobile-pc): Subscriptions toggle/mark-all/filter 36px
jadi 44px sentuh, FtSelect pencarian melipat aksen, FtEmotePicker
paging 400 dan panah tanpa rect semua tombol, FtAddToPlaylistDropdown
paging 100 dan baris 48px coarse. Dibiarkan: FtIconButton global 40px
(pemanggil padat/player, ekspansi global tumpang tindih) dan tab bar
tablet Capacitor 38-40px (bukan permukaan web, butuh tablet).

Peninjau ronde 5: bahasa audio invalid di local.js dan UND besar,
download original Invidious dari xtags dan DRC tidak menang label,
caption generasi sesudah addTextTrack dan signature JSON, poller error
falsy, select Subscriptions 44px tinggi, cache normalisasi FtSelect,
emote search kembali ke atas, playlist dropdown autofocus halaman
pertama dan scroll clamp wrapper. Test peninjau 31+27 lulus.

### 2026-12-26 ronde 6, commit `4a2aa4775`

Pekerja 1 (settings-about): URL instance Invidious buang query/hash dan
tolak non-HTTP(S), URL add-on SponsorBlock/DeArrow/RYD sama, pemilih
locale invalid menampilkan locale aktif tanpa menimpa tersimpan, cleanup
subscriptions profil utama tidak lagi snapshot, dialog restore tidak
balapan impor dan tidak macet tak terlihat, Escape pencarian Settings
membersihkan query dulu, target sentuh About/breadcrumb. Dibiarkan:
section Settings async (optimasi, risiko pencarian/fokus) dan impor
playlist existing snapshot (merge lapisan data). import-preview 2 gagal
terbukti pre-existing di HEAD.

Pekerja 2 (platform-lain): cap respons platform 16 MiB, URL PeerTube
harus bentuk halaman objek itu, pagination Bilibili/media.ccc/PeerTube/
SoundCloud/Twitch berhenti benar, chat replay Twitch tahan fragment
rusak, entitas uppercase, judul Odysee selalu string, follower/tag
Twitch divalidasi, merged search retry loading, request basi diabort,
socket Twitch lama tidak menulis state dan set dibatasi, URL
berkredensial ditolak, target sentuh coarse 48px. Sisa kecil dan
verifikasi live platform dicatat di laporan ronde.

Peninjau ronde 6: PeerTube shortUUID case-sensitive, target sentuh
68px karena padding tanpa border-box, restore backup/Takeout bisa
konkuren dan data tertahan, Escape IME, entitas &Lt; salah peta, cap
respons mengubah charset, tag Twitch dipotong sebelum saring, body
error tidak dibatalkan. Test peninjau 122 lulus, import-preview
17/19 pre-existing.

### 2026-12-26 ronde 7, commit `5ca0753e0`

Pekerja 1 (data-storage): impor playlist existing merge di lapisan data
dengan retry, compact mencakup profil terpisah, FeedCache/WatchStats
atomik, drop legacy tidak membangkitkan data, duplicate newpipe.db
ditolak, sync-server paging berulang dan auth tanpa JWT ditolak, map
sesi dibatasi FIFO, import-preview 2 gagal ternyata regresi test dan
diperbaiki. Dibiarkan: antrian tonton snapshot JSON penuh, target impor
snapshot nama/ID, sync belum live.

Pekerja 2 (search-feeds-api): cache Popular dikunci instance dan guard
ganti instance, handle %40 dinormalisasi lokal, parser komunitas/
komentar/hashtag/Popular/search tahan field hilang, shortVideo search
diterima, saran Invidious dibatasi, RSS alternate/podcast case-insensitive,
kontinuitas search lokal mengikuti has_continuation, query platform
>1000 ditolak lokal, replay/merged continuation sama mengakhiri,
Innertube GameCard/notice/GridChannel tahan field hilang.

Peninjau ronde 7: sync history halaman bergeser sah tidak lagi gagal,
cap FIFO search history tidak menghidupkan removal, drop legacy urutan
aman, publishedText non-string, auto-load halaman kosong dibatasi 5
lalu tombol Fetch more. Test peninjau 298 lulus, import-preview lulus.
Sisa: PlatformSearchResults auto-page kosong belum dibatasi sama.

### 2026-12-26 ronde 8, commit `277407d40`

Pekerja 1 (i18n-locale): nama region br/cy/eo dari Intl.DisplayNames,
format tanggal kustom gregory/latn, validator placeholder locale
manusia di lint-locales, plural Polandia tab icons, placeholder garbled
fi. Sisa: tooltip modifier 47 locale, locale tanpa terjemahan format
en-US, plural manusia tidak lengkap, placeholder locale non-aktif.

Pekerja 2 (build-deploy): aset hilang dijawab index.html 200 immutable
terbukti live, kini public/404.html; Vary proxy digabung bukan ditimpa.
Docker hanya verifikasi statis konteks, Caddy/Electron/Capacitor belum
build sungguhan, chunk Settings 864 KB dicatat.

Peninjau ronde 8: validator literal interpolasi dan count implisit,
plural Polandia saudara, Vary wildcard, komentar _headers 404 diluruskan.

### 2026-12-26 ronde 9, commit `f336c1725`

Pekerja 1 (a11y-keyboard): skip link dan fokus sesudah navigasi,
PlatformSearchResults auto-page kosong dibatasi, tab ExternalChannel
Home/End, tab tablet Capacitor 44px, link metadata ExternalMedia
target sentuh. Sisa FtIconButton global 40px dan verifikasi perangkat.

Pekerja 2 (performa): Bilibili live-status konkurensi 4, media.ccc
paging 50 dengan cache. Section Settings async 881 KB dan antrian
tonton snapshot dicatat dengan desain/alasan.

Peninjau ronde 9: skip link :focus, ExternalChannel auto-page kosong,
tab modifier, tablet tepat 44px, overlap link metadata, cache
media.ccc/Bilibili sliding LRU dan guard urutan load, test abort.
Sisa auto-page ExternalPlaylist/ExternalCategory/TwitchPage.

### 2026-12-26 ronde 10, commit ronde ini

Performa: 11 section Settings dimuat dinamis per section, loader promise
bersama reset saat gagal, navigasi/search menunggu preload, gagal toast
dengan query/fokus utuh, navigasi pending dibatalkan interaksi lain.
Chunk Settings JS 880.998 jadi 272.197 byte, CSS 245.880 jadi 81.911.
Peninjau memperbaiki tutup dari luar, blank tanpa retry, tab sesudah
gagal, toast dobel, interaksi konten membatalkan pending, generasi
search/request, target basi, loader onLoad, aria-busy.
Sisa: offline section belum pernah dibuka, indikator loading visual,
verifikasi browser/HP/Electron/Capacitor.

### 2026-12-26 ronde 11, commit ronde ini

Pekerja 1 (platform-lain, build-deploy): auto-page kosong
ExternalPlaylist/ExternalCategory/TwitchPage dibatasi 5 halaman kosong
beruntun lalu tombol Fetch more, pola PlatformSearchResults/
ExternalChannel; test external-empty-pages. HEAD aset hilang segar
sudah 404 no-store live; nama lama masih 200 immutable dari cache edge
sebelum 404.html ronde 8, perlu purge cache Cloudflare.

Pekerja 2 (ui-mobile-pc, i18n-locale, settings-about): FtIconButton
48px coarse per pemanggil longgar (komentar, banner langganan, tutorial,
ThemeDiscovery, Downloads, transkrip, ChannelDetails), pemanggil padat
sengaja dibiarkan dicatat; tooltip Scroll Playback Rate 48 locale
manusia memakai {modifier} bukan Control/Command hardcoded; Settings
async kini loader terlihat, badge navigasi pending, error inline/banner
dengan Try Again dan deskripsi offline, tanpa string baru.

Peninjau ronde 11: loader Settings bisa macet tanpa retry saat section
aktif dan navigasi sama-sama gagal, fokus Try Again/Close hilang ke
body, banner tanpa safe-area, badge menelan klik, continuation berulang
persis membuat auto-page spinner macet tanpa tombol di 3 view itu.
Semua diperbaiki. Sisa: pola continuation berulang di ExternalChannel
dan PlatformSearchResults, visual browser/HP, purge cache.
Lint penuh lulus; unit penuh 6300 lulus, 3 gagal pre-existing di file
tidak disentuh ronde ini (intl-formatter-caches, setting-update-queue,
youtube-takeout-zip).

### 2026-12-26 ronde 12, commit ronde ini

Pekerja 1: continuation berulang ExternalChannel/PlatformSearchResults
pause + tombol; SRT pecahan detik pendek di-pad milidetik; menu
Download MIME lowercase; manifest BaseURL elemen tidak crash.
Pekerja 2: target sentuh coarse 48px transkrip, Retry All, Settings,
customizer, checkbox ikon-saja, FtRefreshWidget embedded; sisa
dibiarkan FtTooltip, TopNav desktop sentuh, TabOrganizer.
Peninjau: dialog SRT tidak ikut berubah, BaseURL elemen+teks label
tetap terbaca, cache ExternalChannel menyimpan jeda, border-box target
48px, alignment select-all, kolom nama tema, trim container/quality.
Lint berurutan lulus (stylelint tanpa cache, cache EPERM); test wilayah
pekerja+peninjau lulus. Sisa visual browser/HP.

### 2026-12-26 ronde 13, commit ronde ini

Pekerja 1: antrian tonton coalesce tulis 250ms Electron/IndexedDB/
localStorage dengan flush pagehide/quit/ganti profil; impor playlist
record duplikat digabung, nama trim, ID/nama non-string ditangani;
handle %40 dikenali.
Pekerja 2: plural literal fa/is/hr/ru jadi placeholder + lint guard,
validator placeholder 81 locale, TabOrganizer dan FtTooltip 48px
coarse, cache Caddy paritas _headers, index private no-cache.
Peninjau: antrian browser mati sesudah flush kosong, batch Electron
setengah terterapkan, baris Recently Closed terjepit, tooltip
menggelembungkan layout, Caddy root tanpa Cache-Control, lint guard
salah placeholder. Semua diperbaiki.
Lint berurutan dan test wilayah lulus. Sisa: visual HP, Caddy binary,
plural tidak lengkap 554 entri menunggu penerjemah, crash dalam
jendela 250ms bisa kehilangan mutasi terakhir antrian.

### 2026-12-26 ronde 14, commit ronde ini

Pekerja 1: merged search halaman duplikat dihitung kosong, tag Twitch
dibatasi 20 tag 25 karakter, URL add-on kosong/rusak jatuh default.
Pekerja 2: caption tanpa language/label tidak crash Watch, judul
download CON./titik akhir aman, ticker Super Chat cap 50, paging
checkbox download playlist, TopNav coarse 48px.
Peninjau: caption tanpa bahasa tidak cocok locale kosong, label kosong
terakhir, teks tag penuh tidak hilang diam-diam.
Lint berurutan dan test wilayah 133 lulus. Sisa: URL Yattee tersimpan
mentah, region impor tak dikenal, visual tablet/HP.

### 2026-12-26 ronde 15, commit ronde ini

Pekerja 1: URL Yattee tersimpan bersih + migrasi, getter region dan
pilihan General/AlternativeProviders fallback nilai impor tak dikenal.
Pekerja 2: FtInput tidak membajak shortcut/modifier/IME, parser feed
viewCount/published bentuk lain tidak crash/NaN, cache teks panjang
tidak ditahan.
Peninjau: AltGraph dan Shift seleksi, premiere detik-teks, published
negatif/tahun, viewCount normalisasi akar, pilihan peka huruf.
Lint dan test wilayah lulus. Sisa visual/keyboard sungguhan.

### 2026-12-26 ronde 16, commit ronde ini

Pekerja 1: kunci locale null tidak meruntuhkan build/lint, pipe
telanjang ditolak validator manusia dan AI, escape literal pipe sah.
Pekerja 2: Rumble channel/atribut, map filter platform Object.hasOwn,
kunci prototipe download/caption/music/codec, label Infinity.
Peninjau: pipe plural AI, locale null en-US lint, class Rumble dari
teks judul, height string dan label Infinity download.
Lint dan test wilayah lulus.

### 2026-12-26 ronde 17, commit ronde ini

Pekerja 1: target sentuh coarse 48px FtColorPicker, icon picker,
input tags, find bar, command palette.
Pekerja 2: OPML entitas prototipe, Takeout bentuk rusak, RSS
views/premiere, null-prototype cache/sync kunci prototipe.
Peninjau: border-box color picker, radius find bar, Takeout top-level
dan time non-string, premiere epoch.
Lint dan test wilayah lulus.

### 2026-12-26 ronde 18, commit ronde ini

Pekerja 1: FtPrompt trap Tab modal, TimestampNotes paging 100.
Pekerja 2: timestamp/count platform raksasa ditolak, plural pipe
literal, interpolasi nilai $& aman.
Peninjau: toast ikut siklus Tab prompt, modal di atas prompt, Odysee
upcoming timestamp absurd, uploadNotifications $&.
Lint dan test wilayah lulus.

### 2026-12-26 ronde 19, commit ronde ini

Pekerja 1: respons SponsorBlock/DeArrow rusak disaring di batas.
Pekerja 2: Enter IME FtInput tidak men-submit induk, SW file tetap
network-first dan waitUntil aman.
Peninjau: segmen terbalik/negatif, kategori/actionType tak diminta,
thumbnail DeArrow melewati durasi, manifest network-first, LICENSE
immutable kedua host.
Lint dan test wilayah lulus. Sisa crop canvas keyboard.

### 2026-12-26 ronde 20, commit ronde ini

Pekerja 1: crop canvas profil/ikon bisa digeser panah keyboard.
Pekerja 2: RSS karakter XML terlarang, Invidious/Yattee bentuk rusak,
search correction, backup __proto__ dalam settings.
Peninjau: fallback channel/playlist kosong, normalizer Yattee,
entri array ditolak.
Lint dan test wilayah luas 381 lulus.

### 2026-12-26 ronde 21, commit ronde ini

Pekerja 1: pencarian konferensi media.ccc paging 50 cache.
Pekerja 2: katalog locale __proto__ tidak mencemari prototipe.
Peninjau: kunci locale sah toString/constructor dipertahankan,
cache konferensi 4 query.
Lint dan test wilayah lulus.

### 2026-12-26 ronde 22, commit ronde ini

Pekerja 1: setting kualitas tak dikenal fallback, limit jaringan
rusak tidak merusak pilihan player.
Pekerja 2: tab Home/End dan panah RTL Subscriptions.
Peninjau: Ctrl+Home/End tidak ditelan tab, maxVideoPlaybackRate
fallback, tab ExternalCategory/TwitchPage Home/End.
Lint dan test wilayah lulus. Sisa defaultPlayback dan
videoPlaybackRateInterval NaN.

### 2026-12-26 ronde 23, commit ronde ini

Pekerja 1: setting numerik/pilihan player fallback dan clamp,
rate channel clamp.
Pekerja 2: cache thumbnail legacy cap 200 dan saringan bentuk.
Peninjau: rate channel semua pembaca, quick settings fallback,
screenshot jpg/mode web, pilihan multi tak dikenal dipertahankan,
mutasi cache __proto__.
Lint dan test wilayah lulus.

### 2026-12-26 ronde 24, commit ronde ini

Pekerja 1: setting appearance/general numerik dan pilihan fallback
clamp, pembaca state langsung disamakan getter.
Pekerja 2: podcasts cap hasil dan durasi, rssHub bentuk rusak.
Peninjau: cap byte 16 MiB podcasts/rssHub, side-effect setting
case-insensitive sama getter.
Lint dan test wilayah lulus.

### 2026-12-26 ronde 25, commit ronde ini

Pekerja 1: setting focus/subscriptions/data fallback picker.
Pekerja 2: avatar kartu unduh ukuran 96 bukan 512.
Peninjau: nilai retensi/backup di atas default naik ke pilihan
berikutnya, tidak menghapus lebih cepat.
Lint dan test wilayah lulus.

### 2026-12-26 ronde 26, commit ronde ini

Pekerja 1: tab tidak menelan shortcut modifier, arah RTL benar.
Pekerja 2: proxy membuang Clear-Site-Data dan
Service-Worker-Allowed upstream Cloudflare dan Caddy.
Peninjau: tanpa regresi.
Lint dan test wilayah lulus.

### 2026-12-26 ronde 27, commit ronde ini

Pekerja 1: player/platform bentuk rusak tanggal, bandwidth,
durasi, loudness, chapter, feed baru, mention Twitch.
Pekerja 2: cap 16 MiB JSON/RSS Invidious/Yattee.
Peninjau: cap info Yattee, harness subscription recovery.
Lint dan test wilayah luas 522 lulus.

### 2026-12-26 ronde 28, commit ronde ini

Pekerja 1: kartu channel thumbnail absen, label filter prototipe.
Pekerja 2: cap RSS lokal dan feed pengguna, rawText Capacitor.
Peninjau: thumbnail valid terakhir, readLimitedBytes rawText,
encode teks raksasa dihindari.
Lint dan test wilayah lulus.

### 2026-12-26 ronde 29, commit ronde ini

Pekerja 1: FtAddToPlaylistDropdown roving tabindex, panah/Home/End,
aria-multiselectable/setsize/posinset, thumbnail lazy.
Pekerja 2: count platform pecahan di-floor, tanggal mustahil
YYYY-MM-DD ditolak, plural tidak mengembalikan indeks pecahan/NaN.
Peninjau: tanggal t kecil mustahil ditolak, count -0 jadi 0.
Lint, typecheck, dan test wilayah 17 lulus. Sisa FtQuickSettingsMenuPanel
listbox pola sama, verifikasi keyboard browser/HP/TV.

### 2026-12-26 ronde 30, commit ronde ini

Pekerja 1: listbox profil quick settings roving tabindex, gamepad
option panah sintetis, cap 16 MiB fetch teks HLS/caption/transkrip.
Pekerja 2: blocklist channels/videos/forbidden rusak dinormalisasi,
tidak crash, teks kosong tidak menyembunyikan semua.
Peninjau: key gamepad/listbox tidak bocor ke shortcut volume player.
Lint, typecheck, dan test wilayah 31 lulus. Sisa listbox TabOrganizer/
TabSwitcherOverlay, externalPlayerCustomArgs JSON mentah.

### 2026-12-26 ronde 31, commit ronde ini

Pekerja 1: listbox warna TabOrganizer roving horizontal RTL,
TabSwitcherOverlay bukan Tab stop, containment key gamepad
slider/combobox dan Arrow FtIconButton/FtSelect kecuali remote.
Pekerja 2: externalPlayerCustomArgs parser bersama main/renderer,
transkrip menolak menit/detik mustahil dan waktu Infinity.
Peninjau: tanpa regresi terbukti.
Lint, typecheck, dan test wilayah lulus. Sisa pembaca JSON mentah
keyboard shortcuts, quick playback speed, yt-dlp templates, sync session.

### 2026-12-26 ronde 32, commit ronde ini

Pekerja 1: edit keyboard shortcut kontainer rusak tidak crash/hilang,
quick playback speed cap 14 dan pembaca player/preview/editor sepakat.
Pekerja 2: template yt-dlp tanpa nama tidak crash/membajak aturan,
sesi sync kedaluwarsa palsu ditolak dan URL dinormalisasi.
Peninjau: speed teks heksadesimal ditolak.
Lint, typecheck, dan test wilayah 18 lulus. Sisa syncServerToken
non-string, opsi speed ekstrem.

### 2026-12-26 ronde 33, commit ronde ini

Pekerja 1: search channel tanpa avatar/nama rusak tidak crash,
parser chart musik dan musim show item rusak dilewati.
Pekerja 2: syncServerToken non-string tidak dianggap terhubung,
proxy membuang semua header cf-* ke upstream.
Peninjau: nama/avatar/ID/title spasi-semua ditolak.
Lint, typecheck, dan test wilayah lulus. Sisa field sync string lain
non-string, paritas Caddy cf-*.

### 2026-12-26 ronde 34, commit ronde ini

Pekerja 1: dedupe emote Twitch dan hasil Rumble linear, peserta
shared chat Twitch dedupe cap 20.
Pekerja 2: field string sync dan peerTubeSearchServer non-string
dinormalisasi, tidak crash atau cleanup macet.
Peninjau: peerTubeSearchServer milik profil sendiri ikut dinormalisasi.
Lint, typecheck, dan test wilayah lulus. Sisa render daftar raksasa
rewards/Rumble/collaborators/chapters.

### 2026-12-26 ronde 35, commit ronde ini

Pekerja 1: badge chat Twitch cap 20 unik per pesan live/replay/file.
Pekerja 2: Shorts tidak membajak panah listbox/combobox/slider,
sleep timer sisa ter-cap durasi dan storage gagal tidak mematikan.
Peninjau: pembacaan badge benar-benar berhenti di cap.
Lint, typecheck, dan test wilayah 45 lulus. Sisa rewards/collaborators/
chapters/Rumble render, A-B repeat modifier.

### 2026-12-26 ronde 36, commit ronde ini

Pekerja 1: hasil Rumble cap 100 hasil/1000 entri per halaman,
avatar hanya channel yang dipertahankan.
Pekerja 2: guard Ctrl/Alt/Meta Arrow A-B repeat dan dock fullscreen.
Peninjau: aturan avatar Rumble terakhir menang seperti cascade CSS.
Lint, typecheck, dan test wilayah 12 lulus. Sisa chapters/collaborators/
rewards Twitch raksasa, menuFocus modifier.

### 2026-12-26 ronde 37, commit ronde ini

Pekerja 1: chapter Twitch cap 500 per video, pembacaan berhenti di cap.
Pekerja 2: judul fullscreen tidak menelan Ctrl/Alt/Meta Enter/Space;
moveMenuFocus terbukti bukan celah, guard Shaka di hulu.
Peninjau: tanpa regresi produksi, test diperkuat.
Lint, typecheck, dan test wilayah 12 lulus. Sisa collaborators/rewards
Twitch raksasa, muted segments dan judul chapter tanpa cap.

### 2026-12-26 ronde 38, commit ronde ini

Pekerja 1: collaborators Stream Together cap 20 per stream,
total penonton fallback tidak palsu saat terpotong.
Pekerja 2: plural count hilang/non-finite bentuk terakhir,
target sentuh kalender tablet coarse 48px.
Peninjau: selectPluralForm -1 bentuk terakhir.
Lint, stylelint, typecheck, test wilayah 19 lulus. Sisa rewards Twitch,
muted segments, judul chapter, formatNumber NaN/Infinity.

### 2026-12-26 ronde 39, commit ronde ini

Pekerja 1: rewards Twitch custom cap 50 dipertahankan,
automatic dedupe per tipe maks 5.
Pekerja 2: formatNumber non-finite kosong, totalViews/subCount
Invidious non-finite null.
Peninjau: tanpa regresi terbukti.
Lint, typecheck, test wilayah lulus selain 1 gagal pre-existing ronde 11.
Sisa muted segments, judul chapter/reward panjang, joined Invidious.

### 2026-12-26 ronde 40, commit ronde ini

Pekerja 1: unlockable emotes Twitch cap 500, modifikasi cap 10 per emote.
Pekerja 2: joined Invidious rusak jadi 0, kartu hashtag title/count rusak aman.
Peninjau: tanpa regresi terbukti.
Lint, typecheck, test wilayah 27 lulus. Sisa muted segments,
judul chapter/reward panjang.

### 2026-12-26 ronde 41, commit ronde ini

Pekerja 1: muted segments Twitch cap 5000 satu lintasan.
Pekerja 2: daftar pin/metadata/ID rusak dinormalisasi,
ytDlpCookieUses dan searchExcludedSources aman.
Peninjau: tanpa regresi terbukti.
Lint, typecheck, test wilayah lulus; setting-update-queue 2 gagal
pre-existing di HEAD bersih. Sisa judul chapter/reward panjang,
followedChannels/followedRssFeeds mentah.

### 2026-12-26 ronde 42, commit ronde ini

Pekerja 1: followedChannels/followedRssFeeds rusak dinormalisasi.
Pekerja 2: judul chapter Twitch potong 200, reward title/prompt
absurd ditolak bukan dipotong.
Peninjau: potongan judul tidak meninggalkan surrogate yatim.
Lint, typecheck, test wilayah lulus; setting-update-queue 2 gagal
pre-existing. Sisa pointsName/id reward, chapter YouTube, kategori Twitch.

### 2026-12-26 ronde 43, commit ronde ini

Pekerja 1: judul chapter YouTube dan kategori Twitch cap 200,
id reward absurd ditolak, pointsName potong 200.
Pekerja 2: tombol Remove saran FtInput button sungguhan berlabel entri,
proxy body request cap 16 MiB 413.
Peninjau: tanpa regresi terbukti.
Lint, stylelint, typecheck, test wilayah 50 lulus. Sisa jumlah chapter
YouTube, displayName channel dan deskripsi/tag kategori Twitch.

### 2026-12-26 ronde 44, commit ronde ini

Pekerja 1: chapter YouTube cap 500, displayName channel Twitch cap 200,
deskripsi kategori 2000 dan tag 50x100.
Pekerja 2: kartu playlist lokal thumbnail fallback, Shorts slim judul fallback.
Peninjau: fallback string kosong thumbnail dan judul Shorts diperbaiki.
Lint, typecheck, test wilayah 38 lulus. Sisa deskripsi channel Twitch,
displayName chat/emote/sub-only/yt-dlp, saran pencarian/tag stream.

### 2026-12-26 ronde 45, commit ronde ini

Pekerja 1: deskripsi channel Twitch cap 2000, tag stream maks 10
valid <=25 dedupe, displayName chat/emote/sub-only cap 200 fallback
login, login owner sub-only tidak sah jadi null.
Pekerja 2: saran pencarian Invidious/Yattee/lokal hanya 14 pertama
diperiksa, >100 dan rusak/duplikat dibuang.
Peninjau: tanpa regresi terbukti, batas persis 200/25/100/14 lolos.
Lint, typecheck, test wilayah 85 lulus. Sisa displayName PeerTube,
deskripsi channel platform lain, field sub-only lain mentah.

### 2026-12-26 ronde 46, commit ronde ini

Pekerja 1: deskripsi channel cap 2000 di Bilibili, Dailymotion, Kick,
media.ccc, Odysee, PeerTube, Rumble, SoundCloud; displayName PeerTube
cap 200 channel/author video/author playlist.
Pekerja 2: sub-only VOD title cap 500, description 2000, thumbnail dan
avatar hanya http/https tanpa kredensial maks 2048.
Peninjau: batas 2048 juga pada href hasil normalisasi persen-escape.
Lint, typecheck, test wilayah 101 lulus. Sisa duration/viewCount/
createdAt sub-only mentah, judul playlist PeerTube, respons SponsorBlock
tanpa cap byte.

### 2026-12-26 ronde 47, commit ronde ini

Pekerja 1: duration/viewCount sub-only count() null bila rusak,
createdAt hanya string tanggal sah dipertahankan.
Pekerja 2: respons SponsorBlock/DeArrow cap 16 MiB semua jalur JSON
dan body error, body tak terbaca dibatalkan.
Peninjau: cancel body readLimitedText best-effort, error cap tidak
terganti error cancel.
Lint, typecheck, test wilayah 58 lulus. Sisa storyboard lengthSeconds
raksasa, readLimitedBytes cancel, judul playlist PeerTube.

### 2026-12-26 ronde 48, commit ronde ini

Pekerja 1: storyboard menolak lengthSeconds rusak/raksasa,
dateTimestamp menolak hari mustahil tahun berapa pun, createdAt
sub-only maks 64 char.
Pekerja 2: cancel best-effort readLimitedBytes dan discard bilibili
412, kick 429, DLNA, avatar yt-dlp.
Peninjau: tanpa regresi terbukti, format tanggal platform sah utuh.
Lint, typecheck, test wilayah 158 lulus. Sisa cancel tanpa bungkus
di file main lain, spec storyboard count/fps tanpa batas.

### 2026-12-26 ronde 49, commit ronde ini

Pekerja 1: 11 situs cancel body best-effort di cast/favicon/thumbnail/
metadata/VR/probe yt-dlp/komentar/avatar/voice-over.
Pekerja 2: storyboard width/height maks 4096, grid maks 50000,
fps 1/3600..1000, count/images Twitch maks 50000, fragment maks 50000.
Peninjau: tanpa regresi terbukti, spec storyboard nyata jauh di dalam
batas. Lint, typecheck, test wilayah 177 lulus. Sisa storyboard
buildVTTFileLocally dan SABR tanpa cap sama, judul playlist PeerTube.

### 2026-12-26 ronde 50, commit ronde ini

Pekerja 1: validator storyboard bersama untuk VTT lokal, Yattee, SABR;
cue/grid maks 50000, interval 1ms-1jam, template aman.
Pekerja 2: judul platform cap 500, nama channel/author/kategori cap
200 di 9 platform, kunci/ID tidak dipotong.
Peninjau: board L0 satu sheet default.jpg tanpa $M kembali jalan di
VTT/Yattee/SABR, multi-sheet tanpa $M tetap ditolak.
Lint, typecheck, test wilayah 153 lulus. Sisa fallback board Watch,
HTML watch subscriptions tanpa cap.

### 2026-12-26 ronde 51, commit ronde ini

Pekerja 1: Watch memilih board storyboard layak terbesar untuk VTT
dan SABR konsisten, fallback dari board absurd.
Pekerja 2: HTML watch subscriptions premiere/upcoming/Shorts-date
cap 16 MiB readLimitedText.
Peninjau: tanpa regresi terbukti, spec board nyata dan fallback
subscriptions utuh. Lint, typecheck, test wilayah 115 lulus.
Sisa .text() watch local.js dan jalur lain belum diaudit cap.

### 2026-12-26 ronde 52, commit ronde ini

Pekerja 1: cap 16 MiB sekitar 40 situs text/json/blob remote,
probe stream 1 MiB, deviceTranslation tepat file.size.
Pekerja 2: storyboard spec maks 16, URL maks 2048, format yt-dlp
maks 128, fragment/image lintas spec maks 50000, eksternal maks
1000 request x 10000 fragment.
Peninjau: probe Range diabaikan server membaca prefix bukan gagal,
JSON selalu UTF-8 seperti response.json.
Lint, typecheck, test wilayah 128 lulus, web-local-api 1 gagal
pre-existing. Sisa body internal youtubei.js, sync server, binary
yt-dlp/ffmpeg, array format media umum.

### 2026-12-26 ronde 53, commit ronde ini

Pekerja 1: cap body 16 MiB semua Innertube di localApiFetch,
kecuali host media googlevideo, rawText Capacitor ikut ter-cap.
Pekerja 2: mediaLimits format 256, caption 512, thumbnail 32,
recommended 100, URL media 8192 di yt-dlp/Yattee/Invidious/
YouTubei/visionOS/SABR/download.
Peninjau: redirect googlevideo ke host lain kena cap, status
opaque tidak melempar, typecheck rawText diperbaiki.
Lint, typecheck, test wilayah 149 lulus, web-local-api 1 gagal
pre-existing. Sisa sweep format local.js sebelum Watch, daftar
Yattee/Invidious lain, chapters yt-dlp.

### 2026-12-26 ronde 54, commit ronde ini

Pekerja 1: format/caption local.js dipotong 256/512 di pintu masuk,
decipher, caption URL, warm/prefetch; chapters yt-dlp maks 500,
string list 100 pertama.
Pekerja 2: daftar Yattee/Invidious keywords/latest/related 100,
halaman 100, playlist page 200, playlist 50000, thumbnail 32.
Peninjau: playlist uploads Yattee 6001 utuh, batas 50000 bukan 5000.
Lint, typecheck, test wilayah 160 lulus; subscription-network-
recovery 11 gagal pre-existing di HEAD bersih. Sisa musicTracks/
storyboards Invidious, raw WEB VideoInfo.

### 2026-12-26 ronde 55, commit ronde ini

Pekerja 1: musicTracks maks 100, storyboards Invidious maks 16 URL
maks 2048, thumbnail playlist Yattee maks 32, judul chapter 200.
Pekerja 2: raw player response dipotong 256/512 sebelum parser
youtubei.js di semua situs VideoInfo, WEB_EMBEDDED raw execute.
Peninjau: bentuk daftar rusak non-array tidak lagi melempar sebelum
parser, payload WEB_EMBEDDED setara getBasicInfo lama.
Lint, typecheck, test wilayah 96 lulus; local-watch-metadata 49
gagal pre-existing di HEAD bersih. Sisa trailer dalam wrapper
playerResponse, field string music track.

### 2026-12-26 ronde 56, commit ronde ini

Pekerja 1: trailer dalam wrapper playerResponse dan bentuk legacy
ikut terpotong anti-siklus; field music track cap 500/200, bentuk
rusak tidak melempar.
Pekerja 2: harness local-watch-metadata diperbarui ke mediaLimits
dan readLimitedText asli, 51/51 lulus, bukan bug produk.
Peninjau: tanpa regresi terbukti, siklus dan objek bersama aman.
Lint, typecheck, test wilayah 136 lulus. Sisa music_tracks lokal
dan kartu musik lokal belum ter-cap, unduhan binary tanpa plafon.

### 2026-12-26 ronde 57, commit ronde ini

Pekerja 1: music_tracks lokal maks 100 diperiksa, kartu musik field
500/200 thumbnail 8192, ID pola sah, bentuk rusak aman.
Pekerja 2: plafon unduhan yt-dlp 128 MiB, FFmpeg 128 MiB,
FFmpeg Windows 512 MiB, stream melewati plafon dibatalkan.
Peninjau: tanpa regresi terbukti, progres/install atomik utuh.
Lint, typecheck, test wilayah 88 lulus. Sisa paritas Caddy cf-*,
crop aria, sync server tanpa cap.

### 2026-12-26 ronde 58, commit ronde ini

Pekerja 1: Caddy dan proxy Cloudflare membuang cf-* dua arah,
header sah lain utuh.
Pekerja 2: crop dua slider X/Y, gamepad/remote aktivasi pan empat
arah, fokus tidak terjebak.
Peninjau: slider Y ikut data-pan-control dan kembar se-rect jadi
jalan keluar fokus gamepad.
Lint, stylelint, typecheck, test wilayah 35 lulus. Sisa validasi
binary Caddy, FtColorPicker 2D, sync server tanpa cap.

### 2026-12-26 ronde 59, commit ronde ini

Pekerja 1: FtColorPicker dua slider saturation/brightness,
gamepad/remote aktivasi pan, modifier tidak ditelan.
Pekerja 2: payload sync server cap 384 MiB, koleksi terenkripsi
besar sah tetap lolos, stream tanpa akhir dibatalkan.
Peninjau: error sync raksasa mempertahankan status/retry, e2e
color picker disesuaikan dua slider.
Lint, stylelint, typecheck, test wilayah 49 lulus; sync downgrade
2 gagal pre-existing. Sisa Home/End slider, dekompresi gzip sync,
cap native Capacitor.

### 2026-12-26 ronde 60, commit ronde ini

Pekerja 1: slider crop dan FtColorPicker Home/End/PageUp/PageDown
per sumbu fokus, pan gamepad tidak melebar, modifier lolos; thumb
saturation fisik left dan hue/opacity dir=ltr supaya RTL searah
gradien.
Pekerja 2: hasil dekompresi gzip sync cap 256 MiB per chunk,
stream dibatalkan saat lewat, tepat 256 MiB lolos, koleksi sah
24 dan 200 MiB tetap utuh.
Peninjau: tanpa regresi terbukti, arah PageUp crop Y ikut panah
fisik, cancel gagal tidak mengganti error sync.
Lint, stylelint, typecheck, test wilayah 68 lulus. Sisa cap sisi
encrypt sync, dekompresi tvOS native, gzip file chat Twitch lokal,
verifikasi visual RTL/keyboard/gamepad fisik.

### 2026-12-26 ronde 61, commit ronde ini

Pekerja 1: sisi encrypt sync cap 256 MiB sebelum kompresi/upload,
tepat cap lolos, data lokal utuh; gzip file chat Twitch lokal cap
hasil 256 MiB per chunk, stream dibatalkan saat lewat.
Pekerja 2: heatmap most-replayed maks 1000 marker diperiksa dan
isMostReplayed tanpa spread; segmen SponsorBlock maks 1000,
deskripsi 500, UUID >128 kosong; entri RSS langganan maks 100,
judul 500, nama channel 200, videoId >64 dilewati.
Peninjau: tanpa regresi terbukti, batas persis dan cancel gagal
tidak mengganti error asli.
Lint, typecheck, test wilayah 59 lulus. Sisa file chat non-gzip
tanpa cap, parse RSS/SponsorBlock tetap menyapu sampai cap byte,
verifikasi browser/HP/live.

### 2026-12-26 ronde 62, commit ronde ini

Pekerja 1: setting switch non-boolean dari import/sync/storage
jadi default di mutation, profil, dan side-effect; format durasi
NaN/Infinity/negatif jadi 0 dan menit bulat; pencarian Settings
tidak menelan modifier.
Pekerja 2: file chat Twitch non-gzip dan fetch cap 256 MiB; parser
chat cap field, chapter 500, teks 2000 dari 500 fragment, gambar
10000 per daftar, base64 8 MiB; Caddy membuang Set-Cookie proxy
dan header dokumen setara _headers.
Peninjau: tanpa regresi terbukti, file chat sah dan setting sah
utuh, pemotongan surrogate-safe.
Lint, stylelint, typecheck, test wilayah 65 lulus. Sisa validasi
binary Caddy, verifikasi browser/HP, daftar comments chat disapu
semua terikat cap byte.

### 2026-12-26 ronde 63, commit ronde ini

Pekerja 1: 12 handler Enter/Space kontrol div diberi .exact,
FtContextMenu tidak menelan modifier, handle FtBottomSheet 48px
coarse.
Pekerja 2: teks entri/post/komentar Invidious-Yattee cap
500/200/5000/20000 dan count dinormalisasi; groups maks 1000
diperiksa, nama 200, dedupe linear; search history query 2048,
title 500, lastUpdatedAt clamp +1 hari.
Peninjau: tanpa regresi terbukti, aktivasi polos dan sintetis
gamepad utuh, batas persis surrogate-safe.
Lint, stylelint, typecheck, test wilayah 34 lulus. Sisa pola
Enter/Space tanpa .exact di platform-lain dan dropdown,
FtVimNavigation hint menelan modifier, teks Innertube lokal dan
deskripsi Watch Invidious belum cap, verifikasi perangkat fisik.

### 2026-12-26 ronde 64, commit ronde ini

Pekerja 1: 36 handler Enter/Space di 18 file diberi .exact,
guard JS combobox FtSelect, slider playlist, FtPathPicker,
FtVimNavigation hint meloloskan modifier.
Pekerja 2: cap teks parser lokal Innertube (boundLocalEntryText,
judul 500/nama 200/deskripsi 5000/post-komentar 20000) dan
Watch Invidious finishVideoInformation termasuk descriptionHtml
dan keyword; komentar lokal, watch-next, endscreen, disclosure,
info panel, collaborators, Short terkait, ringkasan AI ikut cap.
Peninjau: 2 jalur terlewat diperbaiki, FtSelect handleSearchKeydown
dan FtCommandPalette Enter bermodifier; aktivasi polos dan
sintetis gamepad utuh.
Lint, typecheck, test integrasi 17 lulus, test wilayah pekerja 2
429/430 (1 gagal pre-existing local-lockup-video). Sisa
FloatingMiniPlayerControls Enter/Space tanpa .exact, tombol
navigasi bermodifier, judul/author Watch lokal basic_info belum
cap, verifikasi perangkat fisik.

### 2026-12-26 ronde 65, commit ronde ini

Pekerja 1: FloatingMiniPlayerControls Enter/Space bermodifier
tidak reveal dan shortcut lolos; tombol navigasi bermodifier di
FtSelect, FtCommandPalette, slider WatchVideoPlaylist lolos.
Pekerja 2: cap teks Watch lokal basic_info judul 500/author
200/deskripsi 5000/kategori/tag, localizedTitle, license,
playability, label caption; judul game dan section deskripsi
cap 500.
Peninjau: bersih tanpa perbaikan, aktivasi polos/sintetis dan
fallback metadata utuh, batas persis aman.
Lint, typecheck, test integrasi lulus. Sisa judul chapter lokal,
deskripsi terlokalisasi runs, judul anotasi endscreen, jumlah
item games/sections, Shift+panah kolom search FtSelect,
verifikasi perangkat fisik.

### 2026-12-26 ronde 66, commit ronde ini

Pekerja 1: Shift+nav kolom search FtSelect jadi seleksi teks
native, Shift+Home/End tombol/picker/slider lolos.
Pekerja 2: cap judul chapter lokal 500, deskripsi terlokalisasi
runs 5000 sebelum parse, item games/sections maks 100 lintas
section, judul endscreen terbukti sudah cap ronde 64.
Peninjau: 2 cacat diperbaiki, run deskripsi kosong tak terbatas
dan anggaran item section games tidak berkurang.
Lint, typecheck, test wilayah 81 lulus. Sisa jumlah section
structuredDescription, ekspansi HTML per run deskripsi,
Shift+Enter search FtSelect, Shift+Home/End komponen lain
(FtColorPicker/FtContextMenu/FtIconButton/FtTabs), verifikasi
perangkat fisik.

### 2026-12-26 ronde 67, commit ronde ini

Pekerja 1: Shift+Home/End lolos di FtColorPicker, FtContextMenu,
FtIconButton, FtTabs dan 19 handler tab; Shift+Enter search
FtSelect tidak memilih opsi.
Pekerja 2: section structuredDescription maks 32 lintas tipe,
anggaran HTML parseLocalTextRuns 20000 tanpa membelah tag,
label ikon dan alt emoji cap 500.
Peninjau: 2 cacat diperbaiki, Shift+Enter pencarian Settings
dan penutup tag liar saat pemotongan HTML.
Lint, typecheck, test wilayah 121 lulus. Sisa Shift+Home/End
FtEmotePicker/FtDatePicker/FtMobileContextMenu, ekspansi
Autolinker post/komentar, search_terms emoji, spread
watch.results summary, daftar engagement_panels, verifikasi
perangkat fisik.

### 2026-12-26 ronde 68, commit ronde ini

Pekerja 1: guard modifier FtEmotePicker, FtDatePicker,
FtMobileContextMenu, listboxKeyNavigation, FtCommandPalette.
Pekerja 2: boundLocalHtml sesudah Autolinker post/komentar,
search_terms emoji cap 500, watch.results 100,
engagement_panels 32, kartu music 100 per section.
Peninjau: surrogate tunggal alt emoji di batas persis
diperbaiki, fuzz boundLocalHtml bersih.
Lint, typecheck, test wilayah lulus. Sisa template esc/space
bermodifier, Autolinker live chat, cap summary paragraphs,
body_content/metadata_parts hero music, verifikasi perangkat
fisik.

### 2026-12-26 ronde 69, commit ronde ini

Pekerja 1: Escape .exact 32 handler 25 file, helper
stopPlainActivationKey 27 handler Space/Enter bermodifier
tidak mengklik tombol native dan shortcut lolos.
Pekerja 2: bound Autolinker live chat 20000, cap summary
paragraphs dan hero items/metadata parts 32.
Peninjau: bersih tanpa perbaikan.
Lint, typecheck, test wilayah 54 lulus. Sisa Escape/space.stop
Watch (FullscreenPanels, LiveChat, Transcript, Description,
Info, Summary, PanelSync), keyup modifier tombol helper,
TabOrganizer/SortableTab handler JS, verifikasi perangkat
fisik.

### 2026-12-26 ronde 70, commit ronde ini

Pekerja 1: Escape .exact Watch 5 handler, stopPlainActivationKey
Description/Info/Summary/PanelSync.
Pekerja 2: TabOrganizer Escape polos saja, SortableTab delegasi
helper, keyup pairing 7 situs helper.
Peninjau: keyup pairing PanelSync dan Info ditambah, global
21 keydown = 21 keyup helper.
Lint, typecheck, test 22 lulus. Sisa audit handler Escape JS
15 file, rename grup TabOrganizer Enter/Escape bermodifier,
verifikasi perangkat fisik.

### 2026-12-26 ronde 71, commit ronde ini

Pekerja 1: guard modifier 29 situs handler Escape JS 23 file,
Escape polos saja menutup, bermodifier lolos shortcut.
Pekerja 2: TabOrganizer rename dan buat grup Enter/Escape
bermodifier tidak beraksi.
Peninjau: bersih tanpa perbaikan.
Lint, typecheck, test 25 lulus. Sisa Enter bermodifier edit
ContextMenuSearchSettings dan RssFeedRow, Shift+Enter/Space
tombol FtSelect, verifikasi perangkat fisik.

### 2026-12-26 ronde 72, commit ronde ini

Pekerja 1: Enter bermodifier tidak menyelesaikan edit dan tidak
submit FtInput, kecuali search bar TopNav Ctrl/Cmd/Shift+Enter;
26 handler template Enter .exact, FtSelect Shift ditolak.
Pekerja 2: formatBytes promosi unit di 1023,5 dan PiB/EiB,
tidak ada lagi 1,024 KiB.
Peninjau: bersih tanpa perbaikan.
Lint, typecheck, test wilayah 36 lulus. Sisa verifikasi
perangkat fisik, plural i18n menunggu penerjemah.

### 2026-12-26 ronde 73, commit ronde ini

Pekerja 1: SubscribedChannels empty-state pencarian tampil,
guard localStorage platform.
Pekerja 2: service worker tidak mencegat Authorization dan
tidak menyimpan respons no-store.
Peninjau: salinan cache lama no-store kini dihapus saat
revalidasi.
Lint, typecheck, test 15 lulus. Sisa localStorage tanpa guard
Subscriptions/platformFeed, Range dan subpath service worker,
verifikasi perangkat fisik, plural i18n.

### 2026-12-26 ronde 74, commit ronde ini

Pekerja 1: helper safeLocalStorage dipakai Subscriptions,
platformFeed, rssFeeds, notifikasi RSS/live, storage terblokir
tidak crash.
Pekerja 2: service worker Range dilewatkan, pengecualian proxy
relatif folder SW untuk deployment subpath.
Peninjau: bersih tanpa perbaikan.
Lint, typecheck, test 18 lulus. Sisa localStorage langsung
sekitar 35 file lain, verifikasi perangkat fisik, plural i18n.

### 2026-12-26 ronde 75, commit ronde ini

Pekerja 1: receipt sync-server lewat safeLocalStorage, storage
penuh tidak lagi membatalkan refresh dan ack.
Pekerja 2: usePanelSize, volume, i18n, subscriptions,
feedCacheStore remove lewat helper; customTheme dan
CapacitorTabService sengaja tidak dimigrasi karena error-nya
berarti.
Peninjau: bersih, keputusan tidak migrasi tepat.
Lint, typecheck, test 4 lulus. Sisa memilah localStorage
langsung 36 file, verifikasi perangkat fisik, plural i18n.

### 2026-12-26 ronde 76, commit ronde ini

Pekerja 1: migrasi safeLocalStorage 6 file separuh pertama,
factoryReset/androidStorage/commentReply/commentPins sengaja
langsung karena error bermakna.
Pekerja 2: migrasi 7 file separuh kedua, 11 file sengaja
langsung dengan alasan tercatat di test.
Peninjau: bersih, keputusan tidak migrasi tepat.
Lint, typecheck, test 10 lulus. Sisa memilah localStorage file
lain, sync-deletions/search-history parameter storage,
verifikasi perangkat fisik, plural i18n.

### 2026-12-26 ronde 77, commit ronde ini

Pekerja 1: migrasi safeLocalStorage sisa file diam dan
getLocalStorage parameter sync, getter terblokir tidak lagi
menggagalkan import.
Pekerja 2: FtPlaylistAddVideoPrompt pagination 100, tidak
lagi render semua playlist sekaligus.
Peninjau: bersih tanpa perbaikan.
Lint, typecheck, test 9 lulus. Sisa daftar render tak terbatas
lain (FtSubscriptionGroupEditor, SideNav pinned),
localStorage file belum diputuskan, verifikasi perangkat
fisik, plural i18n.

### 2026-12-26 ronde 78, commit ronde ini

Pekerja 1: SideNav pinned pagination sentinel 50,
FtSubscriptionGroupEditor terbukti sudah pagination 100.
Pekerja 2: localStorage belum diputuskan tuntas, migrasi
startQuality/sync-auto-sync-notice/watch-queue, sisanya
keputusan tercatat.
Peninjau: 4 cacat pagination diperbaiki, drag sentinel,
highlight More, keyboard batas halaman, reset limit profil.
Lint, typecheck, test 13 lulus. Sisa verifikasi perangkat
fisik, plural i18n menunggu penerjemah.

### 2026-12-26 ronde 79, commit ronde ini

Pekerja 1: accessor sessionStorage aman, migrasi 11 file,
storage terblokir tidak menggagalkan muat video dan view.
Pekerja 2: downloadFilters record rusak tidak crash, size dan
tanggal tidak valid tenggelam di sortir dan filter periode.
Peninjau: record null di downloadFilters diperbaiki.
Lint, typecheck, test 12 lulus. Sisa verifikasi perangkat
fisik, plural i18n menunggu penerjemah.

### 2026-12-26 ronde 80, commit ronde ini

Pekerja 1: playlist-video-counts record rusak tidak crash,
videoId kosong/non-string tidak terhitung tersimpan.
Pekerja 2: ekstraksi ytInitialData/PlayerResponse brace-counting,
judul berisi }; tidak memotong JSON, bentuk window bracket dan
identifier berprefix ditangani.
Peninjau: bracket pemilik selain window dan kutip tak berpasangan
ditolak.
Lint, typecheck, test 19 lulus. Sisa regex ytcfg.set dan
ytAtN, harness subscription-network-recovery basi, verifikasi
perangkat fisik, plural i18n.

### 2026-12-26 ronde 81, commit ronde ini

Pekerja 1: extractCallJsonObject ytcfg.set dan window.ytAtN
brace-counting, terminator di string konfigurasi tidak memotong.
Pekerja 2: harness subscription-network-recovery diperbaiki,
92/92 lulus, 11 kegagalan murni harness basi.
Peninjau: rantai owner alias global saja yang diterima.
Lint, typecheck, test 111 lulus. Sisa harness import belum
terlatih, verifikasi perangkat fisik, plural i18n.

### 2026-12-26 ronde 82, commit ronde ini

Pekerja 1: harness subscription-network-recovery memasok
import asli yang belum terlatih (toRaw, Yattee Shorts dates,
premiere RSS/exact-date, trio subscription-premieres, toast,
cancel Android, setLocalStorageItem), 7 test baru 99/99,
penjaga anti-basi import.
Pekerja 2: timestamp rasio/skor/detik mustahil tidak jadi
tautan seek atau chapter, label tautan berisi timestamp
tidak membuat anchor bersarang.
Peninjau: anti-basi menangkap namespace/default+named dan
hasOwn anti-prototipe, label bertag bersarang ikut terlindung.
Lint, typecheck, test 110 lulus. Sisa verifikasi perangkat
fisik, plural i18n menunggu penerjemah.

### 2026-12-26 ronde 83, commit ronde ini

Pekerja 1: timestamp di luar rentang Date tidak lagi crash
render :datetime/Intl atau menampilkan waktu relatif miliaran
tahun, formatIsoDateTime ber-guard di semua situs tanggal
tersimpan, speed unduhan non-finite jadi null bukan
InfinityTiB/s.
Pekerja 2: TvNavRail pagination pinned 50 per jenis pola
SideNav, sentinel per seksi, fokus remote pin terakhir
memuat halaman berikut.
Peninjau: key sentinel per seksi unik, fokus hanya menaikkan
limit seksi yang masih punya sisa.
Lint, typecheck, test 58 lulus. Sisa Downloads queued/canceled
render semua, toISOString jalur ekspor dan youtube-account/
liveManifest, verifikasi perangkat fisik/TV, plural i18n.

### 2026-12-26 ronde 84, commit ronde ini

Pekerja 1: Downloads queued/canceled pagination 50 per
seksi, sentinel dan limit terpisah, fokus baris terakhir
menumbuhkan seksinya, aksi dan hitungan daftar penuh.
Pekerja 2: toISOString ekspor playlist/riwayat, expiryDate
youtube-account, dan jangkar liveManifest tidak lagi melempar
RangeError untuk nilai di luar rentang Date, perilaku per
konsumen (lewati baris, fallback 1 jam, null).
Peninjau: move-later baris batas tanpa fokus menumbuhkan
halaman dulu, waktu diagnostik IPC di luar rentang jadi
Invalid Date bukan menggagalkan laporan.
Lint, typecheck, test 58 lulus. Sisa Downloads active render
semua dan finished web tidak windowed, verifikasi perangkat
fisik/TV, plural i18n menunggu penerjemah.

### 2026-12-26 ronde 85, commit ronde ini

Pekerja 1: Downloads active dan finished pagination 50,
baris active berjalan selalu ter-render, aksi baris luar
limit menumbuhkan limit, finished reset saat filter berubah.
Pekerja 2: Odysee search dan claim_search memotong hasil ke
ukuran halaman diminta, respons raksasa tidak render semua
atau dobel di halaman berikut.
Peninjau: fokus keyboard active menumbuhkan limit di baris
batas halaman, bukan baris ekor, jadi baris paused antara
terjangkau Tab maju.
Lint, typecheck, test 31 lulus. Sisa cap halaman platform
lain (Dailymotion/PeerTube/SoundCloud/Bilibili/Twitch/Kick/
media.ccc), text rumble kuadratik, verifikasi perangkat
fisik/TV, plural i18n menunggu penerjemah.

### 2026-12-26 ronde 86, commit ronde ini

Pekerja 1: listPage Dailymotion/PeerTube/SoundCloud memotong
hasil ke halaman 20 diminta, continuation tak diubah, respons
raksasa tidak render semua atau dobel halaman berikut.
Pekerja 2: text rumble linear, penghapusan blok script/svg/
style dan strip tag tidak lagi kuadratik pada fragmen tag tak
tertutup, semantik lama termasuk sambungan dipertahankan.
Peninjau: splice tertunda 3 level di scan rumble diperbaiki,
assert waktu wall-clock flaky dilepas, fragmen besar tetap
diuji hasilnya.
Lint, typecheck, test 71 lulus. Sisa cap Bilibili/Twitch/
Kick/media.ccc, iterasi playlist SoundCloud, splice rumble
4 level ke atas, verifikasi perangkat fisik/TV, plural i18n.

### 2026-12-26 ronde 87, commit ronde ini

Pekerja 1: cap halaman Bilibili/Twitch/Kick/media.ccc.de ke
ukuran diminta, continuation dari halaman tampil, respons
raksasa tidak render semua atau dobel halaman berikut.
Pekerja 2: parsePlaylist SoundCloud berhenti di artwork sah
pertama dan getPlaylist hanya menyimpan track diminta, array
ratusan ribu tidak lagi diparse atau disimpan semua.
Peninjau: requestTwitchUsers menyaring ID diminta dan dedupe,
bukan hanya memotong jumlah, channel tak diminta di depan
tidak menggeser channel sah keluar feed.
Lint, typecheck, test 89 lulus. Sisa klip Kick belum ter-cap,
sesi kolaborasi Twitch, scrapeClientId SoundCloud, daftar
paging lokal, verifikasi perangkat fisik/TV, plural i18n.

### 2026-12-26 ronde 88, commit ronde ini

Pekerja 1: parseTwitchCollaborations hanya membaca sesi
channel diminta, scrapeClientId SoundCloud hanya menahan 20
script distinct terakhir dengan urutan persis cara lama.
Pekerja 2: delapan setting angka slider mendapat getter
settingNumber rentang slidernya, nilai rusak tersimpan tidak
lagi crash FtSlider saat membuka Settings.
Peninjau: slider playbackSpeed/volume per-channel membaca
nilai ternormalisasi, string rusak tidak crash dan volume
rusak tidak tampil NaN persen.
Lint, typecheck, test 94 lulus. Sisa klip Kick belum ter-cap,
splice rumble 4 level, verifikasi perangkat fisik/TV/HP,
plural i18n menunggu penerjemah.

### 2026-12-26 ronde 89, commit ronde ini

Pekerja 1: functions/latest_version.js meneruskan download
relay ke upstream di Cloudflare Pages self-hosted, klik
download tidak lagi 404, redirect dan Content-Disposition
utuh ke browser.
Pekerja 2: aktivasi gamepad/remote pada kontrol halaman yang
menghapus dirinya memulihkan fokus ke tetangga, D-pad tidak
lagi melompat ke awal halaman.
Peninjau: move baris keyed yang memindah node terfokus juga
mengambil fokusnya kembali, tetangga di belakang layer baru
tidak dicuri fokusnya, test redirect 302 relay ditambah.
Lint, typecheck, test 60 lulus. Sisa sumbu stik tanpa
hysteresis, klip Kick, splice rumble 4 level, verifikasi
perangkat fisik/TV, plural i18n menunggu penerjemah.

### 2026-12-26 ronde 90, commit ronde ini

Pekerja 1: hysteresis sumbu stik gamepad, ambang masuk 0,55
keluar 0,4, jitter di sekitar ambang tidak lagi memicu aksi
berulang melewati repeat-delay.
Pekerja 2: loop halaman hanya continuation feed live dan
komunitas channel dibatasi 5 halaman kosong, refresh
langganan tidak lagi request tanpa akhir.
Peninjau: auto-load Fetch more sesudah cap dijeda bila daftar
tidak bertambah, cap tidak dikalahkan siklus auto-load.
Lint, typecheck, test 85 lulus. Sisa auto-load halaman
kosong tab Channel lain, klip Kick, splice rumble 4 level,
verifikasi perangkat fisik/TV, plural i18n.

### 2026-12-26 ronde 91, commit ronde ini

Pekerja 1: jeda auto-load halaman kosong digeneralisasi ke
10 tab Channel ber-continuation, siklus request tanpa akhir
berhenti, klik manual yang menambah mengaktifkan lagi.
Pekerja 2: entri ytDlpAutomaticDownloadRules bukan objek
polos dibuang saat parse, entri null tidak lagi crash refresh
langganan dan entri rusak tidak jadi rule aktif karangan.
Peninjau: bersih tanpa perbaikan, pemetaan tab dan semua
pemanggil normalize diperiksa.
Lint, typecheck, test 38 lulus. Sisa klip Kick belum ter-cap,
splice rumble 4 level, verifikasi perangkat fisik/TV/HP,
plural i18n menunggu penerjemah.

### 2026-12-26 ronde 92, commit ronde ini

Pekerja 1: Trending termuat tapi kosong menampilkan
empty-state, cache belum dimuat tidak mengklaim kosong.
Pekerja 2: manifest DASH yang mimeType/codecs hanya di
Representation atau tanpa codecs tidak lagi crash
preprocessor, set audio/video tetap dikenali dan disortir.
Peninjau: codecs kosong/tak dikenal sortir terakhir per
tipe bukan melompat ke depan, tipe/codecs dibaca dari
Representation pertama yang menyatakannya.
Lint, typecheck, test 37 lulus. Sisa transform HLS CRLF,
klip Kick, splice rumble 4 level, verifikasi perangkat
fisik/TV/HP, plural i18n menunggu penerjemah.

### 2026-12-26 ronde 93, commit ronde ini

Pekerja 1: baris EXT-X-MEDIA yang ditulis ulang transform
HLS mempertahankan akhir baris CRLF aslinya, manifest tidak
lagi campuran CRLF/LF, hasil LF tidak berubah.
Pekerja 2: klip Kick cap 20 sebelum parse seperti search dan
video channel, continuation cursor tidak diubah.
Peninjau: bersih tanpa perbaikan, campuran per baris dan
cursor sesudah cap diperiksa.
Lint, typecheck, test 36 lulus. Sisa rewriteCastHls campuran
akhir baris, splice rumble 4 level, verifikasi perangkat
fisik/TV/HP, plural i18n menunggu penerjemah.

### 2026-12-26 ronde 94, commit ronde ini

Pekerja 1: rewriteCastHls mempertahankan akhir baris CRLF
per baris pada baris DEFINE dan URI polos, manifest cast
tidak lagi campuran CRLF/LF.
Pekerja 2: slider progress playlist mengukur hover, klik,
tooltip, dan Arrow dari inline-start di RTL, tepi kanan
tidak lagi melompat ke video terakhir.
Peninjau: bersih tanpa perbaikan, campuran per baris dan
roundtrip RTL diperiksa.
Lint, typecheck, test 141 lulus. Sisa splice rumble 4 level,
verifikasi perangkat fisik/TV/HP, plural i18n.

### 2026-12-26 ronde 95, commit ronde ini

Pekerja 1: splice tertunda rumble level 4 ke atas tidak lagi
membocorkan teks blok script, scan antrean opening dan
penundaan penutup sambungan, tetap linear.
Pekerja 2: normalize comment pins linear lookup Set dan
kedalaman snapshot maks 10, salinan pins besar tidak lagi
kuadratik atau crash stack nesting dalam.
Peninjau: marker pin non-kanonis tidak lagi mempertahankan
snapshot basi, kesetaraan hasPinnedCommentReply pulih.
Lint, typecheck, test 52 lulus. Sisa hasPinnedCommentReply
menyapu ID di CommentSection, verifikasi perangkat fisik,
plural i18n menunggu penerjemah.

### 2026-12-27 ronde 96, commit ronde ini

Pekerja 1: hasPinnedCommentReply dihapus, lookup root pin
Set sekali bangun di CommentSection, kuadratik komentar x
pin hilang.
Pekerja 2: enam pilihan Advanced/External Software rusak
tampil default lewat getter settingChoice.
Peninjau: normalisasi pilihan yang sama dipakai proses
main yt-dlp/FFmpeg/channel/auth, tampilan sama tindakan.
Lint, typecheck, test 67 lulus. Sisa test managed-tools
offline 11/12 gagal pra-ada ronde 76, pilihan mentah lain
di luar Advanced, verifikasi perangkat fisik, plural i18n
menunggu penerjemah.

### 2026-12-27 ronde 97, commit ronde ini

Pekerja 1: harness managed-tools-offline mock safe storage
Map bersama, 12/12, asersi utuh.
Pekerja 2: delapan pilihan settings di luar Advanced
dinormalisasi getter dan pelaku, tampilan sama tindakan,
picker concurrency 1-10 penuh.
Peninjau: pointer test pagination mengikuti normalizer ke
downloadSettings, asersi sama.
Lint, typecheck, test 108 lulus. Sisa harness
yt-dlp-managed-update 3 gagal ronde 96, pilihan Advanced
mentah lain, verifikasi perangkat fisik, plural i18n.

### 2026-12-27 ronde 98, commit ronde ini

Pekerja 1: harness yt-dlp-managed-update helper asli,
10/10, sapuan sekelas bersih.
Pekerja 2: external player, browser cookies, protokol
proxy, backend preference dinormalisasi getter dan pelaku.
Peninjau: browser cookies masa depan yt-dlp tidak terbuang
daftar keras, App.vue refresh instance baca getter backend.
Lint, typecheck, test 83 lulus. Sisa harness yattee 2
gagal boundInvidiousEntryText, verifikasi perangkat fisik,
plural i18n menunggu penerjemah.

### 2026-12-27 ronde 99, commit ronde ini

Pekerja 1: harness yattee helper asli invidious feed
parsers, 21/21, asersi utuh.
Pekerja 2: fokus ActionListCustomizer pulih sesudah
remove, reset, add terakhir.
Peninjau: fokus hanya dipulihkan bila hilang ke body,
tidak dicuri dari kontrol pilihan pengguna selama simpan.
Lint, typecheck, test 60 lulus. Sisa harness android
subscription refresh 5 gagal, progressbar Playlist tanpa
nama aksesibel, verifikasi perangkat fisik, plural i18n.

### 2026-12-27 ronde 100, commit ronde ini

Pekerja 1: harness android subscription refresh helper
asli, 14/14, asersi utuh.
Pekerja 2: progressbar sortir Playlist bernama i18n lama,
mode season dan total rusak indeterminate bernama.
Peninjau bersih dengan bukti.
Lint, typecheck, test 60 lulus. Sisa subscription network
recovery 38 gagal pra-ada, e2e sortir belum dijalankan,
verifikasi perangkat fisik, plural i18n.

### 2026-12-27 ronde 101, commit ronde ini

Pekerja 1: harness subscription usesInvidiousApi sesuai
dukungan local API VM, network recovery 99/99 lagi.
Pekerja 2: timer skip SponsorBlock delay clamp batas
setTimeout, segmen jauh tidak polling tanpa akhir.
Peninjau: test jalur fallback setTimeout ditambah.
Lint, typecheck, test 150 lulus. Sisa shorts-player 4
gagal harness, e2e sortir belum dijalankan, verifikasi
perangkat fisik, plural i18n.

### 2026-12-27 ronde 102, commit ronde ini

Pekerja 1: harness usesInvidiousApi dukungan local API
di lima file, shorts-player 33/33.
Pekerja 2: sortir balasan pin pribadi bottom-up linear,
rantai 1000 dari 500500 cek jadi 1000.
Peninjau bersih, fuzz 3000 pohon urutan identik.
Lint, typecheck, test 118 lulus. Sisa e2e sortir belum
dijalankan, verifikasi perangkat fisik, plural i18n.

### 2026-12-27 ronde 103, commit ronde ini

Pekerja 1: kontrol player es-AR/es-MX ke es-419 dan pt
ke pt-BR, varian regional benar.
Pekerja 2: target sentuh notifikasi 48px layar coarse.
Peninjau: komentar katalog diluruskan, asersi varian
locale ditambah, layout aman.
Lint, stylelint, typecheck, test 53 lulus. Sisa jump list
Windows Inggris, pencarian Settings aksen, e2e sortir,
verifikasi perangkat fisik, plural i18n.

### 2026-12-27 ronde 104, commit ronde ini

Pekerja 1: jump list Windows diterjemahkan dan diperbarui
saat bahasa berubah, fallback Inggris awal.
Pekerja 2: pencarian Settings melipat aksen dua arah,
sorotan tepat.
Peninjau: sorotan sigma akhir Yunani diperbaiki, fuzz
20000 label bersih.
Lint, typecheck, test 50 lulus. Sisa sigma command
palette, e2e sortir, verifikasi perangkat fisik, plural.

### 2026-12-27 ronde 105, commit ronde ini

Pekerja 1: sorotan sigma akhir command palette, komentar,
timestamp benar termasuk offset İ.
Pekerja 2: strip tag Bilibili/Dailymotion linear, teks
80 ribu kurung siku dari 6,7 detik jadi milidetik.
Peninjau bersih, exhaustive strip tag 488281 string sama.
Lint, typecheck, test 66 lulus. Sisa regex tag rumble,
typeahead FtSelect sigma, e2e sortir, perangkat fisik,
plural i18n.

### 2026-12-27 ronde 106, commit ronde ini

Pekerja 1: scan tag rumble linear, halaman tag tak
tertutup besar dari detik jadi milidetik, fuzz 200 ribu sama.
Pekerja 2: typeahead FtSelect lowercase utuh, sigma akhir
cocok.
Peninjau: tanda Kelvin tidak lagi terbaca k tag link.
Lint, typecheck, test 65 lulus. Sisa regex script
soundcloud, e2e sortir, perangkat fisik, plural i18n.

### 2026-12-27 ronde 107, commit ronde ini

Pekerja 1: script SoundCloud scan linear semantik rakus
sama, halaman script tak tertutup milidetik.
Pekerja 2: impor file lepas maks 256 MiB, total CSV
takeout lepas dibatasi sebelum dibaca.
Peninjau: file gagal baca tidak lagi menghabiskan kuota
takeout.
Lint, typecheck, test terkait lulus selain harness takeout
1 gagal pra-ada. Sisa regex tag luar platform, caption/SVG
tanpa batas, e2e sortir, perangkat fisik, plural i18n.

### 2026-12-27 ronde 108, commit ronde ini

Pekerja 1: harness DataSettings komponen asli, takeout dan
playlist preference pulih, asersi utuh.
Pekerja 2: enam regex tag luar platform scan linear,
favicon avatar player channel release notes feed.
Peninjau bersih, fuzz 350 ribu lawan regex lama sama.
Lint, typecheck, test 141 lulus. Sisa caption/SVG tanpa
batas, e2e sortir, perangkat fisik, plural i18n.

### 2026-12-27 ronde 109, commit ronde ini

Pekerja 1: caption lokal maks 16 MiB sebelum dibaca.
Pekerja 2: SVG ikon profil/bookmark maks 8 MiB sebelum
dibaca.
Peninjau bersih dengan bukti.
Lint, typecheck, test 46 lulus. Sisa raster ikon tanpa
batas, jumlah caption lokal, e2e sortir, perangkat
fisik, plural i18n.

### 2026-12-27 ronde 110, commit ronde ini

Pekerja 1: ikon raster maks file 32 MiB, dimensi dan
piksel dikecilkan canvas, foto besar tetap diterima.
Pekerja 2: caption lokal maks 32 dan total URL 64 Mi,
handoff hanya bentuk sah.
Peninjau: aspek strip tipis hasil skala diperbaiki.
Lint, typecheck, test 72 lulus. Sisa decode raster
transien, e2e sortir, perangkat fisik, plural i18n.

### 2026-12-27 ronde 111, commit ronde ini

Pekerja 1: feed rekomendasi Home dijeda sesudah halaman
tersembunyi saja atau continuation berulang, tombol
Load more melanjutkan.
Pekerja 2: tombol mute Shorts aria-pressed mengikuti
status muted.
Peninjau bersih dengan probe tiga kasus di luar test.
Lint, typecheck, test 92 lulus. Catatan: item RSS
bertanggal masa depan jauh langsung diumumkan, belum
jelas disengaja. Sisa e2e sortir, perangkat fisik,
plural i18n.

### 2026-12-27 ronde 112, commit ronde ini

Pekerja 1: item RSS masa depan lewat 1 hari ditahan,
sama platform; tanpa tanggal tetap diumumkan.
Pekerja 2: sepuluh kategori SponsorBlock dinormalisasi
di getter, nilai rusak jadi default, field asing utuh.
Peninjau bersih, tambah dua asersi test RSS.
Lint, typecheck, test 89 lulus. Sisa item terjadwal
tidak diumumkan saat tanggal tiba (paritas platform),
cache masa depan menaikkan batas unmatched, e2e sortir,
perangkat fisik, plural i18n.

### 2026-12-27 ronde 113, commit ronde ini

Pekerja 1: pencatatan file playlist unduhan linear
lewat indeks Set/Map, broadcast ter-throttle 500 ms.
Pekerja 2: ExternalPlaylist jeda sesudah 5 halaman
serba duplikat, duplikat tetap tampil.
Peninjau: pindai kuadratik baru pekerja 2 diganti Set
kunci terpelihara, fuzz downloads identik logika lama.
Lint, typecheck, test 114 lulus. Sisa total ukuran
tanpa guard finite belum terbukti jalur masuknya,
spread sibling O(n) per halaman, e2e sortir,
perangkat fisik, plural i18n.

### 2026-12-27 ronde 114, commit ronde ini

Pekerja 1: mark clear/removal search history masa
depan di-clamp +1 hari di merge, storage, datastore.
Pekerja 2: total ukuran unduhan hanya menjumlah
sizeBytes finite non-negatif.
Peninjau: satu snapshot now per merge agar entri
yang di-clear tidak bangkit karena tick bergeser.
Lint, typecheck, test 183 lulus. Sisa jumlah model
bahasa belum diaudit guard, e2e sortir, perangkat
fisik, plural i18n.

### 2026-12-27 ronde 115, commit ronde ini

Pekerja 1: chapter diurutkan, start berulang yang
terakhir menang, yang tak bisa diputar dibuang.
Pekerja 2: Command Palette dan Find Bar meloloskan
tombol komposisi IME, modifier guard tetap.
Peninjau: Ctrl+Home/End palette ikut guard IME,
test chapter diperkuat.
Lint, typecheck, test 151 lulus. Sisa IME di tab
switcher dan color picker, e2e sortir, perangkat
fisik, plural i18n.

### 2026-12-27 ronde 116, commit ronde ini

Pekerja 1: jeda auto-load pencarian menghitung hasil
tampil, bukan hasil mentah yang disembunyikan filter.
Pekerja 2: guard IME di tab switcher dan color picker.
Peninjau: Escape switcher berhenti propagasi agar
lapisan belakang tidak ikut tertutup, predikat
AllPlatforms teruji asli.
Lint, typecheck, test 85 lulus. Sisa metadata telat,
e2e sortir, perangkat fisik, plural i18n.

### 2026-12-27 ronde 117, commit ronde ini

Pekerja 1: dismissal notifikasi masa depan jauh
dibatasi skew sehari.
Pekerja 2: ukuran model bahasa rusak tidak meracuni
total StorageSettings dan TranslationSettings.
Peninjau: clamp tanpa titik tetap diganti buang jadi
0 agar normalisasi ulang tidak drift selamanya;
ukuran finite raksasa dibatasi MAX_SAFE_INTEGER.
Lint, typecheck, test 69 lulus. Sisa ukuran katalog
negatif di teks konfirmasi, e2e sortir, perangkat
fisik, plural i18n.

### 2026-12-27 ronde 118, commit ronde ini

Pekerja 1: destinations korup dinormalisasi saat
record unduhan dimuat, crash dan ukuran dobel hilang.
Pekerja 2: tag kategori Twitch di-dedupe sesudah trim
dan potong, duplikat tidak menghabiskan cap.
Peninjau: tag kosong hasil strip surrogate dibuang,
fallback destination lama teruji.
Lint, typecheck, test 38 lulus. Sisa subtitleFiles
dan errorMessage belum dinormalisasi, e2e sortir,
perangkat fisik, plural i18n.

### 2026-12-27 ronde 119, commit ronde ini

Pekerja 1: subtitleFiles/files/errorMessage record
tersimpan dinormalisasi, baris stderr dibatasi 2000.
Pekerja 2: Hashtag jeda auto-load sesudah 5 halaman
kosong atau serba ulangan.
Peninjau: Set ID Hashtag tidak basi sesudah ganti tab,
cap stderr tidak memotong pasangan surrogate.
Lint, typecheck, test 118 lulus. Sisa isi objek files
belum disanitasi per-field, Playlist.vue belum
diaudit jedanya, e2e sortir, perangkat fisik,
plural i18n.

### 2026-12-27 ronde 120, commit ronde ini

Pekerja 1: overlap cue transkrip linear KMP, cue
200.000 kata 94 ms lawan ekstrapolasi 13 detik.
Pekerja 2: Playlist jeda auto-load sesudah 5 halaman
kosong, duplikat, atau tersembunyi, watcher ikut.
Peninjau: preload tidak melewati jeda yang ditunggu,
halaman tersembunyi teruji asli.
Lint, typecheck, test 56 lulus. Sisa pencarian
transkrip jutaan match, e2e sortir, perangkat fisik,
plural i18n.

### 2026-12-27 ronde 121, commit ronde ini

Pekerja 1: tanggal mustahil nama bulan ditolak di
RSS, podcast, dan Invidious, tidak bergeser bulan.
Pekerja 2: dua tombol simpan PrivacySettings bernama
aksesibel, test memindai semua FtInput.
Peninjau: asctime kabisat sah tidak lagi ditolak,
koma mustahil ditolak, lubang test label kosong
ditutup.
Lint, typecheck, test 72 lulus. Sisa landmark
navigation tanpa label, parseSubscriptionRss belum
diputuskan, e2e sortir, perangkat fisik, plural i18n.

### 2026-12-27 ronde 122, commit ronde ini

Pekerja 1: entry RSS langganan rusak dilewati, tidak
menggagalkan seluruh feed, tanggal mustahil ditolak.
Pekerja 2: landmark TopNav jadi banner, SideNav
berlabel, nav pratinjau dekoratif disembunyikan.
Peninjau: tanggal sah berpadding spasi tidak hilang,
lubang test pindai landmark ditutup.
Lint, typecheck, test 25 lulus. Sisa Date.parse mentah
ytDlpAutomaticDownloads, e2e sortir, perangkat fisik,
plural i18n.

### 2026-12-27 ronde 123, commit ronde ini

Pekerja 1: tanggal mustahil feed otomatis ditolak,
tidak mengotorisasi unduhan dari tanggal karangan.
Pekerja 2: hitungan follower Rumble linear, regex
kuadratik diganti baca mundur.
Peninjau bersih, fuzz tanggal 12.870 kombinasi dan
follower 400.000 string nol beda, lubang test
published hilang ditutup.
Lint, typecheck, test 37 lulus. Sisa URL gambar
platform tanpa cap panjang, e2e sortir, perangkat
fisik, plural i18n.

### 2026-12-27 ronde 124, commit ronde ini

Pekerja 1: URL gambar platform dibatasi 2048 mentah
dan href, pickImage PeerTube satu pass maks 32.
Pekerja 2: Stats dan resize handle menjaga panah
bermodifier, Shift+panah tetap jalan.
Peninjau bersih produksi, tiga test diperkuat:
Shift+panah Stats, suffix tepat cap Bilibili dan
SoundCloud.
Lint, typecheck, test 79 lulus. Sisa URL sah lewat
2048 dibuang, e2e sortir, perangkat fisik,
plural i18n.

### 2026-12-27 ronde 125, commit ronde ini

Pekerja 1: atribut HLS ber-spasi sesudah koma tidak
lagi hilang NAME/URI saat manifest ditulis ulang.
Pekerja 2: menu desktop melaporkan aria-expanded
pada pemicunya, mencerminkan sheet mobile.
Peninjau bersih produksi, test wiring FtContextMenu
dan spasi sesudah titik dua ditambah, mutasi teruji.
Lint, typecheck, test 47 lulus. Sisa submenu tanpa
aria-expanded, tombol opsi polos tanpa semantik
menu, e2e sortir, perangkat fisik, plural i18n.

### 2026-12-27 ronde 126, commit ronde ini

Pekerja 1: host/port proxy dinormalisasi bersama,
@evil tidak lagi mengalihkan proxy dan kredensial.
Pekerja 2: functions/** dan public/*.js masuk lint
CI dengan globals Workers.
Peninjau: label host dibatasi, WebSocketPair dan
HTMLRewriter sah, kredensial/enabled non-string
di Android dan login main dibersihkan.
Lint, typecheck, test 50 lulus. Sisa zone-id IPv6
jatuh default, globals Workers false-negative,
e2e sortir, perangkat fisik, plural i18n.

### 2026-12-27 ronde 127, commit ronde ini

Pekerja 1: isi objek files record unduhan
dinormalisasi per-field, field asing dibuang.
Pekerja 2: tanggal relatif korup tidak lagi
-Infinity atau Invalid Date, premiere rusak ke now.
Peninjau: videoId tidak terpotong di tengah
pasangan surrogate, premiere masa depan teruji.
Lint, typecheck, test gabungan peninjau 151 lulus.
Sisa parseCompactNumber Infinity, e2e sortir,
perangkat fisik, plural i18n.

### 2026-12-27 ronde 128, commit ronde ini

Pekerja 1: submenu FtContextMenu melaporkan
aria-expanded dari hover dan fokus-di-dalam.
Pekerja 2: pencarian transkrip tanpa materialisasi
match, 1 juta a 527 ms jadi 2,9 ms.
Peninjau: dua submenu hover+fokus sama-sama
terposisi, sticky hover sesudah tap tidak berbohong,
ganti menu resync; fuzz transkrip 200.000 nol beda.
Lint, typecheck, test gabungan peninjau 53 lulus.
capacitor-tab-actions 17/18 terbukti pra-ada.
Sisa tombol opsi polos, parseCompactNumber
Infinity, e2e sortir, perangkat fisik, plural i18n.

### 2026-12-27 ronde 129, commit ronde ini

Pekerja 1: parseCompactNumber Infinity jadi null,
fallback overflow jadi NaN.
Pekerja 2: kode bahasa terjemahan komentar
dikanonkan Intl.Locale, ejaan lain dikenali sama.
Peninjau: ledakan kuadratik digit panjang ditutup,
21+ digit korup; tag grandfathered no-bok dan
zh-min-nan tidak hilang.
Lint, typecheck, test 36 lulus. Sisa tombol opsi
polos, e2e sortir, perangkat fisik, plural i18n.

### 2026-12-27 ronde 130, commit ronde ini

Pekerja 1: pen srv3 sz dibatasi fontSize 10em,
judul besar sah tetap utuh.
Pekerja 2: prop ariaHaspopup FtIconButton, enam
pemicu menu polos kini aria-haspopup menu.
Peninjau: dua pemicu Watch, kartu video
FtActionIconButton, dan overflow Shorts ditutup.
Lint, typecheck, test 12 lulus. Sisa expanded
Shorts tak terlacak, panel toggle ambigu, e2e
sortir, perangkat fisik, plural i18n.

### 2026-12-27 ronde 131, commit ronde ini

Pekerja 1: lookup gagal transien tidak lagi
menghapus nama/ikon channel tersembunyi tersimpan.
Pekerja 2: harness capacitor-tab-actions
diperbaiki, 18/18 dengan asersi RTL.
Peninjau: snapshot basi tidak menimpa edit sinkron
selama lookup, merge di dalam updater; SponsorBlock
dan channel-preferences terbukti aman.
Lint, typecheck, test 22 lulus. Sisa expanded
Shorts, panel toggle, e2e sortir, perangkat
fisik, plural i18n.

### 2026-12-27 ronde 132, commit ronde ini

Pekerja 1: profil separate ID invalid tidak lagi
menggagalkan seluruh backup.
Pekerja 2: lengthSeconds Invidious/Yattee
dinormalisasi, string raksasa tidak tampil di kartu.
Peninjau: backup itu kini bisa direstore round-trip,
profileData ID invalid ditolak di muka, Shorts
channel dan video utama ikut dinormalisasi.
Lint, typecheck, test 52 lulus. Sisa pratinjau
playlist lengthSeconds mentah, correctedQuery
panjang, e2e sortir, perangkat fisik, plural i18n.

### 2026-12-27 ronde 133, commit ronde ini

Pekerja 1: tombol More Shorts melaporkan
aria-expanded dari tumpukan menu Shaka.
Pekerja 2: normalisasi transkrip di-cache WeakMap,
4.500 segmen 15,58 ms jadi 0,91 ms per ketikan.
Peninjau: tombol menu Shaka reguler tidak lagi basi
true sesudah tutup klik luar atau timer; cache
transkrip bersih fuzz mutasi 20.000.
Lint, typecheck, test 14 lulus. Sisa panel toggle
ambigu, correctedQuery panjang, e2e sortir,
perangkat fisik, plural i18n.

### 2026-12-27 ronde 134, commit ronde ini

Pekerja 1: hasil malformed/isResultShown throw di
merged search gagal sebagai halaman, retry sama.
Pekerja 2: katalog regional es-MX Amerika Latin/US
dan pt-PT norma Eropa. Masuk merge d1cc0bb41.
Peninjau: semua hasil baru dinilai, throw hasil
kedua tidak lolos; pt-GQ masuk pt-PT.
Lint, typecheck, test 23 lulus. Sisa panel toggle
ambigu, correctedQuery panjang, e2e sortir,
perangkat fisik, plural i18n.

### 2026-12-27 ronde 135, commit ronde ini

Pekerja 1: correctedQuery dinormalisasi, didYouMean
>100 dibuang, overflow-wrap banner.
Pekerja 2: toggle panel aria-expanded konsisten,
bukan aria-pressed.
Peninjau: koreksi display >100 tampil terpotong,
tautan query asli utuh; kontrol C1 dibuang;
handler aria-expanded terbukti aman.
Lint, typecheck, test 10 lulus. Sisa e2e sortir,
perangkat fisik, plural i18n.

### 2026-12-27 ronde 136, commit ronde ini

Pekerja 1: plural tak lengkap di main tidak lagi
jatuh ke en-US, sama dengan renderer.
Pekerja 2: export unescapeTwitchTag hilang
diperbaiki, build renderer pulih; e2e sortir
10 urutan lokal 8/8 lulus.
Peninjau: cabang mati mainTranslator dihapus;
seed e2e dibuat semua permutasi berbeda.
Lint, typecheck, test 17 lulus. Sisa perangkat
fisik.

### 2026-12-27 ronde 137, commit ronde ini

Pekerja 1: SABR live URL rusak fallback HLS,
target/seekable di-clamp, jendela dibatasi.
Pekerja 2: FtIconButton any-pointer coarse,
pemanggil longgar 48px.
Peninjau: cap tepat 100.000 segmen, lompatan
kepala dan minSeekable macet tidak OOM;
toolbar Watch any-pointer.
Lint, typecheck, test 111 lulus. Sisa perangkat
fisik, playback live sungguhan.

### 2026-12-27 ronde 138, commit ronde ini

Pekerja 1: CSS.escape interpolasi selector
Settings, injection subpage notifikasi tertutup.
Pekerja 2: kunci PeerTube case-insensitive di
cache channel dan tautan halaman.
Peninjau: findFollowedChannel ikut case-insensitive;
test selector menangkap semua interpolasi.
Lint, typecheck, test 38 lulus. Sisa perangkat
fisik, verifikasi live platform.

### 2026-12-27 ronde 139, commit ronde ini

Pekerja 1: snapshot antrian IndexedDB korup
dinormalisasi dan ditulis bersih.
Pekerja 2: hitungan Invidious/Yattee rusak
ditolak di batas parsing.
Peninjau: revision raksasa direset, viewCount
dan likeCount ikut dinormalisasi, sentinel -1
hanya playlist sungguhan.
Lint, typecheck, test 72 lulus. Sisa perangkat
fisik, verifikasi live instance.

### 2026-12-27 ronde 140, commit ronde ini

Pekerja 1: 983 entri AI regional mati dihapus,
native translator ikut urutan renderer.
Pekerja 2: proxy buang HSTS dan header laporan
upstream di Cloudflare dan Caddy.
Peninjau: Alt-Svc upstream ikut dibuang;
loadTranslator hanya daun string sendiri.
Lint, typecheck, test 31 lulus. Sisa Caddy
sungguhan, tampilan locale di perangkat.

### 2026-12-27 ronde 141, commit ronde ini

Pekerja 1: kontrol pointer-only tanpa nama
disembunyikan dari teknologi bantu.
Pekerja 2: endscreen dibatasi 32 elemen,
thumbnail, dan overlay.
Peninjau: lapisan mini-player ikut disembunyikan;
channel home dibatasi 32 section, 100 per shelf.
Lint, typecheck, test unit penuh 6.881 lulus.
Sisa perangkat fisik/screen reader.

### 2026-12-27 ronde 142, commit ronde ini

Pekerja 1: format legacy kualitas tepat memilih
bitrate tertinggi.
Pekerja 2: tombol pengganti select sempit
menyebut nilai terpilih.
Peninjau: bitrate/dimensi NaN tidak menang;
tombol sort RSS ponsel ikut menyebut nilai.
Lint, typecheck, test 30 lulus. Sisa panel tab
Trending/Subscriptions, perangkat fisik.

### 2026-12-27 ronde 143, commit ronde ini

Pekerja 1: panel Trending/Subscriptions useId
aria-labelledby, selector e2e data-*.
Pekerja 2: tes koneksi Settings anti-basi,
teks server di-cap.
Peninjau: subtab ikut aria-labelledby; loader
proxy tidak macet; tes usang tidak fetch.
Lint, typecheck, test 28 lulus. Sisa e2e live,
perangkat fisik.

### 2026-12-27 ronde 144, commit ronde ini

Pekerja 1: GUID media.ccc.de dibatasi pola.
Pekerja 2: baris rusak snapshot sync dilewati,
bagian sah tetap terbaca dan tersimpan.
Peninjau: koleksi dikosongkan tidak bangkit lagi
dari baris induk konflik/rusak/hilang.
Lint, typecheck, test 20 lulus. Sisa perangkat
fisik, verifikasi live platform.

### 2026-12-27 ronde 145, commit ronde ini

Pekerja 1: thumbnail feed langganan dan lampiran
dibatasi jumlah dan panjang URL.
Pekerja 2: plural tergabung dan kontrol bidi
di katalog dibersihkan, guard lint dipasang.
Peninjau: bentuk non-array jadi kosong; guard
mencakup en-US, katalog AI, dan isolat bidi.
Lint, typecheck, test 41 lulus. Sisa perangkat
fisik, verifikasi live instance.

### 2026-12-27 ronde 146, commit ronde ini

Pekerja 1: file khusus main dikecualikan dari
app://, favicon relatif untuk subpath.
Pekerja 2: sembilan kontrol ikon ber-aria-label.
Peninjau: dist capacitor ikut dikecualikan;
swatch warna berlabel; label DeArrow stabil.
Lint, typecheck, unit penuh 6.896 lulus.
Sisa perangkat fisik/screen reader.

### 2026-12-27 ronde 147, commit ronde ini

Pekerja 1: cache pencarian Settings, sekitar
9-10x lebih cepat per ketikan.
Pekerja 2: parser paid-promotion tahan bentuk
rusak, tidak menggagalkan muat video.
Peninjau: cache keywords edit-di-tempat segar;
berhenti di disclosure pertama; durasi hex ditolak.
Lint, typecheck, test 92 lulus. Sisa perangkat
fisik, badge live.

### 2026-12-27 ronde 148, commit ronde ini

Pekerja 1: kartu channel parse ulang saat data
berubah, tidak menampilkan data lama.
Pekerja 2: label RSSHub satu pass, 50 ribu
layanan 40 detik jadi 122 ms.
Peninjau: field lokal sparse/NaN dijaga;
ranking RSSHub tanpa sort tiap ketikan.
Lint, typecheck, test 13 lulus. Sisa
FtCommunityPost parse sekali, perangkat fisik.

### 2026-12-27 ronde 149, commit ronde ini

Pekerja 1: FtCommunityPost parse ulang saat
data/backend berubah, field hilang bersih.
Pekerja 2: emote pihak ketiga Twitch dibatasi,
set FFZ berulang tidak menggandakan.
Peninjau: badge/cheermote dibatasi, emote
dedupe, lampiran post maks 32, quiz reset.
Lint, typecheck, test 78 lulus. Sisa perangkat
fisik, carousel live.

### 2026-12-27 ronde 150, commit ronde ini

Pekerja 1: tanggal statistik tonton divalidasi
kalender asli, minggu dibatasi hari ini.
Pekerja 2: collaborator Innertube dibatasi 100,
ID/nama/thumbnail divalidasi.
Peninjau: handle/ID dibatasi, detik rusak tidak
meracuni total, tahun kuno bucket benar.
Lint, typecheck, unit penuh 6.915 lulus.
Sisa perangkat fisik, verifikasi live instance.

### 2026-12-27 ronde 151, commit ronde ini

Pekerja 1: kode negara availableCountries
dinormalisasi, pesan region tidak crash.
Pekerja 2: build capacitor/tvos dikecualikan
dari paket Electron dan app://.
Peninjau: kode tak bernama disaring, daftar
raksasa tidak dipindai; pola exclude direktori
dan seluruh isinya.
Lint, typecheck, test 88 lulus. Sisa build
sungguhan, perangkat fisik.

### 2026-12-27 ronde 152, commit ronde ini

Pekerja 1: panah/Tab .prevent wajib .exact,
modifier tidak tertelan atau reorder.
Pekerja 2: cache localSearch array per-nilai,
pencarian unduhan 11-13x lebih cepat.
Peninjau: panah saran mention ber-guard modifier;
NaN tidak mematahkan cache.
Lint, typecheck, test 15 lulus. Sisa keyboard
dan perangkat fisik.

### 2026-12-27 ronde 153, commit ronde ini

Pekerja 1: kepemilikan mute SponsorBlock benar,
volume saja tidak mempertahankan mute.
Pekerja 2: sisi navigasi header phone web 48px.
Peninjau: volumechange telat tidak menghidupkan
kepemilikan; wordmark sembunyi di header sempit.
Lint, typecheck, test 14 lulus. Sisa perangkat
fisik, segmen live.

### 2026-12-27 ronde 154, commit ronde ini

Pekerja 1: proxy Settings diterapkan ulang
sesudah simpan settle, test menunggu simpan.
Pekerja 2: range emote per pesan Twitch
dibatasi 500, posisi safe-integer.
Peninjau: test basi tidak menyalakan proxy;
simpan lama tidak menerapkan basi; pemeriksaan
emote dibatasi.
Lint, typecheck, test 59 lulus. Sisa Electron
sungguhan, perangkat fisik.

### 2026-12-27 ronde 155, commit ronde ini

Pekerja 1: penulis daftar hidden mengedit daftar
ternormalisasi, nilai rusak bisa diperbaiki UI.
Pekerja 2: handle channel divalidasi pola
YouTube, handle absurd dibuang dari kartu.
Peninjau: handle akun ikut dinormalisasi;
forbidden titles edit removed/added.
Lint, typecheck, test 51 lulus. Sisa handle lama
tersimpan, perangkat fisik.

### 2026-12-27 ronde 156, commit ronde ini

Pekerja 1: FtSelect memakai locale ter-resolusi,
setting rusak tidak melempar RangeError.
Pekerja 2: header keamanan dipasang di respons
proxy Cloudflare dan Caddy.
Peninjau: CSP frame-ancestors upstream diganti
'none', report-only dibuang.
Lint, typecheck, test 78 lulus. Sisa Caddy
sungguhan, header live, perangkat fisik.

### 2026-12-27 ronde 157, commit ronde ini

Pekerja 1: FtDatePicker aria-pressed hari
terpilih dan aria-label nama hari.
Pekerja 2: cache lowercase pencarian komentar,
sekitar 6x lebih cepat per query.
Peninjau: tidak ada celah turunan.
Lint, typecheck, unit penuh 6.938 lulus.
Sisa screen reader/perangkat fisik.

### 2026-12-27 ronde 158, commit ronde ini

Pekerja 1: volume tersimpan korup jatuh ke
global/default, map device dibatasi 50.
Pekerja 2: Trending termuat saat backend
berubah jadi didukung selagi halaman terpasang.
Peninjau: assertion global negatif dan device
__proto__/toString; LRU nama angka dicatat.
Lint, typecheck, unit penuh 6.940 lulus.
Sisa perangkat audio/HP sungguhan.

### 2026-12-27 ronde 159, commit ronde ini

Pekerja 1: sponsorBlockUserId, generated ID,
dan rssHubInstance non-string jadi kosong.
Pekerja 2: presence Twitch 353 dibatasi 1.000
login sah; JOIN/PART maks 25 karakter.
Peninjau: tidak ada celah turunan.
Lint, typecheck, unit penuh 6.940 lulus.
Sisa browser/HP, chat Twitch live.

### 2026-12-27 ronde 160, commit ronde ini

Pekerja 1: pemulihan cache decodingInfo
dibatasi 500, kunci dan tanggal masa depan
ditolak.
Pekerja 2: tanggal Shorts Yattee absurd
dibuang, cache beracun di-lookup ulang.
Peninjau: flag exact/missing mengikuti
tanggal, cache undefined tidak lookup.
Lint, typecheck, unit penuh 6.941 lulus.
Sisa browser/HP, server Yattee live.

### 2026-12-27 ronde 161, commit ronde ini

Pekerja 1: no-nyn ke katalog nn, no-bok
ke nb-NO.
Pekerja 2: proxy membuang Refresh dan
header challenge autentikasi upstream.
Peninjau: setting constructor tidak crash.
Lint, typecheck, unit penuh 6.941 lulus.
Sisa Caddy sungguhan, header live.

### 2026-12-27 ronde 162, commit ronde ini

Pekerja 1: landmark main ExternalMedia
ganda dihapus.
Pekerja 2: filter frasa terlarang satu
pola gabungan, 130 ke 0,77 ms terukur.
Peninjau: separator test Windows benar;
fuzz literal 20.000 kasus sama.
Lint, typecheck, unit penuh 6.944 lulus.
Sisa screen reader, cap daftar impor.

### 2026-12-27 ronde 163, commit ronde ini

Pekerja 1: dimensi video korup tidak lagi
diperlakukan kualitas sungguhan.
Pekerja 2: kartu terfokus berhenti di atas
nav bawah HP dan tab bawah PC.
Peninjau: setDashQuality dan previousQuality
korup ikut disaring.
Lint, typecheck, unit penuh 6.950 lulus.
Sisa browser/HP, manifest korup live.

### 2026-12-27 ronde 164, commit ronde ini

Pekerja 1: engine pencarian custom ber-id
sama didedupe sebelum cap 20.
Pekerja 2: daftar cache Bilibili dan
media.ccc dibatasi 10.000 entri.
Peninjau: entri rusak tidak memakan cap;
parse engine berhenti di 20 custom.
Lint, typecheck, unit penuh 6.953 lulus.
Sisa URL kredensial, daftar transien.

### 2026-12-27 ronde 165, commit ronde ini

Pekerja 1: nama grup sampai 255 karakter
tidak lagi terpotong ke 200.
Pekerja 2: tag channel lokal dibatasi 100,
metadata tags ikut ter-cap parser.
Peninjau: tag kosong/duplikat dibuang;
surrogate yatim nama grup CSV dibuang.
Lint, typecheck, unit penuh 6.955 lulus.
Sisa paragraphs, tag lama storage.

### 2026-12-27 ronde 166, commit ronde ini

Pekerja 1: bahasa sistem web memilih
katalog pertama yang cocok dari daftar.
Pekerja 2: proxy membuang Forwarded dan
semua varian X-Forwarded.
Peninjau: True-Client-IP dan X-Client-IP
ikut dibuang, paritas Caddy.
Lint, typecheck, unit penuh 6.956 lulus.
Sisa Electron satu bahasa, Caddy live.

### 2026-12-27 ronde 167, commit ronde ini

Pekerja 1: handle resize tab bar vertikal
jadi splitter keyboard fokusabel.
Pekerja 2: impor grup Set per grup,
20.000 channel 8.713 ke 10,1 ms.
Peninjau: Shift+Home/End lolos.
Lint, typecheck, unit penuh 6.958 lulus.
Sisa screen reader, fokus ganti posisi.

### 2026-12-27 ronde 168, commit ronde ini

Pekerja 1: tidak ada chapter current
sebelum chapter pertama mulai.
Pekerja 2: Enter saran tanpa Remove
memilih saran, tidak mati.
Peninjau: chapter durasi tak diketahui,
klik/hover Remove, arah panah RTL.
Lint, typecheck, unit penuh 6.963 lulus.
Sisa browser/HP, playback live.

### 2026-12-27 ronde 169, commit ronde ini

Pekerja 1: section Settings bernama anggota
prototipe tidak lagi crash.
Pekerja 2: continuation numerik Bilibili,
Dailymotion, Odysee divalidasi.
Peninjau: cursor Twitch asing ditolak
tanpa request.
Lint, typecheck, unit penuh 6.968 lulus.
Sisa loader section asing, live platform.

### 2026-12-27 ronde 170, commit ronde ini

Pekerja 1: hasil encrypt rusak tidak lagi
menimpa secret jadi hilang.
Pekerja 2: continuation Invidious dibatasi
string maks 8192, selain itu null.
Peninjau: post-comments ikut ter-bound;
decrypt rusak tidak menghapus secret.
Lint, typecheck, unit penuh 6.972 lulus.
Sisa RSS pengguna, paragraphs, live.

### 2026-12-27 ronde 171, commit ronde ini

Pekerja 1: model terjemahan kode bahasa
korup tetap terdaftar dan bisa dihapus.
Pekerja 2: proxy hanya mengikuti redirect
http/https tanpa downgrade https ke http.
Peninjau: pesan 502 tidak menyesatkan.
Lint, typecheck, unit penuh 6.974 lulus.
Sisa browser/HP, redirect live.

### 2026-12-27 ronde 172, commit ronde ini

Pekerja 1: klik termodifikasi timestamp
membuka tab/jendela baru, tidak seek.
Pekerja 2: filter saran FtInput satu loop,
50 ribu label 35,6 ke 23,1 ms/6 ketikan.
Peninjau: tombol non-primer dan anchor
tanpa href tetap seek; hoist props FtInput.
Lint, typecheck, unit penuh 6.977 lulus.
Sisa rankedServices lowercase, deep watch,
browser/HP/Electron sungguhan.

### 2026-12-27 ronde 173, commit ronde ini

Pekerja 1: expiry stream hilang/absurd
tidak lagi Invalid Date yang abadi.
Pekerja 2: thumbnail/nama langganan korup
tidak lagi crash SideNav.
Peninjau: expiry path sah tak tertutup
query korup; Invalid Date pemulihan 403,
cache main, label pinned ikut dijaga.
Lint, typecheck, unit penuh 6.980 lulus.
Sisa NavigationPreview thumbnail, label
Download, box SIDX/Cues, live playback.

### 2026-12-27 ronde 174, commit ronde ini

Pekerja 1: thumbnail korup tidak lagi
crash pratinjau navigasi Settings.
Pekerja 2: teks chat Twitch semua jalur
dibatasi 2000 karakter.
Peninjau: fragment/emote replay dibatasi,
key preview berprefix channel-.
Lint, typecheck, unit penuh 6.982 lulus.
Sisa tmi-sent-ts, edges/offset replay,
blocked users, thumbnail raksasa backup.

### 2026-12-27 ronde 175, commit ronde ini

Pekerja 1: thumbnail/ikon backup raksasa
ditolak validasi, cap 8192 dan 1 MiB.
Pekerja 2: halaman search lokal dibatasi
100 entri seperti Invidious.
Peninjau: thumbnail bookmark, settings,
dan commentPins backup ikut dibatasi.
Lint, typecheck, unit penuh 6.984 lulus.
Sisa teks backup raksasa, Trending/hashtag
lokal, community posts, lampiran lokal.

### 2026-12-27 ronde 176, commit ronde ini

Pekerja 1: nilai FtSlider tampil format
locale, lebar cadangan ikut terformat.
Pekerja 2: teks backup raksasa ditolak,
nama/judul 1000, deskripsi 20000,
note 5000, ID/URL 8192.
Peninjau: nama sama dengan ID/alamat
panjang sah tetap restore; thumbnail
author, dataType, channelId, platform
ikut ter-cap.
Lint, typecheck, unit penuh 6.987 lulus
(6 skipped).
Sisa teks settings di luar daftar, field
tak dikenal, kunci objek raksasa,
browser/HP.

### 2026-12-27 ronde 177, commit ronde ini

Pekerja 1: teks settings backup ter-cap,
groups/blocklist/daftar ID, backstop
walker teks 20000 kunci 8192.
Pekerja 2: Trending/hashtag/community
lokal maks 100 entri, lampiran 32,
shared post kedalaman 4.
Peninjau: customThumbnail playlist sah
2.000.000 dan searchHistory lama tetap
restore; thumbnail korup dibuang;
metadata channel/lockup maks 32.
Lint, typecheck, unit penuh 7.002 lulus
(6 skipped).
Sisa impor settings .db/.json dan sync
di luar validator, browser/HP.

### 2026-12-27 ronde 178, commit ronde ini

Pekerja 1: cap teks settings di impor
.db/.json dan sync, tema kustom ter-cap.
Pekerja 2: RSS pengguna maks 1000 item
terbaru, judul/author/URL ter-cap;
paragraphs panel info maks 32.
Peninjau: pilihan tema perangkat lain
tidak tertimpa saat tema raksasa di-skip.
Lint, typecheck, unit penuh 7.009 lulus
(6 skipped).
Sisa dicatat saja: baseTheme profil,
kandidat RSS pertama, sapuan parse RSS,
browser/HP.

### 2026-12-27 pengerasan selesai

Keputusan Zan 16.29 MYT: 2 ronde
perbaikan dianggap selesai. Hitung ulang:
10 dari 10 wilayah sudah minimal 2 ronde
perbaikan sejak ronde 1-10, total sampai
ronde 178. Pengerasan berhenti total,
tidak ada ronde baru kecuali Zan
menyuruh lagi. Jadwal pantau tiap jam
dihapus agen utama sesudah laporan ini.
