# Rapot veri kalitesi ve yerel kabul

> Bu belge 31 Aralık deneyini anlatır. 1 Ocak 2027 değişikliğiyle yerel
> kaynak izin denetimi kaldırıldı. Aşağıdaki izin ayarları önceki sürüme
> aittir. Güncel işletim için [devam planına](RAPOT_DEVAM_PLANI.md) bakın.

31 Aralık 2026 · Başlangıç `develop` / `01085f499e96eab29464eba64f784463621f7c9a`. Bu çalışma yerel ve çevrimdışıdır. Üretim yayını yapılmadı. Kişisel veritabanı, gerçek alarm tanımları, dış hesaplar ve gerçek teslim kullanılmadı.

## P0 · Veri ve alarm güvenilirliği

| Alan | Uygulama | Yerel kanıt |
| --- | --- | --- |
| Kaynak izni | Kayıt defteri amaç, süre, piyasa, alan ve kanal denetler. Birleşik arşiv girdilerinin her biri birleştirme ve ilgili amaç için izin gerektirir. Eksik hakla yeni veri alımı, arşiv yazımı ve BIST teslimi durur. | Geçersiz, boş, yalnız gösterim ve süresi dolmuş izin testleri. Denetim reddinde eski dosyanın baytları korundu. |
| Seans | Sürekli pay işlemleri 10.00–18.00, yarım günde 10.00–12.30 TSİ. Kapanış evresi ayrıca 10 dakika. Günlük arşivin muhafazakâr yayın sınırı 18.15 veya 13.00 üzerine 900 saniyedir. | 28 Ekim'de 10 gerçek dilim. 12.30 ve 12.45 açılışları ile 29 Ekim reddedildi. 899 saniye bekletildi, 900 ve 3.600 kabul edildi, 3.601 alarm dışı. |
| Fiyat ölçeği | Teyitsiz düzeltmede fiyatın yanında uyarı yer alır. Getiri ve etkilenmiş gösterge filtreleri boş kalır. | 100 → 50 örneğinde önce taramada −%50, şimdi bilinmiyor. 0,5 ile düzeltilen önceki kapanışta değişim %0. |
| Tüketim | Her kural, revizyon ve üye kendi ilerlemesini tutar. Son dört uygun çeyrek kendi OHLC kesitiyle işlenir. Veritabanı kabulünden sonra geçici durum ilerler. Kopma ve taşmada ilk değer başlangıç olur. | 18 senaryo, 47 paket. Fiyat olayları 8 → 9, kaçan olay 1 → 0. Teknik alarm iki paketleme biçiminde de 1/1/1/0. 4 × 631 işçi testinde 10.096 gözlem, 2.524 tekil olay. |
| Teslim | Kayıt kimliği, deneme, kira ve belirsiz kabul sayısı birlikte izlenir. Kural iptali eski bir yanıtla geri alınmaz. | Kayıp teyit deneyinde 9 kayıt için 10 sahte kabul var. Bir çift dış kabul görünür. Dış serviste tam bir kez teslim garantisi yok. |

### İzinlerin işletilmesi

`MARKET_DATA_RIGHTS` varsayılan olarak boştur. Otomatik BIST alımını açma, yeni kripto arşivini doldurma veya bildirim gönderme izni bir anahtarın varlığından çıkarılmaz. Mevcut Binance Spot teknik akışı korunur. Gerçek bir yayın öncesinde her kullanım için bağımsız olarak doğrulanmış kapsam gerekir. Bu çalışmada gerçek hak tanımlanmadı.

Yapılandırma bir JSON dizi metnidir. Her satırda `source`, `market` (BIST veya Kripto), `fields=ohlcv`, `audience=private`, `evidence` (kanıt referansı), saat dilimli ISO `from` ve `until`, tam sayı `retention_days`, `channel` ve `purposes` dizisi bulunur. Kaynak adları `infrastructure/providers/market_rights.py` içindedir. `rapot` kanalı için `acquire`, `store`, `derive`, `display`, `alarm`, `combine` ayrı amaçlardır. `telegram` için `delivery`, `external_ai` için `analysis` ayrı kayıt ister. Üst zaman sınırı hariçtir. Kanıtın hukuki geçerliliği yapılandırmayı yöneten kişiye aittir. Süresi dolan dosyalar otomatik silinmez. Test izni yalnız yalıtılmış sentetik koşum içindir.

## P1 · Aynı kesitte aynı değer

- Takipçi ve taramada ilk istek sıralamayı ve hücreleri sabitler. `snapshot_id` kullanıcı, oturum ve sorgu kapsamına bağlıdır. Dört görünüm, 8 MiB sıkıştırılmış veri, 180 saniye hareketsizlik ve 600 saniye toplam ömür sınırı vardır. Geçersiz kesit HTTP 409 döndürür. Eski istemci alanı atlayabilir. Oturum kapanışında kesitler temizlenir.
- 1.024 sabit durumda 19.732 sayfa doğrulandı. İki farklı sürümü karıştıran 512 örnekteki 512 kayıp ve 512 tekrar, sabit kesitte sıfıra indi. Özgün T4 betiğinin yalnız seçici kısmı güncel kodla doğrudan çalışır. Eski betiğin kısmi kaynak yükleyicisi yeni izin ve takvim bağımlılıklarını yüklemiyor. Uçtan uca karşılıkları `tests/test_scanner_snapshots.py` ve `tests/test_market_data_contract.py` içindedir.
- İşlem günü dizisi takvim bulunan yıllarda yılın ilk işlem gününe sabitlenir. 5 Ocak eksik olsa da ilk 3D grubu 6 Ocak'ta biter. Boşluk işaretlenir. Başlangıcı bilinmeyen geçmiş yıllarda gözlenen işlem sırası korunur. Resmî tatil bilgisi 2026–2027 içindir. 2028–2030 verileri projeksiyondur. Yarım günün son kısa saatlik grubu grafikte görünür, tam saatlik RSI ve alarm girdisi olmaz.
- T2'de 3.080 kripto takvim kontrolü hatasız. 5.658 sentetik gün için 3D sayfaları 1.000 + 500 + 391 + 0, toplam 1.891 tekil mum. Bu örnek gerçek DOAS arşivi değildir.
- T5'te 602 sentetik kapanışta bağımsız Wilder karşılaştırmasının en büyük mutlak farkı 2,85 × 10⁻¹⁴ puanın altında. Beş özel göstergenin ortak 26 açık satırında fark sıfır. Gelecek veriyi değiştirince geçmiş değişmedi. Snapshot 14. ve HTF 15. oluşan örnekte ilk hesabı tamamlayabilir. Yalnız teyitli başlangıç isteyen geçmiş hesap bunu bekler. İlk örneğin nedenini ve oy eşiğini arayüz gösterir. Açık SMI sinyali ve kapanış sinyali ayrı kalır.
- Kapanmış ve gelişen Binance kayıtları birbirini ezmez. 2W/3W eksik kapanışları ilk uygun turda istenir. 418/429 bekleme süreleri korunur. 240 sabit kapanışta sabit seri gerekçesi vardır. Hacim bilinmiyorsa sıfır üretilmez.
- BIST geçmişi kaynak, ölçek ve içerik sürümüne sabitlenir. Binance REST sürümü yerel gözlemin özetidir. Aynı geçmiş sayfası değişirse tekrar okumada çakışma döner. Sağlayıcı henüz okunmamış bir sayfayı değiştirmişse bunu tek okumadan anlamak mümkün değildir. Bilinmeyen son işlem zamanı boş kalır.

## P2 · Ölçüm ve sınırlar

Yönetici telemetrisi `/ops/telemetry` altında kaynak yükleme, indirme, değişmeyen yanıt, bekleyen yayın, hesap, disk ve alarm aşamalarını gösterir. En çok 64 sabit sayaç grubu saklanır. İçerik, sembol, hesap ve bilet yazılmaz. Arşiv yayını mevcut kimlikli WebSocket üzerinden yalnız piyasa ve sürüm gönderir. İç hesap başlangıçlarının saklanması ek ekran yenilemesi üretmez.

| Sentetik yerel deney | Önce | Sonra |
| --- | ---: | ---: |
| 576 çeyrek, beş RSI, 7 × 32 tekrar, grup medyanı işlemci süresi | 10,254 ms | 0,977 ms |
| 632 sembol × 576 mum, arşiv kurulumu | 12,863 sn | 2,282 sn |
| İçe aktarımdan sonra tepe RSS artışı | 7.098.368 B | 9.314.304 B |
| Arşiv değişimi sırasında tepe dosya toplamı | 3.568.806 B | 4.113.590 B |

Yeni hesapta her damga bir kez yerleştirilir ve RSI yalnız eksiksiz grupların kapanışlarından çıkarılır. İşlemci süresindeki düşüş yaklaşık %90,5. Arşiv ve dört tarama kesiti karşılaştırmasında ek tepe RSS 2,113 MiB ve disk 0,520 MiB. 96.000 hücre okundu. Bunlar tüm süreçler, WAL, eşzamanlı kullanıcılar veya Linux sunucusu için üst sınır değildir.

Kanıt paketindeki tekrar ölçümünde aynı beş RSI sonucu korundu. Medyan işlemci süresi 12,695 ms'den 0,977 ms'ye, arşiv kurma süresi 11,149 saniyeden 1,334 saniyeye indi. Ek tepe RSS 2,164 MiB ve ek disk 0,520 MiB oldu. İki koşum da yerel bileşen hedeflerini karşıladı. Sayılar ayrı koşumlardan geldiği için birleştirilmedi.

### Tarayıcı

Yalıtılmış Chromium'da 25 × 16 görünüm, 1.366 ve 390 piksel, iki piyasa, iki mod. Her grupta 30 gezintiye dağıtılan 200 sıcak dönüş. Aşağıdaki p95 süreleri aynı tarayıcıdaki tekrarlı ölçümleri betimler. İlk işaret kullanılabilir fiyat ve RSI'ı aynı satırda gerektirir. Mobilde satır ve sağdaki periyotlar için kaydırma gerekebilir.

| Piyasa ve mod | Tıklamadan kullanılabilir kareye 1.366 / 390 | BIST sürüm mesajından çizime 1.366 / 390 |
| --- | ---: | ---: |
| BIST kapanmış | 68,7 / 60,9 ms | 62,8 / 44,0 ms |
| BIST gelişen | 61,6 / 60,6 ms | 45,8 / 42,5 ms |
| Kripto kapanmış | 81,4 / 75,9 ms | — |
| Kripto gelişen | 98,5 / 90,1 ms | — |

800 sentetik sürüm iletiminde her yeni sürüm bir kesit isteği üretti. Deney statik yerel derleme ve sahte API ile çalıştı. Süreler gerçek sağlayıcı gecikmesini, gerçek sunucu kuyruğunu ve üretim oturumunu kapsamaz. On tam seans, on kripto günü, canlı referans ile aynı an karşılaştırması, gerçek DOAS sayımı ve Telegram teslimi doğrulanmadı.

25 satırlık gruplarda toplam 240 gezinti ve 1.600 sıcak dönüş tamamlandı. Ek olarak 10, 50 ve 100 satırda aynı ekran genişlikleri, piyasalar ve modlarla 720 gezinti ve 720 dönüş geçti. İkinci deneyde her grupta 30 dönüş olduğu için bu deneyden p95 kabulü çıkarılmadı.

### Otomatik testler

Tam Python turunda 2.274 test geçti ve üç uyarı kaydedildi. Varsayılan olarak atlanan çevrimdışı API ölçümü ayrı çalıştırıldı ve geçti. Genişletilmiş T1 turunda, kesirli sistem saatinden üretilen günlük test mumunun kapanışı yuvarlama sonucu veri alımını aşabildi. Test saati UTC gece yarısına sabitlendi. Üretim denetimi değişmedi. Son tekrarda 393 hedefli test geçti. Tam tur ile hedefli tur örtüşür. Ön yüzde 381 test, TypeScript, ESLint ve yerel derleme geçti. Değişen 46 Python dosyası Ruff denetiminden ve biçim kontrolünden geçti.

Kanıt paketindeki `degisen-dosyalar.txt` 87 dosyayı listeler. `T4.json` içindeki karışık sayfa sayıları eski istemcinin sürüm kilidi olmadan yaptığı karşılaştırmadır. Sabit sürümün testi `test_1024_selections_and_512_moving_second_pages` içinde çalışır. T5 örnek CSV çiftinde kasıtlı fiyat adımı ve RSI aktarım hatası bulunur. T6 örnek serisini gerçek tarayıcı ölçümlerinden ayırmak için tarayıcı dosyaları T8 ile adlandırıldı.

API deneyi 25.000 sentetik işlem kullanır. 20 turluk ölçümde REST istek grubunun p95 süresi 22,451 ms, üç WebSocket bağlantısı eklenen grubun p95 süresi 54,673 ms oldu. Yeniden bağlanma, oturum temizliği ve işlem filtreleri doğrulandı. Test sonunda açık WebSocket kalmadı. Bu ölçüm, tarayıcıdaki hazır satır süresinden ayrı tutulur.

## Tekrar koşumu ve geri dönüş

Python 3.12 ve Node 20 kullanılır. `NODE_BINARY` proje Node 20 çalıştırılabilir dosyasını göstermelidir. Testler çevrimdışı `conftest.py` yalıtımında çalışır. Betikler için depo kökünde aşağıdaki komutlar kullanılabilir.

```powershell
.\.venv\Scripts\python.exe -B -m pytest -o addopts= -p no:cacheprovider -q
$env:RAPOT_RUN_API_BENCHMARK = '1'
.\.venv\Scripts\python.exe -B -m pytest -o addopts= -p no:cacheprovider -q -s tests/performance/test_api_read_benchmark.py
Remove-Item Env:RAPOT_RUN_API_BENCHMARK
.\.venv\Scripts\python.exe -I -B scripts/benchmark_market_projection.py --baseline
.\.venv\Scripts\python.exe -I -B scripts/benchmark_market_projection.py
.\.venv\Scripts\python.exe -I -B scripts/benchmark_market_budget.py
```

`frontend` dizininde yerel derlemeyle `node tests/tracker-browser-smoke.mjs tests/tracker-marks.js 30 25 200 200` ve diğer boyutlar için `node tests/tracker-browser-smoke.mjs tests/tracker-marks.js 30 10,50,100 30 0` çalıştırılır. Test kendi geçici profilini, sentetik yanıtları ve yerel sunucusunu kullanır.

Geri dönüşte yeni veri alımını durdurun. Etkin kullanıcı kuralları, ayarlar, olaylar ve teslim denemelerini koruyun. Önceki kod ve onunla uyumlu doğrulanmış özetler birlikte kullanılmalıdır. Yetkisi belirsiz kaynağın otomatik erişimini geri açmayın. Kesitler süreç belleğindedir. Süreklilik bilinmiyorsa ilk uygun gözlem yalnız başlangıç olur. Ana veritabanına şema geçişi veya kullanıcı verisi silme adımı eklenmedi.
