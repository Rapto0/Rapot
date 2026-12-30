# Rapot veri kalitesi ve alarm denetimi

29 Aralık 2026 üretim sürümü · 30 Aralık 2026 TSİ yerel doğrulama

## Sonuç

29 Aralık 15.17 TSİ kesitinde aynı 582 uygun paydan HTF RSI Score hesaplanabilenlerin sayısı **539'dan 579'a** çıktı. Kalan üç uygun pay için gerekli önceki kapanış eksik. Bu sayı gerçek gönderilmiş alarm sayısını veya TradingView ile sayısal eşitliği göstermez.

Üretimde API ve ön yüz imaj etiketleri ile `current` hedefi `175a0b72314a1a807f49dcdc5ac86a9b677e2498` sürümünü gösterdi. Çalışan API'deki Binance ağ geçidi, BIST arşivi, gecikmeli alarm ve özel gösterge kodlarının dosya özetleri Git nesneleriyle eşleşti. Düzeltmeler yerel `codex/rapot-integrated-release` çalışma ağacında. Üretime yayın yapılmadı.

| Salt okunur üretim kontrolü | Önce | Sonra |
| --- | ---: | ---: |
| Ana SQLite tablo sayısı | 15 | 15 |
| Etkin gelişmiş kural | 4 | 4 |
| Kişisel liste / üye | 1 / 631 | 1 / 631 |
| Gelişmiş alarm olayı | 249 | 249 |
| Sağlıklı servis / yeniden başlatma | 4 / 0 | 4 / 0 |

Karşılaştırmada kural kimlikleri, revizyonları, etkinlik, periyot, tetik, mod, koşul, üyelik ve Telegram seçimi ile liste kimliği, revizyonu ve sembollerin özetleri değişmedi. Günlük ve seans kopyalarının SHA-256 değerleri sunucuyla eşleşti. Ana veritabanı ve kullanıcı CSV veritabanı yerel testlere kopyalanmadı. Üretimde yeni kural, teslim, emir, migration, veri düzeltmesi veya servis yeniden başlatması yapılmadı.

## Doğrulama ve uygulama sırası

| Öncelik | Kod ve deney sonucu | Uygulama |
| --- | --- | --- |
| P0-1 | 3D ayrı Binance periyoduna gidiyordu. Çoklu günlük ve haftalık bloklar başlangıç için sabit tarih, bitiş için farklı kural kullanıyordu. | 2D–6D günlük veriden, 2W–3W pazartesi açılışlı haftalardan türetiliyor. Günlük bloklar 1 Ocak'ta, haftalar ilk pazarteside yeniden başlıyor. 2025–2028 sınırları test edildi. 241 adet 6D mum için mevcut sayfalama 1.000 + 451 günlük mum alabiliyor. |
| P0-2 | Bir 15 dakikalık gözlem atlandığında günlük ve haftalık kurallar önceki değeri unutuyordu. | Aynı seans ve veri sürümünde, önceki kapanış en fazla bir saat eskiyse iki gerçek gözlem karşılaştırılıyor. Eksik fiyat üretilmiyor. Sırasız gözlem, revizyon, ölçek değişimi ve uzun kesinti sonrası yeniden başlangıç uygulanıyor. Mevcut teyitli seans devri korunuyor. |
| P0-3 | Kısa aylık geçmiş hazır alt periyotları da devre dışı bırakıyordu. | Yetersiz geçmişi olan satırlar oy veya ağırlık eklemiyor. Geçersiz veri, eksik güncel mum ve zaman sırası hataları hesabı durduruyor. 258 günlük örnekte doğrudan skor hesabıyla aynı sonuç alındı. |
| P0-4 | Başlangıca 900 saniye eklemek mum kapanışını verir. 10.30 kapanışını 10.37'de yayımlamak son fiyatı yalnızca 7 dakika geciktirir. Kaynak HTTP başlığı son işlemin zamanını doğrulamıyor. | Kapanıştan itibaren en az 15 dakika korunuyor. Seans içi ETag yoklama hedefi 300 saniyeden 60 saniyeye indi. HTTP durumu, yanıt zamanı ve varsa Last-Modified bellekte izleniyor. Tamamlanmamış mum saklanmıyor. Değişiklik ve yayımlanacak bekleyen mum yoksa 304 diske yazmıyor. |
| P0-5 | Sabit oran bazı farkları açıklayabiliyor. Her uyuşmazlığı bölünme saymak güvenilir değil. | Beş ortak kapanışın ortanca oranına göre en büyük bağıl sapma %0,2'den küçükse hesaplama kopyasındaki OHLC ölçeklenir. Tek kapanıştan katsayı çıkarılmaz. Özgün kullanıcı tohumu korunur. 0,5, 1/3,5 ve 0,95 oranları ile tutarsız gözlem test edildi. |
| P1-1 | Strateji ve grafik farklı takvim grupları kullanıyordu. Standart kripto alarmının RSI başlangıç değeri de farklıydı. | Ortak takvim anahtarı, BIST analizinde arşiv önceliği ve kripto alarmında ilk 14 fiyat değişiminden başlayan Wilder hesabı uygulandı. Eksik arşiv hacmi eksik kalıyor. Stratejilerin kendi COMBO/HUNTER formülleri korundu. |
| P1-2 | Günlük yayın sırasında tüm stratejilerin hesaplanması ve her eklemede SQLite kopyası maliyetliydi. | Değişen satırlar WAL işlemiyle güncelleniyor. Stratejiler ayrı görevde 12 sembollük gruplarla hazırlanıyor. RSI durumu ve günlük özel gösterge başlangıç değerleri özetlerde saklanıyor. Alarmın önceki sinyali, teslim durumu ve geçici fiyatlar geri yüklenmiyor. |
| P1-3 | Katalog hazırlığı ardışık çalışıyordu. Gelişen ve kapanmış değerler aynı seçimde karışabiliyordu. | Beş baz periyot, en fazla dört eşzamanlı iş, ortak saniyede dört istek bütçesi, yüksek ağırlıkta yavaşlama ve 418/429 beklemesi kullanılıyor. Kısa periyotlarda artımlı yenileme ve örtüşme kontrolü var. Takipçi hesap türünü sorguya, kapsama, sıralamaya ve hücrelere taşıyor. BIST gün içi RSI her iki seçimde kapanmış mum kullanır. |
| P2 | Türetilmiş kripto mumlarında ve karşılaştırma panelinde periyodik yenileme bekleniyordu. Kısa geçmiş ayrımı görünmüyordu. | Türetilmiş açık mumlar günlük akışı ve ortak son fiyatı, yan paneller ortak fiyatı kullanıyor. Hacim iki kez toplanmıyor. 100 mumdan az veride yaklaşık değer işareti ve mum sayısı gösteriliyor. |

Takvim için [TradingView mum oluşturma açıklaması](https://www.tradingview.com/support/solutions/43000796857-how-bars-are-built/) kullanıldı. [Borsa İstanbul veri sayfası](https://www.borsaistanbul.com/veriler) gecikmeli veri etiketini gösterir. Rapot'un mevcut gecikme sınırı korundu. Bu çalışma yeni bir dağıtım hakkı veya lisans onayı sağlamaz.

## Ölçümler ve sınırları

- **15.17 TSİ tekrarı.** Üretimden alınan seans arşivinde 29 Aralık gününe ait 15 dakikalık mumlar, kapanış ve 900 saniye toplamı 15.17'yi geçmeyecek biçimde kesildi. Bir saatten eski fiyatlar elendi. Günün OHLC değerleri bu dilimden yeniden hesaplandı. Alım zamanı kesit saatine sabitlendi. 582 fiyatla iki sürümün HTF RSI Score hazırlığı 539 ve 579 oldu. Aynı günün her sembol için son mumunu ayrı ayrı kapanıştan 900 saniye sonra alınmış varsayan deneyde 625 payda 580 ve 621 sonuç alındı. İkinci deney tek bir seans anını temsil etmez.
- **631 paylık yerel ölçüm.** Günlük `project()` toplamı 47,94 saniyeden 15,61 saniyeye, disk okumaları dahil tur 50,96 saniyeden 18,80 saniyeye indi. Önceki 6.771 hücrenin RSI, mum başlangıcı ve sonu aynı kaldı. COMBO ve HUNTER hazırlığı sonraki arka plan işine taşındı. Ayrı bir deneyde 625 payda HTF RSI Score ilk hesap 30,77 saniye, aynı gün kaydedilmiş durumdan tekrar 0,22 saniye sürdü. Bunlar yerel sürelerdir. Üretim makinesinde tam açılış veya tam seans kapasitesi ölçülmedi.
- **Kripto.** Binance Spot BTCUSDT 2D–6D verisinde 240 kapanışla 499 kapanış arasındaki en büyük mutlak RSI farkı 0,000000383 puandan küçüktü. 542 sentetik çiftin 16 periyodunda 8.672 hücre hazırlandı. Ağ ve hız sınırlaması çıkarılmış deneyde 3.252 sayfa ve 25,57 saniye yerel işlem süresi görüldü. Saniyede dört istekle yalnız sayfalama yaklaşık 813 saniye sürer. Ağ, diğer işler, yeniden denemeler ve yeni kapanışlar süreyi artırabilir. 15 dakikalık canlı katalog hedefi doğrulanmadı.
- **Fiyat ölçeği.** [Borsa Pano kaynak verisi](https://github.com/ceude/borsa-pano) kontrolünde görülen son günlük tarih 28 Aralık'tı. Son beş oranda DUNYH 7,99–10,01 aralığında tutarsız, LINK 1,00, MEDTR ortancası yaklaşık 0,993943 idi. Bu örnekte sonraki günü teyit eden günlük kayıt yoktu. Üç sembol için kesintisiz güncelleme veya kurumsal işlem nedeni doğrulanmadı.
- **Ekranlar.** THYAO'nun 8.334 günlük satırından üretilen 12 ayrı günlük ve üstü seride strateji ve arşiv mum başlangıçları ile kapanışlar eşleşti. Bağımsız, aynı anlı TradingView dışa aktarımı bulunmadığı için birebir TradingView eşitliği ölçülmedi.

## Tekrarlama

Python 3.12, `requirements-dev.lock` ve Node 20.20.2 kullanıldı. Yerel testler ağdan ve gerçek işlem veritabanından yalıtıldı. Referans karşılaştırması için aynı sembol, periyot, saat dilimi, fiyat düzeltmesi ve kapanış durumundaki iki dışa aktarım seçilmeli. Giriş başlıkları `time,open,high,low,close,Volume,RSI`. Hacim ve RSI isteğe bağlıdır. Saatli tarihlerde UTC ofseti gerekir. Araç eksik zamanları ayrı bildirir. Rapot sütununda RSI yoksa tam girdi üzerinden Wilder RSI(14) hesaplar.

```powershell
python -m scripts.compare_market_csv referans.csv rapot.csv
$env:RAPOT_RUN_API_BENCHMARK = "1"
python -m pytest -q
python -m ruff check .
python -m ruff format --check .
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix frontend run test:standalone
```

**Test sonucu.** Çevrimdışı yük testi dahil tam turda 2.215 Python testi geçti. Üç bağımlılık uyarısı kaldı. Arşivde eksik hacim düzeltmesinden sonra yeni regresyon testi dahil 41 hedefli kontrol geçti. 380 ön yüz testi, TypeScript, ESLint, üretim derlemesi, bağımsız HTML, statik dosyalar, API ve WebSocket vekil sunucu testi ile 347 Python dosyasının Ruff kontrolleri geçti. Uzak CI, üretim yayını ve gerçek bildirim denemesi yapılmadı.

## 30 Aralık bağımsız denetim sonrası tamamlanan ek düzeltmeler (`develop`)

Bağımsız teknik denetimde `02b3a85` sürümü üzerinde tespit edilen beş kalan sorun yerel `develop` dalında ek bağımlılık olmadan çözüldü ve regresyon testleriyle sabitlendi:

1. **Takipçi açık mod hazırlık/yoklama durumu ve URL senkronizasyonu:** `mode="closed"` ve `mode="developing"` yanıtlarında dolu hücreler `status="waiting"` yerine `status="candle"` olarak işaretlendi; `summarizeRsiCells` zaman aşımı yedeklerini (`status="waiting"`) korurken geçerli mum hücrelerinde `%0 hazır` kilidi ve `10 sn` sorgu fırtınasını önledi (`120 sn` normal aralık). `?mode=developing` URL eşitlemesi ve `"Gelişen · canlı"` durum etiketi eklendi.
2. **Kripto `Gelişen mum` tam katalog kapsamı:** `crypto_tracker_warmup` kapanmış mum hücrelerine 6 elemanlı Wilder tohumu (`[last, count, gain, loss, end, next_end]`) eklendi; `CryptoTrackerDisplay.developing()` bu tohumları mevcut `!miniTicker@arr` (`screener_tickers`) fiyatlarıyla birleştirerek kiralanmamış çiftler dahil tüm katalogda (`542` çift yerel testte `~2,3 ms`) gelişen RSI filtreleme ve sıralaması sağladı.
3. **BIST bölünme (split/sermaye artırımı) sabahı ölçek yakalama ve alarm koruma kilidi:** `bist_delayed.validated()` yeni tamamlanmış gün olmasa dahi (`additions == []`) doğrulanmış 5 günlük `overlap_factor` katsayısını koruyacak ve `BistArchive.extend_daily()` günlük arşivi anında ölçekleyecek biçimde güncellendi. BIST günlük fiyat bandını aşan (`>%12`) doğrulanmamış açılış/önceki kapanış ölçek kırılmalarında (`unverified_corporate_action`) günlük/haftalık alarmlar `hold=True` ile beklemeye alındı, `developing()` bozuk RSI üretmedi ve fiyat şeridi yanıltıcı değişim yüzdesi yerine `"ölçek doğrulanmadı"` bilgisini döndürdü.
4. **Binance türetilmiş mum gruplarında tarihsel bakım boşluğu dayanıklılığı:** `BinanceMarketGateway._aggregate` kronolojik sıra bozukluğu (`stamp <= last_open`) ve sol kenar yarım blok korumasını korurken, ara tarihsel bakım boşluklarının tüm `1d..6d` veya `1h..4h` grubunu boşaltmasını önleyecek şekilde `candles_many` içinde periyot bazında yalıtıldı.
5. **Gecikmeli BIST alarmlarında 2-slot boşluk sürekliliği:** `DelayedBistAlarms` içindeki `continuous` kontrolünde `+900 sn` yayın gecikmesinin ikinci kez sayılması (`now - pair.end <= MAX_AGE`) düzeltilerek mum kapanışları arası fark (`stamp - pair.end < MAX_AGE`) esas alındı; `60 sn` yoklama sapması altında iki atlanan `15m` diliminde (`2.700 sn`) eşik geçişi korundu.
