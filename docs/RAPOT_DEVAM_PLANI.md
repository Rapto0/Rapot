# Rapot Devam Planı

## Kaldığımız nokta

**1 Ocak 2027 · BIST ve Kripto tam geçmiş RSI eşitlemesi (`bist-session-v4`, yerel çalışma kopyası).**
`ec3a739` / `05b3d5b` üretim sürümünde `BARMA` örneği üzerinden tespit edilen
"2H / 3H / 1A yetersiz kapanış geçmişi" ve `2G–1H` periyotlarındaki büyük RSI
sapmalarının kök nedenleri hem BIST hem Kripto için bağımsız alt ajanlarla
incelendi ve yerel `develop` dalında düzeltildi (üretim yayını onay bekliyor).

1. **BIST `last_gap` geçmiş kesintisi (19 hisse / 187 bozuk veya kayıp hücre).**
   `91cc525` ile `infrastructure/providers/bist_archive.py` içindeki `project()`
   fonksiyonuna eklenen `if opening < last_gap: continue` koşulu, 2026 içinde tek
   bir işlemsiz / taban / durdurulmuş seans günü görülen hisselerde (ör. `BARMA`
   `2026-07-31`, `USAK` `2026-10-01`, `ATEKS` `2026-03-09`) boşluk öncesindeki
   tüm çok yıllık geçmişi (4–33 yıl) kesiyordu. `BARMA` sunucu arşivinde
   `2022-08-10`'dan beri **1.101 günlük mum** bulunmasına rağmen yalnızca son 108
   gün (~5 ay) kullanıldığı için `2H` (`11/15`), `3H` (`8/15`), `1A` (`5/15`),
   `2A` (`2/15`) yetersiz görünüyor; `5G` (`13,86` vs TV `22,5`), `6G` (`14,73`
   vs TV `24,9`) ve `1H` (`16,22` vs TV `22,8`) RSI değerleri aşırı sapıyordu.
   `last_gap` yalnızca gözlemlenebilirlik alanı (`history_gap`) olarak korunup
   geçmiş kesintisi kaldırıldı ve `_session_indices(year)` takvim gruplaması
   korundu. Canlı sunucudaki 1.101 `BARMA` mumuyla yapılan doğrulamada **10 / 10
   periyodun tamamı (`1G–1A`) TradingView ekran görüntüsüyle 1 ondalıkta birebir
   (mutlak fark `≤ 0,05`) eşleşti**: `1G: 31,85 (31,9)`, `2G: 24,97 (25,0)`,
   `3G: 22,38 (22,4)`, `4G: 22,11 (22,1)`, `5G: 22,47 (22,5)`, `6G: 24,92 (24,9)`,
   `1H: 22,82 (22,8)`, `2H: 27,98 (28,0)`, `3H: 32,41 (32,4)`, `1A: 36,16 (36,2)`.
   Tüm 632 BIST hissesi üzerinde bu tek düzeltme 19 hissede (`ALVES`, `ATEKS`,
   `BARMA`, `GUNDG`, `IDGYO`, `ISBTR`, `KONTR`, `MEGAP`, `PEKGY`, `PRZMA`,
   `RALYH`, `SEKUR`, `TERA`, `TRILC`, `TUCLK`, `USAK`, `USHOL`, `YESIL`, `YYAPI`)
   **119 yetersiz hücreyi** geri kazandırıyor ve **68 hücrede `13,78` puana varan**
   RSI hatalarını gideriyor. `CALC_VERSION = "bist-session-v4"` yükseltmesiyle
   başlangıçta tüm 632 kayıt otomatik yeniden özetlenecek ve `bist_screener.py`
   içinde `bist_historical_trades` kaynak etiketi korunacaktır.
2. **BIST yardımcı geçmiş, eksik gün ve ölçek düzeltmeleri.**
   - `_groups()` içinde bir önceki periyotta eksik kalan günün (ör. Cuma) bir
     sonraki tam haftayı yanlışlıkla `incomplete=True` işaretlemesi giderildi ve
     `include_partial=False` için açık `forming` mum koruması eklendi.
   - `_series()` içinde geçerli OHLC taşıyan `v == 0` satırlarının silinerek yapay
     boşluk üretmesi engellendi; `quotes()` ve `enrich()` içinde `18:30–19:00 TSİ`
     aralığında `change_pct` alanının sıfırlanmaması için `expected_session(session["end"])`
     kullanıldı.
   - `bist_user_history.overlap_factor()` son günde küçük yuvarlama farkı (`15 bps`)
     nedeniyle haksız donma (`None`) üretmeyecek ve 5 günlük gizli bölünme uçurumunu
     (`[0,5, 0,5, 0,5, 0,5, 1,0]`) reddedecek biçimde sertleştirildi.
   - `bist_delayed.daily_tail()` tek günlük işlem durması olan hisselerde sonraki
     kapanışların eklenmesini durdurmak yerine eksik seansı atlayacak şekilde
     güncellendi.
   - **Bölünme / bedelsiz / temettü uçtan uca ölçekleme (TradingView uyumu):**
     `extend_daily()` ve `install()` içinde doğrulanmış ölçek katsayısı (`overlap_factor`)
     uygulandığında yalnızca günlük OHLC değil, hisse hacmi (`volume / factor`) ve
     18 seanslık gün içi 15 dk arşivi (`bist-sessions-v2.bin`, `_rescale_intraday`)
     de idempotent biçimde geriye dönük ölçekleniyor; `bist_delayed.merge()` örtüşen
     5+ 15 dk mumda doğrudan bölünme/temettü oranını algılayıp eski seansları hizalıyor.
     621 CSV dışındaki hisseler (`DOCO`, `EKGYO`, `ISCTR`, `KRDMB`, `KRDMD` vb.) de
     `install()` içinde bölünme sonrası eski geçmişini koruyarak ölçekliyor; `current()`
     seans dışında da doğrulanmamış ölçekli hisseleri `ranking()` dışına alıyor ve
     `update()` uyarı varken aynı gün içinde `labyrinth.db` ETag yeniden kontrolü yapıyor.
   - **Veri kapsamı notu (yazılım hatası olmayan gerçek sınırlar):** `DOCO`, `EKGYO`,
     `ISCTR`, `KRDMB`, `KRDMD` yerel `BIST 621 csv, 1D.zip` arşivinde bulunmadığı
     için yalnızca `2025-09-23` sonrası 322 günlük Labyrinth geçmişine sahiptir
     (`2A: 8/15`). Ayrıca `BARMA` BIST'te tek fiyat (günde 3 müzayede: `12:45`,
     `13:45`, `17:45` TSİ) işlem gördüğünden sürekli 15 dk blok isteyen `30m–4h`
     gün içi hücreleri boştur; yeni halka arzlar (`BKRGY`, `CITAS` vb.) ise gerçek
     olarak 15 aydan kısadır.
3. **Kripto (Binance Spot) listeleme mumu, 14+1 gelişen RSI ve önbellek tutarlılığı.**
   - `BinanceMarketGateway._aggregate()` içinde borsanın ilk listeleme tarihine
     ulaşıldığında dahi (`exhausted and remaining > 0`) ilk türetilmiş mumun
     (`2D–6D`, `2W–3W`, `2M`) atılması düzeltildi; artık TradingView ile aynı
     biçimde gerçek listeleme mumu korunurken yalnızca sayfa sol kenarındaki kesik
     parça atlanır. `CryptoTrackerDisplay` kontrol noktası `version 3` yükseltmesiyle
     etkilenen türetilmiş periyotları (`2D–6D`, `2W–3W`, `2M`) temiz yeniden kurar
     ve `MAX_BYTES` 8 MiB'e çıkarıldı.
   - `crypto_tracker_warmup.py` ve `crypto_tracker_display.py` içinde 14 kapanmış +
     1 açık (= 15) mumlu yeni coinler için gelişen mum tohumu (`_developing_seed`),
     `1h/2h/4h` yetersiz geçmişinin 6 saat beklemeden sonraki kapanışta yeniden
     denenmesi ve `_update_window()` hatasının kardeş periyotları iptal etmemesi
     sağlandı.
   - `RsiTrackerData.advance()` mum devrinde `seed` ve `warmup_bars` alanlarını
     koruyacak, `CryptoTrackerDisplay._merge()` ise mevcut tohumu kaybetmeyecek ve
     `rsi_tracker_routes.py` `mode="auto"` / `mode="developing"` kapsamını
     koruyacak biçimde güncellendi.

**Yerel doğrulama.** `355` Python kaynağında `scripts.ci_quality lint` (Ruff lint
ve biçim) hatasız geçti. Tam Python paketinde `2.271` test (yeni 5 BIST/Kripto
regresyon testi dahil, `0` başarısızlık; `1` isteğe bağlı performans testi
atlandı, `6` `test_strategy_comparison.py` öğesi makinedeki Node 22 yerine Node
20 istediği için ortam kapısında durdu), ön yüzde `tsc --noEmit`, `eslint`,
`381 / 381` test ve `472` pakette `0` bulgulu `npm run audit:dependencies`
geçti. Üretim sunucusunda değişiklik yapılmadı; onay sonrası tek commit ve CI /
GHCR imaj yayını ile canlıya alınmaya hazırdır.

**1 Ocak 2027 · Kişisel BIST alarm akışı.** Kullanıcı yalnızca P0.1'in
yerel kaynak izin denetiminin kaldırılmasını istedi. Bu sürümde
`MARKET_DATA_RIGHTS` okunmaz. Kaynak bilgileri, sürüm ve aşama sayaçları
korunur. Seans, gecikme, eskime, fiyat ölçeği, ilk gözlem, kopma, tekrar
ve teslim teyidi kuralları devam eder. Kapalı ve gelişen mum ayrımı,
oturuma bağlı sayfalar ve P2 iyileştirmeleri korunur. Testte gerçek
Telegram mesajı gönderilmez. Kaynakların kendi erişim koşulları değişmez.

**Yayın ve veri koruması.** 1 Ocak 2027'de TSİ 15.54.19'da API ve
ön yüz `ec3a739604b8321a2b2a893239c5089f829e3ca2` sürümüne geçti.
15.54.52'de bağımsız kabul tamamlandı. [Beş CI işi](https://github.com/Rapto0/Rapot/actions/runs/53139824631)
ve [imaj yayını](https://github.com/Rapto0/Rapot/actions/runs/53139825859)
geçti. 2.272 Python ve 381 ön yüz testi başarılı oldu. CI'da atlanan
isteğe bağlı çevrimdışı performans testi ayrıca yerelde geçti.
Dört servis sağlıklı, yeniden başlatma sayıları sıfırdı. Middleware ve
PostgreSQL aynı süreçlerde kaldı. Özel ayarlar ve kullanıcı CSV arşivi
değişmedi. Ana veritabanının 1.183.744 baytlık kopyası ayrı makinede
geri yüklendi. Şema ve satırlar karşılaştırıldı. Geçişte 15 tablonun
tamamı aynıydı. 4 etkin kural, 631 üyeli liste, 2.524 durum ve
166 geçmiş olay korundu. Olay saklama süresi 30 gün olarak kaldı.

**Canlı alarm ve bildirimsiz kabul.** Günlük üç kuralda ve haftalık bir kuralda
Telegram seçimi açık. Motor `delayed` durumunda. 16.06.12 TSİ ölçümünde
dört kuralın her birinde 631 pay 23 tur tarandı. 58.052 kontrolde
hatalı döngü sıfırdı. 626 kayıtlı seans serisi vardı. [1 Ocak tatilinde](https://www.borsaistanbul.com/files/pay-piyasas%C4%B1-2027-y%C4%B1l%C4%B1-tatil-tablosu.pdf#page=1)
900–3.600 saniye aralığında geçerli yeni mum ve tetik yoktu.
Telegram `getMe` ve `getChat` ile bot ve özel sohbet doğrulandı.
Teslim kuyruğunda bekleyen, belirsiz veya başarısız olay yoktu.
Yalıtılmış testte 99 → 101 geçişi tek olay ve sahte Telegram sunucusuna tek istek
üretti. Tekrarlı tarama ikinci teslim oluşturmadı. Gerçek mesaj
gönderilmedi ve üretime test olayı yazılmadı.

**BIST kaynak kapsamı.** Yeni imajın sunucudaki bağımsız indirmesinde
HTTP 200 ile 93.178 geçerli seans mumu alındı. 631 payın 624'ünde
son mum 31 Aralık, birinde 29 Aralık tarihliydi. Altı pay için bu
dosyada uygun mum yoktu. Üretim arşivi önceki seansları da saklar.
Yayın öncesi yedekteki dört kuralın 31 Aralık 18.29 TSİ tekrarında
son kayıtlı alım zamanlarıyla kural başına 153 pay hazırdı. Sonradan
gelen güncellemeler önceki gözlemlerin zamanını değiştirebildiği için
bu sayı seansın tamamını ölçmez. Aynı mumlara tam 15 dakika gecikme
varsayımı uygulanan ayrı deneyde kural başına 622 pay hazırdı.
İlk gözlemler tetik üretmedi. İki deney de çevrimdışıydı.

**Erişim ve ekranlar.** Dış HTTPS kontrolünde 13 sayfa ve 43 statik
dosya açıldı. Sekiz özel API ucu yöneticiyle 200, anonim istekle
401 verdi. Tek kullanımlık WebSocket bileti yeniden kullanılamadı.
BIST ve Kripto için takipçi ve tarayıcı kesitleri tekrar okundu.

**Günlük arşiv ve RSI.** 16.00 TSİ'de 31 Aralık kapanışları devreye
girdi. Önceki 2.443.631 mumun tarih ve değerleri birebir korundu.
616 yeni mumla 632 araçta toplam 2.444.247 günlük mum var. Pay listesi
7 sayfada tekrarsız 631 sembol döndürdü. 16 periyottaki 10.096
hücrenin 9.510'u güncel, 90'ı eski sayısal değer taşıdı. 471 hücrede
geçmiş yetersizdi. Kalan 25 hücrede sayısal değer yoktu. 2D sırası
doğrulandı. THYAO (64,416894), GARAN (54,944108) ve ASELS (76,505794)
için grafikteki kapanışlardan bağımsız Wilder RSI(14) hesabı ile API
arasındaki mutlak fark 0,000001'in altında kaldı.

Günlük RSI 616 payda güncel. 14 payda son değer eski, ISBTR'de
kesintisiz son altı mum yetmiyor. Eksik payların son kayıt tarihleri aşağıda.

| Son tarih | 31 Aralık kapanışı eksik paylar |
| --- | --- |
| 30 Aralık 2026 | GUNDG, PEKGY, PRZMA, RALYH, SEKUR, TUCLK |
| 29 Aralık 2026 | MEGAP, PAPIL |
| 18 Aralık 2026 | DUNYH |
| 27 Ekim 2026 | TERA, TRHOL |
| 14 Ekim 2026 | ISBTR |
| 31 Aralık 2021 | ISKUR |
| 13 Aralık 2021 | ISATR |
| 18 Ekim 2021 | UMPAS |

**Grafik geçmişi.** THYAO günlük 8.337 mum dokuz sayfada 11 Ağustos
1993'e, DOAS üç günlük 1.896 mum iki sayfada 17 Haziran 2004'e kadar
okundu. THYAO 15 dakikalık 576 mum 8–31 Aralık aralığındaydı.
Önceki sayfalarda tekrar ve sıra hatası yoktu. Geçersiz sürümle
sayfalama üç seride de 409 verdi. Haftalık ve saatlik THYAO geçmişi
de açıldı.

**Son kontrol ve açık kabul.** Geçmiş karşılaştırması sırasında günlük
önbelleğin gösterge özetlerini yazan işlem iki kez SQLite kilidine takıldı.
Otomatik tekrarlarla 16.06 TSİ'de 632 kaydın tümünde gösterge özeti,
RSI başlangıç değerleri ve güncel hesap sürümü doğrulandı. Son üç
dakikada yeni kilit hatası görülmedi. Günlük RSI ve EMA20 filtresinde
616 pay yedi sayfada eksiksiz ve sıralı döndü. Kullanıcı tabloları,
özel ayarlar ve CSV aynı kaldı. Diskte yaklaşık 2,1 GiB boş alan var.
30 günlük olağan saklama süresini dolduran iki geçmiş olay son kontrolde
hâlâ veritabanında ve geçiş yedeğinde bulunuyordu.

Bir sonraki açık seansta güncel mumla kural başına hazır pay sayısı
ve doğal eşik geçişi ayrıca ölçülmeli. Gerçek Telegram teslimi bu
bildirimsiz testin kapsamı dışında kaldı. Yeni izleme görevi kurulmadı.

**31 Aralık 2026 · P0–P2.** API ve ön yüz `d3bcb4c` ile 20.58.51 TSİ'de
yayımlandı. 20.59.06 TSİ'deki kabulde dört servis sağlıklıydı. 15 tablo,
4 etkin kural, 631 üyeli liste, 2.524 durum ve geçişteki 183 olay korundu.
Zorunlu izin denetimi bu sürümde BIST ve ilgili teslimleri bekletti.
[Yerel deney ve kapsam](RAPOT_VERI_KALITESI_P0_P2.md).

**29–30 Aralık 2026 · Gecikmeli alarmlar ve veri kalitesi.** Üretimdeki
`175a0b7` ve `02b3a85` sonrasında 30 Aralık 15.16 UTC'de `01085f4`
devreye girdi. Katalog 631 pay ve DMLKT içerir. Sertifika, mevcut
631 paylık kişisel alarm listesine eklenmedi. Üç günlük kuralın ve
bir haftalık kuralın ana periyotları korunur.
[30 Aralık incelemesi](RAPOT_VERI_KALITESI_2026-12-30.md).

## Önceki kayıtlar

**14 Aralık 2026 · Birleşik yayın adayı.** 10 Aralık üretim ön yüzü
ve 11–13 Aralık veri akışı çalışmaları aynı kaynakta birleştirildi.
Gecikmeli BIST seçimi, işlem filtreleri ve CSV, alarm teslim filtreleri,
AI rapor aktarımı, araştırma araması ve takvim sayaçları yeni akışlarla
birlikte çalışır. Ön incelemede dört servis sağlıklı, API kaynağı
`638b043`, ön yüz kaynağı `92d4aad` ve boş disk yaklaşık 4,68 GiB idi.
Kesin yayın ve üretim kabulü bu kayda ayrıca eklenir.

**13 Aralık 2026 · Takvim, Sistem Sağlığı ve Ayarlar.** Faz 3B’nin
son üç ekranı bu sırayla ele alındı. Değişiklikler yerel çalışma
kopyasında. Üretim yayını ve aynı sunucudaki kabul bekliyor.

1. **Takvim.** Ekonomik duyurular İstanbul tarihine göre bugünden
   açılıyor. Tüm kayıtlar, ülke, önem ve tarih aralığı aynı uçtan
   filtreleniyor. Saati bilinen duyurularda tarih ve saat birlikte TSİ’ye
   çevriliyor. Saati açıklanmayanlarda geri sayım yapılmıyor. Finnhub ek
   akışı kullanılamadığında resmî kayıtlar gösteriliyor. 15 Aralık ABD
   üretici fiyat endeksi, 17 Aralık ABD dış ticaret fiyat endeksleri ve
   TCMB toplantı özeti resmî takvimlerden eklendi. 2027 BIST tatil
   projeksiyonu ekranda tahmini olarak işaretleniyor.
   [BLS Aralık takvimi](https://www.bls.gov/schedule/2026/12_sched_list.htm) ·
   [TCMB PPK takvimi](https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB%20TR/Main%20Menu/Temel%20Faaliyetler/Para%20Politikasi/PPK/2026) ·
   [BIST tatil günleri](https://www.borsaistanbul.com/resmi-tatil-gunleri)
2. **Sistem Sağlığı.** API’nin yapılandırılmış 503 yanıtı kısmi arıza
   olarak görünüyor. Veritabanı, gerçek zamanlı servis ve alarm motoru
   ayrı gösteriliyor. Son ölçüm, güncel/izlenen sembol sayısı ve fiyat
   yaşları ekranda. Kayıtlar, sunucu tarih ve saatiyle gösteriliyor.
   Okuma hatasında neden ve varsa son alınan sayfa görünüyor. Log dosyası
   değiştiğinde en yeni sayfa yeniden açılabiliyor.
3. **Ayarlar.** Kaynak durumu Sistem Sağlığı’na, şablonlar Araştırma
   Merkezi’ne bağlandı. JSON dışa aktarma, beş yönetilen tarayıcı
   tercihinin geçerli alanlarını kullanıyor. Sıfırlama onayda seçilen
   anahtarı kaldırıyor. Depolama engeli ekranda belirtiliyor ve diğer
   sekmedeki tercih değişiklikleri listeye ve alarm sesi düğmesine
   yansıyor.

Yerel FastAPI, standalone Next.js ve Chromium ile 320, 390 ve 1.366
pikselde sayfa genişliği ve akışlar doğrulandı. Takvim kabulü kaynak
kesintisini, birleşik filtreleri ve saat bilgisi eksik kayıtları kapsadı.
Sağlık kabulü 503’ten 200’e dönüşü, log filtresini, arşiv sayfasını ve
dosya değişiminden toparlanmayı kapsadı. Ayarlar kabulünde JSON indirme,
tek tercih sıfırlama, depolama engeli, ses tercihi ve sekmeler arası
eşitleme geçti.

Yük testi dahil 2.077 Python ve 353 ön yüz testi geçti. Ruff, ESLint,
tip denetimi, üretim derlemesi ve standalone API proxy/WebSocket kontrolü
tamamlandı. 470 kilitli bağımlılığın denetiminde bulgu çıkmadı.

Sonraki adım aynı VPS’te API ve ön yüzün birlikte yayın kabulü. Gerçek
seans ölçümü, BIST’in dört mevcut kuralının izinli veri kabulü ve
sunucunun kaynak ölçümü ayrı açık işler olarak kalıyor.

**13 Aralık 2026 · Araştırma Merkezi.** Yönetici yeni şablon oluşturabilir,
kayıtlı şablonun adını, işlem türünü ve JSON parametrelerini düzenleyebilir.
Eski kayıtlar mevcut depodan yüklenir. Sunucu kayıt sahibini ve düzenlenen
sürümü doğrular. Çakışmada taslak ekranda kalır ve son kayıt yeniden açılabilir.

Seçili şablon veya tüm liste sürüm 1 JSON dosyası olarak indirilebilir.
Dosya önizlemesi içeri alınacak şablonları gösterir. Onaylanan şablonlar
tek veritabanı işlemiyle yeni kopyalar olarak kaydedilir. Tek nesne ve
düz şablon dizisi de kabul edilir. Dışa aktarılan şablonlarda sunucu kimliği
ve sürüm tarihi bulunmaz. Hesap başına 100 şablon sınırı geçerlidir.

Şablondaki semboller ve portföy pozisyonları seçimde gösterilir. Sembol
ve piyasa elle de girilebilir. Grafik seçili enstrümanı açar, AI formu
sembol ve piyasayla dolar, Takipçi aynı piyasa ve sembol aramasıyla açılır.
AI yorumu kullanıcı isteğiyle çalışır.

390 ve 1.366 pikselde yerel Chromium ile yönetici oturumu, şablon oluşturma,
düzenleme çakışması, tekli ve toplu JSON aktarımı ile üç hedefte sembol
ve piyasanın korunması doğrulandı. AI açılışında yorum isteği sıfırdı.
Yük testi dahil 2.075 Python ve 348 ön yüz testi, Ruff, ESLint, tip denetimi,
üretim derlemesi ve standalone proxy/WS kontrolü geçti. 470 bağımlılıkta
denetim bulgusu sıfırdı. Yayın ve üretim kabulü bekliyor.

**13 Aralık 2026 · AI ve Strateji Laboratuvarı.** Manuel analiz arşivinde
seçilen kayıt doğrudan kendi detay uç noktasından açılıyor. Saklanan
güven puanı, risk, açıklama, destek/direnç seviyeleri ve periyot matrisi
birlikte gösteriliyor. Eski düz metin raporların satır düzeni korunuyor.
Son 16 manuel kayıt, sinyale bağlı eski kayıtlar elendikten sonra
seçiliyor. Yeni yorum için arşivde ayrı bir düğme var. Kayıtlı strateji
ve periyodu doğrulanabilen raporlar bu seçimlerle tekrar çalıştırılıyor.

`/ai` adresi `symbol`, `market`, `strategy` ve `timeframe` değerlerini
formda açıyor. Giriş bağlantısı bu seçimi koruyor. Strateji Laboratuvarı
üstteki sembol, piyasa ve stratejiyi izliyor. URL açılışı ve arşiv seçimi
kayıt okuma ve form doldurma adımlarıyla sınırlı. Hesaplama isteği
kullanıcı düğmesine bağlı. Yeni arşiv seçimi önceki detay isteğini iptal
ediyor ve açılan rapora odaklanıyor.

Yerel FastAPI, Next.js ve Chromium ile 390 ve 1.366 pikselde URL ön dolumu,
misafir bağlantısı, arşivde seviye/güven/periyot görünümü, satır düzeni ve
Laboratuvar eşgüdümü doğrulandı. Arşiv açılışında model çağrısı sıfırdı.
Yeniden yorumla düğmesi, kayıtlı haftalık COMBO seçimiyle sentetik modele
bir istek iletti. Yük testi dahil 2.072 Python ve 346 ön yüz testi, Ruff,
ESLint, tip denetimi, üretim derlemesi ve standalone proxy/WS kontrolü
geçti. 470 bağımlılıkta denetim bulgusu sıfırdı.

Üretim yayını bekliyor.

**13 Aralık 2026 · İşlem analizi.** TRY ve USDT için ayrı kümülatif
gerçekleşmiş PnL eğrileri, maksimum düşüş ve sembol bazında dağılım
eklendi. Analiz, tablo filtresinden ve son 100 kayıt sınırından bağımsız
olarak tüm kapanmış işlem geçmişini kullanıyor. Kümülatif PnL sıfırdan
başlıyor. Maksimum düşüş, önceki zirve ile sonraki dip arasındaki en büyük
tutar farkı. Kapanış zamanı aynı olan işlemler tek gözlemde toplanıyor.

Kapanış zamanı eksik, PnL'si kayıtlı işlemler sembol dağılımına katılıyor.
Eğri ve düşüş hesabı yalnız kapanış zamanı ve PnL'si belli kayıtlara
dayanıyor. Eksik kayıtların sayısı ekranda gösteriliyor. Sunucu büyük
geçmişte grafik noktalarını sınırlandırırken zirve, dip ve düşüşü tüm uygun
kapanışlardan hesaplıyor. Sembol dağılımı mutlak PnL etkisine göre sıralı
ve sayfalı.

Yerel Chromium'da 320, 390 ve 1.366 pikselde sentetik kapanışlarla iki grafik,
sayfalama ve tablo filtresinden bağımsız analiz doğrulandı. TRY eğrisi
+70 ve düşüşü 60, USDT eğrisi +22 ve düşüşü 8 oldu. Ayrı 25.000 kapanışlık
yerel SQLite ölçümünde iki para birimi için 12.500'er kayıt değerlendirildi.
Yanıt her grafik için 183 nokta döndürdü. Beş ölçüm 369–444 ms sürdü.
Yük testi dahil 2.071 Python ve 344 ön yüz testi, Ruff, ESLint, tip
denetimi, üretim derlemesi ve standalone proxy/WS kontrolü geçti.
470 bağımlılıkta denetim bulgusu sıfırdı.

**13 Aralık 2026 · İşlemler ekranında canlı fiyat ve para birimi toplamları.**
Açık Binance Spot TRY ve USDT pariteleri mevcut fiyat WebSocket'ini
kullanıyor. Açık alış ve satış kayıtlarında giriş fiyatı, miktar ve
güncel fiyat üzerinden gerçekleşmemiş kâr/zarar ve yüzde gösteriliyor.
Bağlantı kesilirse tabloda son fiyat kaydı kalıyor. Canlı değerleme ve
toplamlar, güncel fiyat geldiğinde yeniden hesaplanıyor.

Gerçekleşmiş ve gerçekleşmemiş PnL kartları TRY ile USDT'yi ayrı gösteriyor.
Gerçekleşmiş toplamlar kapanmış işlem kayıtlarından geliyor. Kapanış
PnL'si eksikse ilgili para biriminin gerçekleşmiş toplamı bekliyor. Açık pozisyon
toplamları, işlem geçmişindeki 100 satır ve durum filtresinden bağımsız
olarak sunucuda parite bazında gruplanıyor. Kapsam satırında kaç açık
pozisyonun değerlendirildiği görünüyor. Açık BIST pozisyonları TRY
kapsamında sayılıyor ve bu aşamada canlı değerleme bekliyor. TRY veya
USDT olarak belirlenemeyen kayıtlar bu iki toplamın dışında kalıyor.

Yerel FastAPI, Next.js ve Chromium'da 390 ve 1.366 pikselde üç kripto
paritesi sentetik WebSocket fiyatlarıyla sınandı. Test toplamları TRY
için gerçekleşmiş +75 ve gerçekleşmemiş +25, USDT için gerçekleşmiş
−12 ve gerçekleşmemiş +100 oldu. Kapalı işlem filtresi ve bağlantı
kesintisi doğrulandı. Yük testi dahil 2.068 Python ve 343 ön yüz testi,
Ruff, ESLint, tip denetimi, üretim derlemesi ve standalone proxy/WS
kontrolü geçti. Eksik kapanış PnL'si kuralı ayrıca API ve yük testinde
doğrulandı. 470 bağımlılıkta denetim bulgusu sıfırdı.

**13 Aralık 2026 · Alarm düzenleyicisi.** Kalıcı alarm, eski sunucu alarmı
ve izleme listesi formları BIST ile Binance USDT kataloglarından öneri
gösteriyor. Seçilen kodlar kaldırılabilir etiketlerle gösteriliyor.
Toplu giriş boşluk, virgül ve satır sonu ile ayrılıyor. Geçersiz grup
mevcut seçimi koruyor. Katalog dışında elle girilen kodlar için listeye
ekleme ile veri kapsamı ayrı kontrol ediliyor.

Özel Pine ayarlarında temel parametreler ve gelişmiş periyot eşikleri
ayrı panellerde. Yeni simülasyon tek sembolde en çok 200 kapanmış mumu
mevcut koşul değerlendiricisi ve tekrar kurallarıyla inceliyor. Eksik
veri, değerlendirilen mum sayısını azaltıyor. Desteklenen standart mum
alanları ve özel Pine çıktıları kullanılabilir. Ana periyottan farklı
standart alanlar, COMBO ve HUNTER için bu önizleme kullanılmıyor.
Simülasyon alarmı kaydetmez ve bildirim oluşturmaz. BIST verisi mevcut
kaynağın erişimine bağlıdır.

Sesli uyarı Alarmlar ve Ayarlar ekranlarından bu tarayıcı için açılıyor.
Tarayıcı, yeni sekmede ses için ilk kullanıcı etkileşimini bekleyebilir.
Merkezdeki yeni gelişmiş alarm tetiklerinin periyodu olayla birlikte
saklanıyor. Olay ve bildirim bağlantıları desteklenen sembol ve periyotla
grafiği açıyor. Tek sembollü kural doğrudan açılabiliyor. Çok sembollü
kuralda son tetik varsa onun grafiği gösteriliyor. Eski olaylar ve grafiğin
desteklemediği periyotlar için bağlantı, sembolün grafiğini açıyor.

390 ve 1.366 pikselde yerel Chromium ile klavyeden katalog seçimi,
hatalı toplu girişin seçimi koruması, Pine ayar katmanları ve 200 kapanmış
mumda iki tetik doğrulandı. Akıştan gelen yeni olay bir ses üretti,
grafik 1 saatle açıldı. Test fiyatları sentetik, Telegram teslimi kapalıydı.
Salt okunur ayrı kontrolde Binance Spot'tan 500 BTCUSDT saatlik mumu
alındı. Son 200 kapanışta RSI(14)'ün 50'yi yukarı kesmesi koşulu yedi
tetik verdi.
Yük testi dahil 2.066 Python ve 341 ön yüz testi, Ruff, ESLint, tip
denetimi, üretim derlemesi ve standalone proxy/WS kontrolü geçti.
SQLite güncellemesi eski olay kaydını korudu. 470 bağımlılıkta denetim
bulgusu sıfırdı.

**12 Aralık 2026 · Alarm merkezi ve canlı olaylar.** Yönetici oturumu,
mevcut fiyat WebSocket'i üzerinden kendi alarm olaylarına da abone oluyor.
Sunucu tetik kaydını yazdıktan sonra açık Rapot ekranında kural adı,
sembol ve grafik bağlantısıyla bir bildirim gösteriliyor. Alarmlar ekranı
yalnız yeni olayları istiyor. Bağlantı yeniden kurulduğunda son kayıtlar
eşitleniyor. Beş saniyelik geçmiş sorgusu bağlantı kesintilerinde sürüyor.

Yerel FastAPI, Next.js ve Edge Chromium ile bir BTCUSDT fiyat kuralı
oluşturuldu ve etkinleştirildi. Test fiyatı 90'dan 110'a çıktığında canlı
bildirim masaüstünde 239 ms, 390 pikselde 89 ms içinde göründü. Aynı
olay geçmişte sırasıyla 479 ve 322 ms içinde yer aldı. WebSocket'in
kullanılamadığı mobil koşuda geçmiş 4,95 saniyede yenilendi. Bu süreler
yerel motora test fiyatı verildiği andan başlıyor.

115 seviyesinde aynı kural ikinci olay üretmedi. Duraklatma ve silme
tarayıcıdan yapıldı, olay geçmişi korundu. THYAO ve BTCUSDT aynı izleme
listesine kaydedildi. Son masaüstü koşusunda geçmişteki bağlantı açıldı
ve BTCUSDT'nin Kripto grafiğine gittiği doğrulandı.
Testte Telegram teslimi kapalıydı. Yük testi dahil 2.062 Python ve 340 ön
yüz testi, Ruff, ESLint, tip denetimi, üretim derlemesi ve standalone
proxy/WS kontrolü geçti. 470 bağımlılıkta denetim bulgusu sıfırdı.

**12 Aralık 2026 · Takipçi ilk açılış ve geri dönüş tarayıcı kabulü.**
Yerel ilk denemede Binance WebSocket bağlantısı kuruldu. Genel REST
adresinden sembol kataloğu alınamadığı için `/symbols/crypto` 503 döndü.
Binance'in herkese açık piyasa verisi adresi katalog ve mum isteklerini
yanıtladı. Ortak salt okunur piyasa ağ geçidi bu adresi kullanıyor.
Katalog yalnız işlemdeki Spot çiftlerini istiyor. Aynı 540 USDT çiftinin
yerel karşılaştırmasında sıkıştırılmış yanıt 148.141 bayttan 54.172 bayta
indi. [Binance Spot REST belgeleri](https://developers.binance.com/en/docs/products/spot/rest-api) ·
[Sembol kataloğu parametreleri](https://developers.binance.com/en/docs/catalog/core-trading-spot-trading/api/rest-api/general).

Takipçi sembol listesini URL ve tercihleri okuduktan sonra istiyor. İlk
sayısal RSI bekleniyorsa beşinci saniyede erken kontrol yapılıyor.
Hazırlık sürerse 10 ve 20 saniyelik hazırlık aralıkları devreye giriyor.
Sekme içinde aynı takip kimliği tekrar kullanılıyor. Etkin olmayan
sayfanın son yanıtı iki dakikaya kadar tutuluyor ve yeni yanıt gelene
kadar son kayıt olarak gösteriliyor. İlk kullanıma hazır tablo ölçümü, aynı
görünür satırda hem fiyat hem sayısal RSI olmasını gerektiriyor. İlk canlı
RSI ayrı ölçülüyor. [Takipçi testleri](../frontend/tests/rsi-tracker.test.mjs).

Yerel FastAPI, Next.js ve Chromium ile gerçek Binance Spot üzerinden
görünür 25 sembol ve 400 RSI hücresi ölçüldü. Süreler tarayıcı gezinmesi
veya tıklamasıyla başlar. İlk sayısal RSI ile ilk kullanılabilir satır bu
koşularda birlikte görüldü.

| Yerel koşu | İlk fiyat | İlk fiyat ve RSI aynı satırda | İlk canlı RSI | Son gözlem |
| --- | ---: | ---: | ---: | --- |
| Masaüstü ilk açılış, 22.38 TSİ | 8,05 sn | 23,15 sn | 23,15 sn | 90. sn'de 69/400 sayısal, 48 canlı |
| Masaüstü tekrar soğuk açılış, 22.40 TSİ | 19,37 sn | 33,25 sn | 43,41 sn | 65. sn'de 48/400 sayısal, 32 canlı |
| Aynı masaüstü koşusunda ikinci sayfa | 1,05 sn | 15,60 sn | 25 sn içinde görülmedi | 5 sayısal kayıt |
| Aynı masaüstü koşusunda 25 sn sonra ilk sayfaya dönüş | 0,04 sn | 0,04 sn | 10,07 sn | İlk ekranda 48 sayısal son kayıt |
| 390 px mobil ilk açılış, 22.43 TSİ | 8,91 sn | 23,15 sn | 23,15 sn | 48. sn'de 27/400 sayısal, 20 canlı |
| Mobilde 14 sn sonra ilk sayfaya dönüş | 0,03 sn | 0,03 sn | 18 sn içinde görülmedi | İlk ekranda 27 sayısal son kayıt |
| Daraltılmış katalogla son masaüstü ilk açılış, 22.45 TSİ | 9,26 sn | 12,99 sn | 23,11 sn | 62. sn'de 52/400 sayısal, 32 canlı |
| Son masaüstü koşusunda 25 sn sonra ilk sayfaya dönüş | 0,04 sn | 0,04 sn | 10,10 sn | İlk ekranda 52 sayısal son kayıt |

Tam evren taramasından dönüşte ilk kullanılabilir satır masaüstünde
0,04 sn, mobilde 0,03 sn içinde görüldü. Her iki tarayıcıda da sayfalama
ve görünüm değişimlerinde tek takip kimliği kullanıldı. 390 pikselde
yatay kaydırma tablo içinde kaldı. Yerel BIST kontrolünde 25 satır açıldı
ve yapılandırılmış canlı RSI kaynağı olmadığı gösterildi.

Yük testi dahil 2.062 Python ve 338 ön yüz testi geçti. Ruff, ESLint,
tip denetimi, üretim derlemesi ve standalone API/WebSocket proxy kontrolü
geçti. Bağımlılık denetiminde 470 pakette sıfır bulgu kaydedildi.

Takipçi'nin ilk açılış süresi ve canlı RSI kapsamı üretimde ayrıca ölçülür.

**12 Aralık 2026 · İkili ve dörtlü grafik yerleşimleri.** Üst çubukta
tekli, ikili yatay, ikili dikey ve dörtlü ızgara seçilebiliyor. Dar
ekranlarda grafikler alt alta diziliyor. Karşılaştırma panelleri ana
sembole bağlı başlıyor. Her panel kendi sembolünü ve periyodunu kullanabilir
ve seçimini ana grafiğe taşıyabilir. Yerleşim değişirken ana tuval ve açık
sayfadaki panel seçimleri korunuyor.

İmleç eşitleme iki yönlü ve isteğe bağlı. Paneller aynı zaman anını kendi
mum aralığında gösteriyor. O aralıkta mum yoksa eşleşme gösterilmiyor.
Ana grafik mevcut canlı Binance mum akışını kullanıyor. En çok üç ek
panel, panel başına en çok 240 mumla ve kriptoda 60 saniyelik yenilemeyle
çalışıyor. BIST karşılaştırması yapılandırılmış günlük kapanış kaynağını
kullanıyor. Gizlenen paneller kaldırılıyor ve bekleyen sorguları iptal
edilebiliyor. [Grafik testleri](../frontend/tests/chart-route.test.mjs).

Yerel Chromium'da 1.366, 390 ve 320 piksel genişlikte sentetik verilerle
yerleşimler, bağımsız sembol ve periyot seçimi, ana sembolü izleme ve ana
grafiğe taşıma geçti. Masaüstünde iki yönlü imleç, 1 saat ve 4 saatlik
mumlar arasında doğrulandı. Yerleşim değişikliği geçmiş isteği başlatmadı.
Kullanıcının sola kaydırması geçmiş isteğini başlattı. Yük testi dahil
2.061 Python ve 336 ön yüz testi, Ruff, ESLint, tip denetimi, üretim
derlemesi ve standalone API/WebSocket proxy kontrolü geçti. 470 bağımlılıkta
sıfır denetim bulgusu vardı.

**12 Aralık 2026 · Canlı kripto mumu ve grafik geçmişi.** `/chart`, aktif
Binance Spot sembolünün yerel periyoduna mevcut fiyat WebSocket'i üzerinden
abone oluyor. Aynı mumun OHLCV değerleri güncelleniyor, bir sonraki mum
geldiğinde seriye ekleniyor. Sağ kenarda açık mumun kapanış sayacı var.
Akış koptuğunda son kayıt tutuluyor. Aradaki mumlar eksikse grafik güncel
geçmiş yanıtını bekliyor. Bir mum aboneliğine kapasite ayrılamazsa fiyat
akışı sürüyor ve mum aboneliği 30 saniye sonra tekrar deneniyor.

Binance'in yerel 13 grafik periyodu WebSocket kullanıyor. Birleştirilmiş
periyotlar periyodik API yanıtıyla, BIST mumları yapılandırılmış gün sonu
kaynağıyla gösteriliyor. Sola kaydırma, ilk görünen muma yaklaşınca `before`
ile en çok 500 eski mum istiyor. Aynı anda tek sayfa yükleniyor. Yeni mumlar
mevcut zaman aralığı korunarak sola ekleniyor. Bu görünüm için ek geçmiş
sınırı 4.000 mum. Alt çubuktan elle yükleme ve hata sonrası yeniden deneme
var. Sembol, periyot veya oturum değişince bekleyen geçmiş isteği iptal
ediliyor. [Grafik testleri](../frontend/tests/chart-time.test.mjs) ·
[WebSocket istemci testleri](../frontend/tests/binance-ticker.test.mjs).

Yerel Chromium'da 1.366, 390 ve 320 piksel genişlikte sentetik HTTP ve
WebSocket yanıtlarıyla aynı mumun iki güncellemesi, kapanış sayacı, farklı
sembolün elenmesi ve geçmişin bitişi doğrulandı. Masaüstünde sola kaydırma
700 muma 80 eski mum ekledi ve merkezdeki zamanı korudu. Dar ekranlarda
alt çubuktan elle geçmiş yükleme geçti. Yük testi dahil 2.061 Python ve
334 ön yüz testi geçti. Ruff, ESLint, tip denetimi, üretim derlemesi ve
standalone API/WebSocket proxy kontrolü geçti. 470 bağımlılıkta sıfır bulgu
kaydedildi.

**12 Aralık 2026 · Grafik yerleşimi ve çizim araçları.** Grafik çalışma
alanı, izleme paneli ve işlem pencerelerini ayrı alanlarda düzenliyor.
Fiyat tuvali ekrana göre boyutlanıyor. `ResizeObserver`, izleme paneli
açılıp kapandığında mevcut grafiğin boyutunu değiştiriyor. Tarayıcı tam
ekran isteğini reddederse uygulama içi tam ekran kullanılabiliyor.

Çizim araçları soldaki aranabilir panelde. Araç seçilince panel kapanıyor
ve dar ekranda fiyat tuvali çizime açılıyor. Çizimler piyasa, sembol ve
zaman dilimine göre tarayıcıda saklanıyor. Bir çizim iptal edilirken
Escape önce çizim işlemini kapatıyor.
[Çizim testleri](../frontend/tests/chart-drawings.test.mjs) ·
[Grafik yaşam döngüsü testleri](../frontend/tests/chart-time.test.mjs).

Yerel Chromium'da sentetik API yanıtlarıyla 1.366, 390 ve 320 piksel
genişlikte sol panel, iki noktalı trend çizgisi, zaman dilimine göre ayrı
kayıt ve tam ekran dönüşü geçti. 390 ve 320 pikselde çizimler dokunmayla
yapıldı ve tarayıcı tam ekran isteğini reddettiğinde uygulama içi kip
doğrulandı. Masaüstünde izleme paneli kapatılıp açıldığında aynı fiyat
tuvali yeni genişliğe uydu. Yük testi dahil 2.060 Python ve 328 ön yüz
testi geçti. Ruff, ESLint, tip denetimi, üretim derlemesi ve standalone
API/WebSocket proxy kontrolü geçti. 470 bağımlılıkta sıfır bulgu kaydedildi.

**12 Aralık 2026 · Grafik araç çubuğu ve izleme paneli.** Sembol arama,
zaman dilimi, fiyat durumu ve gösterge menüsü üst araç çubuğuna taşındı.
İzleme paneli sunucu listelerini ve bu tarayıcıdaki eski listeleri ayrı
sekmede açıyor. Liste adlandırma, sembol ekleme ve silme pencereleri ayrı
bileşende. Zaman dilimi ve gösterge menüleri dar ekranda araç çubuğunun
genişliğine göre konumlanıyor.

Yerel Chromium'da 1.366, 390 ve 320 piksel genişlikte sentetik API
yanıtlarıyla sembol ve periyot değiştirme, RSI paneli açma, yerel liste
penceresi, sunucu listesi seçimi, tam evren filtresi ve ikinci sonuç sayfası
doğrulandı. Yük testi dahil 2.060 Python ve 327 ön yüz testi geçti. Ruff,
ESLint, tip denetimi, üretim derlemesi ve standalone API/WebSocket proxy
kontrolü geçti. Bağımlılık denetiminde 470 pakette sıfır bulgu vardı.
[Grafik testleri](../frontend/tests/chart-route.test.mjs).

**12 Aralık 2026 · Oturum geçişi ve grafik panelleri.** Oturum açma, çıkış
ve süre dolumunda üst çubuk, gezinme ve ana ekran çerçevesi aynı React
örneklerini korur. Ortak sorgu istemcisi, önceki oturumun bekleyen
sorgularını durdurur ve sonuçlarını temizler. WebSocket fiyat belleği
sıfırlanır. Özel sayfa içeriği ve bildirimleri yeni oturum için yeniden
kurulur. Üst çubuğun sağlık sorgusu yeni oturum kaydını kullanır.

RSI, MACD, Williams %R ve CCI panelleri açık kaldıkları sürece tek grafik
örneği kullanır. Son mumun değeri güncellenir ve yeni mum mevcut seriye eklenir. Geçmiş
düzeltilirse veya görünümün sembolü ya da periyodu değişirse seri verisi
yeniden yüklenir. Ana grafiğin görünür zaman aralığı panellerle eşitlenir.
Panel kapanırken grafik, boyut gözlemcisi ve imleç işlemi serbest bırakılır.
Gecikmeli modül yüklemesinde kapanmış panelin tekrar oluşturulması testte
engellendi. Ana grafik tuvali, veri durumu ve gösterge ayar penceresi ayrı
bileşenlere taşındı. [Grafik testleri](../frontend/tests/chart-time.test.mjs) ·
[Oturum testi](../frontend/tests/browser-preferences.test.mjs).

Yerel kabulde yük testi dahil 2.060 Python ve 324 ön yüz testi geçti.
Ruff, ESLint, tip denetimi, üretim derlemesi ve standalone API/WebSocket
proxy kontrolü geçti. Bağımlılık denetiminde 470 pakette sıfır bulgu vardı.

**12 Aralık 2026 · Tam evren taraması.** `/scanner` ekranındaki **Tam evren
taraması** görünümü, `POST /market/screener` üzerinden mevcut KAP pay evreni
ve Binance Spot USDT kataloğunda koşul ve sıralamayı sayfalamadan önce
uygular. En çok sekiz koşul aynı anda kullanılabilir. Hazır verisi olmayan
sembol o koşulu geçmez. Sonuçta her alan için veri bulunan sembol sayısı,
toplam kapsam ve kaynak zamanı gösterilir. RSI takipçisi kendi görünür
sayfasını ve izleme listesi seçimini kullanmaya devam eder.

Binance fiyatı, 24 saatlik değişimi ve USDT işlem hacmi mevcut ortak
akıştan okunur. Tarama gerektiğinde ortak sembol kataloğunu yeniler.
RSI 14, EMA 20 ve COMBO/HUNTER skorları bellekte bulunan doğrulanmış
gözlemleri kullanır. Kapanmış mum skorları sonuçta işaretlenir. Mevcut
gösterge hazırlığı sembole ve periyoda göre değişir. Tarama isteği hazır
veriyi okumakla sınırlıdır. BIST canlı fiyatı, değişimi
ve hacmi için izinli güncel kaynak eksik kaldığında alanlar boş görünür.

631 sentetik sembolde fiyat sıralaması ve dört gösterge koşuluyla 40
yerel ölçüm yapıldı. Medyan 21,78 ms, p95 56,45 ms idi. Bu süre bellek
okuma, filtreleme ve sayfalamayı kapsar. Ağ ve üretim ölçümü açık.
[API kabulü](../tests/test_market_screener.py) ·
[Ön yüz kabulü](../frontend/tests/scanner-page.test.mjs).

16:28 TSİ yerel Binance denemesinde Spot USDT kataloğu 540 sembol içerdi.
Katalog ve WebSocket başlangıcından 14,36 saniye sonra 162 sembolde fiyat,
24 saatlik değişim ve hacim hazırdı. Hacme göre azalan taramanın ikinci
sayfasında sıralı 25 sembol döndü. Bu tek gözlem, kripto piyasa fiyatı ve
hacim taramasını kapsar.

Yerel kabulde yük testi dahil 2.060 Python ve 319 ön yüz testi geçti.
Ruff, ESLint, tip denetimi, üretim derlemesi ve OpenAPI sözleşmesi doğrulandı.
Standalone testinde tarama isteğinin gövdesi, oturum çerezi ve CSRF başlığı
proxy üzerinden iletildi. Bağımlılık taramasında 470 paket için sıfır bulgu vardı.

**12 Aralık 2026 · Faz 2 API yanıt süreleri ve sağlık ekranı.** Strateji
incelemesi ve eski BIST mumlarının ağ, pandas ve seri üretim adımları
artık API olay döngüsünün dışında çalışır. Grafik ve strateji incelemesi
ortak günlük mum önbelleğini kullanır. Grafik 2010 başlangıcını, strateji
eski 2015 hesap aralığını kullanır. Fiyat önbelleği SQLite WAL modunda
çalışır. Okuma sayaçları artık işlem belleğindedir ve süreç yeniden
başlatıldığında sıfırlanır. Önceden diske yazılmış sayaçlar okunabilir.

Sağlık ekranı en yeni loglardan başlar ve daha eski bloklara geçebilir.
API her istekte en fazla 128 KiB log bloğu ve satır sınırı için bir bayt
okur. Sayfalama etkin log dosyasıyla sınırlıdır. Seviye filtresi sunucuda,
metin araması açık log sayfasında çalışır.
Sağlık göstergesi yenileme sırasında son başarılı ölçümü en fazla 90
saniye korur. Başarılı manuel AI analizi arşive yazılır ve liste yenilenir.
AI kabulünde sağlayıcı yanıtı testte üretildi. Ön yüz test aracına
`useRef`, `useCallback`, `useId` ve `useSyncExternalStore` desteği eklendi.

Yaklaşık 10 MiB sentetik logda aynı 120 satırı okuyan iki yöntemin 20'şer
yerel ölçümünde medyan süre 10,94 ms'den 0,23 ms'ye indi. Ölçüm yalnızca
dosya okuma ve satır ayrıştırmayı kapsar.
[API ve önbellek testleri](../tests/test_phase_two_responsiveness.py) ·
[AI arşiv testi](../tests/test_api_market_analysis.py).

Yerel kabulde yük testi dahil 2.051 Python ve 317 ön yüz testi geçti.
Ruff, ESLint, tip denetimi, üretim derlemesi, standalone API/WebSocket
proxy kontrolü ve OpenAPI sözleşmesi doğrulandı. Bağımlılık denetiminde
470 paket için sıfır bulgu kaydedildi.

**12 Aralık 2026 · Takipçi ilk açılış ve tekrar ziyaret.** Kripto
Takipçisi, görünür sayfada henüz hesabı olmayan sembollerden en çok
dördünün ilk RSI periyodunu bir turda hazırlıyor. Günlük canlı mum
abonelikleri önce açılıyor. Aynı temel Binance mumuna bağlı açılış
tanıkları ortak geçmiş isteğini kullanıyor. Kurallar mevcut sıra ve ortak
istek bütçesiyle değerlendirilir.

Takipçi son hazırladığı kompakt hesapları 400 hücre sınırı içinde
15 dakikaya kadar saklıyor. Başka sayfadan dönüldüğünde o sayfanın
hesapları, canlı mum eşleşmesi yeniden doğrulanana kadar önbellek
önceliği alıyor. Ön yüzde eksik hücreler ilk dakikada 10 saniyede bir,
dördüncü dakikaya kadar 20 saniyede bir yeniden okunuyor.

Aynı 25 USDT sembolüyle 09:36–09:38 TSİ yerel soğuk başlangıç ölçümü.
İlk canlı hücre 5 saniyelik örnekte görüldü. Önceki koşuda bu örnek
15 saniyedeydi. 15. saniyede en az bir canlı RSI değeri bulunan satır
sayısı 1'den 8'e çıktı. 120. saniyede 22 satırda en az bir canlı RSI,
23 satırda en az bir sayısal RSI vardı. Hücre dağılımı 231 canlı,
14 son mum ve 155 hazırlıktı. Önceki aynı zaman kesitinde 14 satır ve
207 hücre canlıydı. Bunlar tekil yerel koşular. Üretim ölçümü bekliyor.

Bu koşuda ikinci sayfaya geçip 20 saniye sonra ilk sayfaya dönüldü.
İlk yanıtta 23 satır son kaydı gösterdi. 245 hesap önbellekteydi.
Yeni mum doğrulaması ile ilk canlı hücre 10,1 saniyelik örnekte geldi,
24,1 saniyede 72 canlı hücre görüldü. Sonraki değişiklikte ortak
bağlantıda yer varsa yeni sayfanın ilk günlük abonelik grubu, eski
sayfanın abonelikleri kapatılırken açılıyor. Kapasite doluysa önce eski
abonelikler serbest bırakılıyor.

Son kaynakla 09:40–09:43 TSİ tekrar ölçümünde 120. saniyede 260 hücre
ve 21 satır canlıydı. 8 hücre son mum, 1 hücre eski ve 131 hücre hazırlık
durumundaydı. İkinci sayfadan döndükten sonraki ilk yanıtta 22 satırda
son kayıt vardı. İlk canlı hücre 4 saniyelik örnekte görüldü. Her iki
koşuda örnekleme ilk açılışta 5 saniye, geri dönüşte 2 saniyeydi.
24. saniyede ilk koşudaki 72 canlı hücreye karşı son koşuda 117 canlı
hücre ve 12 canlı satır vardı.

Son kaynakta isteğe bağlı yük testi dahil 2.047 Python testi ve 315 ön
yüz testi geçti. Ruff, ESLint, tip denetimi, üretim derlemesi ve
standalone WebSocket proxy kontrolü geçti. Bağımlılık denetimi 470 paket
için sıfır güvenlik bulgusu verdi.

**12 Aralık 2026 · Faz 1 yerel doğrulama.** 09:11–09:12 TSİ BTCUSDT soğuk
başlangıç denemesinde 18,0 saniyede 16/16 RSI periyodu hazırdı. 24,1
saniyede beş özel göstergenin her birinde en az iki farklı borsa zamanı
görüldü. Örnekleme aralığı iki saniyeydi. Aynı denemede ayrı BIST takipçi
görünümü 25 sembol istedi ve kripto kotasını kullanmadı. Önceki ağ
denemesinde bir dakikalık geçmişin 30'ar mumluk iki sayfası ayrıştı,
20 adet bir saatlik mumun kapanış sınırı ve 540 USDT çiftinin kataloğu doğrulandı.
Alarm motoru testi yerel veritabanında olayı kaydettikten sonra yalnız
ilgili yönetici WebSocket oturumuna bildirim ulaştırdı. Üretim yayını bekliyor.

25 sembol × 16 periyot karşılaştırmasının ilk turunda ilk sayısal hücre
5 saniyelik, ilk canlı hücre 10 saniyelik örnekte görüldü. 150 saniyede
210 hücre canlıydı. 240 saniyede 292 canlı, 6 son mumdan hesaplanmış,
10 eski ve 92 bekleyen hücre vardı. O örnekte 19 satırda en az bir canlı
değer vardı. Bu koşu, tek tek Binance mum aboneliği ile yapıldı. Sonraki
değişiklik aynı bağlantıda 16'ya kadar mum aboneliğini tek mesajda iletir.
[Binance abonelik protokolü](https://developers.binance.com/docs/binance-spot-api-docs/web-socket-streams)

Aynı 25 sembolün toplu abonelik turunda 120. saniyede 177 hücre canlıydı
(ilk tur 154). 240. saniyede 360 canlı, 7 son mumdan hesaplanmış, 10 eski
ve 23 bekleyen hücre görüldü. En az bir canlı hücresi olan satır sayısı
19'dan 23'e çıktı. İlk canlı hücre ikinci turda 15 saniyelik örnekteydi
(ilk tur 10 saniye). Her tur tek yerel soğuk başlangıç ölçümüdür.
Sonraki değişiklik ortak günlük, haftalık veya aylık mumları aynı istek
grubundaki türetilmiş periyotlar için yeniden kullanır. 16 periyotluk
soğuk geçmiş talebinin standart iki grubunda REST sayfa hesabı sembol
başına 18'den 12'ye indi. İlk canlı mum tanıklarının istekleri bu hesaba
dahil değildir.

Paylaşılan temel mumlarla yapılan son 120 saniyelik koşuda 207 hücre
canlı, 1 hücre son mumdan hesaplanmış ve 192 hücre beklemedeydi. 14 satırda
en az bir canlı değer görüldü. Aynı zaman kesitindeki üç yerel sonuç
154 → 177 → 207 canlı hücre oldu. Son koşu 240 saniye sürdürülmedi.

25.000 sentetik işlemli yerel bakım testinde, eşzamanlı üç WebSocket ile
REST çalışırken WebSocket teslimi p95 20,65 ms ve `/trades?limit=50`
yanıtı p95 23,84 ms ölçüldü. Ölçüm sunucu içi ASGI testidir. Dış HTTPS
kontrolünde üretim `/api/health`, `/scanner` ve `/calendar` 200 döndürdü.

Yerel kabulde 2.041 Python ve 315 ön yüz testi geçti. Standart turda
atlanan isteğe bağlı yük testi ayrıca etkinleştirilip geçti. Ruff,
ön yüz lint ve tip denetimi, üretim derlemesi ve standalone proxy/WS
testi geçti. Bağımlılık denetiminde 470 paket ve sıfır güvenlik bulgusu
kaydedildi. Compose yapılandırması örnek ortam dosyalarıyla doğrulandı.

**11 Aralık 2026 · Faz 1 yerel çalışma kopyasında.** BTCUSDT takipçisinde
Binance Spot verisiyle 16/16 RSI periyodu hazır oldu. Aynı denemede HTF RSI
Score üç, RSI Snapshot iki, RSI/SMI/RMI oy göstergeleri dörder farklı borsa
zamanında hazır sonuç verdi. İlk denemede eksik olan yedi günlük periyot
ikinci denemeden önce düzeltildi. Ölçüm tek sembolün yerel uygulamadaki
gösterge hazırlığını kapsar. Üretimde kayıtlı son sürüm aşağıdaki 7 Aralık yayınıdır.

| Sıra | Teslim ve kabul |
|---|---|
| **1 · Veri akışı** | Binance fiyatı ve metrikler ortak bellekten, grafik ve alarm mumları tek HTTP havuzundan gelir. WebSocket seçilen fiyatları 250 ms aralıkla toplar. Takipçi fiyatları saniyede bir yenilenir ve geçmiş en çok on periyotluk gruplarla hazırlanır. Resmî ekonomik takvim, seans takvimi ve isteğe bağlı EOD sağlayıcıları hazır. Açık seans BIST kabulü ve sunucu kapasite ölçümü bekliyor. |
| **2 · Performans ve modülerlik** | Olay döngüsü, ortak mum önbelleği, log sayfalama, sağlık yenilemesi, manuel analiz arşivi, tam evren taraması, oturum kabuğu ve gösterge panelleri yerel çalışma kopyasında. Grafik çalışma alanı, tuval, üst araç çubuğu, izleme paneli, çizim araçları ve işlem pencereleri ayrıldı. |
| **3A · Kabuk, Grafik, Takipçi** | Tam evren koşul ve sayfalama akışı yerel tarayıcıda geçti. Canlı yerel Binance mumları, `before` ile geçmiş ve ikili/dörtlü grafik seçimi ile eşgüdümü çalışma kopyasında. Takipçi'nin ilk kullanılabilir tablosu ve geri dönüşü gerçek Binance verisiyle yerel tarayıcıda ölçüldü. Üretim kabulü bekliyor. |
| **3B · Kalan ekranlar** | Alarm Merkezi, İşlemler, AI ve Strateji Laboratuvarı, Araştırma Merkezi, Takvim, Sistem Sağlığı ve Ayarlar çalışma kopyasında. Üretim yayını ve kabulü bekliyor. |

Her geçişte Python ve ön yüz testleri, lint, tip denetimi, üretim derlemesi,
standalone proxy/WS ve bağımlılık denetimi çalışır. Bir fazın yerel kabulü
ve sunucudaki yayımlanma kaydı ayrı tutulur. Yeni veri satın almadan ve
mevcut VPS ile ilerlenir. BIST'in dört mevcut kuralı için izinli, güncel
kaynak ve gözlemlenmiş değerlendirme gerekir. EOD anahtarı bu kabulü sağlamaz.

Sağlayıcı ayarlarında iki BIST günlük kaynak tanımlandıysa önce
`TWELVEDATA_API_KEY` kullanılır. Yalnız `EODHD_API_KEY` tanımlıysa EODHD,
borsa kimliğini ve TRY para birimini doğruladıktan sonra günlük kapanış
serisini sunar. `FINNHUB_API_KEY` izinli hesaplarda resmî takvime ek
duyurular getirir ve erişim reddinde resmî takvim gösterilmeye devam eder.
Anahtar gerektiren akışlar yerel test yanıtlarıyla doğrulandı. EVDS'nin
yayımladığı ekonomik zaman serileri için ayrı entegrasyon ve lisanslı BIST
canlı akış sözleşmesi açık. Mevcut kapanış RSI dosya beslemesi izinli
kayıtları gösterebilir. [EODHD borsa kataloğu](https://eodhd.com/financial-apis/exchanges-api-list-of-tickers-and-trading-hours) ·
[Finnhub takvim yetkisi](https://finnhub.io/docs/api/economic-calendar) ·
[TCMB EVDS kapsamı](https://evds3.tcmb.gov.tr/hakkinda)

İsteğe bağlı imzalı webhook alıcısı mevcut middleware yoluna eklendi.
Yerel testte geçerli imza kabul edildi, değiştirilmiş gövde, süresi geçmiş
imza ve eksik zaman damgası reddedildi. Gerçek bir relay, dış teslim ve
üretim ayarı bekliyor. [Webhook sözleşmesi](MIDDLEWARE.md)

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

Aşağıdaki numaralar önceki BIST yayınlarının ölçüm sırasıdır. Aktif
geliştirme sırası belgenin başındaki 1 → 2 → 3A → 3B tablosundadır.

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
