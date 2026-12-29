# Rapot Dashboard 📈

**29 Aralık · BIST alarm takibi**

Alarm Merkezi son uygun 15 dakikalık mumun kapanış saatini ve kullanılabilir
fiyat sayısını gösterir. Kural kapsamı ayrıca gösterilir. Gecikme en az 15
dakikadır. Fiyatlar iki gözlem arasında eşikten geçip geri dönebilir. İlk
geçerli değer başlangıç olarak alınır. Bir saatten eski gün içi fiyatlar ve
eksik gösterge geçmişi yeni sinyal oluşturmaz. Simülasyon bildirim göndermez.

**28 Aralık · Piyasa ekranları ve kişisel ayarlar**

- RSI Snapshot yedinci satırında haftalık 1W kullanılır. BIST grafiği,
  tarama ve gösterge önizlemesi gecikmeli veriyi veya tarihli kapanışı
  kullanır. BIST simülasyonu bildirim üretmez. COMBO ve HUNTER hesabında
  en çok 52 mum işlenir. Diğer koşullarda sonuç penceresi 200 mumdur.
- Grafik türü, hacim ve ölçek seçenekleri, gösterge katmanları, çizim
  favorileri ve hızlı alarm grafik üzerindedir. Takipçi çekmecesinde
  mini grafik ve liste işlemleri bulunur. Sembol ve periyot adresle eşleşir.
- Ayarlar sayfası çizim JSON yedeğini kullanıcı adına göre ayırır. Eski
  cihaz kayıtları kullanıcı seçimiyle kopyalanır. Araştırma şablonu silme
  işleminde sürüm ve kullanıcı kontrol edilir.
- Yönetici sağlık bilgileri `/ops/telemetry` üzerinden gelir. İşlemci
  kullanımı iki örnek arasında hesaplanır. Yeni WebSocket bağlantısı
  yeni bilet gerektirir. Biletin bellekte saklanması tek API süreci içindir.

**27 Aralık · Grafik izleme paneli**

- Başlıktan kişisel sunucu listesi, BIST Tüm veya Kripto USDT seçilir.
  Son seçim kullanıcıya göre bu cihazda tutulur. Arama ve sembol sıralama
  bütün listeye uygulanır. Fiyat istekleri görünen 50 üyeyle sınırlıdır.
- Satırdaki tutar değişimi BIST için yüzde değişimden önceki kapanışa göre
  hesaplanır. Kriptoda Binance 24 saatlik farkı kullanılır. Alt çubuk ortak
  veri zamanını, sarı nokta farklı tarihli veya bekleyen veriyi gösterir.
  Satır üzerine gelince ayrıntılar açılır.
- Kişisel listede **+** ile üyeler düzenlenir. Kaydetmeden üyelik değişmez.
  Bağlı liste alarmları da kaydedilen üyeleri kullanır. Hazır katalogları
  değiştirmek için üç noktadan **Kopyasını oluştur** seçilir.
- Üç nokta menüsünde alarm, yeniden adlandırma, yeni liste, JSON indirme
  ve içe aktarma vardır. JSON sürüm 1 yalnız adı ve üyeleri taşır, yeni liste
  oluşturur. **Bu cihazdaki listeler** eski notları ve yerel alarmları açar.
  Tarayıcı içerikleri kendiliğinden sunucuya yüklenmez.
- DMLKT bir gayrimenkul sertifikasıdır. Grafik ve Takipçi kataloğu 632 kod,
  otomatik hisse alarm evreni 631 pay içerir. CSV arşivi geçmiş sağlar.
  Son fiyatın tarihini kontrol edin. Gün içi verinin bulunması garanti edilmez.

**12 Aralık · Tam evren taraması.** `/scanner` içinde **Tam evren taraması**
görünümünü açın. Piyasayı, sıralamayı ve isteğe bağlı koşulları seçip
**Tara** düğmesine basın. Filtreler ve sayfalama sunucuda çalışır. Her sütun
hazır verisi bulunan sembol sayısını gösterir. Kapanmış mum verileri
işaretlenir. Fiyat ve hacim Binance Spot için USDT cinsindendir. Sonuçlar
o taramanın gözlem zamanını taşır. [Kapsam ve yerel kabul](RAPOT_DEVAM_PLANI.md)

**12 Aralık · Takipçi hazırlığı.** İlk sayısal RSI bekleniyorsa beşinci
saniyede erken kontrol yapılır. Hazırlanan hücreler ilk dakikada 10
saniyede bir, dördüncü dakikaya kadar 20 saniyede bir okunur. Geri dönülen
görünümde önce son alınan RSI gösterilir. Yalnız güncel fiyatla yeniden
hesaplanan RSI canlı filtreye katılır.

**11 Aralık · Faz 1 çalışma kopyası.** Kripto fiyat istemcisi Rapot'un
aynı kökenli WebSocket uç noktasına tek kullanımlık biletle bağlanır ve
izlenen sembolleri seçer. Takipçide fiyatlar saniyede bir birleştirilir,
RSI normal yenilemesi 120 saniyedir. Grafik, BIST kaynağının desteklediği
periyodu sorgular ve günlük geçmişi EOD olarak gösterir. Takvim sayfasında
planlı pay seansları oturum açmadan görülebilir. Kaynak bağlantılı makro
duyurular yönetici oturumu kullanır. [Yerel kabul ve iş sırası](RAPOT_DEVAM_PLANI.md)

**12 Aralık.** 2027 ABD TÜFE ve istihdam tarihleri, New York yaz saatiyle
birlikte takvimde. TÜİK'in 4 Ocak TÜFE duyurusu tarihli gösterilir. Geri
sayım için kaynağın yayın saatini de bildirmesi gerekir.
[BLS TÜFE](https://www.bls.gov/schedule/news_release/cpi.htm) ·
[BLS istihdam](https://www.bls.gov/schedule/news_release/empsit.htm) ·
[TÜİK bülteni](https://veriportali.tuik.gov.tr/Bulten/Index?p=Tuketici-Fiyat-Endeksi-Kasim-2026-58299)

Pay seanslarında yerel borsa saati kullanılır. İstanbul 2026 borsa takvimini,
2027–2030 için sabit resmî tatilleri ve Diyanet'in bayram tarihlerini kullanır.
Yıllık borsa duyuruları çıktıkça planlanan günler yeniden doğrulanır.
Londra ve New York ana seansları 2026–2028, Tokyo 2026–2027 tarihlerini kapsar.
Tokyo öğle arası ve erken kapanışlar yerel saatle uygulanır.
[Borsa İstanbul](https://borsaistanbul.com/resmi-tatil-gunleri) ·
[Diyanet](https://vakithesaplama.diyanet.gov.tr/) ·
[Londra](https://www.londonstockexchange.com/en/resources/markets-products/business-days) ·
[New York](https://www.nyse.com/trade/hours-calendars) ·
[Tokyo](https://www.jpx.co.jp/english/corporate/about-jpx/calendar/)

Rapot'un BIST/Kripto piyasa verilerini, geçmiş sinyal/işlem kayıtlarını ve API durumunu
gösteren Next.js dashboard'u. Grafikler Lightweight Charts kullanır; TradingView
Pine/webhook akışı ve ayrı Spot middleware bu arayüzden yönetilmez.
Rapot'un kendi kalıcı sunucu alarmları `/alarms` ekranından yönetilir.

Güncel iş sırası, doğrulama ve yayın kayıtları [Rapot Devam Planı](RAPOT_DEVAM_PLANI.md)
içindedir. P2-1 ekran davranışları, P2-4 eşzamanlı yük ve P3-1 COMBO sıfır-değer
düzeltmesi kabul edildi. Python/TypeScript/Pine farkları
[karşılaştırma belgesinde](STRATEGY_COMPARISON.md), güncel Pine derleme/grafik
kabulü [ayrı kayıtta](PINE_RUNTIME_ACCEPTANCE.md) açıklanır.

## 🚀 Başlangıç

Node 20.20.2 ve npm 10.9.9 kullanılır. Kurulum ve doğrulama adımları
[devam planında](RAPOT_DEVAM_PLANI.md#geliştirme-ortamı-ve-komutlar) kayıtlıdır.
Repo kökündeki `frontend/` dizininde geliştirme sunucusunu başlatmak için:

```bash
npm ci
npm run dev
```

Tarayıcınızda [http://localhost:3000](http://localhost:3000) adresine gidin.

Dashboard'un gerçek verisi için ana API ayrıca çalışmalıdır. Varsayılan tarayıcı
yolu `/api`, Next proxy hedefi `http://localhost:8000`'dir.
[`next.config.ts`](../frontend/next.config.ts) içindeki `API_PROXY_TARGET` hedefi,
`NEXT_PUBLIC_API_URL` istemci adresini yapılandırır. Sistem sağlığı aynı API'nin
`/health` yanıtından, alarm durumu yöneticiye özel `/advanced-alarms/status`
yolundan okunur. Ayrı Flask servisi, 5000 portu ve health proxy ayarları kaldırılmıştır.
Standalone dağıtımda build sırasında kullanılan hedefi de kontrol edin.
Sunucu sırları `NEXT_PUBLIC_*` değişkenlerine konmaz.

## Oturum ve doğrulama

Üst çubuktaki **Giriş yap** bağlantısı `/login` ekranını açar. Ana API'de tanımlı
`admin` hesabını kullanın; parolalar backend ortamından yönetilir. Kişisel
dashboard verileri, alarmlar, analizler, araştırma arşivi ve işlemler admin yetkisi
ister; `user` rolü bu özel verilere erişmez. HTTP yanıtları `private, no-store` taşır.

Tarayıcı oturumu HttpOnly çerezle korunur. Sayfa yenilendiğinde
`/api/auth/session` oturumu doğrular. Oturum değişince önceki sorgular
iptal edilir ve akış belleği ile özel sayfa durumu temizlenir. Üst çubuk,
gezinme ve ana ekran çerçevesi yerinde kalır. Grafik, alarm ve Takipçi gibi
özel çalışma alanları yeni oturum için yeniden kurulur.
`MW_ADMIN_AUTH_TOKEN` frontend'e verilmez. Ana API `/health` anonim okunabilir;
sağlık ekranındaki alarm durumu ve loglar yönetici oturumu ister.
Kaldırılan bot `/status` yolu oturum veya sağlık kaynağı değildir.
Backend WebSocket bağlantısı yalnız admin oturumunda açılır. İlk mesaj
`{type: "auth", token}` olur; `authenticated` yanıtı gelmeden abonelik başlamaz.
Token URL'ye konmaz. 4401/4403 bağlantıyı yeniden denemeyi durdurur ve özel
realtime durumu temizler. API'nin SSE yolu Bearer başlığı ister; frontend şu an
SSE tüketmez. Oturum değişimi bütün özel realtime/sorgu sonuçlarını temizler.

`/health` yenileme sırasında son başarılı API ölçümünü 90 saniyeye kadar
gösterir. Log seviyesi sunucuda uygulanır. Metin araması açık log sayfasını
daraltır. Daha eski kayıtlara geçildiğinde otomatik yenileme durur.
`/ai` üzerinden başarıyla tamamlanan manuel analiz arşive yazılır ve son
analizler listesi yeniden okunur.

Grafikte RSI, MACD, Williams %R ve CCI panelleri son değer ve yeni mumları
mevcut seriye işler. Daha eski bir mum değiştiğinde panel serisi yeniden
yüklenir. Panelin yüksekliği ve ana grafikle ortak zaman aralığı korunur.
Ana fiyat tuvali kapsayıcı boyutunu izler. İzleme paneli ve tam ekran
geçişlerinde mevcut grafik yeniden boyutlanır.
Aktif Binance Spot sembolünün yerel mum periyotları mevcut fiyat WebSocket'i
üzerinden güncellenir. Açık mumun kapanış sayacı sağ kenarda gösterilir.
Grafiğin soluna kaydırıldığında eski mumlar sayfalanır ve görünür zaman
aralığı korunur. Alt çubuktan elle yükleme ve yeniden deneme yapılabilir.
Yerleşim seçicisinden tekli, ikili yatay/dikey ve dörtlü görünüm açılır.
Ek paneller ana sembolü izleyebilir veya kendi sembolünü ve periyodunu
kullanabilir. İmleç eşitleme, panellerde o ana karşılık gelen mumu bulur.
Ana grafik canlı akışı kullanır. Karşılaştırma panelleri 240 mumla ve
kripto için 60 saniyelik API yenilemesiyle çalışır.

Grafik üst araç çubuğu sembolü, zaman dilimini, gösterge menüsünü ve fiyat
durumunu sunar. İzleme paneli sunucu listelerini ve tarayıcıdaki eski
listeleri ayrı sekmelerde açar. Sunucu alarmı taslağı, seçilen sunucu
listesini veya sembolü kullanır.
Aranabilir çizim paneli solda açılır. Bir araç seçildiğinde panel kapanır.
Çizimler piyasa, sembol ve periyoda göre tarayıcıda saklanır.

```bash
npm test
npm run lint
npm run typecheck -- --incremental false
npm run build
```

`npm test`, [package.json](../frontend/package.json) içindeki Node test dosyalarını çalıştırır.
Gerçek TypeScript modülleri ve seçili React callback/render davranışları bellekte
derlenir; HTTP, WebSocket, saat ve tarayıcı depolaması test çiftleriyle denetlenir.
Oturum/API, scan-history, realtime yeniden bağlantı, eski ayar temizliği,
health/PnL, chart URL, CSV, yerel alarm lifecycle/sekme eşgüdümü ve header saatini
kapsar. Backend, dış ağ veya gerçek kullanıcı hesabı gerekmez. Güncel test sayısı
ve geçmiş sonuçlar devam planında tutulur.

Yerel proxy hedefleriyle alınmış bir build sonrasında:

```bash
npm run test:standalone
```

Bu smoke testi `.next/standalone` altında statik dosyaları hazırlar, geçici Next
sunucusu ve sahte API dinleyicisi açar; HTTP, statik varlık, chart SSR/RSC
ve WebSocket upgrade yollarını denetler. Varsayılan 8000 portu test için
boş olmalıdır. Gerçek API veya üretim hedefi kullanmaz; gerçek piyasa verisi
ve sunucu kabulünün yerine geçmez.

Kilitli bağımlılık güvenliğini ayrıca doğrulayın:

```bash
npm run audit:dependencies
```

Bu komut public npm registry'ye bağlanır; prod/dev/optional/peer paketlerini
kilit dosyasına bağlı kapsamla tarar. Her bulgu ve araç/ağ/rapor hatası başarısız
sonuç üretir. Raporlar repo kökünde `security-reports/npm/` altında tutulur;
`NPM_AUDIT_REPORT_DIR` farklı çıktı klasörü seçer. Guard'ın ağsız negatif/pozitif
testleri `npm test` içindedir. Advisory kararları ve npm 10'un iki optional
platform paketi için ürettiği `npm ls` uyarısı
[bağımlılık incelemesinde](FRONTEND_DEPENDENCY_SECURITY.md) açıklanır.

## 🛠️ Teknolojiler

- **Framework:** Next.js 16.4.6 (App Router, Standalone)
- **Dil:** TypeScript (React 19)
- **Stil:** Tailwind CSS v4 (Kurumsal terminal tasarım tokenları)
- **UI:** Özel kurumsal terminal bileşenleri (`PageShell`, `KpiRibbon`, `.terminal-panel`, Shadcn/UI tabanlı kontroller)
- **Grafikler:** TradingView Lightweight Charts (modüler gösterge panelleri ve Web Worker hesaplama)
- **State:** Zustand & TanStack React Query

## 📱 Sayfalar

| Sayfa | Açıklama |
|-------|----------|
| **Dashboard** | Sunucu listeleri/alarm durumu, piyasa özetleri ve BIST/Kripto sembol araması |
| **Piyasa Tarayıcı** | `/scanner` - Borsapy temel/teknik tarama |
| **Eski Sinyal adresi** | `/signals` - `/alarms` merkezine yönlenir |
| **Grafik** | `/chart` - BIST yapılandırılmış kapanış kaynağı, kripto Binance, izleme listeleri ve sunucu alarmı taslağı |
| **Araştırma** | `/research` - Borsapy katalog, sanal portföy, replay ve sunucu hesap bağlantıları |
| **Ekonomik Takvim** | `/calendar` - Borsapy/Doviz.com olayları, ülke/önem/tarih filtreleri ve kaynak uyarıları |
| **Sunucu Alarmları** | `/alarms` - Yöneticiye ait kalıcı kural oluşturma/düzenleme, duraklatma ve teslim geçmişi |
| **Eski Yerel Alarmlar** | `/alarms/local` - Bu sayfa açıkken eski tarayıcı kurallarının kontrolü |
| **İşlem Geçmişi** | `/trades` - Ana DB işlemleri; hesaplanabilir PnL, eksik veride bilinmeyen değer |
| **Sistem Sağlığı** | `/health` - API/DB/realtime sağlığı, alarm motoru durumu ve admin logları |
| **AI Analizi** | `/ai` - İstek üzerine sembol analizi ve teknik gösterge incelemesi |
| **Ayarlar** | `/settings` - Sunucuda yönetilen ayarların açıklaması ve tarayıcı tercihlerinin kapsamı |

## Ekran davranışları ve sınırlar

- **Grafik saati:** Saat dilimli BIST mumları ISO tarih veya UTC epoch ile
  gösterilir. `10:00+03:00` ve `07:00Z`
  aynı mumdur. Grafik ekseni, imleç bilgisi ve gösterge panelleri bu anı
  `Europe/Istanbul` ile gösterir; görünür etiket **Türkiye saati (UTC+3)** olur.
  Kripto grafiğinin UTC gösterimi korunur; araştırma mum/replay grafiği de
  Türkiye saatini kullanır. Biçimlendirme, mum/sinyal/çizim zamanlarına ofset
  eklemez ve hesaplama/kapalı mum takvimini değiştirmez. Günlük tarih dizeleri
  ve `BusinessDay` takvim tarihleri saat diliminden bağımsız korunur. Tarayıcının
  bulunduğu ülke gösterimi değiştirmez; tarihsel saat farkını IANA zaman dilimi
  kuralları belirler. Eski API'nin saat dilimsiz BIST duvar saati bu grafik
  yolunda kullanılmaz. Gösterge paneli ekle/kaldır işleminde ana grafiğin zaman
  ekseni mevcut nesne üzerinde güncellenir; mumlar ve yakınlaştırma kaybolmaz.
  Bu düzeltme gerçek zamanlı veri kabulü değildir.

- **Eski geçmişin emekliliği:** Sinyal CSV/arşiv ekranı, başlık sinyal bildirimleri,
  eski tarama sekmesi ve grafikte bu kayıtları okuyan Haberler paneli kaldırılmıştır.
  COMBO/HUNTER grafik hesaplayıcıları ve alarm koşulları korunur. Eski scanner
  yerel listeleri alarm merkezindeki elle içe aktar seçicisinden okunabilir;
  kaynak depolama kaydı silinmez, otomatik sunucu listesi/alarm oluşturulmaz.
- **Grafik URL:** `/chart?symbol=BTCUSDT&market=Kripto` ve
  `/chart?symbol=THYAO&market=BIST` doğrudan açılabilir. Tekrarlı parametrede ilk
  değer kullanılır; piyasa `Kripto` değilse BIST, geçersiz/boş sembolde seçilen
  piyasanın varsayılanı BTCUSDT veya THYAO uygulanır. Sembol doğrulaması biçimseldir;
  sağlayıcıda gerçekten listelenmesi ayrıca veri yanıtına bağlıdır.
- **Sunucu alarmı:** `/alarms` yönetici oturumu ister. Kurallar ana DB'ye kaydedilir;
  API motoru tarayıcı ve oturumdan bağımsız çalışır. Grafik üzerinden sembol/listeden
  kural taslağı açılabilir. Telegram varsayılan kapalıdır. Durum, son kontrol,
  hata ve teslim geçmişi görünür; başarısız yenileme mevcut kayıtları silmez.
  Gelişmiş motor fiyat, teknik ve izleme listesi kurallarında BIST/Binance USDT
  ve karma listeleri; `1m`/`5m`/`15m`/`30m`/`1h`/`4h`/`1d`/`1wk`/`1mo`
  periyotlarını destekler. Saniyelik tur hedefi bütün kural/sembollerin aynı
  saniyede kontrol edildiği anlamına gelmez. Eksik/bayat veri ve doğrulanamayan
  mum kapanışı değerlendirmeyi bekletir. Önceki `/alarms/legacy` motorunun
  BIST `1d`, kripto `1h`/`4h`/`1d` ve yaklaşık 60 saniyelik tur sözleşmesi ayrıdır.
  [Hesaplama, periyot ve teslim sınırları](SERVER_ALARMS.md) geçerlidir.
- **Piyasa kaynağı:** BIST grafiği yapılandırılmış günlük kaynağı kapanış verisi
  olarak gösterir. Güncel BIST kotasyonları için uygun canlı kaynak gerekir.
  Kaynak, alınma zamanı, sağlayıcı zamanı ve bayat/bekleniyor/hata durumu ayrı
  gösterilir. Bağlantı açık olması gecikmesiz veri kanıtı değildir. Grafiğin
  varsayılan sunucu listesi BIST/Binance USDT üyelerini 50 satırlık sayfalarda
  gösterir; yalnız görünen sayfanın fiyatları istenir. Sonraki sayfalar da
  seçilerek izlenebilir; sayfalama sunucu alarmının liste kapsamını değiştirmez.
  Eski yerel liste panelinde ilk 50 BIST sembolü sınırı korunur. Dashboard/liste
  BIST kotasyonlarının sunucudaki ortak havuzu en fazla 200 etkin sembolle sınırlıdır.
  Günlük geçmiş hazırlanırken 7/30 günlük performans/mini grafik beklenebilir;
  bilinmeyen değişim sıfır yapılmaz.
  Binance sembolleri BtcTurk verisiyle değiştirilmez.
- **Takvim:** Planlanan pay seansları ilgili borsanın yerel saatiyle gösterilir.
  Yönetici oturumundaki ekonomik takvim resmî yayınları kullanır. İzinli bir
  Finnhub bağlantısı yapılandırıldığında ek duyurular gösterilebilir.
- **Yerel alarm:** Eski kurallar bu tarayıcıda saklanır. `/alarms/local` açıkken ilk kontrol,
  ardından yaklaşık 60 saniyelik kontrol vardır; devam eden tura yenisi eklenmez.
  Sayfa kapanınca durur; arka plan zamanlayıcıları tarayıcı tarafından geciktirilebilir.
  Veri hatası, eksik gösterge ve kısmi kontrol başarılı bir “tetik yok” sonucu
  olarak gösterilmez. Bu akış Telegram bildirimi veya sunucuda 7/24 alarm hizmeti değildir.
- **Sekme eşgüdümü:** Grafik ve alarm sayfası diğer sekmeden gelen kural değişimini
  okur. Kullanıcı işlemi güncel kayıtlara uygulanır; eski React listesi topluca
  kaydedilmez. Bozuk/erişilemeyen depolamada değişiklik başarısız görünür.
  localStorage işlem kilidi sağlamadığından gerçekten eşzamanlı iki yazımda son
  yazan davranışı devam eder.
- **Tarama ve AI:** Tam evren taraması hazır sunucu gözlemlerini kullanır.
  Başarılı `/ai` manuel analizleri analiz arşivine kaydedilir.
- **Ayarlar:** Veri bağlantıları `/research`, site AI `/ai`, kurallar ve isteğe
  bağlı Telegram bildirimi `/alarms` üzerinden yönetilir. Telegram hedefi
  sunucuda yapılandırılır; bağlantı sırları ayarlar ekranında gösterilmez. Başlangıçta
  eski `rapot.settings.v1` ve `rapot-settings` kayıtlarından gizli alanlar
  allowlist ile temizlenir; tutulan sayısal/bool değerler etkisiz geçmiş kaydıdır.
  Gerçek izleme listesi/sütun/filtre tercihleri kendi ekranlarından düzenlenir.
- **Veri ayrımı:** `/trades` ve dashboard ana API kayıtlarını gösterir; ayrı
  middleware envanteri, borsa bakiyesi veya gerçek emir durumunun dashboard'a
  bağlandığı varsayılmamalıdır. Frontend COMBO/HUNTER hesaplamalarıyla Python/Pine
  hesaplamalarının birebir eşitliği ayrıca doğrulanmış değildir.

12 Ekim `a099dbb` API/frontend yayını, eski botun kaldırılması ve bağımsız
kabulün güncel durumu [sunucu geçiş kaydında](SERVER_ONLY_MIGRATION_2026-10-12.md)
tutulur. Sentetik yerel tarayıcı kabulü gerçek hesap, piyasa gecikmesi veya
bildirim teslimi kabulünün yerine geçmez.

Aşağıdaki tarihli UI kayıtları önceki sürümlerin kabul kanıtlarıdır; eski
bot/health adları ve test sayıları güncel kurulum talimatı değildir.

## Gezinme ve arama iyileştirmesi — 21 Eylül 2026

- Mobil alt menü dört ana ekran ve **Diğer** düğmesini içerir. Alarmlar,
  İşlemler, Bot Sağlığı, AI Analizi, Takvim ve Ayarlar bu menüden açılır.
  Native dialog odağı içeride tutar; Escape, kapatma düğmesi, dış alan,
  sayfa seçimi ve masaüstü genişliğine geçişte kapanır. Alt boşluk cihazın
  güvenli alanını hesaba katar. Masaüstü menü adları geniş ekranda görünür;
  kısa ekranlarda menü kaydırılabilir. Aktif bağlantı `aria-current` taşır.
- **İçeriğe geç** bağlantısı ve belirgin klavye odağı eklendi. Ana arama
  açık BIST/Kripto seçimi kullanır; varsayılan BIST'tir. `BTCIM` gibi BIST
  sembolleri artık `BTC` metni nedeniyle Kripto'ya yönlenmez. Enter ve düğme
  aynı formu gönderir. Boş/geçersiz sembol açıklanır ve girişe odaklanılır;
  geçerli biçim sağlayıcıda listelenme garantisi değildir.
- Arama kontrolleri 44 px, sembol giriş yazısı 16 px'tir. Ana ekran başlığı
  kısaltıldı, piyasa kartları mobilde iki sütun oldu. Grafik araçları dar
  alanda sarılır; 1024 px altında izleme paneli grafiğin altına geçer.
  Grafik yüksekliği üst/alt gezinme alanıyla eşleşir; hesaplama değişmedi.

Yerel tarayıcı kontrolünde 320, 390, 768 ve 1280 px genişlikler; boş arama,
BIST/BTCIM Enter gönderimi, Kripto/ETHUSDT düğme gönderimi, sağlık ekranına
menüden erişim, Escape/resize kapanışı ve yatay taşma kontrol edildi. 44 px
kontrol yüksekliği ve odaklanan girişin 16 px yazısı DOM üzerinden ölçüldü.
API/health hedefleri kullanılmayan yerel portlardı; grafik kabulü yerleşim ve
yönlendirme kapsamındadır. Bu, gerçek mum/veri doğruluğu veya dış alarm/emir
kabulü değildir. Mevcut Binance fiyat akışı salt okunur kaldı.

Altı yeni arama regresyonuyla frontend **119 test** geçer. Güncel CI ve
üretim sürümü [devam planından](RAPOT_DEVAM_PLANI.md) izlenir.

`7b90365` kaynağı 21 Eylül'de yalnız frontend yenilenerek üretime alındı.
CI, sekiz sağlık/sayfa isteği, iki grafik rotası ve 11 JS + 1 CSS kontrolü geçti.
Canlı HTTPS tarayıcıda yeni ana ekran, alt menüdeki altı ek rota, Escape ile
kapanma/odağın dönüşü ve boş aramanın açıklamalı hatası görüldü. Bu kontrol tam
erişilebilirlik denetimi veya bütün ekranların etkileşimli kabulü değildir.

## Piyasa verisi durumları — UI-2

Ana sayfa her grupta alınabilen fiyat sayısını, yükleme/eksik veri/boş yanıt/hata
durumunu ve **Yenile** düğmesini gösterir. İlk isteğin hatası boş fiyatlarla,
sonraki isteğin hatası son alınan fiyatlarla ve açık uyarıyla görünür. Başarılı
ama kısmi/boş yanıtta eksik semboller eski yanıttan taşınmaz. Sonlu sıfır korunur;
null, metin, NaN veya sonsuz fiyat gösterilmez. Eksik fiyatın yüzdesi de gösterilmez.

- BIST/ABD/emtia/döviz özeti React Query ile 10 saniyede bir denetlenir;
  görünür sekmeye dönüşte de yenilenir. Tek sorgu paylaşılır; sürmekte olan
  isteğe elle yenileme ikinci istek eklemez. İstek 60 saniyede iptal edilir;
  sayfadan çıkışın iptal sinyali HTTP'ye ulaşır. 30 saniyedir başarılı yanıt
  alınmadığında gecikme görünür. Arka plan sekmesi ve tarayıcı zamanlayıcıları
  bu süreleri geciktirebilir; bunlar teslim garantisi değildir.
- **Son başarılı yanıt**, tarayıcının yanıtı aldığı zamandır. API son mevcut
  günlük veriyi kullanır; borsa zamanı/cache yaşı veya her sembolün hata nedenini
  vermez. Boş HTTP 200 yanıt fiyat bulunduğunu göstermez. Gösterim, piyasa verisinin
  gerçek zamanlı veya işlem yapılabilir olduğunu doğrulamaz.
- Kripto kartları bağlantıyı ve her sembolün son geçerli mesaj alımını ayrı izler.
  Fiyat değişmese de alım zamanı ilerler. 30 saniyelik sessizlik uyarı üretir;
  ilk geçerli mesaj hiç gelmezse de bekleme açıklamaya dönüşür. Kopma, normal
  uzak kapanış ve tarayıcı çevrimdışı/çevrimiçi geçişi görünür. Bağlantı açılışı
  20 saniyede bırakılır; tekrarlar 1–10 saniye aralıkla denenir. Eski socket/timer
  olayları temizlenir. Grafik/izleme listesinin eski `useBinanceTicker` fiyat
  haritası ve `paused`/biriktirme seçenekleri korunur.

Yerel kabul sentetik HTTP ile ilk hata, eksik/boş yanıt, eski fiyatla hata ve
elle yenilemeyle toparlanmayı; 320/768/1280 px taşma kontrolünü ve 44 px yenileme
düğmesini kapsar. Kripto bağlantısını yenileme salt okunur akışla gözlendi;
kopma/zaman aşımı/bozuk paket senaryoları ağsız test edildi. Toplam 155 frontend
testi, lint, typecheck, build ve standalone HTTP/WS kontrolü geçti. `13e5fbb`
kaynağı yalnız frontend yenilenerek üretime alındı. Exact CI ve sekiz sağlık/sayfa
kontrolü, iki grafik rotası ve 11 JS + 1 CSS geçti. Canlı tarayıcıda BIST/Kripto
fiyatlarının görünmesi, durumlar, alım süreleri ve BIST **Yenile** düğmesi doğrulandı. Gerçek mum,
alarm/emir veya tam erişilebilirlik kabulü değildir. Yayın kanıtları devam planındadır.

## Sinyaller ve Tarayıcı — tarihsel UI-3 kabulü

Bu bölüm 2 Ekim'deki eski arşiv ekranlarının tarihsel kabulüdür. 12 Ekim kullanıcı
talimatıyla arşiv ekranları ve ilgili API/WS tüketicileri emekli edilmiştir.
Güncel ekran sözleşmesi yukarıdaki tabloda, yayın ve silme durumu
[geçiş kaydındadır](INDICATOR_ALARM_TRANSITION_2026-10-12.md).

2 Ekim 2026: iki ekranda etiketli, en az 44 px filtre kontrolleri; etkin
seçimlerin tekli/tümü temizliği ve yükleme/hata/boş sonuç ayrımı eklendi.
Sayılar yüklenen kayıt kapsamını açıklar. İlk bağlantı bekleme durumu boş
başarılı yanıt sayılmaz. Yenileme hatasında eldeki satırlar uyarıyla kalır;
başarılı boş yanıtta eski satırlar kaldırılır.

- **Sinyaller:** piyasa/strateji/yön/özel etiket API filtreleri ve yerel sembol
  araması korunur. Tüm piyasalarda 150 BIST + 150 Kripto, tek piyasada en fazla
  300 kayıt alınır; arama tüm geçmişi taramaz. CSV yine yalnız görünen satırları
  indirir; hata/yükleme/yenilemede kapalıdır. Satır seçimi klavyeden sembol
  düğmesiyle yapılır; sonuç tablosu klavyeyle yatay kaydırılabilir.
- **Tarayıcı:** her piyasanın en son 700 sinyalinden sembol özeti üretir.
  Strateji/yön/periyot sembolün son sinyaline göre süzülür. Ayrı filtreler AND,
  seçili periyotlar kendi aralarında OR'dur. Gizlenen sütunun sayısal filtresi
  etkin kalır ve özetinde görünür; kayıtlarda artık olmayan seçili periyot da
  kaldırılabilir. Temizleme izleme listelerini, görünümü ve sıralamayı korur.
  Bir piyasanın yenileme hatası diğer mevcut satırları gizlemez.
- **Tercihler:** Tarayıcı filtre/görünüm/listeleri mevcut v2 anahtarlarında
  hatırlar; arama metni saklanmaz. Bozuk JSON veya engellenen depolama ekranı
  düşürmez. Anahtarlar bağımsız okunur; okuma hatasında otomatik yazma durur,
  ham kayıt ezilmez. Yazma hatasında kalıcılık uyarısı görünür. Bu üç anahtarın
  yazımı atomik değildir ve sekmeler arası eşzamanlılık garantisi eklenmedi.
- **Ortak işlem penceresi:** native dialog, başlık/açıklama bağlantısı, ilk
  odak, Tab/Shift+Tab sınırı, Escape ve kapanınca tetikleyiciye dönüş sağlar.
  Bekleyen işlemde yeniden gönderme/iptal engellenir. Tarayıcı ve Alarmlar
  mevcut props sözleşmesini kullanmaya devam eder.

İlk UI-3 CI'sinde mevcut lock için güvenlik bulguları yayın kapısını durdurdu.
Next/eslint-config-next 16.3.8 ve dar brace-expansion 1.1.21/2.1.7 yamaları
aynı yayına dahil edildi; [advisory ve lock incelemesi](FRONTEND_DEPENDENCY_SECURITY.md)
ayrıntıları içerir. Audit kapısı gevşetilmedi.

API istekleri, sorgu sıklıkları, fiyat/gösterge hesapları ve strateji eşikleri
değişmedi. Tarayıcı metrik yardımcısının bazı parça hatalarını boş/kısmi haritaya
dönüştüren mevcut davranışı sürer; uyarı tüm sağlayıcı hatalarını tespit etme
garantisi değildir. Bu çalışma tam erişilebilirlik veya gerçek veri/emir kabulü
değildir. 37 yeni regresyonla 192 frontend testi, lint/typecheck, build/standalone
geçti. Yerel 320/768/1280 px tarayıcı kontrolü; filtre birleştirme/temizleme,
başarılı boş yanıt, eldeki satırlarla yenileme hatası, 44 px/16 px kontroller ve
dialog Tab/Shift+Tab/Enter/Escape odağını kapsar. Fixture yalnız loopback sentetik
GET yanıtlarıdır. Yayın sonucu [devam planında](RAPOT_DEVAM_PLANI.md).

**Üretim kabulü, 2 Ekim:** `db534fb` kaynağı exact beş CI işi ve imaj yayını
sonrasında yalnız frontend yenilenerek **09:52:39 UTC**'de üretime alındı;
imaj digest'i `sha256:feaa0325…`, backend/Compose/current `279aa9f` korundu.
Dış HTTP kabulünde ana sayfa, Sinyaller, Tarayıcı ve iki grafik URL'si ile
**20 JS + 1 CSS** geçti. Canlı tarayıcıda 320/768/1280 px taşma kontrolü,
filtre/arama boş sonucu, tekli/tümü temizleme ve odak dönüşü; işlem penceresinde
Tab/Shift+Tab, Escape ve Enter doğrulandı. Kontroller 44 px, metin girişi 16 px
ölçüldü. Kabul anında Sinyaller 300 kayıt, Tarayıcı 1.400 sinyalden 325 sembol
gösterdi; BIST filtresi 102 sembol, sayısal filtre boş sonuç verdi ve temizleme
325 sembole döndürdü. Bu sayılar sabit ürün toplamı değil, kabul anı gözlemidir.

Tarayıcıda **ek metriklerin beklediği uyarısı kabul boyunca görünür kaldı**;
etkileşim kabulü bu uyarının veya tüm sağlayıcı/metrik yolunun düzeldiğini
göstermez. Üretim kanıtları Git dışında `runtime-data/ui3-http-acceptance.json`
ve `runtime-data/ui3-browser-acceptance.json` dosyalarındadır. Next/Node sürüm
metadata'sı [güvenlik belgesinde](FRONTEND_DEPENDENCY_SECURITY.md) ayrıca kayıtlıdır;
fiyat doğruluğu, gerçek alarm/emir ve tam erişilebilirlik kabulü kapsam dışıdır.

## 🎨 Tema

Proje kurumsal finansal terminal standardında **Dark Mode** odaklı tasarlanmıştır:
- **Ana Arka Plan (`--bg-base`):** `#07080d`
- **Panel Yüzeyi (`--bg-surface`):** `#0c0e16`
- **Yükseltilmiş Yüzey (`--bg-raised`):** `#121622`
- **Vurgu (`--primary`):** `#3b82f6`
- **Yükseliş (`--profit`):** `#10b981`
- **Düşüş (`--loss`):** `#f43f5e`
