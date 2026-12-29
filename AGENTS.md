# AGENTS.md — Rapot kod tabanı rehberi

**29 Aralık · Otomatik BIST alarmı.** Üretimde arşiv açıkken mevcut motor
gecikmesi en az 15 dakika olan seans mumlarını izler. İlk gözlem ve kopma
sonrası ilk değer bildirim üretmez. Kuralın ana periyodu, üyeliği, haftalık
1W anlamı ve teslim ayarları korunur. [Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**28 Aralık · Haftalık RSI ve ekranlar.** Snapshot yedinci satırı ve eski
tf7 varsayılanı 1W kullanır. BIST taraması ve bildirimsiz simülasyon arşiv
üzerindedir. Kapanmış mum önizlemesi canlı alarmı etkinleştirmez. Tek API
sürecinde WebSocket biletleri yalnız bir kez tüketilir. Çizimler hesap
kapsamındadır. [Ön yüz](docs/FRONTEND.md) ve [plan](docs/RAPOT_DEVAM_PLANI.md).

**27 Aralık · Grafik izleme paneli ve DMLKT.** Katalog 631 KAP payı ve
kullanıcının eklettiği bir gayrimenkul sertifikası içerir. Mevcut hisse
alarmları yalnız 631 paya bağlı kalır. Grafik panelindeki BIST Tüm ve
Kripto USDT seçimleri salt okunur. Düzenlemek için kişisel kopya oluşturulur.
Yerel liste, not ve alarm kayıtları cihaz menüsünde korunur. Veri kapsamı,
yayın ve açık kabul kayıtları [devam planında](docs/RAPOT_DEVAM_PLANI.md).

**13 Aralık · Araştırma Merkezi.** Şablonlar yöneticiye ait kayıt deposunda
düzenleniyor. Sürüm 1 JSON ile tek şablon ve tüm liste dışa aktarılıyor.
Dosya, önizleme onayından sonra yeni kayıtlar olarak içe aktarılıyor.
Seçili sembol ve piyasa Grafik, AI ve Takipçi adreslerine taşınıyor.
[Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**13 Aralık · AI arşivi ve Strateji Laboratuvarı.** Arşiv seçimi saklanan
raporu açar. URL sembol, piyasa, strateji ve periyodu doldurur. Laboratuvar
üstteki seçimi izler ve hesaplama kullanıcı isteğiyle çalışır.
[Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**13 Aralık · İşlem analizi.** Kapanmış işlemlerin kümülatif PnL eğrisi,
maksimum düşüşü ve sembol dağılımı TRY ve USDT için ayrı hesaplanıyor.
Tarihsiz kapanışlar, PnL kayıtlıysa sembol toplamına katılıyor.
[Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**13 Aralık · İşlemler ekranı.** Açık kripto pozisyonları ortak WebSocket
fiyatıyla değerleniyor. TRY ve USDT PnL toplamları ayrı gösteriliyor.
Açık pozisyon toplamı tablo filtresinden bağımsız. Güncel fiyatı olan
pozisyonlar kapsam sayacıyla gösterilir. [Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**13 Aralık · Alarm düzenleyicisi.** Alarm ve liste formları katalogdan
sembol önerir. Son 200 kapanmış mum simülasyonu, isteğe bağlı tarayıcı sesi
ve tetik periyodunu taşıyan grafik bağlantıları çalışma kopyasında.
[Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**12 Aralık · Alarm merkezi ve canlı olaylar.** Yöneticiye ait tetikler
mevcut WebSocket üzerinden bildirim gösterir ve olay geçmişini yeniler.
Beş saniyelik geçmiş sorgusu bağlantı yokken sürer. Masaüstü ve mobilde
yerel kural ve tetik kabulü tamamlandı. [Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**12 Aralık · Takipçi açılış ve geri dönüş ölçümü.** İlk kullanılabilir
satır fiyat ve RSI'ı birlikte gerektirir. İlk canlı RSI ayrı ölçülür.
Sekme aynı takip kimliğini kullanır. Önbellekteki RSI yeni yanıt gelene
kadar son kayıt olarak gösterilir. [Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**12 Aralık · İkili ve dörtlü grafik yerleşimleri.** Karşılaştırma
panelleri ana sembolü izleyebilir veya kendi sembol ve periyotlarını
kullanabilir. İmleç zaman üzerinden eşitlenir. Ana grafik canlı akışta,
ek paneller 240 mumla ve periyodik sorguyla çalışır.
[Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**12 Aralık · Canlı kripto mumu ve grafik geçmişi.** Aktif Binance sembolü
ve yerel periyot ortak fiyat WebSocket'inde izlenir. `before` ile gelen
eski mumlar sol tarafa eklenir ve görünür zaman aralığı korunur.
[Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**12 Aralık · Grafik yerleşimi ve çizim araçları.** Aranabilir çizim paneli
solda açılır ve araç seçilince tuvali serbest bırakır. Grafik çalışma alanı
tam ekran ve izleme paneli yerleşimini yönetir. Mevcut fiyat tuvali
kapsayıcının boyutunu izler. [Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**12 Aralık · Grafik araç çubuğu ve izleme paneli.** Üst araç çubuğu,
izleme paneli ve liste işlem pencereleri ayrı bileşenlerdir. Zaman dilimi
ve gösterge menüleri dar ekranda araç çubuğuna göre konumlanır. Grafik ve
tam evren taraması üç ekran genişliğinde yerel Chromium'da doğrulandı.
[Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**12 Aralık · Oturum ve grafik panelleri.** Oturum değişiminde ortak ekran
çerçevesi korunur ve özel sorgu, akış ve sayfa durumu temizlenir. Gösterge
panelleri açık kaldıkları sürece mevcut grafik örneğini kullanır. Ana tuval
ve gösterge ayar penceresi ayrı bileşenlerdir. [Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**12 Aralık · Tam evren taraması.** `/market/screener` ve Takipçi görünümü
hazır fiyat ve gösterge belleğiyle sunucu tarafı filtreleme ve sayfalama yapar.
Kapsam alan bazında gösterilir.
[Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**12 Aralık · Faz 2 yerel çalışma kopyası.** Strateji ve eski BIST mum
işleme adımları API olay döngüsünün dışında. Ortak SQLite önbelleği WAL
modunda. Sağlık ekranı sunucuda seviye filtreli log sayfalamasını kullanır.
Başarılı manuel AI analizi arşive yazılır. [Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**12 Aralık · Takipçi açılışı ve tekrar ziyaret.** Görünür kripto
satırları ilk RSI değerini önce hazırlayan düzeni kullanır. Aynı 25
sembolde 120. saniyede 22 satır ve 231 hücre canlıydı. Geri dönülen
sayfada doğrulanmış son görünüm ayrı tutulur. [Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**12 Aralık · yerel Faz 1 kabulü.** BTCUSDT 16/16 canlı RSI periyodu
18,0 saniyede hazırlandı. Beş gösterge 24,1 saniyede en az iki farklı borsa
zamanıyla doğrulandı. Alarm kaydı ve kullanıcıya özel WebSocket teslimi
yerel entegrasyon testinde geçti. [Devam planı](docs/RAPOT_DEVAM_PLANI.md).

**11 Aralık · yerel Faz 1.** Binance fiyat ve mum ağ geçidi, seçici WebSocket
aboneliği, kripto RSI/gösterge adaptörü ve seans takvimi çalışma kopyasındadır.
Gerçek BTCUSDT ile 16 periyot ve beş gösterge önizlemesi doğrulandı.
Üretim kaynağı ve faz geçişleri [devam planında](docs/RAPOT_DEVAM_PLANI.md).

**9–10 Aralık — Kurumsal Terminal Arayüz Yükseltmesi (Aşama T1–T4).** Kullanıcı
onayıyla arka uç Python kodu (`rapot-api-1` `638b043`), dört etkin alarm kuralı,
izleme listeleri ve 15 SQLite tablosu kesintisiz korunarak yalnız ön yüz
(`rapot-frontend-1`) dört aşamada kurumsal terminal standardına yükseltildi:
- **T1 (`41fc23fd74fc76b00ff0f72f96bd02008b87bd72`, 9 Aralık 17:14:59 UTC / 20:14:59 TSİ yayın, 17:15:16 UTC ayrı kabul, CI `48355759991`, imaj `48357495730`):**
  Derin kurumsal tema (`#07080d` / `#0c0e16` / `#10b981` / `#f43f5e`), gruplu yan
  ve mobil menü, canlı BIST seans + TSİ saatli üst çubuk, Ana Sayfa (`/`) açık
  etiketli isteğe bağlı **`Gecikmeli günlük veri`** (`source=legacy`) anahtarı +
  hızlı sembol çipleri ve `/login` güvenlik/görünürlük yükseltmesi.
- **T2 (`a8b1bdce3efa39019234769d31985f4ab8ae81d0`, 10 Aralık 10:16:17 UTC / 13:16:17 TSİ yayın, 10:16:32 UTC ayrı kabul, CI `48520312430`, imaj `48520419458`):**
  Gelişmiş Grafik (`/chart`) canlı OHLCV telemetri şeridi + BIST için isteğe bağlı
  gecikmeli günlük mum anahtarı ve Takipçi (`/scanner`) 4'lü KPI özeti + 16 periyotlu
  RSI ısı haritası hücreleri + satır içi Grafik/Alarm aksiyonları.
- **T3 (`78d6366fa66507832c35ef49cd65b4733342c1b3`, 10 Aralık 10:40:34 UTC / 13:40:34 TSİ yayın, 10:40:45 UTC ayrı kabul, CI `48524392696`, imaj `48524478273`):**
  `/alarms`, `/alarms/legacy` ve `/alarms/local` birleşik sekme geçişi, kural
  hazırlık ilerleme çubuğu, durum/teslim filtreleri, formül korumalı olay CSV dışa
  aktarma ve `/trades` çok boyutlu filtreleme/sıralama + CSV dışa aktarma.
- **T4 (`92d4aada487ff95ad9f416cfd6ba152b1697bf3e`, 10 Aralık 15:17:16 UTC / 18:17:16 TSİ yayın, 15:17:29 UTC ayrı kabul, CI `48574491324`, imaj `48574558015`):** `/ai` hızlı
  sembol çipleri, güven barı, MD/JSON rapor dışa aktarma, arşiv filtreleme ve 5
  periyotluk Strateji Laboratuvarı Türkçe tipografi + CSV matrisi; `/research`
  parametre tablosu ve JSON arşiv indirme; `/calendar` ağ yoklamasız canlı küresel
  seans matrisi, UTC mum kapanış sayaçları ve 2026 BIST tatil takvimi; `/health`
  veri/oturum matrisi, seviye sayaçları ve `.log` indirme; `/settings` güvenlik
  mimarisi özeti ve 5 yerel depolama anahtarı yönetimi. Küresel `Ctrl+K` eklenmedi;
  hiçbir ekranda canlı BIST iddiası yapılmaz. Ayrıntı ve yayın makbuzları
  [devam planında](docs/RAPOT_DEVAM_PLANI.md) ve [ön yüz rehberinde](docs/FRONTEND.md).

**7 Aralık — Borsapy kaldırma.** Kullanıcı talimatıyla otomatik TradingView
veri erişimi önce üretimde kapatıldı. Kaldırma değişikliği paket, veri
uçları, hesap bağlantısı, taşıma kodu ve ek imaj yolunu kaldırır. Binance
piyasa verisi, alarmlar, izleme listeleri ve kayıtlı araştırmalar korunur.
Üretim kaynak ve ayrı kabul kaydı [devam planında](docs/RAPOT_DEVAM_PLANI.md).

**25 Kasım Aşama 1–3 yayımlandı:** Güncel API/frontend kaynağı
`6e489b52651920b05bfb07fb463d63942e65b425` (**16:37:07 UTC / 19:37:07 TSİ**
yayın, **16:37:28 UTC** ayrı kabul; önceki ara yayınlar: Aşama 1 API/frontend
`2ea0d148` **14:51:03 UTC**, Aşama 2 yalnız frontend `fd400264` **15:55:52 UTC**).
Aşama 1: `--warning`/kontrast CSS düzeltmeleri, `/trades` yönetici oturum sınırı,
iç içe `<main>` temizliği, ana sayfa `/research` kartı, `/alarms` 5 sn / `/calendar`
300 sn sorgu aralığı, güvenlik başlıkları, 30 sn API zaman aşımı/FastAPI hata
metinleri, sabit zamanlı eski SHA-256 doğrulama (`hmac.compare_digest`) ve ölü
bileşen temizliği. Aşama 2: RSI takipçisi URL eşitleme, hazırlık çubuğu, hazır
tarama filtreleri, CSV dışa aktarma, satır alarm kısayolu, `/health` sağlayıcı
koruması/log filtreleme, `/calendar` tarih/ülke filtreleri, `/settings` gerçek
`localStorage` yönetimi, özel 404/hata sınırları ve yerel tipografi. Aşama 3:
`HttpOnly; SameSite=Lax; Secure` çerez oturumu (`/auth/session`, `/auth/logout`),
çift gönderimli CSRF koruması (`rapot_csrf`/`X-CSRF-Token`), HTTP'den yalıtılmış
30 sn WebSocket bileti (`/auth/ws-ticket`), Bearer geriye dönük uyumluluğu ve
`advanced-chart.tsx` modülerleştirmesi (`chart-constants.ts`, `indicator-pane.tsx`
ve dinamik lazy-load). Kullanıcı onayıyla yalnızca 3–23 Ekim 2026 kullanılmayan
48 eski Rapot imajı silinerek ~3,31 GiB alan açıldı; tüm Kasım imajları ve aktif
rollback imajları korundu. Beş CI işi (`45652067336`), temiz imaj (`45652780627`),
470 paket/sıfır audit bulgusu, 334 frontend + 169 hedefli Python testi ve standalone
proxy doğrulaması geçti. Dört servis healthy/restart0, dört etkin kural, 4 native
akış, 15 tablo, özel dosyalar, Compose/current `21e39512`, MW/PG ve 452 olay
korundu (önceki 30 gün üzeri terminal olay budaması yayın öncesi kaydedildi).
1.150.976 bayt yedek bağımsız restore edildi; boş disk ~3,89 GiB.
[Devam planı](docs/RAPOT_DEVAM_PLANI.md) ve
[güvenlik kaydı](docs/FRONTEND_DEPENDENCY_SECURITY.md) günceldir.

**19 Kasım yayımlandı:** `3842ecff802648ec58031cb4011845a6704d203c`,
**10:05:14 UTC / 13:05:14 TSİ** API/frontend, **10:05:23 UTC** ayrı kabul.
Takipçi fiyat ve RSI ekranını 120 saniyede yeniler, sunucu talebi 150 saniye
korunur. İlk açılış ve kapsam değişimi beklemez. Manuel yenileme RSI'ı kapsar.
Gruplu periyotlar, 30/70 renkleri, alım saati ve mobil tablo kaydırması hazır.
2.479 Python/bir atlama, 332 frontend, masaüstü/mobil tarayıcı, beş CI ve
temiz imaj geçti. Dört servis healthy/restart0, dört etkin kural ve 511 olay
korundu. 15 tablo, özel dosyalar, liste, Compose/current ve MW/PG aynı.
1.232.896 bayt yedek bağımsız restore edildi. Npm denetimi 470 düğüm/sıfır
bulgu döndürdü, önceki istisna bu yayında kullanılmadı.
[Devam planı](docs/RAPOT_DEVAM_PLANI.md) ve
[güvenlik kaydı](docs/FRONTEND_DEPENDENCY_SECURITY.md) günceldir.

**18 Kasım yayımlandı:** `029e51177bd3cf48ae5525a989d2e8f1c4f7f40a`,
**14:53:38 UTC / 17:53:38 TSİ** API/frontend, **14:53:44 UTC** bağımsız kabul.
RSI hazırlığı alarm işinden sonra kendi aralığında ilerler. Next.js 16.4.6
üretimdedir. 2.479 Python testi/bir atlama, 330 frontend, beş CI ve temiz imaj
geçti. 470 npm düğümünde tek advisory'den türeyen 12 bulgu ham raporda durur.
Kullanıcı yalnız GHSA-fc5q-39xc-vjpf için 2 Aralık 00:00 UTC'ye kadar istisnayı
onayladı. Dört servis healthy/restart0, dört etkin kural ve 504 olay korunmuş,
hesap koruması engelsiz. 15 tablo, liste, özel dosyalar, MW/PG ve Compose/current
aynı. 1.318.912 bayt yedek bağımsız restore edildi.
25 × 16 BIST kontrolü 9:22 sonunda 394 sayısal, altı yetersiz geçmiş ve sıfır
bekleme verdi. Seans içi zirve 144 güncel hücreydi; son örnek seans sonrasıdır.
BTCUSDT soğuk başlangıçta altı canlı, on hazırlıkta kaldı. Test talepleri
bırakıldı. 631 fiyat aboneliği ile alarm geçmişi kademeli hazırlanıyor.
[Devam planı](docs/RAPOT_DEVAM_PLANI.md) ve
[güvenlik kaydı](docs/FRONTEND_DEPENDENCY_SECURITY.md) günceldir.

**17 Kasım RSI takipçisi yayımlandı:** API/frontend kaynak
`089dea075e4162e01c1313ae3e037388e2396fc7`, **13:47:57 UTC / 16:47:57 TSİ**;
**13:48:13 UTC** ayrı kabul geçti. Görünür 25 sembol otomatik, 16 RSI periyodu,
salt okunur sunucu listesi seçimi, sütun kaydı ve sayfa içi RSI sıralama/çok
periyotlu eşikler hazır. Eksik/eski veri filtreye dahil edilmez. İki sembollük
pilot sınırı kaldırıldı; küresel 25 sınırı dört görünüm arasında paylaşılır.
Geçmiş en çok 10 TF gruplarıyla mevcut bütçe/kanaldan hazırlanır. Alarm
önceliği ve hesap koruması korunur. 2.478 Python/bir atlama, 330 frontend,
beş CI ve temiz imaj geçti. 15 tablo, dördü etkin sekiz kural, tek liste ve
487 olay korundu. Compose/current `21e39512`, MW/PG ve özel dosyalar aynı;
dört servis healthy/restart0. Taze 1.286.144 bayt yedek bağımsız restore edildi.
Önceki `85bc914` veri pilotunda 16 Kasım THYAO/BTCUSDT **16/16** periyotta
iki ayrı fiyat gözlemiyle canlı RSI doğrulandı; formül bu yayında değişmez.
17 Kasım 25 satırlık 10 dakikalık ilk hazırlık kontrolünde her satırda değer,
400 hücreden 237 sayısal, üç yetersiz geçmiş ve 160 bekleyen hücre görüldü.
400 hücrenin tamamı hazır kabul edilmedi; test talebi sonunda bırakıldı.
Bu bütün evren, TradingView ekranıyla aynı an eşitliği veya kalıcı kapasite
kanıtı değildir. Güncel yayın ve kanıt sınırları
[devam planında](docs/RAPOT_DEVAM_PLANI.md) kayıtlıdır. Yeni otomatik takip yok.

**14 Kasım ilk RSI takipçi ekranı yayımlandı:** Frontend
`0e7489ce5dd073648bd093fb65859745020745af` **18:32:59 UTC / 21:32:59 TSİ**
yayımlandı. **18:33:09 UTC** ayrı kabulde 4 sayfa, 22 statik dosya ve 3 anonim
401 kontrolü geçti. API/Compose/current `21e39512`, middleware ve PostgreSQL
korundu. Dört servis sağlıklı, yeniden başlatma sayacı sıfır. Dördü etkin sekiz
kuralın tanımları ve tek liste aynı. 324 frontend testi, beş GitHub kontrolü,
temiz imaj ve 470 paketlik sıfır bulgulu audit geçti. Ekranda piyasa seçimi,
sembol arama/sıralama, 25 satırlık sayfalama, 16 seçilebilir RSI sütunu ve
gelişmiş Borsapy taraması var. Canlı sayfanın yönetici giriş ekranı ve yerel
oturumlu işlevler doğrulandı. RSI sütunları veri servisi bağlanana kadar boş
görünür. Sonraki aşama ortak RSI servisidir. Yayımlanan sürüm ve kabul sınırları
[devam planında](docs/RAPOT_DEVAM_PLANI.md) kayıtlıdır.

**23 Ekim kontrollü yeniden açma yayımlandı:** Kullanıcı borsapy erişiminin
hesap riski azaltılarak ve mevcut dört alarm korunarak sürmesini açıkça istedi.
`21e39512e13c2665acb24551248f56d1d4065319`, **15:20:46 UTC / 18:20:46 TSİ**
yalnız API/Compose/current yayını; **15:21:55–15:22:21 UTC** ayrı kabul geçti.
Frontend `bf852c75`, MW/PG aynı container'larda kaldı. API'de açık override ile
TradingView etkin; oturum doğrulandı, ilk kabulde koruma engeli yok. Ortak bütçe
4 iş kabulü/saniye, burst4, auth aralığı en az300 saniye; ham WS mesajı sayısı
değildir. Açık hesap/erişim/hız reddi bütün TV yollarını kapatan kalıcı işaret
oluşturur; çerez değiştirme/restart bunu kaldırmaz. Sıfır ban riski garantisi yok.
Dört kuralın koşulları/Telegram ayarları, 15 tablo, tek liste, 30 olay ve2.524
durum korundu. Standart günlük/haftalık RSI mevcut özel native akışı paylaşır;
1.262 yinelenen normal geçmiş işi kaldırıldı. RSI kendi `ta` EWM/500 mum
formülünü korur. 2.460 Python/bir atlama,311 frontend,323 kaynak Ruff,beş CI ve
temiz imaj yayını geçti; taze1.342.660.608 bayt yedek15 tabloyla restore edildi.
İlk kabulde dört native bağlantıda fiziksel abonelik136→191;6.310 mantıksal
talep ve1.262 standart RSI talebi kabul edildi, hesap/RSIseed henüz0'dı.
Normal geçmiş işi/kuyruk0/0; dört servis healthy/restart0. Yaklaşık25 saniyede
API CPU%38,046, API176,586–179,547 MiB, kullanılabilirRAM298,817–298,906 MiB.
Bu soğuk başlangıç ve seans dışı kabul;631 taze fiyat/dört canlı tetik veya
kalıcı CPU/RAM kapasitesi değildir. Yeni test alarmı, Telegram testi, emir veya
otomatik takip yok. [23 Ekim kaydı](docs/ACCOUNT_PROTECTION_2026-10-23.md).
**15:27:17–15:27:40 UTC** son pasif örnekte631/631 fiyat aboneliği tamamlandı;
oturum doğrulanmış/koruma engelsizdi. Derlenmiş hesap ve standartRSIseed22→30,
tamamlanmış geçmiş isteği110→150, native tanık186→238 ilerledi; sağlayıcı ret,
geçmiş hatası, kuyruk taşması ve yeniden bağlantı0. Normal mum işi/kuyruk0/0.
CPU%37,828; API194,836–195,480 MiB, kullanılabilirRAM296,703–307,871 MiB.
Seans dışında631 fiyat eskiydi; canlı sinyal0, tüm hesapların hazırlığı bitmedi.

**23 Ekim önceki, erişimi kapatan hesap koruması yayını:**
`bf852c75ac54ef2412a126bf40a464951b640417`, **13:36:52 UTC / 16:36:52 TSİ**
API/frontend/Compose/current yayını; **13:39:38–13:40:02 UTC** ayrı kabul geçti.
TradingView şüpheli etkinlik engeli nedeniyle otomatik erişim varsayılan kapalı;
bağlantı kaydetme/doğrulama veya yeniden başlatma bunu açmaz. Dört etkin BIST
alarmı **veri bekliyor**, canlı çalışıyor sayılmaz. Gerçek geçmiş revizyonları
korunarak tekrarlı hazırlık sıfırlaması düzeltildi. Next.js16.4.2 yayımlandı;
PHP host/çalışan container'larda yoktur. 2.373 Python/bir atlama, 311 frontend,
beş CI/temiz imaj, 469 paket/sıfır audit bulgusu geçti. Taze 1.342.660.608 bayt
yedek bağımsız restore edildi. Dört servis healthy/restart0; özel dosyalar,
MW/PG, 15 tablo, 11 kural (dördü etkin), tek liste, 30 olay ve 2.524 durum korundu.
Yeni olay yok. Yaklaşık 24 saniyelik **TradingView kapalı** ölçümde API CPU
%29,480, bellek164,535–164,574 MiB, kullanılabilir RAM297,078–311,809 MiB;
bu canlı piyasa/kalıcı kapasite kabulü değildir. İlk ayrı kabulün Sharp paket
metadata okuma hatası düzeltildi; tekrar deploy yapılmadan kabul geçti.
[23 Ekim kaydı](docs/ACCOUNT_PROTECTION_2026-10-23.md) kanıtları tutar.
Eski API otomatik açılacak rollback hedefi değildir; yeni takip yok.

**22 Ekim yalnız frontend yayını:** `0c7b266d8e3b6a7885b6f56cf7f3d245e6a79565`,
08:36:36 UTC / 11:36:36 TSİ; 08:37:09 UTC bağımsız kabul geçti. Özel Pine
alarm çıktıları gösterge adıyla ve sinyal/oy/eşik ayrımıyla açıklanır; ayarlar
ve hesaplar değişmez. API/Compose/current `e28ef616` kaldı, API yeniden
başlamadı. 55 ilgili frontend testi, tip/lint, aynı kaynakta beş CI işi ve
temiz imaj yayını geçti; 5 SSR/22 statik/3 anonim401/yeni metin kabulü geçti.
58 bekleyen kodun 14 Ekim KAP kaydında 39'u YİP/PÖİP, 19'u diğer pazarlardır;
tüm beklemeler seans kaynaklı sayılmaz. Önceki standart gösterge testleri
tekrarlanmadı; kullanıcı hacmi kapsam dışına aldı. Ayrıntı ve yayın kanıtı
[gösterge sözleşmesinde](docs/CUSTOM_PINE_INDICATORS.md). Yeni otomatik takip yok.

**21 Ekim güncel yayın:** `e28ef616a3155b09b62fa699513d948dc8d5d528`,
**10:37:39 UTC / 13:37:39 TSİ** API/frontend/Compose/current yayını;
**10:37:49–10:38:19 UTC** ayrı kabul geçti. Süresi dolan önizlemenin eski
tarih özetleri periyot başına yeniden başlatma yaratıyordu; on TF yerel
örneği 11 tur/100 istekten iki tur/10 isteğe indi. Native talebin tamamı
doğrulanıp tek revizyon kararıyla kaydedilir; gerçek revizyon, hesap ve
kopma korumaları aynıdır. 2.346 Python/bir atlama, 310 frontend, beş CI ve
temiz imaj yayını geçti. Taze 1.342.660.608 bayt yedek 15 tabloyla bağımsız
restore edildi; kanıt `b3e148139b04262ded40bcaf3994c80e123105acdb223456d025e73579fff9e2`.
Dört servis healthy/restart0, 15 şema/12 statik tablo, kullanıcı listeleri/
kuralı ve 16 olay (12 gönderilmiş + dört bildirimsiz test) korundu.
10:48:19–10:51:06 UTC süresi dolmuş THYAO/BTCUSDT beşli önizlemeyi yeniden
açma kabulü geçti; her birleşimde en az iki farklı canlı gözlem vardı.
10:51:20–10:51:26 UTC normal karma liste alarmı iki bildirimsiz olay
üretti (17/18); geçici kural/liste silindi ve kullanıcı tanımları korundu.
Motor girdisi→olay kaydı 10,572/23,730 ms; borsa→bildirim gecikmesi değildir.
11:03:50 UTC'de 631 üyeli etkin SMI kuralının bütün hesapları derlenmiş,
5.679 tanık hazır; seed/ret/retry beklemesi sıfır oldu. Yayın sonrası ilk
bütün-liste hazırlığı yaklaşık 26 dakika sürdü. 11:04:58–11:05:49 UTC'de
CPU %37,010–52,328; API belleği 235,570–235,641 MiB, kullanılabilir sunucu
RAM'i 199,723–216,254 MiB, taşma sıfırdı. Geçmişteki başarısız TF talebi
sayacı 40'ta sabit kaldı; 631 üyenin geçmiş hazırlığı müdahalesiz tamamlandı. Bu kısa
ölçüm tüm fiyatların tazeliği veya tam seans/3.000 kural kapasitesi değildir.
11:07:34 UTC örneğinde oturum yenileme bir/hata sıfır oldu; 631 hesap ve
tanıklar korundu, geçmiş yeniden yüklenmedi. Son kaynağın 11 kesikli
penceresi/66 örneğinde 573 üyede hazır çıktı, 584 üyede normal taze fiyat
görüldü. Hazır çıktı görülmeyen 58 üyenin son nedenleri 33 eski fiyat ve
25 yeni fiyat beklemedir. Geçmiş hazırlığı bitmiş üç kısa pencerede
ağırlıklı API CPU %43,883; API belleği 235,570–244,996 MiB, kullanılabilir
RAM 199,723–224,098 MiB. Swap hareketi sürdü; kalıcı kaynak kazanımı ve
tam seans henüz kanıtlanmadı. Son teslim sayacı 13 sent/6 not_requested,
bekleyen/hata sıfır. Birleşik kanıt
`45caf109d3d018e83aec24371fd63c6db2ea72f55512bfff93350d4b06e28346`.
Tam liste ve kaynak ölçümleri [21 Ekim kaydında](docs/LIVE_MARKET_CAPACITY_2026-10-21.md) tutulur.

**21 Ekim üçüncü yayın:** `a5c14b75413e7f246bb579f28cf6dd4b61dd7a93`,
**09:46:19 UTC / 12:46:19 TSİ** API/frontend/Compose/current yayını;
**09:46:35–09:47:07 UTC** ayrı kabul geçti. Aynı alarm ayarının her canlı
fiyatta tekrar doğrulanması/hash üretmesi kaldırılır; değiştirilemez
hazırlanmış kimlik kullanılır. Fiyat, oturum, native sınır ve tazelik
korumaları her okumada sürer. 2.335 Python/bir atlama, 310 frontend, beş
CI ve temiz imaj yayını geçti. Yeni 1.342.660.608 bayt yedek 15 tabloyla
bağımsız restore edildi; kanıt `21b57c366544eacaf12c62fcf4ac5b4f0b6b55c85ea80057e6439e93d9810457`.
Dört servis healthy/restart0, listeler/kural ve yayın öncesindeki 12 olay
(10 gönderilmiş + iki bildirimsiz test) korundu. 09:47:41–09:50:07 UTC
THYAO/BTCUSDT beşli canlı önizleme geçti. İlk normal alarm ve ikinci önizleme
denemeleri süre sınırında kaldı; başarısız kayıtlar korunur. 10:13:25–10:14:17
UTC'de631 hesap derlenmiş,5679 tanık hazır ve ret/retry0 idi. CPU%31,441–44,853,
kullanılabilir RAM206,570–220,691 MiB, API230,266–231,582 MiB; taşma0. Son anda
348 çıktı hazır,246 eski fiyat,37 canlı fiyat bekleyen vardı; tam seans değildir.
10:14:55–10:16:37 yeniden beşli önizleme ve10:16:57–10:17:05 normal karma liste
alarmı geçti; iki bildirimsiz olay15/16 korundu, geçici liste/kural temizlendi.
Token yenileme1/hata0,631+10 önizleme hesabı korundu. Süresi dolmuş önizlemeyi
yeniden açmada yerel11tur/100istek maliyeti bulundu; sonraki kaynak bunu
iki tur/10isteğe indirir, yayın kabulü ayrıca kaydedilir. Alttaki ikinci
kaynak sonuçları yeni kaynakla birleştirilmez. [21 Ekim kaydı](docs/LIVE_MARKET_CAPACITY_2026-10-21.md).

**21 Ekim ikinci yayın:** `85feb159968e6a6094e14660b9e278749bc6294c`,
**08:59:54 UTC / 11:59:54 TSİ** API/frontend/Compose/current yayını;
**09:00:35–09:01:09 UTC** bağımsız kabul geçti. Geçmiş aynı WS üzerinde
10 chart/12.000 mum/12 MiB gruplarla hazırlanır. Önizleme geçmişinin çıktıları
korunarak yinelenen TF satırları inceltilir; son noktanın satırları tamdır,
32.768 hücre bütçesi artmaz. 2.324 Python/bir atlama, 310 frontend, beş CI ve
temiz imaj yayını geçti. Taze 1.342.660.608 bayt yedek 15 tabloyla bağımsız
restore edildi; dört servis sağlıklı, kullanıcı tanımları/özel dosyalar/MW/PG
korundu. İlk kaynakta token yenilemesi canlıda görüldü ve kullanıcının SMI
alarmı üç yeni `sent` olay üretti (6→9). İki önceki beşli önizleme denemesi
başarısız kayıt olarak korunur. Yeni kaynakta **09:07:08–09:08:55 UTC**
THYAO/BTCUSDT beşli önizleme, **09:09:32–09:09:40 UTC** beş koşullu normal
liste alarmı kabulü geçti; iki olay `not_requested`/0 deneme, geçici liste
ve kural kaldırıldı, kullanıcı tanımları aynı. Toplam 9 gönderilmiş +2 test
olayı korunur. **09:31:05–09:31:57 UTC** 631/631 hesap derlenmiş, bütün
6.310 TF kabul edilmiş, 5.679 üst periyot tanığı hazır/ret0 idi. Son örnekte
310 seçili çıktı hazır, 270 eski fiyat ve 51 canlı fiyat bekleyen üye vardı;
bu pencerede 441 farklı üye hazır görüldü. CPU %45,855–55,692, kullanılabilir
RAM 245,457–267,934 MiB; kuyruk13/taşma0, normal mum işi/kuyruk0/0.
Token yenilemesi1/hata0; bunlar tam seans veya sürekli kapasite kanıtı değildir.
THYAO/GARAN günlük 100 mumda hacim alanı yok/BISTMIXED; ALVES/BARMA yeni
izole bağlantıda da 06:55:31 UTC eski fiyat zamanını döndürdü. Kaynakta
sonraki CPU düzeltmesi koşul kimliklerini değiştirilemez hazırlayıp her
fiyatta beş kez doğrulama/hash işini kaldırır; yayın kabulü ayrıca gerekir.
[21 Ekim kaydı](docs/LIVE_MARKET_CAPACITY_2026-10-21.md).

**21 Ekim ilk yayın:** `1d36efec58566742a226a7796238b1f82a5cda91`,
**08:18:27 UTC / 11:18:27 TSİ** API/frontend/Compose/current yayını;
**08:18:47–08:19:17 UTC** bağımsız kabul geçti. Ret/token toparlanması,
tek geçmiş WS, SMI son durum hesabı, tekrar eden eski fiyat koruması ve
iptal edilmiş ilk hazırlığın FIFO'ya geri dönmesi yayımlandı. 2.298 Python/
bir atlama, 310 frontend, beş CI ve temiz imaj yayını geçti. Taze 1.342.660.608
bayt yedek 15 tabloyla bağımsız restore edildi; dört servis sağlıklı ve
kullanıcı tanımları/özel dosyalar/MW/PG korundu. Yayın kabulü 631 payın
hazırlığı veya kalıcı CPU/RAM kapasitesi değildir; piyasa açık ölçümü sürüyor.
[21 Ekim kaydı](docs/LIVE_MARKET_CAPACITY_2026-10-21.md).

**21 Ekim başlangıç bulguları:** Kullanıcı piyasa açıkken 631 payın
canlı verisini/liste alarmlarını ve kalıcı CPU/RAM düzeltmesini istedi.
07:24–07:30 UTC üretim `c801e275` üzerinde fiyat callback'leri sürerken
**0/631 özel hesap hazır**, 4.417 native ret, 1.262 sertifika, sıfır retry ve
son geçmiş hazırlığı 16 Ekim 23:59 UTC görüldü. 07:31–07:32 ayrı THYAO 10 TF
denemesi yeni oturumla hatasız geçti; eski ret nedeni kaydedilmediğinden
kesin nedeni varsayma. Kalıcı ret toparlanması, süreli token yenileme,
tekrarlı eski fiyatın geçmişi silmesini önleme ve geçmiş bağlantı/SMI
verimliliği üzerinde çalışılır. 631/174 listeleri, kural ayarları ve altı
olay korunur; otomatik takip yok. Yeni yayın ve 631 hazır hesap kabulü
başlangıç bulgularından çıkarılmaz. [21 Ekim kaydı](docs/LIVE_MARKET_CAPACITY_2026-10-21.md).

**16 Ekim onaylı liste ayrımı tamamlandı:** Gönderilen 12 Ekim denetimindeki 805 benzersiz
kodun yalnız 631'i KAP pay pazarlarıyla eşleşir. Kullanıcı hem sistemin “BIST
Tümü” evreninin 631 paya indirilmesini hem mevcut SMI alarmı listesindeki 174
diğer kodun ayrı, alarmsız bir listede korunmasını açıkça onayladı. 174 kod
“sahte” veya Borsa İstanbul'la ilgisiz sayılmaz; kurum/ihraççı, hisse dışı ürün
ve pay eşleşmesi olmayan kodlar içerir. Bu tarihli sınıflama canlı veri veya
gelecekte değişmeyecek üyelik kanıtı değildir. **15:27:36 UTC** normal API
işlemiyle asıl liste 631 üye/revizyon3, bağlı etkin kural revizyon2 oldu;
174 kod yeni alarmsız listede korunur. Kural semantiği ve altı eski olay
değişmedi; yeni olay sıfır. Gerçek receipt 16 Ekim kabul kaydındadır.

Tarihsel karşılaştırma: **16 Ekim 2026 / büyük liste canlı akış düzeltmesi**. Güncel 21 Ekim
sonuçları yukarıdadır. İş sırası, kullanıcı
yetkileri, kabul kanıtları ve ertelenen işler [devam planında](docs/RAPOT_DEVAM_PLANI.md)
tutulur. Eski backlog'lardaki boş kutular tek başına eksiklik kanıtı değildir.
Teknik rehberler [docs dizininde](docs/README.md) listelenir.

**16 Ekim güncel kaynak üretimde:** **`c801e275a2848c03c2a0f1b2f29c19329955f52f`,
15:35:15 UTC / 18:35:15 TSİ** API/frontend/Compose/current yayını tamamlandı;
**15:35:24–15:35:56 UTC** bağımsız kabul geçti. Önizleme üyeliğinin değişmeyen
planı, gereken TF alt kümesinin hazırlığı, kripto native yıl geçişi ve ortak
631 pay evreni düzeltildi. Explicit kullanıcı sembolleri/karma listeler
filtrelenmez. 2.190 Python/bir atlama, 310 frontend, aynı kaynakta beş CI işi
ve temiz imaj yayını geçti. Liste ayrımından sonraki taze 1.342.660.608 bayt
yedek bütün 15 tabloyla bağımsız restore edildi; kanıt `8f8c53733f995d3d23677347a3e0e2396703f5c821f0dbdafb00faf903cf4c6f`.
Dört servis healthy/restart0; middleware/PG, özel dosyalar, 15 şema/12 statik
tablo, iki kişisel liste, etkin kural ve altı olay korundu. 13 SSR/33 statik/
iki yönlendirme/18 anonim401, v2/5/289 katalog, 422 ve 307 kaynak dosyası
kabulü geçti. **15:36:26 UTC** ayrı API kontrolü `/symbols/bist`, çalışan
aday evreni ve etkin kural kapsamında aynı 631 payı doğruladı; 174 kodluk
liste alarmsız kaldı. Bu üyelik kabulüdür; fiyat ve gösterge hazırlığı değildir.
Başlangıçta 6.310 TF, 631 sürekli chart, 545 sertifika, bir derlenmiş hesap
ve 631 bekleyen/eski üye vardı. Kısa CPU %96,6/%100; sürekli CPU/RAM kazanımı,
tam seans/3.000 alarm veya Pine derleyicisi eşitliği doğrulanmadı. Aynı kaynakta
**15:39:45–15:40:56 UTC BTCUSDT beşli canlı önizleme kabulü geçti:** 71,177 saniye,
110 POST; etkin periyot sayıları 10/10/2/2/2, farklı hazır gözlemler
22/22/22/12/2. Her göstergenin etkin TF'leri kendi aynı fiyat gözlemiyle
doğrulandı. Önceki 180 saniye denemesi hazır olmadan bitti ve kaydı korundu.
Bu sınırlı önizleme normal motor alarmı/Telegram, TradingView sayısal eşitliği
veya 631 payın canlı hesabı kabulü değildir. İlk altı gözlemde CPU %100;
15:41:38–15:42:28 UTC son kısa örnekte %40,100–69,339, RAM 232,105–251,027 MiB,
kuyruk/taşma 0/0 ve 42 derlenmiş hesap görüldü. Bu kısa düşüş kalıcı kaynak
kazanımı kanıtı değildir. Otomatik takip kurulmaz.
[16 Ekim yayın ve kabul kaydı](docs/LIVE_INDICATOR_ACCEPTANCE_2026-10-16.md).

**16 Ekim önceki planlama/geçmiş düzeltmesi:** **`5472db486f4578a7a5d3b2454a3766d9b26cb83f`,
14:52:02 UTC / 17:52:02 TSİ** API/frontend/Compose/current yayını tamamlandı;
**14:52:50–14:53:24 UTC** bağımsız kabul geçti. `fe9e7e63` sonrasında 805 üyede
8.050 mantıksal talep kabul edildi; 173 reddedilen günlük veri 1.557 üst periyodu
gereksiz bekleme/planlama döngüsünde tutuyordu. Yeni kaynak bunu ayırır ve
hazırlık kuyruğunu tur başına 64 + 64 kontrolle sınırlar. Beş göstergenin
511/515/519 mum talepleri için ortak en yüksek istek sayısı ham önbellekten
bağımsız korunur; gerçek geçmiş revizyonu koruması değişmez. Yerel tam turda
2.114 Python/bir atlama, son kuyruk düzeltmesinin 40 ilgili testi, 310 frontend,
üretim derlemesi/standalone; aynı kaynakta beş CI işi ve temiz imaj yayını geçti.
Taze 1.342.660.608 bayt yedek bütün 15 tabloyla bağımsız restore edildi;
restore kanıtı `7d5f8754…` ile sabitlendi. Dört kural satırı (biri etkin),
tek 805 üyeli liste, 805 durum ve altı eski olay korundu; yeni olay sıfırdı.
Dört servis healthy/restart0, middleware/PG ve özel dosyalar aynı; 13 SSR,
33 statik, iki yönlendirme, 18 anonim401 ve v2/5/289 katalog kabulü geçti.
Yayın sonrası kısa başlangıç örnekleri hâlâ %100 CPU gösterdi; beş gösterge
birlikte canlı kabulü, tam liste hazırlığı ve sürekli kaynak kazanımı bu
yayın kabulünden çıkarılamaz. Manuel önizleme/son gözlem ayrı yürür.
[16 Ekim yayın ve kabul kaydı](docs/LIVE_INDICATOR_ACCEPTANCE_2026-10-16.md).

**16 Ekim süreli native tanık yayını tamamlandı:** `fe9e7e63`, **14:13:07 UTC**
API/frontend/Compose/current'e yayımlandı; **14:13:17–14:13:45 UTC** bağımsız
kabul geçti. Günlük/gün içi mumlar sürekli bağlı, uzun D/W/M mumları aynı
native gün için doğrulanan geçici chart oturumlarıyla hazırlanır. 805 × 10 TF
talebi 805 sürekli + en fazla 128 geçici fiziksel chart olarak planlanır.
Normal günlük rollover kapalı hesap durumunu korur; yeni üst periyot tanıkları
gelmeden sinyal verilmez. Gerçek revizyon/kopma geçmişi yeniden hazırlatır.
2.095 Python/bir atlama, 310 frontend, beş kaynak CI işi ve temiz imaj yayını
geçti. Taze 1.342.660.608 bayt yedek bağımsız restore edildi; 15 tablo şeması,
12 statik tablo, mevcut 805 üyeli kural/liste, 805 durum ve altı olay korundu.
Dört servis healthy/restart0; middleware/PG, özel dosyalar ve kapalı takip aynı.
13 SSR/33 statik/iki yönlendirme/18 anonim401, v2/5/289 katalog ve 422 kabulü
geçti. İlk yayın örneğinde 8.050 mantıksal talep/933 açık chart/128 geçici
oturum vardı; sertifika ve derlenmiş hesap sıfır, 805 üye henüz bekliyordu.
İki kısa CPU aralığı %100'dü; bu yayın kabulü tam liste, tam seans veya
3.000 canlı alarm kapasitesi kanıtı değildir. Sonuçlar
[16 Ekim kaydındadır](docs/LIVE_INDICATOR_ACCEPTANCE_2026-10-16.md).

**16 Ekim önceki manuel tanı ve yayınlar:** Üretimde kullanıcıya ait bir etkin izleme listesi
alarmı, 805 sembol ve 8.050 native seri talebi var. 07:55:28 UTC tanısında
native bağlantı/derlenmiş hesap/işlenen fiyat sıfır; eski 601 sonuç hazır veri
değildir. İzole gerçek sağlayıcı tanısı büyük abonelik patlamasında
`protocol_error: max sessions rate reached` gösterdi. Kaynak artık bağlantı
başına kontrol turunda 16 seri açar; ağ gönderimi alıcı kilidini tutmaz.
Geçmiş başlangıcı gerçek native tanıkları bekler, hatalı istekler 30–1.800 saniye
arasında artan gecikmeyle yinelenir. Açık mumun yalnız Close değişimi gereksiz
mum olayını çoğaltmaz; fiyat olayları, kapanış/rollover, O/H/L, metadata ve yeni
gün tanıkları korunur. 500 serilik iki izole canlı deneme geçti; bu 8.050 seri
üretim kabulü değildir. **`2ea4ea31`, 08:24:52 UTC API/frontend/Compose/current
yayını; 08:25:20–48 UTC bağımsız kabul geçti.** Taze 1.342.660.608 bayt yedek
bağımsız restore edildi; 15 şema, 12 statik tablo, mevcut kural/liste ve üç olay
korundu. 500'den 516 seriye ayrı deneme `max charts per connection reached`
verdi. 08:34:31–08:35:21 UTC altı örnekte özel hesap sıfır ve yeniden bağlantı
döngüsü sürüyordu. Yeni kaynak koruması bağlantı başına 500, dört bağlantıda
2.000 fiziksel seriyle bütün sembolleri atomik kabul eder; fazla iş görünür
kapasite durumudur. **`e290604b`, 08:54:16 UTC yalnız API/Compose/current yayını;
08:54:31–08:55:01 UTC bağımsız kabul geçti.** Frontend `2ea4ea31` kaldı;
taze 1.342.660.608 bayt yedek restore edildi, mevcut kural/liste ve veriler korundu.
13:43 UTC örneğinde 2.000 seri açık, 49 hesap derlenmiş, 605 sembol kapasite
dışındadır; 805 üyeli tam canlı kapsam henüz çalışmıyor. Kullanıcının normal
alarmı toplam gönderilmiş olay sayısını üçten altıya çıkardı; yeni test alarmı
kurulmadı. Tek 500-seri bağlantı 13:39–13:42 UTC denemesinde 130 saniye sağlıklı
kaldı; üretimdeki genel protokol hatasının nedeni bu denemede tekrarlanmadı.
Bu aşamada uzun periyotların native tanıklarını paylaşan düzen kaynakta
geliştiriliyordu; sonraki `fe9e7e63` yayını yukarıda kayıtlıdır.
Kullanıcının kuralı/listesi/bildirim ayarı değiştirilmedi; yeni
otomatik takip yok. [16 Ekim kanıtı](docs/LIVE_INDICATOR_ACCEPTANCE_2026-10-16.md).

**14 Ekim canlı bağlantı yayını tamamlandı:** Kullanıcının “Piyasa şuan açık” mesajıyla
07:10:40 UTC'de manuel kontrol açıldı; otomatik takip yok. Beş özel gösterge
akışındaki gerçek `exceed limit of series in the session` hatası ayrı native
periyot chart session'larıyla düzeltilir; sembolün tek fiyat aboneliği ve bütün
periyotları aynı WS üzerinde kalır. 11 periyotlu izole canlı protokol kabulü
geçti. Dashboard BIST listesi mevcut sunucu fiyat akışını hesap/revizyon/epoch
kontrolüyle paylaşır. 1.995 Python/bir atlama, 307 frontend ve Ruff geçti.
**`e11d3d3d`, 07:49:26 UTC API/frontend/Compose/current yayını ve 07:50:01 UTC
bağımsız kabul geçti.** Beş kaynak CI işi ve temiz imaj yayını, 13 SSR/33 statik/
18 anonim401; 15 tablonun bütün satırları/şema, özel dosyalar ve middleware/PG
korundu. 1.342.660.608 bayt taze yedek bağımsız restore edildi. Gerçek THYAO
verisinde beş gösterge × beş quote = 25/25 bağımsız formül karşılaştırması
geçti; TradingView derleyicisiyle aynı an eşitliği değildir. Üretim özel alarm
canlı kabulü bu yayın kontrolüne dahil değildi. Sonuçlar
[14 Ekim kaydında](docs/LIVE_INDICATOR_ACCEPTANCE_2026-10-14.md) tutulur.
631 resmî payın tamamı abonelikte; 07:16 örneği 565 taze/66 eski/0 eksik,
tam seans veya gecikmesiz tüm evren kanıtı değildir. Mum hacmi hâlâ eksiktir.

**13 Ekim son talimat — canlı fiyat politikası:** Kullanıcı 30 saniyelik geçmiş
sorgusu yerine beş göstergenin aynı canlı fiyat anındaki bütün etkin zaman
dilimleriyle, en küçük periyot kapanışını beklemeden değerlendirilmesini istedi.
Kaynakta katalog v2, native mum/quote WebSocket, sabit kapalı Wilder/EMA
başlangıcından canlı hesap, sıralı fiyat değerlendirmesi ve sembole hedefli
alarm çağrısı uygulanır. Orijinal Pine dosyaları/geçmiş replay politikası
korunur; canlı sinyal politikası bilinçli olarak değişir. 2–6D/2–3W sınırları
TradingView native mumlarından gelir. Ayrıntılar [gösterge sözleşmesinde](docs/CUSTOM_PINE_INDICATORS.md).
**`4b739835`, 19:56:39 UTC API/frontend/Compose/current yayını ve 19:57:15 UTC
bağımsız kabul geçti.** 1.983 Python/bir atlama, 307 frontend, 290 Python
kaynağında Ruff, beş CI ve temiz imaj yayını geçti. Native rollover artımlıdır;
geçmiş yenilemesi canlı fiyat/range/koşul durumunu ezmez. Aynı ayarlar paylaşılır,
değişmeyen durum DB yazmaz. Yerel sınırlar 4 WS, 8.192 native seri/olay,
4.096 hesap, 2M seed hücresidir; fazla iş görünür kapasite durumuna geçer.
Beş gösterge × 631 sembolün tüm on TF model belleği 66,7 MiB; süreç RSS veya
üretim kapasitesi değildir. Dört servis sağlıklı/restart0, 15 tablonun bütün
satırları/şema, özel dosyalar ve middleware/PG korundu. 13 SSR/33 statik/18
anonim401, v2 / 5 / 289 katalog ve iş oluşturmayan 422 kabulü geçti. Taze
1.342.660.608 bayt yedek bağımsız restore edildi. Etkin kural yokken normal
mum işi/kuyruk 0/0; özel akış talep olmadığı için başlamadı. Kısa örnekler
279,30–298,22 MiB RAM, %19,361/%8,032 CPU'dur; tam seans/3.000 canlı yük kanıtı
değildir. Yeni alarm/Telegram/AI/emir veya otomatik takip yok. Canlı sayısal
TradingView karşılaştırması ve gecikme piyasa açık kabulüne bırakıldı.
Alttaki `b3200ed9` kabulü önceki 30 saniye/kapanış politikasına aittir.

**13 Ekim önceki gösterge yayını tamamlandı:** Kullanıcının beş Pine göstergesi (HTF RSI Score, RSI
Snapshot, RSI/SMI/RMI N OY) tüm 289 inputuyla sunucu hesaplayıcısı, grafik
önizlemesi ve kalıcı liste alarmlarına taşındı. Orijinal kaynaklar
`indicators/pine/` altında korunur. [Gösterge sözleşmesi](docs/CUSTOM_PINE_INDICATORS.md)
native periyot/seans, eksik veri, kaynak sinyali ve kapasite sınırlarını açıklar.
**`b3200ed9`, 17:45:35 UTC API/frontend/Compose/current yayını; 17:46:58 UTC
bağımsız kabul geçti.** 1.895 Python/bir atlama, 304 frontend, beş kaynak CI
işi ve temiz imaj yayını geçti. Dört servis sağlıklı; 15 tablonun bütün satırları,
şema, özel dosyalar ve middleware/PG korundu. Taze 1.342.660.608 bayt yedek
sunucu dışında bağımsız restore edildi. 13 SSR/33 statik/18 anonim401, yönetici
5/289 katalog ve iş oluşturmayan 422 önizleme doğrulandı. Etkin kural yokken
özel işçi talep edilmez; normal mum işi/kuyruk 0/0. 256 farklı etkin özel ayar
sınırı aynı kayıt transaction'ında korunur; aynı ayarlar paylaşılır. Native
geçmiş yenileme hedefi 30 saniyedir, tüm evrende saniyelik kabul değildir.
Canlı TradingView/piyasa ve yeni Telegram alarm kabulü kullanıcı tarafından
sonraki piyasa gününe bırakılmıştır; test için üretimde etkin kural kurulmaz.

**13 Ekim tamamlandı:** Eski COMBO/HUNTER sinyal/tarama geçmişi silindi ve
site gösterge/izleme listesi alarmları etrafında düzenlendi. `/signals` alarm
merkezine yönlenir; arşiv REST yolları kimlikli 410, signal WS 4410'dur. Eski
SQLite sinyal feed/polling ve tarama/read-model sayaçları kaldırılır; `/stats`
işlem metriklerini korur. Grafik COMBO/HUNTER hesaplayıcıları, diğer göstergeler,
manuel `/ai`, Borsapy taraması, kullanıcı listeleri ve alarmlar korunur. Ayrı
`scripts/retire_legacy_history.py` taze bağımsız yedek ve yazıcıların durdurulması
kanıtıyla tek transaction temizlik yapar; startup/migration otomatik silmez.
[Güncel kaynak ve üretim kabulü](docs/INDICATOR_ALARM_TRANSITION_2026-10-12.md):
`8b4e1bab` API/frontend/Compose/current yayını **14:46:08 UTC**, tek transaction
silme **15:01:12 UTC**, API sağlıklı yeniden açılma **15:01:29 UTC**, bağımsız
kabul **15:11:48 UTC**. 2.017.235 sinyal, 184 tarama, 26.393 otomatik analiz,
beş eski sayaç ve 161.866 kanıtlı kurtarma kalıntısı silindi; 290 tanımsız satır
korundu. 15 tablo şeması, yedi alarm tablosu, tek liste, üç olay ve özel dosyalar
korundu; middleware/PG aynı container'lardır. Dört servis healthy/restart0;
alarm motoru hatasız, sıfır etkin kuralda mum işi/kuyruk 0/0. 13 SSR/32 statik/
iki yönlendirme/17 anonim 401 ve yönetici 410/WS4410 kabulü geçti. 1.751 Python/
bir atlama, 273 frontend testi, son 51 temizlik testi, beş kaynak CI işi ve temiz
imaj yayını geçti. Taze 1.342.660.608 bayt yedek bağımsız restore ile doğrulandı.
İlk SSH sonuç taşıması takıldı; sunucudaki committed/healthy receipt'leri yeni
salt okunur bağlantıyla doğrulandı, işlem tekrarlanmadı. Ayrı kabul geçti.
Üç kısa örnek 318,52–321,49 MiB RAM ve %21,912/%2,405 CPU gösterdi;
tam seans/3.000 yük veya tam BIST kabulü değildir. Otomatik takip kapalı kalır.
Alttaki önceki bot yayınının geçmişi koruma ifadeleri o tarihsel adımı anlatır.

**Önceki 12 Ekim bot kaldırma adımı:** Otomatik COMBO/HUNTER Telegram taraması, Telegram
komutları ve bu taramaların otomatik AI/haber zinciri kaldırıldı. Site Borsapy
taraması, COMBO/HUNTER hesaplayıcıları, backtest, `/ai` ve sunucu alarmlarının
isteğe bağlı Telegram teslimi korunur. Eski bot **11:25:39 UTC'de durduruldu**;
**`a099dbb`, 12:05:39 UTC API/frontend/Compose/current yayını ve 12:15:02 UTC
bağımsız kabul geçti**, eski bot container'ı kaldırıldı. API içine gömülü bot,
Flask sağlık servisi ve `scripts.runtime bot` yolu artık yok. Dört sürekli servis
API/frontend/middleware/PostgreSQL; main-init ve middleware-migrate tek seferliktir.
`/analyze/{symbol}` yöneticiye 410 döner; site AI yolu `/market/analysis` kalır.
Tarama geçmişi salt okunur arşivdir; `scan_count` saklanan arşiv satırı sayısıdır.
Kaldırılan dosyaların saf testleri kaldırıldı, paylaşılan hesaplayıcı/veri/DB
sözleşmeleri korundu. Temiz backend imajı zorunludur; eski additive/delta imaj
korumaları atlanmaz. [Göç kaydı](docs/SERVER_ONLY_MIGRATION_2026-10-12.md).
1.709 Python/bir atlama, 309 frontend testi, beş CI işi ve temiz imaj yayını geçti.
15 tablo şeması, tek liste, üç eski olay ve diğer iki servis korundu. Taze
1.342.660.608 bayt yedek sunucu dışında bağımsız restore ile doğrulandı.
`main.env` içinden yalnız `RUN_EMBEDDED_BOT`/`BOT_LOCK_PATH` kaldırıldı; kalan
baytlar ve diğer özel dosyalar korundu. Yedi SSR/26 statik/altı anonim 401,
eski sağlık ve analiz yollarının 410 yanıtı doğrulandı. Alarm motoru hatasız,
Telegram yapılandırılmış; sıfır etkin kuralda mum işi/kuyruk 0/0. 805 abonelik,
488 taze sembol anlık örnektir; tam evren/tam seans veya 3.000 yük kanıtı değildir.
Üç kısa örnek 289,53–290,23 MiB kullanılabilir RAM, iki aralık %10,98/%22,33 CPU;
dört servis healthy/restart0, eski timer kapalı. Kabul aracındaki Windows/Linux
satır sonu ve AI yolunun GET/POST varsayımı düzeltildi; başarısız kayıtlar korundu.
Üretim imajları bu tanı sırasında değiştirilmedi. Yeni mesaj, AI üretimi veya emir yok.
Alttaki bot/beş servis kabul kayıtları gerçekleştiği tarihe ait tarihsel kanıtlardır.

12 Ekim kullanıcı RAM/CPU ve mum kuyruğuna kalıcı çözüm istedi; **3.000 etkin kural
zorunlu değil**, karma BIST/kripto listeleri ve liste başına birden çok alarm öncelikli.
Sıfır etkin alarm varken 805 planlı/720 bekleyen mum işi canlı GET ile görüldü.
Yeni kaynak mumları gerçek alarm ihtiyaçları ve son 120 saniyelik en fazla 128 grafik
talebiyle sınırlar; BIST fiyat evreni takibi sürer. Koşul/seri paylaşımı, küçük durum
batch'leri, Binance public oturum tekrar kullanımı ve ortak scanner birleştirme
iyileştirmeleri eklendi. Grafik sunucu listelerini kullanır; eski yerel listeler
yalnız elle kopyalanır. Yerel 3.000 kural ölçümü üretim kapasitesi kanıtı değildir.
**`6a84fa3c`, 10:47:19 UTC API/bot/frontend yayını ve 10:51:50 UTC bağımsız kabul
geçti.** Yerelde 1.804 Python/bir atlama, ardından son düzeltmenin 51 ilgili testi,
309 frontend testi; aynı kaynakta beş CI ve iki imaj yayın işi geçti. 15 tablo,
tek kişisel liste, üç önceki olay, diğer iki servis ve Compose/current `279aa9f`
korundu. Taze 1.342.013.440 bayt yedek sunucu dışında bağımsız restore ile doğrulandı.
Canlı GET'te alarm yokken mum işi/kuyruk 0/0 oldu; GARAN/BTCUSDT için iki grafik
talebi taze veri verdi ve süre sonunda işler/değer hücreleri tekrar sıfırlandı.
11:00 son örnekler **296,98–297,13 MiB kullanılabilir RAM, %19,83/%23,03 CPU**;
beş servis sağlıklı/restart0, eski timer kapalı. Bu yaklaşık 13 dakikalık kabul
tam seans veya tüm evrende 3.000 canlı teknik alarm kanıtı değildir. İlk bağımsız
kabul AssertionError verdi; tanılı tekrar ve değiştirilmemiş asıl araç geçti,
ilk hatanın kesin nedeni saptanmadı. [12 Ekim kaydı](docs/WATCHLIST_EFFICIENCY_2026-10-12.md)
kanıtları ve sınırları ayırır. Yeni otomatik takip/timer veya 3.000 üretim TEST
kuralı oluşturulmadı. Mevcut emir, hacim ve tazelik korumaları sürer.

8 Ekim kullanıcı **“Hazırım”** mesajıyla elle devamı başlattı; ilk saat kontrolü
13:13 TSİ olduğundan sabah bölümü gözlenmiş sayılmaz. Codex takibi `PAUSED` ve
eski gözlem timer'ı `disabled/inactive` kalır; ayrı otomatik takip istenmiyor.
İlk 131,6–189,7 MiB kullanılabilir RAM ve yüksek CPU/swap baskısı nedeniyle gözlem
ve 3.000 yük başlangıç sınırları sağlanmadı. Kullanılmayan request-local HTTP/TLS
kurulumunu kaldıran `f1d832bd`, **11:26:37 UTC'de yalnız API'ye yayımlandı**;
11:27:33 UTC bağımsız kabul geçti. Diğer dört servis, 15 tablo, üç gönderilmiş
test olayı ve tek kullanıcı listesi korundu. Yerelde 1.755 test/bir atlama,
kaynakla eşleşen beş CI ve iki imaj yayın işi geçti. Taze binary SQLite yedeği
sunucu dışında bağımsız restore ile doğrulandı; yalnız bu işin geçici sunucu
snapshot'ı temizlendi. Yayın sonrası üç örnek 278,21 / 236,64 / 239,64 MiB RAM,
iki aralık %79,67 / %75,82 CPU gösterdi; API yeniden başlatması sonrası kısa
örnekler sürekli kapasite kanıtı değildir. **11:39:26 UTC kontrolde 168,13 MiB
kullanılabilir RAM**, CPU başına load1m 2,3213 ölçüldü: hem 192 MiB gözlem hem
256 MiB yük başlangıç sınırı başarısız. **11:47:01–15 UTC son örnekler 146,43 /
146,27 / 159,65 MiB RAM ve %94,51 / %98,49 CPU** gösterdi; sürekli kapasite
kazancı doğrulanmadı. Yeni gözlem paketi sunucuya aktarılmadı, gözlem/yük başlatılmadı;
test kuralı veya lease oluşturulmadı. Bu tur başka gözlem/yük başlatma denemesi yapılmadı.
8 Ekim sonucu `NOT_STARTED_RESOURCE_GUARD`; ayrıntılar devam planı ve kabul belgesindedir.

7 Ekim ek doğrulamasında mevcut TradingView bağlantısı 200 THYAO/GARAN mumunu
`BISTMIXED` ve hacimsiz döndürdü; eksik hacim gerçek sıfır sayılmaz. Takvimin
çok günlük bloklarda yanlış tarih ataması düzeltildi; üç resmî saat örneği
uyuşsa da genel kaynak saat dilimi doğrulanmadı. 631 resmî KAP pay kodunun
tamamı 805 aday içinde var; bu canlı fiyat kapsamı değildir. API/frontend
`e449375`, 17:45 UTC'de yayımlandı; 17:48 UTC ayrı kabul geçti. 3.000 yük
ön kontrolü yetersiz kullanılabilir RAM'de durdu; test kuralı veya yük
zamanlayıcısı oluşturulmadı. 8 Ekim 09:30–18:15 TSİ için yalnız veri gözlemi
ayrı timer ile kuruldu; başlangıç/çalışma bellek sınırları 192/128 MiB.
**7 Ekim'deki kullanıcı talimatı:** 8 Ekim yaklaşık 10:00'da bilgisayarını açacak;
ayrı otomatik takip istemiyor. Codex takibi `PAUSED`; yalnız bu gözleme ait
timer 7 Ekim 18:38 UTC'de `disabled/inactive` doğrulandı. Yeni gözlem/çalışma
yalnız kullanıcının **“hazırım”**
mesajıyla elle devam eder. Önceki kurulum kabulü tarihsel kanıttır; 3.000
yükün bellek engeli geçerlidir.
Kurulum/sonuç durumu
[ayrı kabul belgesinde](docs/FULL_SESSION_ACCEPTANCE_2026-10-08.md) tutulur.
Yeni bellek tanıları yöneticiye özeldir; ayrılmış TEST kuralları her turda
süreli özel dosya izni gerektirir ve Telegram gönderemez. Normal kurallar
bu test iznine bağımlı değildir. Tam seans kabulünü hazırlanmış kodla karıştırma.

## Proje ve çalışma sınırları

Rapot; BIST/kripto taraması, COMBO/HUNTER sinyalleri, isteğe bağlı Gemini analizi,
Telegram bildirimleri ve Next.js dashboard içerir. TradingView webhook'larını
işleyen Binance Spot middleware'i ayrı uygulama/veritabanıdır. Dashboard'un ana
Trade kayıtları middleware emirleriyle aynı veri kümesi değildir.

İşleri **incele → düzelt → doğrula → belgeyi güncelle** sırasıyla ele al.
Commit/push/deploy kapsamı kullanıcının mevcut talimatlarından ve devam planından
okunur; bu dosya kendi başına üretim işlemi veya emir gönderme yetkisi vermez.
Kullanıcı borsa ile ilgili dış kabulü erteledi: gerçek TradingView alarm teslimi
ve testnet/gerçek emir testi açık kalır. Mevcut üretim DRY_RUN, trading/live kapalıdır.
Anahtar, parola, .env içeriği ve gerçek veritabanları rapora/Git'e alınmaz.

7 Ekim kullanıcı talimatıyla canlı fiyat/mum ve Rapot Telegram kabulü yapıldı:
GARAN fiyat, izleme listesi ve RSI/close çok koşullu teknik testleri normal
motor/kuyruk üzerinden teslim edildi; ilk iki mesaj kullanıcı tarafından da
doğrulandı. Geçici kurallar/liste kaldırıldı, üç olay korundu. Bu kabul TradingView
webhook veya emir testi değildir. Beş sembollü dar örneklem tam BIST kapsamını
kanıtlamaz. Doğrulanmayan BIST hacmi `unknown` olmalıdır; eksik hacimden sıfır
üretilip alarm tetiklenmez. [Canlı kabul kaydı](docs/LIVE_MARKET_ACCEPTANCE_2026-10-07.md)
gözlemleri, bulunan kilit/grafik/önbellek sorunlarını ve yayın durumunu ayırır.

## Mimari ve giriş noktaları

| Katman | Kaynak ve görev |
|---|---|
| Alarm motorları | `api/runtime/server_alarms.py`, `api/runtime/advanced_alarms.py`; API yaşam döngüsü |
| Hesaplama | `signals.py`, `config.py`, `strategy_inspector.py`, `data_loader.py` |
| Sinyal/tarama arşivi uyumluluğu | `application/scanner/signal_handlers.py`, `application/scanner/scan_history.py`; `domain/events/signal_domain_event.py`; otomatik bot girişi yok |
| Ana API | `api/main.py`, `api/routes/`, `api/auth.py`; port 8000 |
| Servis/repository | `application/services/` → `infrastructure/repositories/`; tarihsel sinyal kalıcılığı `infrastructure/persistence/` |
| Ana veri | `models.py`, `db_session.py`, `database.py`; SQLite ve ayrı fiyat önbelleği |
| Realtime | `api/runtime/realtime_bootstrap.py` provider yaşam döngüsü; `api/realtime.py` kimlikli piyasa WS/SSE; eski SQLite signal feed kaldırıldı |
| Sağlık | Ana API `/health`; özel alarm durumu `/advanced-alarms/status` |
| Middleware | `middleware/api/main.py` → `middleware/services/trading_service.py`; port 8001; ayrı PostgreSQL/Alembic |
| Frontend | `frontend/src/app/`, `frontend/src/components/`, `frontend/src/lib/api/client.ts`, `frontend/src/lib/hooks/`; port 3000 |
| Container girişleri | `scripts/runtime.py`: init-main-db, api, migrate-middleware, middleware |

Ana dashboard `/`; diğer sayfalar `/signals`, `/trades`, `/scanner`, `/health`,
`/settings`, `/chart`, `/research`, `/alarms`, `/ai`, `/calendar`, `/tradingview`, `/login`.
Ayarlar sayfası sunucu/tarayıcı ayarlarının kapsamını açıklar; tarayıcı tercihleri
ilgili ekranlardan düzenlenir. `/alarms` yöneticiye ait kalıcı sunucu kurallarını
yönetir; `/advanced-alarms` API'si 1.000'er fiyat/teknik/izleme listesi alarmı,
çok koşullu ve süresiz kurallar sunar. Ayrı süreç kilidiyle API motoru ve
kalıcı veri takibi tarayıcıdan bağımsız çalışır. Saniyelik tur hedefi, bütün
kural-sembol çarpımını aynı saniyede değerlendirme garantisi değildir; son tur,
veri tazeliği ve kapasite beklemeleri gösterilir. Dört `advanced_alarm_*` tablosu
ve ayrı sınırlı dakika önbelleği kullanılır. Önceki günlük motor `/alarms/legacy`
altındadır; `/alarms` eski API yolu korunur. Eski yerel kurallar
`/alarms/local` sayfası açıkken değerlendirilir ve otomatik taşınmaz.
[Sunucu alarm sözleşmesi](docs/SERVER_ALARMS.md) periyot, hesaplayıcı ve teslim
sınırlarını açıklar; keyfi Pine çalıştırma desteği değildir.
Grafik 26 çizim aracı ve 1m/5m periyot sunar. Çizimler sembol/periyot başına
tarayıcıda saklanır; sunucu alarmı veya emir oluşturmaz.
7 Ekim 15:58 UTC'de API/frontend `c74c1ad` üretime alındı; 15:59 UTC ayrı kabul
geçti. 16:31 UTC'de yalnız API `a835ece` oldu: yavaş herkese açık şirket işlemi
sorgusu hesap kilidini tutmaz; yönetici ve iki araştırma sınırı korunur.
Ardından 17:45 UTC'de API/frontend `e449375` oldu: hacim kalitesi, takvim tarih
parser'ı, özel bellek tanıları ve TEST lease koruması eklendi. Bot `876f3f3`,
middleware/Compose/current `279aa9f` korundu. Beş servis sağlıklı, 15 tablo ve
üç gönderilmiş test olayı korundu. Tam kaynak CI'nin beş işi ve 299 frontend
testi geçti; Sharp 0.35.5/rsvg 2.63.2/vips 8.18.7 native metadata'sı doğrulandı.
Doğal seyrek BIST
mumları doldurulmadan saklanır; yeni boşluk, geçmiş mum revizyonu ve kayıp
karşılaştırma girdisi alarm devamlılığını sıfırlar. Eski önbellek güncel veri
sayılmaz. 4 Ekim'deki 1.619 Python/291 frontend ve 15 tablo/servis/HTTPS kabulünü
7 Ekim dar canlı örneklem ve üç Rapot alarm kategorisinin Telegram kabulü izledi;
tam piyasa kapsamı/gecikmesi ve doğrulanmış hacim hâlâ açık.

`/research` borsapy 0.11.0 katalog/form/tablo/grafik, sanal portföy, replay ve
hesap bağlantılarını yöneticiye sunar. Kişisel dashboard HTTP verileri yöneticiye
özeldir ve `private, no-store` döner; WS ilk mesajla, SSE Bearer başlığıyla
kimlik doğrular. TradingView/EVDS/X kimlikleri sunucuda şifrelenir;
`research_workspaces` yalnız kullanıcı girdilerini tutar. `/chart`, dashboard
ve izleme listelerinde BIST kaynağı Borsapy/TradingView'dur. Günlük veri yükleyici ve
BIST alarmları için `BORSAPY_USE_FOR_BIST` varsayılan true'dur; false eski
sağlayıcıları açıkça seçer. Kimlik/sağlayıcı hatası sessiz kaynak değişimi yapmaz.
Ortak fiyat akışı en fazla 200 etkin sembol, istek başına 50 sembol taşır;
geçmiş metrik işi tek worker, 100 bekleyen iş ve 200 bellek kaydıyla sınırlıdır.
Kripto grafik/alarm ve Binance sembol kimliği korunur; BtcTurk ayrı araştırmadır.
Ekonomik takvim Borsapy/Doviz.com kullanır; TradingView/Finnhub anahtarı istemez.
Canlı piyasa kabulü ertelidir; bağlantı açık olması gecikmesiz fiyat kanıtı değildir.
[Entegrasyon sözleşmesi](docs/BORSAPY_INTEGRATION.md) kapsam ve sınırları açıklar.
4 Ekim 06:21 UTC'de `4b15335` API/frontend üretime alındı; 51 işlem/9 grup, özel GET'ler,
HTTPS/statik dosyalar ve ek araştırma tablosu doğrulandı. TradingView/EVDS/X
bağlantıları bu kabulde henüz tanımlı değildi. Bot/middleware/Compose/current
`279aa9f` korundu; o aşamada gerçek hesap ve piyasa kabulü erteliydi. İmaj/kanıt
kimlikleri ve tamamlanmış iki-imaj temizlik onayı devam planındadır.
Ardından 08:02:14 UTC'de `ab18dc4` API/bot/frontend'e yayımlandı; 08:02:47 UTC
ayrı salt okunur kabul erişim sınırlarını, WS kimliğini, SSR/statik dosyaları ve
11 tablonun değişmeyen şemasını doğruladı. API/bot `BORSAPY_USE_FOR_BIST=true`
ile aynı kaynak imajını kullanır; middleware/Compose/current `279aa9f` korundu.
Bu kabulde TradingView/EVDS/X bağlantıları tanımsızdı; boş alan 804.610.048 bayttı.
09:06 UTC'de `876f3f3` API/bot/frontend'e alındı: TradingView yerel dil
yönlendirmesinde oturumun kaybolmasını sınırlı bir adaptör düzeltir; başarısız
kaydetme/doğrulama sonrası arayüz kayıt durumunu yeniler. 09:08 UTC bağımsız
kabul ve mevcut yönetici ekranından doğrulama, TradingView oturumunun başarılı
olduğunu gösterdi. 1.421 Python ve 256 frontend testi geçti. Beş servis sağlıklı,
11 tablo şeması ve şifreli kimlik kaydı korundu; temizlik/migration yapılmadı.
Bu kabulde boş alan 696.680.448 bayt, sabit rezerv 528 MiB'dir. EVDS/X tanımsız;
canlı fiyat/mum, şirket işlemleri ve alarm/emir kabulü hâlâ ertelidir.

10:08:52 UTC'de yalnız frontend `57aed918` / `sha256:399ab9fa…` imajına geçti.
BIST ana grafik, gösterge panelleri ve araştırma/replay eksenleri ile crosshair
`Europe/Istanbul`, ana kripto grafiği UTC gösterir; kaynak zaman damgalarına ofset eklenmez.
API/bot `876f3f3` / `sha256:a6d0e72e…`, middleware/Compose/current `279aa9f` korundu.
1.487 Python ve 267 frontend testi, exact-source CI'nin beş işi ve iki yayın işi geçti;
üretimde dört SSR sayfası, 19 statik dosya ve üç anonim isteğin 401 yanıtı doğrulandı.
Bu kabulde boş alan 686.026.752 bayt, sabit rezerv 528 MiB'dir. Bu gösterim kabulü gerçek
piyasa verisinin saat/tazelik kabulü değildir; ayrıntılar ve ertelenen işler
[devam planındadır](docs/RAPOT_DEVAM_PLANI.md).

Ardından kullanıcı talebiyle 24 kullanılmayan imaj, dokuz eski kaynak kopyası,
beş yeniden üretilebilir önbellek/build dizini ve 90 kullanılmayan PM2 günlük
dosyası kaldırıldı. Günlüklerin tamamı, sunucu dışında özel bir yedekte bağımsız
olarak doğrulandı. Aktif `279aa9f` kaynağı/current, sekiz aktif veya geri dönüş
imajı, DB'ler, özel ortam/kimlik dosyaları, yedekler ve kabul kanıtları korundu.
Servisler yeniden başlatılmadı; beşi de sağlıklı ve restart sayısı sıfırdı.
10:55:49 UTC kabulünde dört SSR sayfası, 19 statik dosya ve üç anonim 401 kontrolü
geçti; boş alan 7.666.995.200 bayttı. 10:58:08 UTC son envanterinde boş alan
7.666.819.072 bayt, başarısız systemd birimi sıfırdı. Sabit 528 MiB rezerv
değişmedi; kapsam ve kanıtlar [devam planındadır](docs/RAPOT_DEVAM_PLANI.md).

Canonical import ve compatibility listesi [paketleme haritasındadır](docs/PACKAGING_REFACTOR_MAP.md).
`application.scanner.signal_handlers` gerçek uygulamadır; `scanner_side_effects`
eski yola uyumluluk sağlar. Wrapper silmek için kullanım ve tüketici göçü kanıtı
gerekir; [takvim](docs/WRAPPER_DEPRECATION_SCHEDULE.md) otomatik silme emri değildir.

## Geliştirme ortamı ve bağımlılıklar

- Python **3.12** (`.python-version`, `pyproject.toml`); yerelde doğrulanan 3.12.8.
- Node **20.20.2**, npm **10.9.9** (`.nvmrc`, `frontend/package.json`).
- Frontend: Next.js **16.3.8**, React **19.2.3**, TypeScript **5.9.3**, Tailwind
  **4.1.18**, Lightweight Charts **5.1.0**, Zustand **5.0.10**, React Query **5.90.19**.
- Backend: FastAPI/Uvicorn, SQLAlchemy/Pydantic, pandas/NumPy/ta, python-binance,
  isyatirimhisse/yfinance, google-genai, Alembic/psycopg. Telegram alarm teslimi HTTP kullanır.
  `requirements.txt` sürüm aralıklarını ve `requirements-security.txt` güvenlik
  kısıtlarını kullanır; kesin geliştirme/CI çözümü
  `requirements-dev.lock`, araç tanımları `requirements-dev.txt` içindedir.
- `ai_analyst.py` öncelikle `google.genai` kullanır. Eski `google.generativeai`
  fallback kodu kalmıştır; eski SDK güncel zorunlu bağımlılık değildir.
- Lock ortamı `ta` kullanır; `signals.py` isteğe bağlı `pandas_ta` importunu ve
  yokluğunda DataFrame `.ta` uyumluluk katmanını içerir. Ortama paket eklemek
  hesaplama yolunu değiştirebilir; Python/TypeScript/Pine eşdeğerliği varsayılmaz.

Kurulum ve Windows Node alternatifi: [ortam komutları](docs/RAPOT_DEVAM_PLANI.md#geliştirme-ortamı-ve-komutlar).
Repo kökünde seçili .venv ile:

```powershell
.venv/Scripts/python.exe -X utf8 -B -m pytest
uv pip check --python .venv/Scripts/python.exe
# Yalnız ilgili Python dosyalarında lint/format kontrolü:
.venv/Scripts/python.exe -m ruff check <dosyalar>
.venv/Scripts/python.exe -m ruff format --check <dosyalar>
```

`pytest.ini` varsayılan olarak `tests/` ve `middleware/tests/` toplar. Kök
`conftest.py` ortam ayarlarını sentetik değerlerle değiştirir, geçici DB/cache
kullanır, HTTP/socket/curl ağını engeller. Bu izolasyon normal API başlatma
komutlarını veya keyfi native subprocess'leri kapsamaz.

Tam pytest paketindeki `tests/test_strategy_comparison.py` ayrıca Node 20 ve
`frontend` içinde `npm ci` ile kurulmuş TypeScript'i gerektirir. Node PATH'te
değilse `NODE_BINARY` tam yürütücü yolunu seçer. Adaptör yalnız sabit sentetik
fixture ve gerçek gösterge kaynağını okur; ağ/uygulama servisi başlatmaz.
İsteğe bağlı `RAPOT_STRATEGY_REPORT` mutlak JSON yolu ölçüm kanıtını üretir;
CI iki runtime'ı kurar ve raporu artifact olarak saklar.

Seçili Node/npm ile frontend klasöründe:

```powershell
npm ci
npm test
npm run lint -- --no-cache
npm run typecheck -- --incremental false
$env:NEXT_TELEMETRY_DISABLED = '1'
npm run build
npm run test:standalone
```

`test:standalone` önceden build edilmiş çıktıyı yerel HTTP/WS mock'larıyla sınar.
`python -m scripts.ci_quality lint`, Git'in izlediği tüm Python kaynaklarında
Ruff lint/format uygular; middleware ve testler dahildir. Ruff/pre-commit sınırları
iç worktree, ortam/bağımlılık ve üretilmiş klasörleri dışarıda tutar.
Bandit ve pip-audit bulguları açıkça report-only raporlanır; araç hatası, geçersiz
rapor veya eksik kapsam CI'yi başarısız yapar. Yeşil CI sıfır güvenlik bulgusu değildir.
Frontend'de `npm run audit:dependencies` bütün kilitli prod/dev/optional/peer
paketlerini public npm registry üzerinden tarar; her bulgu veya araç/rapor/kapsam
hatası CI'yi başarısız yapar. Ham JSON, lock hash'i ve kapsam manifesti saklanır.
`npm test` bu kontrolün ağsız testlerini içerir. npm 10'un Sharp WASM ortak optional
çocukları için iki `npm ls` extraneous uyarısı lock uyuşmazlığı değildir;
[advisory incelemesi](docs/FRONTEND_DEPENDENCY_SECURITY.md) kapsamı açıklar.
Pip içermeyen uv ortamında bağımlılık kontrolü yukarıdaki `uv pip check` ile yapılır.

P1-G2'nin 20 Eylül üretim kabulünde frontend `bbd9377` / `sha256:e312d7aa…`
imajına geçti; backend/Compose/current `279aa9f` korundu. Sekiz sağlık/SSR GET,
dış HTTPS/RSC ve 12 JS + 1 CSS örneği geçti. Exact imajdaki Linux/musl native
metadata Next16.3.5, Sharp0.35.4, libheif1.23.2 ve libvips8.18.6'yı doğruladı;
bu exploit, görüntü decode veya etkileşimli tarayıcı testi değildir. Taze npm
audit 505/0; sabit 528 MiB disk rezervi korundu. Onaylı üç eski günlük yolundan
ikisi işlem öncesinde yoktu, yalnız kalan bir yedekli dosya kaldırıldı. Ayrıntılı
yetki/kabul ve tamamlanan P3-1 backtest işleri devam planındadır.

## Strateji terminolojisi

- AL/SAT = BUY/SELL; BIST/Kripto piyasa adlarıdır.
- Backend tarama periyotları `1D`, `W-FRI`, `2W-FRI`, `3W-FRI`, `ME`;
  chart/API'deki `1d`, `1wk`, `1h`, `4h` biçimleri aynı arayüz değildir.
- COMBO dört göstergeyi puanlar: MACD, RSI, Williams %R, CCI. `Score=+X/-Y`
  alış/satış puanıdır. Günlük/haftalık AL4–SAT3, diğer tanımlı periyotlar
  AL3–SAT3 kullanır; bilinmeyen periyot fallback'i AL4–SAT4'tür.
- HUNTER **15 göstergenin** dip/tepe koşullarını sayar: RSI, hızlı RSI, CMO,
  BOP, MACD, Williams %R, CCI, Ultimate Oscillator, Bollinger %B, ROC,
  DeMarker, PSY, Z-Score, Keltner %B, RSI(2).
  Günlük/haftalık/iki haftalık dip eşiği 7; üç haftalık/aylık 5; tepe eşiği 10.
  `DipScore=7/7`, **7 gösterge puanı / gerekli 7 puan** demektir; gün sayısı değildir.
  `ActiveIndicators=X/15` kullanılabilir gösterge sayısını ayrıca verir.
  NaN göstergeler puanlanmaz; eşik düşürülmez. RSI puanlardan biridir,
  ayrı zorunlu onay değildir.
- `config.py` eşik tanımları içerse de `signals.py` yalnız MIN_PERIODS'i
  ithal eder; eşikler hesaplayıcı fonksiyonlarda sabittir. Yalnız config
  değiştirerek strateji değiştiği varsayılmaz.
- HUNTER kısa ATR serisi P1-7'de düzeltildi. P3-1'in ilk adımında frontend
  `calculateCombo` geçerli sıfırı korur; eksik, NaN ve sonsuz göstergeler puan
  üretmez. Eşikler, 26 mum koşulu ve AL sonrası SAT önceliği değişmedi. Altı yeni
  regresyonla 105 frontend testi, CI ve imaj yayını geçti. İlk geçişte frontend
  `967f137`, backend/Compose/current `279aa9f` idi. 20 Eylül P1-G2 bağımlılık
  güncellemesiyle üretim frontend'i `bbd9377` oldu; backend/Compose/current
  `279aa9f` kaldı. Yalnız frontend yenilendi.
  Tek günlük temizliği ve uygulama kabulü devam planında ayrı kayıtlardır.
  Hesaplayıcı yeterli sonlu göstergeyle puan üretebilir; yerel alarm son kaydın tüm
  göstergeleri sonlu değilse `unknown` döndürür. P3-1 ikinci adımında özel Pine
  EMA/ATR devam döngüleri yalnız seed sonrasında çalışacak biçimde sınırlandı;
  kaynak alt kümesi sayısal testi TradingView derleyicisi değildir. Güncel 1.091
  satırlık Pine, 21 Eylül'de hash'i doğrulanmış ayrı özel script ile TradingView
  BINANCE:BTCUSDT / standart mum / 1D grafiğinde derlenip çalıştırıldı; skor
  tablosu ve TF OK görüldü. [Kabul kaydı](docs/PINE_RUNTIME_ACCEPTANCE.md)
  gerçek alarm/filtre/testnet kapsamının hâlâ erteli olduğunu açıklar.
  Gerçek Python/TS ölçümünün kapsamı ve
  varsayılan/formül farkları [karşılaştırma belgesinde](docs/STRATEGY_COMPARISON.md).
  Motorları topluca eşitleme kararı verilmedi; yerel backtest kabulü aşağıdadır.

`backtesting_system.py` ayrı CLI'dir; çalışan servis girişleri onu import etmez.
P3-1 üçüncü adımında `Lot.invested` tüm alış giderlerini içerir; komisyon ve kayma
ayrı izlenir. Eski referans tutar üzerinden toplamsal model ve tek en eski lotu
tam satma FIFO sözleşmesi korunur. Nakit + açık maliyet tabanı = başlangıç +
gerçekleşmiş PnL bağıntısı sentetik testlerle doğrulanır. Float/Kahan ve dar
temsil toleransı Decimal defteri değildir;
[muhasebe belgesi](docs/BACKTEST_ACCOUNTING.md) sınırları açıklar.
SVG grafik standart kütüphane ile üretilir; Excel isteğe bağlı openpyxl kullanır.
tqdm yalnız bağımsız paralel runner için gerekir. Muhasebe testleri tek başına
tam CLI kabulü değildir; gerçek fixture CLI kabulü ayrı kaydedilir.

P3-1 dördüncü adımında `BacktestEngine(..., as_of=...)` kapanış anını bir kez
sabitler; açıkça verilen an saat dilimli olmalıdır. `run_single_symbol(...,
data=frame)` sabit günlük OHLCV'yi kopyalayıp doğrular ve sağlayıcıya gitmez.
Start/end dahil işlem günü sınırlarıdır; önceki geçmiş ısınmada korunur.
Önceki kapanmış günlük prefix'in sinyali sonraki mevcut mumun gerçek Open
fiyatında yürütülür. Hem sinyal hem işlem satırı, piyasa takviminde sonraki
gece yarısına ulaşmış olmalıdır; bugünkü Open muhafazakâr biçimde dışlanır.
BIST Close/AOF proxy açılışı ve bilinmeyen `open_quality` reddedilir; yalnız
eksik/None veya `provider` metadata kabul edilir. 120 uygun satır ve ilk sinyal
indeksi60 korunur; en erken işlem indeksi61'dir. Günlük prefix'ten gelişen HTF
politikası değişmez. Paralel worker bir kez veri okur ve ortak `as_of` alır.
[Yürütme sözleşmesi](docs/BACKTEST_EXECUTION.md) kapsamı açıklar.

P3-1 beşinci adımında `run_backtest(..., data_by_symbol=..., costs=...)` tek
piyasanın ortak nakdini artan gün, aynı günde ham sembol metni sırasıyla işler.
COMBO/HUNTER ve sembol içi eylem sırası korunur. Sabit eşleme istenen sembollerle
tam eşleşir, sağlayıcıya dönmez; tüm uygun girdiler ilk işlemden önce doğrulanır.
Her ortak işlem gününün sonunda tek equity kaydı, tüm açık pozisyonları o ana
kadar gözlenen son Close ile fiyatlar. Eksik günlerde fiyat tarihi/eskilik
metadata'sı taşınır; alış fiyatı veya gelecek fiyat fallback'i yoktur. Tek sembol
yolu eski equity sıklığını korur ve başka sembolde açık lot varsa reddeder.
Paralel runner bağımsız sermayeli deneylerdir. Minimum 120 uygun satır kuralı
tarihsel sembol evreni modeli değildir; eskimiş fiyat taşımanın süre sınırı yoktur.
[Ortak portföy sözleşmesi](docs/BACKTEST_PORTFOLIO.md) kapsamı ve sınırları açıklar.

P3-1 son adımında benchmark son NAV/başlangıç nakdini, aynı işlem günlerinin
Open→Close al-tut NAV'ıyla karşılaştırır. Alış maliyeti dahildir; açık pozisyona
varsayımsal satış gideri eklenmez. Tam tarih uçları veya dönem verisi yoksa
benchmark/alpha `None` ve açıklı durum döner; sıfır getiri gibi gösterilmez.
[Benchmark sözleşmesi](docs/BACKTEST_BENCHMARK.md) ayrıntıları açıklar.
`RollingBuyAndHoldAnalysis` tüm değerlendirme dönemini çakışmayan pencerelerle
kapsar; strateji eğitimi/optimizasyonu yapmaz. Eski `WalkForwardAnalysis` yolu
uyumluluk için korunur, kullanılmayan strategy parametresini açıkça bildirir.
[Pencere analizi](docs/BACKTEST_WINDOW_ANALYSIS.md) bağımsız, maliyetli al-tut
deneyleridir. `python -m scripts.backtest_fixture --output-dir <yeni-dizin> --excel`
boş geçici ayar ortamında gerçek COMBO/HUNTER ve JSON/CSV/SVG/XLSX çıktısını sınar;
ağ/sağlayıcı/SQLite/subprocess girişimleri engellenir. [CLI rehberi](docs/BACKTEST_CLI.md)
tekrarlama komutunu ve gerçek piyasa/dış kabul sınırlarını açıklar.

P3-2'de `backup/pre-da7d452-rollback` içindeki beş commit ve 18 frontend dosyası
değerlendirildi; eski kod/belge aktarımı seçilmedi. Güncel tasarım, nullable
sağlık sözleşmesi ve backup ref korunur. [Karar kaydı](docs/BACKUP_BRANCH_REVIEW.md)
parçaların güncel karşılığını açıklar; branch otomatik merge/silme adayı değildir.

## Veri, erişim ve dağıtım

Ana SQLite: `db_session.init_db()` → create_all + uyumlu kolon/index ekleme;
`migrate_db.py` eski veri taşıma aracıdır. Middleware: ayrı modeller ve
`middleware/infra/alembic/` revision zinciri; üretimde migration önce, startup
revision kontrolü sonra gelir. [Migration politikası](docs/DB_MIGRATION_POLICY.md)
iki yolun ayrıntısını ve eski taşıma aracının sınırlarını açıklar.

P2-4, ana SQLite'a yalnız etiketi NULL olmayan kayıtları kapsayan
`idx_signals_special_tag_created(special_tag, created_at)` kısmi indeksini ekler.
Yeni DB'de metadata, mevcut DB'de `init_db()` bu indeksi oluşturur; başlangıç
sırasında disk/WAL alanı bütçelenmelidir. Kod geri dönüşü uyumlu indeksi korur;
üretim verisini geri yüklemez veya indeksi otomatik kaldırmaz. Eşit `created_at`
değerlerinde liste sırası ve LIMIT sınırındaki seçim deterministik değildir.

Ana DB'nin saat dilimsiz UTC sözleşmesi `infrastructure.time.utc_now_naive`
ile korunur: aware UTC saatinden yalnız tzinfo kaldırılır. Yerel saat kullanılmaz;
değişiklik eski satırları dönüştürmez veya API tarih biçimlerini topluca değiştirmez.

Ana API PyJWT ile yalnız HS256 ve zorunlu `exp` kullanır; frontend token'ı yalnız
sekme belleğinde tutar. TestClient için dev-only httpx2, SDK'lar için httpx
korunur; kök test izolasyonu ikisinin de HTTP transport'unu engeller. Ana API'de
kök/health, auth ve API belge yolları dışındaki HTTP yolları admin ister;
dashboard okuması da bu sınırdadır. `/auth/me` kendi JWT kontrolünü korur.
WS beş saniye içinde `{type: "auth", token}` bekler; `authenticated` yanıtından
sonra abonelik başlar. Token URL'ye konmaz; süre dolumu ve çıkış özel veriyi temizler.
Eski Flask sağlık yüzeyi kaldırıldı. Frontend ana API'nin `/health` yanıtını
okur; sağlıklı API, çalışan alarm motoru ve taze piyasa verisini ayrı gösterir.
Özel alarm durumuna erişim yönetici oturumu gerektirir.
Middleware webhook token'ı ve X-Admin-Token yönetim kimliği ana JWT'den ayrıdır.
[README erişim tablosu](README.md#security-notes) ve [middleware rehberi](docs/MIDDLEWARE.md)
güncel sözleşmeyi gösterir. Gizli anahtarlar NEXT_PUBLIC değişkenlerine konmaz.

Üretim yolu Docker Compose 2.24+ ve HTTPS Nginx'tir. API/frontend sürekli
servislerdir; main-init bir defalık iştir. Middleware profili PostgreSQL,
middleware-migrate ve middleware'i ekler. Site alarm motorları ayrı paylaşılan
dosya kilitleriyle tek süreçte çalışır. Kullanılmayan eski PM2/API
launcher dosyaları 21 Eylül repo temizliğinde kaldırıldı; Compose yolu kullanılır.
Host upstream'leri açıkça 127.0.0.1 kullanır; portlar loopback'e bağlıdır.

`.github/workflows/deploy.yml` imaj yayımlar; sunucu deploy'u yapmaz.
`scripts/deploy.ps1` doğrulanmış SHA'yı kontrol edip komutları yazdırır; SSH
çalıştırmaz. [Dağıtım rehberi](docs/DEPLOY.md) ve devam planındaki son kabul
kaydı izlenir. Yalnız belge değişikliği servis restart'ı veya migration gerektirmez.

## Kod stili

Python: Ruff, 100 karakter, çift tırnak, standart/third-party/local import sırası,
fonksiyon imzalarında type hints. TypeScript: functional component + hooks,
Zustand client state, React Query server state, Tailwind utility sınıfları.
Lightweight Charts v5 marker'ları `createSeriesMarkers(series, markers)` ile
oluşturulur; temizlemede `detach()` kullanılır, eski `series.setMarkers` kullanılmaz.
