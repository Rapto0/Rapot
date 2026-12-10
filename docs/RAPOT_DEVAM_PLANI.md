# Rapot Devam Planı

## Kaldığımız nokta

**9 Aralık 2026 — Kurumsal terminal arayüz ve sayfa yükseltmesi (Aşama T1–T4).**
Kullanıcı tüm web sayfalarının ve sayfa içi özelliklerin kurumsal finansal
terminal standartlarına yükseltilmesini, her aşama sonunda yerel doğrulama,
GitHub CI/temiz imaj, üretim yayını ve bağımsız kabul ile ilerlenmesini istedi.
Onaylı kararlar: (1) Ana Sayfa (`/`) ve Grafik (`/chart`) üzerinde arka uçta
bulunan `source=legacy` (`yfinance` / `isyatirimhisse`) yolu varsayılan kapalı
tutularak yalnız kullanıcı açtığında açıkça **`Gecikmeli günlük veri`** etiketiyle
gösterilir, hiçbir ekranda canlı BIST iddiası yapılmaz; (2) küresel `Ctrl+K`
komut paleti eklenmez; (3) arka uç Python kodu değiştirilmeden yalnız ön yüz
(`rapot-frontend-1`) güncellenir, çalışan `rapot-api-1`, dört etkin alarm kuralı,
izleme listeleri ve 15 SQLite tablosu kesintisiz korunur.
- **T1 (Tasarım sistemi, uygulama kabuğu, Ana Sayfa ve Giriş — üretimde):**
  `41fc23fd74fc76b00ff0f72f96bd02008b87bd72` kaynağı **9 Aralık 20:14:59 TSİ**
  itibarıyla canlıya alındı, **20:15:16 TSİ** bağımsız kabulden geçti (`13` SSR
  sayfası, `38` statik dosya, `4` etkin alarm, `15` tablo, `rapot-api-1` kesintisiz).
- **T2 (Gelişmiş Grafik ve RSI Takipçisi — üretimde):**
  `a8b1bdce3efa39019234769d31985f4ab8ae81d0` kaynağı **10 Aralık 13:16:17 TSİ**
  itibarıyla canlıya alındı, **13:16:32 TSİ** bağımsız kabulden geçti (`13` SSR
  sayfası, `38` statik dosya, `4` etkin alarm, `15` tablo, `rapot-api-1` kesintisiz).
- **T3 (Alarm Merkezi ailesi ve İşlem Geçmişi — üretimde):**
  `78d6366fa66507832c35ef49cd65b4733342c1b3` kaynağı **10 Aralık 13:40:34 TSİ**
  itibarıyla canlıya alındı, **13:40:45 TSİ** bağımsız kabulden geçti (`13` SSR
  sayfası, `37` statik dosya, `4` etkin alarm, `15` tablo, `446` olay,
  `rapot-api-1` kesintisiz). `/alarms`, `/alarms/legacy` ve `/alarms/local`
  arasında birleşik sekme geçişi, kural hazırlık ilerleme çubuğu, durum/teslim
  filtreleri, formül korumalı olay CSV dışa aktarma ve `/trades` sayfasında
  piyasa/yön/sembol filtreleme, çoklu sıralama, kârlı/zararlı satır özeti ile
  CSV dışa aktarma canlıdadır.
- **T4 (AI Laboratuvarı, Araştırma, Takvim, Sistem Sağlığı, Ayarlar ve Belgeler — üretimde):**
  `92d4aada487ff95ad9f416cfd6ba152b1697bf3e` kaynağı **10 Aralık 18:17:16 TSİ**
  itibarıyla canlıya alındı, **18:17:29 TSİ** bağımsız kabulden geçti (`13` SSR
  sayfası, `39` statik dosya, `4` etkin alarm, `15` tablo, `443` olay,
  `rapot-api-1` kesintisiz). `/ai` ekranında hızlı sembol çipleri, görsel güven
  barı (`0–100`), Markdown/JSON rapor kopyalama ve indirme, doğrudan Grafik/Alarm
  bağlantıları, arşiv arama ve görünüm filtreleri ile `StrategyInspectorPanel`
  Türkçe tipografi düzeltmesi ve 5 periyotluk gösterge matrisi CSV dışa aktarma;
  `/research` ekranında KPI şeridi, işlem filtresi, yapılandırılmış parametre
  tablosu ve JSON arşiv dışa aktarma; `/calendar` ekranında ağ sorgusu (`useQuery`)
  kullanmadan canlı BIST/küresel borsa seans matrisi, UTC mum kapanış geri sayım
  çubukları ve 2026 BIST resmî tatil takvimi; `/health` ekranında 4’lü veri/oturum
  matrisi, hata/uyarı/bilgi sayaçları ve `.log` dışa aktarma; `/settings` ekranında
  oturum güvenlik mimarisi kartı, modül kısayolları ve `rapot.chart.drawings.v1`
  dahil 5 yerel depolama anahtarının yönetimi canlıdadır.

**7 Aralık 2026 — Borsapy kaldırma kararı.** Kullanıcı, Said Sürücü’nün
Borsapy paketinin ve bağlı veri toplama yollarının kaldırılmasını istedi.
Değişiklik paket ve alt bağımlılıklarını, bağlantı ekranını, veri uçlarını,
arka plan işlerini ve eski imaj yapım yolunu kaldırır. Bağımsız Binance
fiyatı, mumları ve standart kripto alarmları kullanılabilir. BIST canlı
fiyat/mumları, bu kaynağa bağlı göstergeler ve takvim kaynak bekler.
İzleme listeleri, dört etkin alarm ve 482 olay korundu. Kayıtlı araştırmalar
sahibine salt okunur gösterilir. Kaynak `638b043` temiz imajlarla üretimde.
Kullanıcının sonraki talimatıyla şifreli bağlantı kaydı, Borsapy içeren eski
imajlar ve doğrulanmış eski dağıtım kaynakları sunucudan silindi.
Veritabanı yedekleri kullanılabilir. [Üretim kabulü](#son-üretim-ve-yayın-kanıtları)


**7 Aralık 2026.** Kullanıcı TradingView grafiklerinde hesap dondurma uyarısı
bildirdi. Rapot’un TradingView erişimi **17:47:14 TSİ** itibarıyla kapalı.
Dört etkin BIST alarmının ayarları ve 482 olay kaydı korundu. Alarmlar veri
bekliyor. [Hesap olayı ve sunucu doğrulaması](#son-üretim-ve-yayın-kanıtları)

**3 Aralık 2026.** Takipçi API’si `a1bf5f84` BIST kapanışından sonra
yayımlandı ve bağımsız kabul geçti. Dört etkin alarm, 471 olay ve 15 tablo
doğrulandı. Kapalı seans tarayıcı ölçümü aşağıda kayıtlı.

Borsapy dönemine ait ölçüm işleri geçmiş karşılaştırma olarak kayıtlıdır. Yeni açık seans Takipçi ölçümü ve dört BIST alarmının canlı veri kabulü, izinli
BIST veri erişimi bulunana kadar bekliyor. Kullanıcının mevcut VPS ile ve yeni
ücretli veri paketi almadan ilerleme kararı geçerli.
[İş sırası](#sıradaki-işler-ve-ertelenen-kabul) · [Son yayın](#son-üretim-ve-yayın-kanıtları)

| Önceki gözlem | 28 Kasım sonucu |
|---|---|
| Ekran yanıtı | 13 sayfada üçer dış HTTPS örneğinin sayfa bazlı medyanları 0,282–0,365 sn. Ölçüm HTTP başlıklarına kadar. |
| Takipçi | Hafta sonu ilk gözlemde 400 hücre hazırlanıyordu. Sonraki gözlemde 394/400 hücre sayısaldı, 384’ü son kayıttı. İlk kullanılabilir tablo süresi ve canlı kapsama açık. |
| Grafik | THYAO’da ilk 160 mum çizildi. 1.000 mumluk geçmiş bu kısa gözlemde tamamlanmadı. 27 Kasım’da ayrı oturumda 1.000 mum görüldü. |
| Alarm Merkezi | Hafta sonu dört kuralın her birinde 631 sembol kontrol edildi, 0/631 hazırdı. İki kural ilk canlı fiyatı, iki kural güncel RSI verisini bekliyordu. |
| VPS | 1 vCPU, 957 MiB RAM. 11:46 TSİ’de 30 saniyelik kapalı seans örneğinde CPU %8,31–64,77, kullanılabilir RAM 245,7–249,1 MiB, swap kullanımı 415,7 MiB ve 65 sayfa giriş/923 sayfa çıkış görüldü. Yayın kabulünde 3,12 GiB boş disk vardı. |

## Sıradaki işler ve ertelenen kabul

| Aşama | Durum | Kapsam | Kabul ölçütü |
|---|---|---|---|
| T1 | **Tamamlandı · 9 Aralık 20:15:16 TSİ** | Tasarım sistemi (`globals.css`, UI bileşenleri), gruplu yan/mobil menü, üst bilgi çubuğu, Ana Sayfa (`/`) `Gecikmeli günlük veri` anahtarı + hızlı sembol çipleri ve Giriş (`/login`) yükseltmesi. | `41fc23f` üretimde (`sha256:c2e7d50c...`), 13 sayfa, 38 statik dosya, 5 CI işi (`48355759991`), temiz imaj (`48357495730`) ve bağımsız kabul geçti. |
| T2 | **Tamamlandı · 10 Aralık 13:16:32 TSİ** | Gelişmiş Grafik (`/chart`) isteğe bağlı gecikmeli BIST günlük mumları + OHLCV telemetri şeridi ve Takipçi (`/scanner`) KPI özeti + RSI ısı haritası hücreleri + satır aksiyonları. | `a8b1bdc` üretimde (`sha256:0a0c0901...`), 13 sayfa, 38 statik dosya, 5 CI işi (`48520312430`), temiz imaj (`48520419458`) ve bağımsız kabul geçti. |
| T3 | **Tamamlandı · 10 Aralık 13:40:45 TSİ** | Alarm Merkezi (`/alarms`, `/alarms/legacy`, `/alarms/local`) sekme birliği, kural hazırlık çubuğu, durum filtreleri + olay CSV dışa aktarma ve İşlem Geçmişi (`/trades`) arama/filtre/sıralama + CSV dışa aktarma. | `78d6366` üretimde (`sha256:3deb1214...`), 13 sayfa, 37 statik dosya, 5 CI işi (`48524392696`), temiz imaj (`48524478273`) ve bağımsız kabul geçti. |
| T4 | **Tamamlandı · 10 Aralık 18:17:29 TSİ** | AI (`/ai`) Türkçe tipografi + rapor kopyalama/indirme + 5 periyot CSV matrisi, Araştırma (`/research`) parametre tablosu + JSON dışa aktarma, Takvim (`/calendar`) canlı seans ve mum kapanış panosu, Sistem Sağlığı (`/health`) veri matrisi + log indirme, Ayarlar (`/settings`) güvenlik ve yerel depolama özeti + belge güncellemesi. | `92d4aad` üretimde (`sha256:3b36080c...`), 13 sayfa, 39 statik dosya, 5 CI işi (`48574491324`), temiz imaj (`48574558015`) ve bağımsız kabul geçti. |

| Sıra | Durum | İş | Kabul ve sonraki karar |
|---|---|---|---|
| 0 | **Tamamlandı · 18:50:54 TSİ** | Borsapy entegrasyonunu yayımdan kaldır ve eski bileşenleri temizle. | Şifreli kayıt, 23 eski imaj ve eski dağıtım kaynakları silindi. Binance ve veritabanı doğrulandı. |
| 1 | **API yayımlandı · BIST veri erişimi bekliyor** | Takipçi’nin yakın zamanda hazırladığı RSI hesabını yeniden kullan. Ortak bellekteki mumları ağ isteğinden önce işle. | Bağımsız kabul ve kapanış sonrası tarayıcı ölçümü tamam. Açık seansta ilk sayısal RSI, ilk güncel RSI ve geri dönüş ayrı ölçülür. |
| 2 | **Kısmi · iki açık seans örneği** | Açılış, gün ortası ve kapanışta aynı VPS ve mevcut veri hattını ölç. | Tarayıcı süreleri, dört alarmın hazır kapsamı, gerçek veri yaşı, CPU, swap ve kuyruk birlikte kayda girer. Hazır tabloda p95 hedefi 2 sn. |
| 3 | **Abonelik planı ve beş CI işi geçti · taslak** | Hazır satırları ve periyotları önce göster. Abonelik planındaki tekrarı azalt. Kullanıcı hazırlığı ile canlı alarm işi arasındaki kuyruk yaşını ölç. | Sınırlı iş ve mevcut istek bütçesiyle ilk sayısal değer, ilk anlamlı kapsama ve tamamlanma süreleri ayrı iyileşir. Gerçek eksikler gerekçesiyle kalır. |
| 4 | **Ölçüme bağlı** | Aynı VPS’te en çok işlemci alan yinelenen işi azalt. | Aynı dört kural ve benzer seans penceresinde CPU p95, swap, kuyruk ve gecikme karşılaştırılır. Kuralların sonuçları ve teslim sırası korunur. |

### 1. Açık seans ölçümü

- Açılış, gün ortası ve kapanış boyunca aynı sürüm ve mevcut kurallarla ölç.
  İlk kayıt için tarih, TSİ aralığı, API/frontend SHA, piyasa durumu ve ölçüm
  kapsamı yazılır. Gözlem eldeki akış, sağlık sayaçları ve normal ekran
  açılışlarıyla yürür. Mevcut sağlayıcı bütçesi ve alarm önceliği korunur.
- **Takipçi** için ilk HTTP yanıtı, ilk fiyat, ilk sayısal RSI, ilk kullanılabilir
  tablo ve sayısal/güncel kapsamı ayrı kaydet. Varsayılan 25 × 16 tablo, ikinci
  sayfa, filtreli liste, BIST/kripto ve iki sekmeyi dene. İlk ziyaret ile
  hazır kaydı olan tekrar ziyareti ayır. Hazır kayıtta hedef **p95 ≤ 2 sn**.
  `rapot.rsi.*` ölçümü kapsam açılışından başlar ve ilk fiyat ile ilk sayısal
  değeri işaretler. Gezinme başlangıcını ve o andaki doluluk oranını ayrıca kaydet.
- **Ana Sayfa ve Grafik** için ilk kaynak zamanlı fiyatı, ilk mum çizimini ve
  seçilen sembolde 1.000 mumluk geçmişin sonucunu ayrı ölç. BIST’te THYAO,
  kriptoda BTCUSDT ile başla. İlk açılış, tekrar ziyaret ve sembol değişimini
  ayrı kaydet. Zaman aşımını ve eldeki mumların korunup korunmadığını yaz.
- **Dört mevcut alarm ve Sistem Sağlığı** için kural başına toplam, kontrol
  edilen ve hazır sembolleri kaydet. Bekleme gerekçelerini ayır. Mümkün olan
  doğal olaylarda kaynak → sunucu, sunucu → değerlendirme/olay kaydı,
  olay → Telegram API kabulü ve olay → Alarm Merkezi gecikmesini ayrı ölç.
  Doğal tetik yoksa teslim süresini ölçülemedi olarak kaydet. Telegram
  API kabulü ile cihazda görülen teslim farklı ölçümlerdir.
- Aynı pencerede **CPU p95, kullanılabilir RAM, swap I/O, disk büyümesi, kuyruk
  ve taşma, sağlayıcı ret ve yeniden bağlantı** ölçülür. Sonuçta örnek sayısı,
  süre aralığı, medyan/p95 ve zaman aşımı/eksik örnekler birlikte yazılır.
  Tek gözlemle tam seans kapasitesi kararı verilmez.
- Bir sonraki çalışma sonunda şu kayıt doldurulur. **Tarih ve seans · sürümler ·
  senaryo ve örnek sayısı · medyan/p95 ve kapsam · bekleme nedeni · kanıt
  bağlantısı · karar ve sonraki adım.** Bu kayıt tamamlandığında yukarıdaki
  sıra tablosu güncellenir. [Takipçi ölçüm kodu](../frontend/src/components/scanner/rsi-tracker.tsx) ·
  [BIST işlem saatleri](https://www.borsaistanbul.com/en/trading-hours) ·
  [Sunucu alarm sözleşmesi](SERVER_ALARMS.md)

#### 1 Aralık açık seans ölçüm kaydı

**16:14–16:24 TSİ.** API `fbdbaa4a`, frontend `d99c677`,
Compose/current `21e39512`. Dört servis sağlıklı ve restart sayaçları sıfır.
Öğleden sonra örneklemi kaydedildi. Açılış, gün ortası ve kapanışın eşzamanlı
ekran/kaynak ölçümü ile açılış p95’i açık.

| Ölçüm | Sonuç ve sınır |
|---|---|
| Takipçi | İlk mevcut sekme gözlemi 0/400, sonraki 316/400. Tekrar yüklemede ilk fiyat 1,14 sn ve ilk sayısal RSI 1,83 sn. İkinci sayfada fiyat 0,37 sn’de geldi, 17,7 sn sonra RSI 0/400’dü. Kayıtlı BIST listesinde 316/400 sayısal, 109 güncel görüldü. İki sekmede BIST tekrar okuması 1,42 sn’de 316 son kayıt gösterdi. Kripto tüm sembollerde ilk fiyat 2,16 sn, 12 sn’de 0/400 ve yaklaşık 26 sn’de 11/400 RSI. Canlı RSI filtresi BIST son kayıtlarını eşleşmeye almadı. Süreler tekil tarayıcı gözlemleridir. |
| Ana Sayfa ve Grafik | Ana Sayfa BIST için 4,39 sn’lik gözlemde 4/4 fiyat gösterdi. THYAO’da ilk 160 mum 13,73 sn’ye, 1.000 mum 16,23 sn’ye kadar görüldü. BTCUSDT’de 1.000 mum 6,47 sn’de görüldü. Bunlar tarayıcıdan tespit süreleri. |
| Kapsam ve kaynak zamanı | 16 API okumasında 631 aboneliğin 463–484’ü taze, canlı kuyruk 3–102, taşma ve yeniden bağlantı sıfır. Üç kapsama kesitinde taze son fiyatlar için kaynak zamanı → sunucu alımı medyanı 0,81–0,85 sn ve p95’i 1,97–2,10 sn. Yalnız taze kayıtlar ve son gözlemler kapsandı. |
| Dört kural ve bildirim | İki standart RSI kuralının 631 sembolü kontrol eden turlarında 294–356 ve 298–328 hazır üye görüldü. İki özel gösterge kuralında örneklenen turlar kısmiydi ve son bekleme nedeni eski fiyat oldu. Sabah açılışından ölçüm anına kadarki 39 doğal BIST olayının tamamı `sent`. Girdi → olay kaydı medyanı 9,25 ms, p95’i 179,48 ms. Canlı ölçüm penceresinde yeni olay oluşmadı. Olaydan Telegram kabulüne ve ekrana gecikme ölçülmedi. |
| VPS | 32 beş saniyelik örnekte CPU medyanı %65,51, p95’i %99,60, 6 örnekte en az %90. RAM 183,86–273,64 MiB kullanılabilir, 25.569 swap sayfa girişi ve 5.970 çıkışı, yaklaşık 3,30 GiB boş disk. Ayrı 80 sn ölçümde API ana süreci ortalama %40,76 CPU kullandı. İlk 16 kayıtta API okuyucusunun hatası giderildi. Bu 16 kayıt yalnız host ölçümünde kullanıldı. |

Gözlem, 25 satır ilk sayfada hazır değer gösteriminin yararını ve yeni
kapsamın hazırlanmasındaki beklemeyi birlikte doğruluyor. Sunucu baskısı
kesikli. Tam seans boyunca darboğazın hangi süreç ve kuyrukta oluştuğu açık.
Sağlık API’sindeki en eski kaynak saati, taze fiyatların gecikme dağılımından
ayrı izlenecek. Kanıtlar yerel `runtime-data/20261201-bist-session/` altında.

#### 2 Aralık sabah ölçümü

**10:39–10:41 TSİ.** Üretim API `fbdbaa4a`, frontend `d99c677`.
BIST açıktı ve dört kural etkindi. Hazır API imajı kapanış sonrasını bekliyor.

| Ölçüm | Sonuç |
|---|---|
| Takipçi ilk ziyaret | Saat 10:42 civarında yeniden yüklemede fiyat 0,86 sn, ilk sayısal RSI 1,07 sn. O anda 378/400 sayısal hücrenin 368’i son kayıttı. İkinci sayfada fiyat 0,25 sn, 13 saniyede 0/400 sayısal RSI. Daha uzun ikinci denemede ikinci sayfanın ilk RSI’ı 20,85 sn’de görüldü. 34. saniyede 40/400 sayısal ve 15 güncel hücre vardı. |
| Takipçi geri dönüş | Tarayıcının sorgu belleği içindeki dönüşte 378 sayısal değer 0,14 sn’de göründü. İkinci sayfada 34 saniye geçirilen ayrı denemede ilk sayfanın 394 son kaydı 0,54 sn’de döndü. Dönüşten sonraki 26 saniyede ilk sayfada güncel RSI görülmedi. |
| Dört kural ve veri akışı | 631 aboneliğin 476–519’unda taze fiyat, canlı kuyrukta 8–31 iş vardı. Taşma ve yeniden bağlantı sıfır. Standart RSI kurallarından birinin 631 üyeyi kontrol ettiği örneklerde 324–333 üye hazırdı. O sabah görülen sekiz doğal BIST olayının tamamı `sent`, biri ölçüm sırasında oluştu. Son teslim sayacı 496 `sent`, sıfır bekleyen ve sıfır hataydı. |
| VPS | Sekiz beş saniyelik örnekte CPU %36,55–93,79, medyan %57,43. Kullanılabilir RAM 220,46–258,48 MiB. Örneklerde 80 swap sayfa girişi ve sıfır çıkış kaydedildi. |

İkinci sayfanın ilk RSI beklemesi yeniden gözlendi. Yeni sürümde ilk ziyaret,
tarayıcı belleği dışındaki geri dönüş ve tamamlanma ayrı ölçülecek. İlk sayfanın
yeniden kullanım ölçümünde, ikinci sayfada 30–45 saniye kalıp aynı sekmede geri
dön. Bu süre tarayıcının 20 saniyelik belleğini aşar ve sunucunun 150 saniyelik
saklama süresine sığar. Ham örnekler yerel
`runtime-data/20261202-live-review/` altında.

#### 3 Aralık kapanış sonrası Takipçi ölçümü

**23:13–23:15 TSİ.** API `a1bf5f84`, frontend `d99c677`. Aynı tarayıcı
sekmesinde 25 × 16 BIST tablosunda bir kez ölçüldü.

| İşlem | İlk fiyat | İlk sayısal RSI | Gözlem |
|---|---:|---:|---|
| Birinci sayfayı yenileme | 0,88 sn | 1,18 sn | İlk anda 1/400 sayısal, ikinci sayfaya geçmeden önce 8/400. |
| İkinci sayfaya geçiş | 0,18 sn | 35 sn içinde görülmedi | 25 fiyat ve 0/400 sayısal RSI. |
| 42,39 sn sonra birinci sayfaya dönüş | 0,11 sn | 0,31 sn | İlk anda 48/400, 25 sn sonra 66/400 sayısal. Tarayıcının 20 sn’lik sorgu belleği aşılmıştı. |

Açık seanstaki ilk güncel RSI, alarm değerlendirmesi ve p95 bu ölçümde
değerlendirilmedi. İkinci sayfanın geçmiş hazırlığı açık iş. Ham tarayıcı
kanıtı `runtime-data/20261201-tracker-reuse/postclose-browser-20261203.json`.

### Mevcut kaynaklarla iyileştirme

- **Takipçi, 3 Aralık’ta yayımlandı.** Daha önce hazırlanmış en fazla bir sayfalık
  kompakt RSI başlangıcı, aktif kapsamdan çıktıktan sonra 150 saniye bellekte
  yeniden kullanılabilir. Geçerli sağlayıcı nesli ve güncel mum çifti tekrar
  doğrulanır. Geri dönen sayfanın en son mum değeri yeni, geçerli fiyat
  gözlenince canlı RSI’a geçer. Eksik verili bir satırın ağ isteğinden önce,
  diğer satırlarda ortak belleğe alınmış geçerli geçmiş kullanılır. Canlı
  kapsam 25 sembol, aynı geçmiş turu aralığı ve aynı sağlayıcı bütçesiyle çalışır.
  Yerelde 2.498 test geçti, bir isteğe bağlı performans testi atlandı.
  Strateji karşılaştırması proje Node 20 ortamında ayrıca doğrulandı.
  [Takipçi hesap durumu](../application/services/rsi_tracker.py) ·
  [Kapsam dönüşü testleri](../tests/test_rsi_tracker_batch.py)
- **İlk ziyaret.** Fiyat ilk bağımsız veri olarak görünür. Hazır kayıtlar
  periyot periyot gösterilir. İlk yüklenecek RSI için ek bağlantı açmadan
  ortak geçmiş ve standart periyotlar önce değerlendirilir. Kuyruk yaşı ve
  bekleme nedeni ölçülür. Tamamen yeni bir sembol ve periyotta ilk sayı
  geçerli mumların gelmesine bağlıdır.
- **BIST sayfa değişiminde abonelik planı, ayrı dalda hazır.** Alarmların
  zaten bağlantı yeri olan payları, toplam kapasiteye sığdığında tek adımda
  planlanıyor. Yeni üyeler ve kapasiteyi aşan istekler mevcut sırayla tek tek
  değerlendiriliyor. 631 alarm sembolü ve 25 × 16 Takipçi hücresiyle 12 yerel
  geçişte planlayıcı çağrısı 26’dan 2’ye, toplam planlama medyanı 285,60’tan
  57,19 ms’ye indi. 585 hedefli test, kapasiteye sığmayan istek sırası ve alarm
  yerleşimi dahil geçti. 540 yapay kapasite karşılaştırmasında aynı yerleşim ve
  kabul kararları elde edildi. Bu süre sunucu içindeki hesaplamaya ait. İlk RSI
  gecikmesi ve alarm kuyruğu üretim kabulünde ayrı ölçülecek. Ayrı aday
  imajı, 3 Aralık API yayınının açık seans ölçümünden sonra ele alınacak.
  Yerel ölçüm `runtime-data/20261202-live-review/tracker-plan-before-after.json`
  altında. Tam yerel tur 2.500 geçti ve isteğe bağlı performans testi atlandı.
  [Taslak PR](https://github.com/Rapto0/Rapot/pull/20)
- **Temiz derleme düzeltmesi, aynı taslak PR’da.** İlk GitHub turunda PyPI
  dizininde `tradingview-screener==3.2.2` bulunamadı. CI ve temiz Docker
  derlemesi, kilit sürümünü değiştirmeden resmî wheel adresini SHA-256 ile
  kullanıyor. PyPI denetiminde 124 sabit paket, OSV denetiminde bu bir paket
  doğrulandı. 107 yerel CI ve dağıtım testi geçti. Ardından ön yüz denetimindeki
  yedi bulgunun ortak `minimatch` düğümü `11.0.8` ile yamalandı. Temiz Node
  20 ortamında iki parser uyumluluk testi geçti. GitHub’da 356 ön yüz testi,
  derleme ve 470 paketlik sıfır bulgulu denetim geçti. Taslak dalın son CI
  turunda beş iş ve 2.501 Python testi geçti, isteğe bağlı performans testi
  atlandı. Linux API ve ön yüz imajları, bağımsız başlatma,
  geçici PostgreSQL şema geçişi ve standalone sunumu doğrulandı.
  [İlk CI](https://github.com/Rapto0/Rapot/actions/runs/46837351553) ·
  [Python düzeltmesinin CI turu](https://github.com/Rapto0/Rapot/actions/runs/46838332253) ·
  [Son CI](https://github.com/Rapto0/Rapot/actions/runs/46839190732)
- **API ve alarm motoru.** Ölçümde pahalı çıkarsa sembol kataloğundaki tekrar
  eden REST okumalarını kısa süre paylaş ve ağ beklemesini API olay
  döngüsünden ayır. Dört mevcut alarmın taze girdileri ve sağlayıcı bütçesi
  önceliklidir. Aynı hesap girdisi tekrarlanıyorsa mevcut hesap paylaşımı
  genişletilir. Farklı fiyat olaylarının sırası ve alarmın eşik geçişleri
  korunur. Sağlık ekranında en eski kaynak zamanı ile taze akış gecikmesi
  ayrı değerlendirilir.
- **Kapsam.** 631 × 16 seri talebi mevcut bağlantı kapasitesini aşar.
  Aşama 4.2’nin disk tabanlı kapanış pilotu ve ücretli kaynak araştırması
  aktif sıradan çıkarıldı. Kaynak seçenekleri, pilot sözleşmesi ve geçmiş
  ölçümler [önceki plan sürümünde](https://github.com/Rapto0/Rapot/blob/723e67c/docs/RAPOT_DEVAM_PLANI.md).

### İkincil ve ertelenen işler

- **Python paket güncellemesi, ayrı dalda doğrulandı.** 1 Aralık CI taramasındaki 73 ham
  bulgu kaydının 37’si üretim API’sinde yüklü sekiz pakete, 36’sı iki
  geliştirme aracına aitti. Yama adayları aynı Python 3.12.8 için ayrı ortamda
  hazırlandı. API bağımlılıkları Linux hedefi için, geliştirme bağımlılıkları
  Windows için çözümlendi. Yeni taramada Linux API listesindeki 110 dağıtımdan
  109’u, Windows geliştirme listesindeki 125 dağıtımdan 124’ü eşleşen bildirim
  vermedi. İki listede de PyPI’den taranamayan `tradingview-screener@3.2.2`
  resmî dosya adresinden SHA-256 doğrulanarak alındı ve OSV’de ayrıca sorgulandı.
  OSV eşleşme döndürmedi. Temiz Windows Python 3.12.8 kurulumunda 125 paketin
  uyumluluk kontrolü ve ilk 332 test geçti. Ardından 13 kilit sürümü ayrı
  dalda güncellendi. Linux çözümlemesi 110 API ve 125 geliştirme paketiyle
  doğrulandı. 441 hedefli test geçti. Katı paket taramasında 124 PyPI ve bir
  OSV paketi bilinen bildirimle eşleşmedi. Tarihsel eklemeli imajın sürüm
  doğrulaması kendi bağımlılık kayıtlarıyla sürüyor. 3 Aralık API yayını eski
  Python paket sürümlerini içeriyor. Yama dalının ayrıca temiz Linux imajı ve CI
  kabulü gerekiyor. Yerel kanıtlar `runtime-data/20261202-live-review/` altında.
  [Python yama dalı](https://github.com/Rapto0/Rapot/tree/codex/rapot-python-patches) ·
  [İlk CI taraması](https://github.com/Rapto0/Rapot/actions/runs/46663032410#artifacts) ·
  [Resmî paket dosyası ve hash](https://pypi.org/project/tradingview-screener/3.2.2/#files)
- Resmî 2027 BIST takvimi teyit edilince tatil ve yarım gün kuralları güncellenir.
  Araştırma/Takvim’de kullanılan sağlayıcıların gerçek yanıt süreleri ve hata
  durumları ayrıca denenir. Gerçek ücretli AI çağrısı ilgili kullanım ve bütçe
  kapsamında ele alınır. [BIST tatil takvimi](https://borsaistanbul.com/resmi-tatil-gunleri) ·
  [Borsapy entegrasyonu](BORSAPY_INTEGRATION.md)
- Ekim’deki 3.000 canlı kural denemesi kaynak ön kontrolünde başlayamadı.
  İlk öncelik mevcut dört kuralın tam seans kabulüdür. Mum hacmi ve bazı
  takvim olaylarının kaynak saat dilimi sınırlamaları ilgili kayıtlarda durur.
  Doğrulanmamış hacim eksik gösterilir.
  [Tam seans ve yük kaydı](FULL_SESSION_ACCEPTANCE_2026-10-08.md) ·
  [Dar canlı piyasa kabulü](LIVE_MARKET_ACCEPTANCE_2026-10-07.md)
- Gerçek TradingView webhook teslimi, Pine çalışma zamanı matrisi ve
  Binance testnet/gerçek emir kabulü ertelidir. Dış kabul, kullanıcı yeniden
  seçtiğinde ayrı test kapsamı ve DB ile ele alınır. Middleware DRY_RUN ve
  reconciliation REPORT_ONLY kullanır. DRY_RUN’da geçerli webhook simülasyon
  kaydı yazabilir. [Pine sözleşmesi](PINE_CONTRACT.md) · [Middleware](MIDDLEWARE.md)

## Kapsam ve yetki kaydı

- Çalışma sırası **incele → düzelt → doğrula → planı güncelle**. Mevcut
  geliştirme, doğrulama, commit/push ve uygun zamanda doğrulanmış yayın
  yetkisi geçerlidir. Otomatik takip önceki kullanıcı talimatıyla kapalıdır.
  Bir sonraki seans ölçümü elle yürütülür.
- Kullanıcının 1 Aralık kararıyla ücretli veri paketi ve VPS yükseltmesi kapsam
  dışıdır. Yeni dış kabul veya bildirim/emir testi ayrı kullanıcı kararıdır.
  Önceki bakım ve temizlik onayları kayıttaki
  adaylara özeldir. Çalışan servisler, mevcut kurallar/listeler, veritabanları,
  özel dosyalar, yedek ve geri dönüş imajları korunur.
- Üretim yayını öncesi exact SHA CI, taze kapasite ve bağımsız yedek kontrolü.
  Mevcut **528 MiB** sabit disk rezervi ayrıca hesaplanır. Anahtar, token,
  `.env` ve gerçek DB’ler Git dışında kalır. Kaynak testi, üretim yayını ve
  canlı kabul ayrı kaydedilir. [Çalışma rehberi](../AGENTS.md) · [Dağıtım](DEPLOY.md)

## Son üretim ve yayın kanıtları

**10 Aralık Kurumsal Terminal Aşama 4 (`T4`) yalnız arayüz yayını.** Ön yüz
`92d4aada487ff95ad9f416cfd6ba152b1697bf3e` (`ghcr.io/rapto0/rapot/frontend@sha256:3b36080c542b730a8b0d0344b4e30bfb9b41e019560638cf9c35e5d7ebc7fb78`)
**18:17:16 TSİ** itibarıyla canlıya alındı, **18:17:29 TSİ** ayrı kabulden geçti.
`rapot-api-1` (`638b043`), `rapot-middleware-1`, `rapot-postgres-1`, dört etkin
alarm kuralı, 15 SQLite tablosu ve 443 olay kesintisiz korundu (`api_restarted: false`).
1.150.976 baytlık taze SQLite yedeği bağımsız olarak geri yüklendi (`8787bbe1...`).
13 SSR sayfası, `/signals` yönlendirmesi, `/api/health`, beş anonim 401 ve 39
statik dosya (`1.396.821` bayt) doğrulandı; 470 npm düğümünde sıfır güvenlik bulgusu görüldü.
Boş disk ~4,71 GiB (`5.056.212.992` bayt); yayın makbuzu SHA-256
`042bcf3559043ab7372e074084f765b4f7bc60a0a2895b8e3af969b0ee81afbf`.
[GitHub CI](https://github.com/Rapto0/Rapot/actions/runs/48574491324) ·
[Temiz imaj yayını](https://github.com/Rapto0/Rapot/actions/runs/48574558015)

**10 Aralık Kurumsal Terminal Aşama 3 (`T3`) yalnız arayüz yayını.** Ön yüz
`78d6366fa66507832c35ef49cd65b4733342c1b3` (`ghcr.io/rapto0/rapot/frontend@sha256:3deb12142750c1d1fcbbfff27c84034d67a26a25496560713c0b08e96c4cd9c2`)
**13:40:34 TSİ** itibarıyla canlıya alındı, **13:40:45 TSİ** ayrı kabulden geçti.
`rapot-api-1` (`638b043`), `rapot-middleware-1`, `rapot-postgres-1`, dört etkin
alarm kuralı, 15 SQLite tablosu ve 446 olay kesintisiz korundu (`api_restarted: false`).
1.155.072 baytlık taze SQLite yedeği bağımsız olarak geri yüklendi (`e0fa12f9...`).
13 SSR sayfası, `/signals` yönlendirmesi, `/api/health`, beş anonim 401 ve 37
statik dosya (`1.345.509` bayt) doğrulandı; 470 npm düğümünde sıfır güvenlik bulgusu görüldü.
Boş disk ~4,81 GiB (`5.161.680.896` bayt); yayın makbuzu SHA-256
`f1b4c683676a631a6704148d1f7fbd618fe251dd446934e0a6fd56ef00e89e84`.
[GitHub CI](https://github.com/Rapto0/Rapot/actions/runs/48524392696) ·
[Temiz imaj yayını](https://github.com/Rapto0/Rapot/actions/runs/48524478273)

**10 Aralık Kurumsal Terminal Aşama 2 (`T2`) yalnız arayüz yayını.** Ön yüz
`a8b1bdce3efa39019234769d31985f4ab8ae81d0` (`ghcr.io/rapto0/rapot/frontend@sha256:0a0c090139fe5ce732e765276f48525a0d9d2900b533516ffab7e8d378a3d7e1`)
**13:16:17 TSİ** itibarıyla canlıya alındı, **13:16:32 TSİ** ayrı kabulden geçti.
`rapot-api-1` (`638b043`), `rapot-middleware-1`, `rapot-postgres-1`, dört etkin
alarm kuralı, 15 SQLite tablosu ve 447 olay kesintisiz korundu (`api_restarted: false`).
1.155.072 baytlık taze SQLite yedeği bağımsız olarak geri yüklendi (`40bc172b...`).
13 SSR sayfası, `/signals` yönlendirmesi, `/api/health`, beş anonim 401 ve 38
statik dosya doğrulandı; 470 npm düğümünde sıfır güvenlik bulgusu görüldü.
Boş disk ~4,90 GiB (`5.265.756.160` bayt); yayın makbuzu SHA-256
`efc6f4c57d05de3fb5bd4b52844d04d773bcebe7f48aae969ad6d9040d5454c8`.
[GitHub CI](https://github.com/Rapto0/Rapot/actions/runs/48520312430) ·
[Temiz imaj yayını](https://github.com/Rapto0/Rapot/actions/runs/48520419458)

**9 Aralık Kurumsal Terminal Aşama 1 (`T1`) yalnız arayüz yayını.** Ön yüz
`41fc23fd74fc76b00ff0f72f96bd02008b87bd72` (`ghcr.io/rapto0/rapot/frontend@sha256:c2e7d50c84e93eaade578739e5472d91ade3ae0385eff7e25d02f37bae90754f`)
**20:14:59 TSİ** itibarıyla canlıya alındı, **20:15:16 TSİ** ayrı kabulden geçti.
`rapot-api-1` (`638b043`), `rapot-middleware-1`, `rapot-postgres-1`, dört etkin
alarm kuralı, 15 SQLite tablosu ve 461 olay kesintisiz korundu (`api_restarted: false`).
1.159.168 baytlık taze SQLite yedeği bağımsız olarak geri yüklendi (`d97521f1...`).
13 SSR sayfası, `/signals` yönlendirmesi, `/api/health`, beş anonim 401 ve 38
statik dosya doğrulandı; 470 npm düğümünde sıfır güvenlik bulgusu görüldü.
Boş disk ~5,03 GiB (`5.396.594.688` bayt); yayın makbuzu SHA-256
`c9e0ae5e07731ac50069488c633ab4d0b98a96df0d75327232f26a214558cc9d`.
[GitHub CI](https://github.com/Rapto0/Rapot/actions/runs/48355759991) ·
[Temiz imaj yayını](https://github.com/Rapto0/Rapot/actions/runs/48357495730)

**7 Aralık Borsapy kaldırma yayını.** API ve arayüz `638b0437177d41d6f67c7b0d518f7fc8cc2e8fd5`
kaynağıyla **18:35:23 TSİ** itibarıyla çalışıyor. **18:35:44 TSİ**
bağımsız kontrolde Borsapy ve TradingView tarayıcı paketi bulunmadı. Altı
eski veri/bağlantı yolu 404 verdi. BIST Takipçi kaynak yok durumunu, mum ve
takvim uçları 503 durumunu gösterdi. 631 payın sembol listesi erişilebilir.
Binance BTCUSDT fiyatı ve üç adet 1 saatlik mum doğrulandı. Salt okunur
araştırma arşivi ve yönetici erişim sınırları geçti. Dört etkin alarm,
482 olay ve 15 tablo korundu. Middleware ve PostgreSQL süreçleri
yerinde kaldı. HTTPS sayfaları ve 28 statik dosya doğrulandı.
1.175.552 baytlık yedeğin ayrı geri yüklemesi geçti. 470 npm
kilit düğümünde sıfır bulgu görüldü.
[GitHub CI](https://github.com/Rapto0/Rapot/actions/runs/47852659401) ·
[Temiz imaj yayını](https://github.com/Rapto0/Rapot/actions/runs/47852728051)


**7 Aralık kalıntı temizliği.** Kullanıcının açık talimatıyla
`session` ve `session_sign` kayıtlarını barındıran şifreli dosyanın bulunan tek
sunucu kopyası silindi. Borsapy içeren **8 API ve 15 arayüz imajı** kaldırıldı.
Git’teki sürümleriyle doğrulanan **16 eski dağıtım ağacı ve 16 kaynak arşivi**
temizlendi. Çalışan konteynerlerin referans verdiği Compose dosyaları korundu ve
etkin kaynak işaretçisi temiz `638b043` sürümüne taşındı. Yaklaşık
2,61 GB boş alan açıldı. Borsapy içeren eski sürümler geri dönüş adayı
kümesinden çıkarıldı. **18:50:54 TSİ** ayrı kontrolde dört servis sağlıklı,
Binance fiyat/mum/WebSocket erişilebilir, 15 tablo, dört etkin alarm ve 482
olay yerindeydi. Dört Docker volume alanında da Borsapy bağlantı dosyası
bulunmadı. Veritabanı yedeği ve ayrı geri yükleme kopyası doğrulandı.

**7 Aralık TradingView hesap olayı.** Kullanıcı grafiklerde dondurma uyarısı
gösterdi. **17:44:16 TSİ** ön kontrolde BIST çalışma durumu `auth_required`,
taze fiyat ve normal abonelik sıfırdı. Gateway durumu `authenticated`, koruma
kilidi açık değildi ve iki native akış bağlıydı. TradingView’in hesaba özgü
kısıtlama nedeni ve süresi bu kayıtlarda görünmedi.

**17:47:14 TSİ** mevcut API imajı `a1bf5f84` ile yalnız TradingView erişimi
kapatıldı. **17:47:22 TSİ** ayrı kabulde sağlayıcı durumu `provider_paused`,
yeni istek kabulü, native bağlantı ve BIST aboneliği sıfırdı. Dört alarm etkin
ve veri bekliyor. 482 olay, 15 tablo ve korunan servisler doğrulandı. Müdahale
öncesi 1.175.552 bayt SQLite yedeği ayrı ortamda başarıyla geri yüklendi.
Ham kanıtlar `runtime-data/20261207-tv-account/` altında.
[TradingView kısıtlama açıklaması](https://tr.tradingview.com/support/solutions/43000674726/) ·
[TradingView destek yolu](https://tr.tradingview.com/support/solutions/43000698097/)

**3 Aralık yalnız API yayını.** Kaynak
`a1bf5f84cd50db9d20f3ba8789888a81870ae4ce`, **23:12:18 TSİ** yayın ve
**23:12:26 TSİ** bağımsız kabul. Yayımdan önce alınan 1.163.264 bayt SQLite
yedeği ayrı veritabanına geri yüklendi. Dört etkin alarm, tek izleme listesi,
15 tablo ve 471 olay korundu. Bekleyen veya hatalı teslim yoktu. Frontend
`d99c677`, Compose/current `21e39512`, middleware ve PostgreSQL korundu.
Yayın sonrası dört servis sağlıklıydı ve restart sayaçları sıfırdı.
Sağlık, Takipçi, Alarm Merkezi ve Sistem Sağlığı sayfaları, iki anonim
401 ve kimlikli RSI v2 geçti. Sağlayıcı oturumu doğrulandı, koruma engelsizdi.
Yayın makbuzu SHA-256
`4b9cbaf598d79287cf599245ef6aa27a537b584fe79d2aeefa6c92e1af8b83db`.
[Kaynak CI](https://github.com/Rapto0/Rapot/actions/runs/46663032410) ·
[Temiz imaj](https://github.com/Rapto0/Rapot/actions/runs/46665051258)

**23:12:53–23:13:54 TSİ** başlangıç örneğinde dört native akışta fiziksel
seri 82’den 183’e çıktı. İlk dört okumada normal BIST fiyat aboneliği
ve güncel fiyat sıfırdı. Canlı kuyruk, taşma ve yeniden bağlantı sayacı
sıfırdı. Dört 5 saniyelik örnekte CPU medyanı %20,42 ve kullanılabilir RAM
309–328 MiB. **23:18:16 TSİ** kontrolünde 631 BIST fiyat aboneliği tamamlandı.
Kapanış sonrası güncel fiyat sıfır, dört native akışta fiziksel seri 674 ve
kuyruk taşması sıfırdı. Sağlayıcı oturumu doğrulanmış ve koruma engelsizdi.
Kanıtlar `runtime-data/20261201-tracker-reuse/` altında.

**1 Aralık Takipçi API hazırlığı.** İlk CI’da ESLint’in `cross-spawn@7.0.6`
geliştirme bağımlılığı için yeni güvenlik bildirimi çıktı. Kilit dosyasında
yalnız bu paket `7.1.2` oldu. Yamalı
`a1bf5f84cd50db9d20f3ba8789888a81870ae4ce` için beş CI işi,
470 paket/0 bulgu ve temiz imaj doğrulaması geçti. İmaj
`sha256:52e75abf9f06b927994820c82401547d92669ff35d2ba466aec8eb49088eb01e`
**17:21:30 TSİ** itibarıyla sunucuda hazır. İndirme öncesinde ölçülen
artımlı bütçe 12.104.339 bayt, son boş disk 3.533.811.712 bayt.
[Kaynak CI](https://github.com/Rapto0/Rapot/actions/runs/46663032410) ·
[Temiz imaj yayını](https://github.com/Rapto0/Rapot/actions/runs/46665051258) ·
[Bağımlılık kaydı](FRONTEND_DEPENDENCY_SECURITY.md)

**17:21:44 TSİ ön kontrolü.** API `fbdbaa4a`, frontend `d99c677`,
Compose/current `21e39512`. Dört servis sağlıklı ve restart sayaçları
sıfır. Dört etkin kural, tek izleme listesi ve 487 kayıtlı teslim doğrulandı.
1.261.568 bayt SQLite yedeği 15 tabloyla bağımsız geri yüklendi. API sağlık,
Takipçi, Alarm Merkezi, Sistem Sağlığı, anonim 401 ve kimlikli boş RSI v2
kontrolleri geçti. Hesap koruması engelsiz, disk pilotu pasifti.
API yeniden başladığında canlı alarm verisi yeniden hazırlandığı için
devreye alma 3 Aralık BIST kapanışı sonrasında yapıldı. 1 Aralık ön kontrolünün
kanıtları yerel `runtime-data/20261201-tracker-reuse/` altında.

**28 Kasım birleşik yayın.** Frontend `d99c6774a1b4b533ed36aa46a7fd1dfd52386efb`
11:58:31 TSİ’de yayımlandı. 11:58:37 TSİ’de bağımsız kabulde 13 sayfa,
41 statik dosya, sekiz anonim 401, iki 307 ve özel 404 geçti. API
`fbdbaa4a7261f83aa4394547ca6f88bc1d6d95fb`, Compose/current `21e39512`,
middleware ve PostgreSQL aynı kaldı. Dört servis sağlıklı, dört etkin
kural, 418 olay ve 15 tablo korundu. 1.134.592 bayt yedek bağımsız olarak
geri yüklendi. 356 frontend ve 70 hedefli Python testi, beş CI işi,
üretim derlemesi, standalone proxy ve 470 paketlik sıfır bulgulu npm
denetimi geçti. Yayın ve kabul kanıtı
`c76169275252c583bebf37f5c89cc23e79fd2d6704a2e3e7a87ffda59739972c`.
[Kaynak CI](https://github.com/Rapto0/Rapot/actions/runs/46127384353) ·
[Temiz imaj](https://github.com/Rapto0/Rapot/actions/runs/46127402664)

| Yayın aralığı | Korunan kısa kayıt |
|---|---|
| 27–28 Kasım · Aşama 5 ve 6 | Ortak BIST fiyatı, sekme başına paylaşılan Binance Spot bağlantısı ve Grafik’te artımlı çizim yayımlandı. Alarm Merkezi 5 sn arayla artımlı okuyor. Bir boş kontrolde 50 bayt, ilk okumada 48.211 bayt ölçüldü. Sağlık ve alarmlarda kaynak, seans, veri yaşı ve hazırlık ayrı görünüyor. Diğer ekranların boş/hata/oturum akışları birleşik yayında doğrulandı. |
| 26 Kasım · Aşama 4.1 | Mevcut süreçte son geçerli fiyat/RSI korunuyor. 150 sn’lik kapsam talebi dışında geçerli kayıt okunabiliyor. İki seans dışı açılışta 150 değer 0,84 ve 0,77 sn’de görüldü. Bunlar tekil örnekler. [CI](https://github.com/Rapto0/Rapot/actions/runs/45887838562) |
| 25 Kasım · Aşama 1–3 | Ekran erişimi, hata durumları, yönetici çerez oturumu, CSRF, kısa ömürlü WS bileti ve grafik modülleri yayımlandı. Kullanıcının tarihli onayıyla 48 kullanılmayan Ekim imajı kaldırıldı. |
| 14–19 Kasım · Takipçi | 16 periyot ve 25 görünür satır, sıralama/filtre ve 120 sn ekran yenilemesi üretime girdi. Dar canlı pilotta THYAO/BTCUSDT 16/16 periyotta doğrulandı. Tüm evren, sayısal TradingView eşitliği ve tam seans açık. |
| 21–23 Ekim · Hesap ve kapasite | Hesap koruması, kontrollü erişim ve ortak veri bütçesi yayımlandı. 631 hesap hazırlığı ve dar canlı önizleme belgeli. Tam seans kapasitesi açık. [Kapasite kaydı](LIVE_MARKET_CAPACITY_2026-10-21.md) · [Hesap koruması](ACCOUNT_PROTECTION_2026-10-23.md) |
| 12–16 Ekim · Geçiş ve liste ayrımı | Eski otomatik bot ve COMBO/HUNTER tarama arşivi emekli edildi. Beş özel gösterge ve liste alarmı yayımlandı. 631 paylık liste ile 174 kodluk alarmsız liste ayrı saklandı. [Geçiş](INDICATOR_ALARM_TRANSITION_2026-10-12.md) · [Liste ve canlı kabul](LIVE_INDICATOR_ACCEPTANCE_2026-10-16.md) |

**DigitalOcean e-postaları.** Bülten ve NGINX, OpenJDK, PHP uyarılarının
28 Kasım kontrolü kapandı. Rapot ana sisteminde ve dört çalışan container’da
PHP/Java komutu bulunmadı. Çalışan NGINX’in Ubuntu paketi
`1.18.0-6ubuntu14.24`, ilgili iki açığı düzelten `.23` paketinden sonra gelir.
[NGINX güvenlik duyurusu](https://ubuntu.com/security/notices/USN-9159-1)

**Ayrıntılı geçmiş.** 28 Kasım’a kadarki yayınlar, ara ve başarısız ölçümler,
imaj kimlikleri, hash’ler ve tarihli onaylar önceki planın sabit Git
sürümünde. Eski gözlem ve onaylar ait oldukları tarih için geçerlidir.
[Tam planın 28 Kasım kopyası](https://github.com/Rapto0/Rapot/blob/6af842532c778676bc2061be2cd165af377fee90/docs/RAPOT_DEVAM_PLANI.md) ·
[6–21 Eylül arşivi](archive/RAPOT_DEVAM_GECMISI_2026-09-21.md) ·
[Belge dizini](README.md)

### 14 Kasım — Yayın ve kabul

İlk Takipçi ön yüzü `0e7489ce5dd073648bd093fb65859745020745af` 21:32:59
TSİ’de yayımlandı. Ayrı kabulde giriş ve sayfa doğrulandı. RSI veri
servisi sonraki yayınla eklendi.
[CI](https://github.com/Rapto0/Rapot/actions/runs/43625586813) ·
[İmaj](https://github.com/Rapto0/Rapot/actions/runs/43625856142)

### P3-1 — Backtest ve strateji eşdeğerliği

Altı geliştirme adımı, sabit verili CLI ve 21 Eylül BTCUSDT Pine grafik
kabulü tamamlandı. Yürütme, FIFO, portföy, benchmark ve formül sınırları
ilgili sözleşmelerde tutulur. [Strateji karşılaştırması](STRATEGY_COMPARISON.md) ·
[Muhasebe](BACKTEST_ACCOUNTING.md) · [CLI](BACKTEST_CLI.md) ·
[Pine grafik kabulü](PINE_RUNTIME_ACCEPTANCE.md)

### P1-G2 — Frontend bağımlılık güvenliği takibi

Frontend audit’i tam kilit kapsamını denetler. En son yayın kaydı
470 paket ve 0 bulgu. 18 Kasım’daki tek advisory’ye bağlı süreli istisna
tarihsel güvenlik kaydında durur. Python Bandit/pip-audit CI’da
`report-only` olarak raporlanır. [Güvenlik ve yayın ayrıntıları](FRONTEND_DEPENDENCY_SECURITY.md)

## Geliştirme ortamı ve komutlar

Depodaki `.python-version` ve `.nvmrc` ile Python 3.12 / Node 20.20.2,
kilitli Python paketleri ve npm 10.9.9 kullanılır. Tam pytest, Node ve
frontend `npm ci` sonrasında çalıştırılır. Gerekirse `NODE_BINARY` ile
Node yürütücüsünün tam yolu seçilir.

```powershell
uv venv --python 3.12 .venv # Yalnız .venv yoksa
uv pip sync --python .venv/Scripts/python.exe requirements-dev.lock
uv pip check --python .venv/Scripts/python.exe
.venv/Scripts/python.exe -X utf8 -B -m pytest
.venv/Scripts/python.exe -m scripts.ci_quality lint
```

Frontend dizininde `npm ci`, `npm test`, `npm run lint -- --no-cache`,
`npm run typecheck -- --incremental false`, `npm run build`,
`npm run test:standalone` ve `npm run audit:dependencies`.
Windows’ta mevcut Node’u değiştirmeden
`npm.cmd exec --yes --package=node@20.20.2 --package=npm@10.9.9 -- npm test`.
[Frontend rehberi](FRONTEND.md) · [CI ve dağıtım](DEPLOY.md)
