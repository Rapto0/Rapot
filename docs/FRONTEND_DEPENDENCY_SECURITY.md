# Frontend bağımlılık güvenliği

İlk inceleme tarihi **13 Eylül 2026**. Son takip **30 Aralık 2026**. İlk kaynak sürümü
`d79f4cc841b3de411777730eb91a245ade96cd6e`; frontend kodu ve lock,
P3-1 dördüncü adım kapanışındaki durumdur. İş sırası ve üretim kabulü
[devam planında](RAPOT_DEVAM_PLANI.md#p1-g2--frontend-bağımlılık-güvenliği-takibi)
tutulur.

## 30 Aralık 2026 — TypeScript ESLint minimatch güvenlik yaması (GHSA-p9q2-3w37-w9wr)

Yayın öncesi zorunlu `npm run audit:dependencies` kontrolünde `@typescript-eslint/typescript-estree@8.72.0`
altındaki `minimatch@11.0.10` geliştirme bağımlılığı için yeni yayımlanan
[GHSA-p9q2-3w37-w9wr](https://github.com/advisories/GHSA-p9q2-3w37-w9wr) (`>=11.0.0 <11.0.25`, orta seviye
`mergeRows` derleme zamanı CPU DoS) bildirimi görüldü. Mevcut dar override aynı `11.0.x` dalı içinde
`11.0.31` sürümüne yükseltildi; `typescript-eslint-minimatch-compat.test.mjs` gerçek parser uyumluluğunu
ve tam kilit denetimi sıfır bulguyu doğruladı.

## 1 Aralık 2026 — ESLint bağımlılığı cross-spawn

Takipçi RSI düzeltmesinin ilk CI çalışmasında kilitli `cross-spawn@7.0.6`
için GHSA-ghv9-86vm-4v8m bildirimi çıktı. Python, lint ve Python güvenlik
işleri geçti. npm denetimi bir kritik bulguyla durdu ve Docker işi başlamadı.
Kilit dosyasında ESLint’in mevcut `^7.0.6` aralığı içinde yalnız bu paket
`7.1.2` sürümüne güncellendi. İlk yamalı 7.x sürümü `7.1.0`.
Yerel tam npm denetiminde 470 paket ve 0 bulgu doğrulandı. Üretim ön yüzünün
standalone ortamında bu geliştirme bağımlılığı çözümlenemiyor.
[İlk CI](https://github.com/Rapto0/Rapot/actions/runs/46658810278) ·
[GitHub güvenlik duyurusu](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)

## 25 Kasım 2026 — Aşama 1–3 yayınlarının bağımlılık denetimi

`2ea0d148`, `fd400264` ve `6e489b52` kaynaklarının her üç CI denetimi (`45631046376`,
`45640464645`, `45652067336`) 470 kilitli bağımlılıkta sıfır bulgu ile `passed` döndü.
Frontend bağımlılık kilidi ve Next.js `16.4.6` / Sharp `0.35.5` sürümleri değişmedi;
süreli istisna kullanılmadı. Kanıtlar `runtime-data/20261125-phase3-auth-chart/github-runtime-proof/`
altında tutulur.

## 19 Kasım 2026 — Takipçi yayınının bağımlılık denetimi

GitHub, [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)
kaydını 18 Kasım'da geri çekti. `3842ecf` kaynağının CI denetimi 470 kilitli
bağımlılıkta sıfır bulgu ile `passed` döndü. Bu yayında süreli istisna
kullanılmadı. Frontend bağımlılık kilidi ve Next.js sürümü önceki yayınla
aynıdır. Ham rapor `runtime-data/20261119-scanner-refresh/github-runtime-proof/`
altında tutulur.

## 18 Kasım 2026 — Yaması olmayan picomatch bulgusu

Next.js 16.4.6 güncellemesi önceki Next bulgusunu giderir; ancak kaynak
`5196e5dab59853f050958964c16c90969440e096` denetimi yeni güncellenmiş
[GHSA-fc5q-39xc-vjpf / CVE-2026-112366](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)
nedeniyle durdu. 18 Kasım kontrolünde etkilenen sürümler **<=4.0.7**,
resmî yamalı sürüm **yok**, registry latest **4.0.7**. Uzun girdilerle
tek dallı tekrarlı extglob kalıpları düzenli ifade kaynak tüketimine yol açar.
[PR194](https://github.com/micromatch/picomatch/pull/194) açık ve yazarının
açıklamasına göre bu açığı çözmez; güvenlik yaması yerine kullanılamaz.

470 kilitli düğümün denetiminde tek kök advisory'den türeyen **11 yüksek**
bulgu vardır. Npm lock'taki etkilenen düğümler geliştirme bağımlılıklarıdır;
bu durum tek başına production etkisini dışlamaz. Gerçek standalone çıktısında
`next/dist/compiled/picomatch/index.js` de vardır: 23.909 bayt,
SHA256 `607dc79784c1161c33076903769dba23e63d9d9ccfe3c4695a32ebe3a5ab892d`.
Vendored metadata sürüm bildirmez. İncelenen image local/remote pattern
çağrıları için Rapot özel kalıp tanımlamaz; bu sınırlı inceleme tüm runtime
yollarının etkilenmediğini kanıtlamaz. Açığın kullanıldığına dair bulgu yoktur.

330 işlev testi, lint/tip/build/standalone kontrolleri başarılıdır; güvenlik
denetimi bulguları kaydeder. Kullanıcı 18 Kasım'da yalnız
**GHSA-fc5q-39xc-vjpf** için süreli istisnayı onayladı. İstisna
**2 Aralık 2026 00:00 UTC / 03:00 TSİ** itibarıyla sona erer. Denetim ham
raporu ve aynı güvenlik kaydından türeyen 11 veya 12 bulguyu saklar. Bazı npm
sürümleri Next ESLint'in `fast-glob` takma adını ayrıca raporlar. Bu kilit
dosyası, advisory ve incelemesi yapılan
geliştirme bağımlılık zinciri eşleşirse sonucu `approved_exception` olarak
kaydeder. Yeni bulgular, kapsam değişikliği, geçersiz rapor ve süre sonu
yayını durdurur. Tarih yalnız yayın kontrolünü etkiler. Bu kayıt picomatch
açığını yamamaz veya çalışan sunucuyu süre sonunda durdurmaz.

Kanıtlar `runtime-data/20261117-next-security/audit/` ve
`runtime-data/20261118-final-checks/` altındadır. Üretim yayını ve ayrıca
doğrulanan sonuçlar [devam planında](RAPOT_DEVAM_PLANI.md) kayıtlıdır.

**14:53:38 UTC** itibarıyla Next.js 16.4.6 ve takipçi düzeltmesi üretimdedir.
`029e511` kaynağının CI denetimi 470 bağımlılıkta `approved_exception`
raporladı. Arşivlenen 12 yüksek bulgunun tamamı izin verilen kayda bağlıdır.
Tam rapor ve doğrulama `runtime-data/20261118-tracker-release/github-runtime-proof/`
altında tutulur.

## 17 Kasım 2026 — Next.js önbellek güvenlik yaması

RSI hazırlık düzeltmesinin [CI kontrolü](https://github.com/Rapto0/Rapot/actions/runs/44099248971)
Next.js 16.4.2 için bir moderate bulguyla durdu. Resmî
[GHSA-mfr8-8qww-v76h / CVE-2026-119790](https://github.com/vercel/next.js/security/advisories/GHSA-mfr8-8qww-v76h)
kaydı, root param okuyan aynı `use cache` fonksiyonunun doğrudan ve
`unstable_cache()` üzerinden eşzamanlı ilk çağrılarında önbellek verisinin
parametre sınırları arasında karışabilmesini açıklar. Etkilenen aralık
16.3.0–16.4.4, ilk düzeltilen sürüm 16.4.5'tir. Bu bağımlılık bulgusu Rapot'ta
veri sızıntısı gerçekleştiği anlamına gelmez.

Next.js ve eslint-config-next **16.4.6**'ya sabitlendi. Kapsamlı paket yükseltmesi
yapılmadı; lock'ta yalnız 12 Next ailesi paketi ve kök bildirim değişti.
React, Sharp, Node20.20.2/npm10.9.9 ve diğer paketler korundu. Mevcut tinyglobby
override'ı ve uyumluluk koruması yalnız yeni Next ESLint tüketicisine taşındı;
üretim imajı doğrulamasının Next sürümü de güncellendi. Güvenlik denetimi atlanmaz.
Yerel kanıtlar `runtime-data/20261117-next-security/` dizininde; bu kaynak kaydı
tek başına üretime yayınlandığı anlamına gelmez.

## 23 Ekim 2026 — Next.js güvenlik güncellemesi

Hesap koruması yayınının zorunlu CI denetimi Next.js 16.3.8 için iki kritik
RCE ve bir yüksek DoS bildirimi buldu. Next.js ve eslint-config-next 16.4.2'ye
yükseltildi; React 19.2.3 ve Sharp 0.35.5 korundu. Kilitli 469 paket düğümünde
audit sıfır bulgudur. Önceki başarısız CI kaydı korunur; denetim atlanmaz.
Advisory koşulları ve üretim kapsamı [23 Ekim olay kaydındadır](ACCOUNT_PROTECTION_2026-10-23.md).
Temiz imaj ve aynı kaynağın CI kabulü olmadan yayın yapılmaz.

`bf852c75` API/frontend yayını 23 Ekim **13:36:52 UTC**'de tamamlandı;
**13:39:38–13:40:02 UTC** bağımsız kabul geçti. 311 frontend testi,
lint/tip/derleme/standalone, beş kaynak CI işi ve temiz imaj yayını başarılı.
Üretim runtime'ı Next16.4.2/Node20.20.2/Sharp0.35.5/vips8.18.7/rsvg2.63.2
olarak doğrulandı. İlk kabul aracının dışa açılmayan Sharp package.json
varsayımı s.versions.sharp ile düzeltildi; imaj yeniden dağıtılmadı.

## 7 Ekim 2026 — Sharp ve source-map-js güvenlik yamaları

[CI 37642524424](https://github.com/Rapto0/Rapot/actions/runs/37642524424)
frontend işi tam audit'te durdu. Node **20.20.2** / npm **10.9.9** ile
yerelde aynı **469 paket düğümü / 2 high** sonucu doğrulandı:

| Paket | Önce | Sonra | Resmî düzeltme |
|---|---|---|---|
| `sharp` ve platform binding'leri | 0.35.4 | **0.35.5** | [GHSA-wq5f-xc86-pv6w](https://github.com/lovell/sharp/security/advisories/GHSA-wq5f-xc86-pv6w): librsvg bellek güvenliği düzeltmesi; bakımcı önceden derlenmiş paketlerde librsvg **2.63.2** ister. |
| `source-map-js` | 1.2.1 | **1.2.2** | [v1.2.2 sürümü](https://github.com/7rulnik/source-map-js/releases/tag/v1.2.2): kötü niyetli indexed source-map offset'leriyle işlem döngüsünü bloke etme düzeltmesi ([GHSA-68fv-2mgg-jv7q](https://github.com/advisories/GHSA-68fv-2mgg-jv7q)). |

Mevcut Next/PostCSS/Tailwind bağımlılık aralıkları iki yamayı da kabul eder.
`npm update sharp source-map-js --package-lock-only --ignore-scripts --no-audit
--no-fund` yalnız lock'u güncelledi; `package.json`, Next **16.3.8**, React ve
mevcut override'lar değişmedi. Paket ekleme/çıkarma yoktur. **28 düğüm** değişti:
Sharp, ona bağlı 26 platform/libvips düğümü ve source-map-js. libvips paketleri
**1.3.3 → 1.3.4** oldu. Diğer tüm düğümler alan bazında aynıdır.

Temiz `npm ci` ardından zorunlu prod/dev/optional/peer audit tekrar çalıştı:
**469/469 düğüm, 0 bulgu**. Kurulum komutundaki `--no-audit`, ayrı tam güvenlik
kontrolünü kaldırmaz. Yeni lock **251.746 B**, SHA256
`a82ce8b0a43f37c437f4393c7cff6d434dbe40ee1090bc6e43a97db84f9e2d22`.

İki çevrimdışı regresyon gerçek paketleri kullanır: büyük/iç içe source-map
offset'leri reddedilirken normal eşlemeler korunur; küçük güvenilir SVG,
güncel Sharp/librsvg ile çözülüp yeniden boyutlandırılır. Bu SVG uyumluluk
kontrolü, advisory için exploit testi değildir. Temiz kurulumda **297 frontend
testi**, tam lint/typecheck, Next production build ve standalone
HTML/statik/API/sağlık/WebSocket proxy kontrolü geçti.

Üretim hedefi **Linux/x64/musl** için resmi npm tarball'ları lock'taki SHA512
integrity değerleriyle doğrulanarak yalnız paket/`versions.json` metadata'sı
okundu; arşivler dosya sistemine çıkarılmadı. Beklenen değerler:
`@img/sharp-linuxmusl-x64=0.35.5`, `@img/sharp-libvips-linuxmusl-x64=1.3.4`,
`sharp=0.35.5`, `rsvg=2.63.2`, `vips=8.18.7`, `heif=1.23.5`.
Bu metadata kanıtı, üretilen Linux imajının native runtime kabulü değildir.
Native bağımlılık değiştiğinden eski `node_modules`'u koruyan frontend
source-only imaj yolu bu güncellemeye uygun değildir; normal frontend imajı
ve onun ayrı CI/üretim kabulü gerekir.

Git dışı kanıtlar `runtime-data/20261007-live-acceptance/` altında
`npm-audit-before/`, `npm-audit-after/`, `dependency-lock-delta.json` ve
`sharp-linuxmusl-native-evidence.json` dosyalarındadır. Sonuncunun SHA256'sı
`53ea67b59e0f225a3155c0909a9f8dcbd18e71f190e2cedd0d544214e13df6d2`.
Windows çalışma kopyası CRLF içerir; canonical Git LF lock'u **244.732 bayt**,
SHA256 `2ee38aebec58923458fbfe2a8702b7697b87ce4197da664aeba0a58a5a45b1d6`.
Yayın doğrulayıcısı yalnız CRLF→LF dönüşümünden sonra tam bayt eşitliği ister.

`c74c1ad` için [CI 37646334599](https://github.com/Rapto0/Rapot/actions/runs/37646334599)
beş iş, [yayın 37646403634](https://github.com/Rapto0/Rapot/actions/runs/37646403634)
iki iş geçti. 7 Ekim 15:58 UTC'de tam frontend imajı `e7b8e6b9…` üretime alındı.
15:59 UTC bağımsız kabul, çalışan Linux/x64 ELF modülünü ve `sharp.versions`
değerlerini **Sharp 0.35.5/rsvg 2.63.2/vips 8.18.7** olarak doğruladı. Bu
metadata kabulü üretimde exploit veya görüntü decode denemesi değildir.

## 4 Ekim 2026 — Next ESLint glob bağımlılığı

`39d4243e915f945790a322f5c978e9800875a17e` kaynağının
[CI 37158727645](https://github.com/Rapto0/Rapot/actions/runs/37158727645)
frontend işi audit aşamasında durdu. Node **20.20.2** / npm **10.9.9** ile
yerelde tekrar edilen tam audit **482 düğüm / 5 high** verdi. Bunlar tek
[GHSA-vfj7-8cjw-p6xm / CVE-2026-93687](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm)
kaydının `braces → micromatch → fast-glob → @next/eslint-plugin-next →
eslint-config-next` geliştirme bağımlılığı zincirine yansımasıdır.
Güvenilmeyen, derin iç içe glob girdisi özyinelemeli işlemde stack taşmasına
yol açabilir. Bu tarama Rapot'ta üretim istismarı gerçekleştiği anlamına gelmez.

İnceleme anında resmî npm `braces` son sürümü **3.0.3**, düzeltilmiş sürüm
alanı boş ve [upstream düzeltme PR'ı](https://github.com/micromatch/braces/pull/72)
açıktı. Next **16.3.8** ve canary kaynağında aynı bağımlılık vardı.
Audit'in önerdiği `eslint-config-next@14.2.35` geri dönüşü uygulanmadı;
Next/React/ESLint sürümleri, kuralları ve audit başarısızlık politikası korundu.

Yalnız `@next/eslint-plugin-next@16.3.8` altındaki `fast-glob` yolu,
`npm:tinyglobby@0.2.15` alias'ına sabitlendi. Bu, etkilenmiş paketi yeniden
adlandırmak değildir: `braces` ve `micromatch` kodları lock'tan çıkarılır;
yerine ayrı `tinyglobby` uygulaması, `fdir@6.5.0` ve zaten güvenli aralığa
sabitlenmiş `picomatch@4.0.4` kullanılır. Registry URL, integrity ve gerçek
paket adı lock'ta görünür; bu üç düğüm de tam audit kapsamındadır.

[Next'in tek tüketicisi](https://github.com/vercel/next.js/blob/v16.3.8/packages/eslint-plugin-next/src/utils/get-root-dirs.ts)
`globSync(rootDir, { onlyDirectories: true })` çağrısıdır. Düz alias yeterli
değildir: tinyglobby varsayılan olarak literal dizinin altına da genişler;
[bakımcı geçiş rehberi](https://superchupu.dev/tinyglobby/migration)
`expandDirectories: false` ister. [Dar uyumluluk katmanı](../frontend/scripts/next-eslint-glob-compat.mjs)
bu seçeneği uygular, literal dizin yazımını ve mutlak/bağıl sonuçları korur,
glob sonuçlarının son `/` karakterini eski biçime getirir. Yalnız Next'in
özel, iç içe alias'ının süreç belleğindeki CJS export'u değiştirilir; ortak
tinyglobby, `node_modules` dosyaları ve diğer tüketiciler değiştirilmez.
Postinstall veya yerel paket yoktur; mevcut Docker `npm ci` ve kaynak kopyası
yeterlidir. Bu katman genel bir fast-glob yeniden uygulaması değildir.

Katman exact Next/alias sürümü ve özel kurulum yolu değişirse hata verir;
yeni çağrı biçimlerini sessizce kabul etmez. Next güvenli upstream bağımlılık
yoluna geçtiğinde override ve katman birlikte kaldırılmalı; tüketici ve tam
Next lint kuralları tekrar doğrulanmalıdır.

Lock farkı **16 kaldırılan / 3 eklenen düğüm** ile sınırlıdır; kalan düğümlerin
sürüm veya metadata'sı değişmedi. Tam audit **469/469 düğüm, 0 bulgu** verdi.
Yeni lock **251.746 B**, SHA256
`806ca1675438a0a677871f02ae04fccd3c4543030054d81039b84748436c7c74`.
Beş yeni çevrimdışı regresyon gerçek `getRootDirs`, direct/brace/glob/array ve
eksik dizinleri, `no-html-link-for-pages` hatasını, paylaşılan tinyglobby'nin
korunmasını ve bütün Next recommended/Core Web Vitals kurallarını doğrular.
Ayrı yerel karşılaştırmada **27/27** girdi eski fast-glob ile aynı dizin
listesini verdi. Bu temsilî kapsam, bütün glob söz dizimlerinin eşdeğerliği
veya güvenlik açığına karşı exploit testi iddiası değildir.

Yamalı ortamda **227 frontend testi**, tam lint/typecheck, Next **16.3.8**
build ve standalone HTTP/proxy kontrolü geçti. Temiz `npm ci` ardından audit
yeniden **469/469, 0 bulgu** verdi; 13 odaklı audit/uyumluluk testi ve değişen
araç dosyalarının lint kontrolü tekrar geçti. Ham önce/sonra audit ve kapsam manifestleri
`runtime-data/borsapy-deploy/npm-audit-before/`, `npm-audit-after/` altında;
temiz kurulum raporu `npm-audit-after-ci/`, karşılaştırma
`next-eslint-glob-comparison.json` dosyasındadır. Bu yerel
sonuçlar yeni CI/imaj veya üretim kabulünün yerine geçmez.

## 2 Ekim 2026 — UI3 güvenlik düzeltmesi ve üretim kabulü

`bc9bdc0e008cb815650037d754fd50adb0654d92` kaynağının
[CI 36989001597](https://github.com/Rapto0/Rapot/actions/runs/36989001597)
frontend işi tam bağımlılık audit'inde durdu. Aynı **482 paket düğümü** için
yerel raporda iki, CI raporunda üç etkilenmiş paket adı görüldü: `next`,
`brace-expansion` ve CI'de bunun üst bağımlılığı `minimatch`. Sonuncusu ayrı
bir advisory değildir. Brace kayıtları üç benzersiz advisory'nin iki sürüm
dalı için yinelenen altı kaydıdır; Next kaydıyla toplam dört benzersiz advisory
vardır. Önceki tarihli sıfır bulgu sonuçları bu yeni taramanın yerine geçmez.

| Dar güncelleme | Önce | Sonra | Gerekçe |
|---|---|---|---|
| `next`, `eslint-config-next` | 16.3.5 | **16.3.8** | [22 Eylül kritik `next/og` düzeltmesi](https://nextjs.org/blog/nextjs-security-update-september-22-2026) 16.3.6'da gelir; [30 Eylül güvenlik sürümü](https://nextjs.org/blog/september-2026-security-release) 16.3.8 ayrıca bir high, beş medium ve bir low düzeltme içerir. |
| `minimatch@3.1.5` altındaki `brace-expansion` | 1.1.18 | **1.1.21** | Mevcut dar override aynı ana sürümde tutulur. |
| `minimatch@9.0.9` altındaki `brace-expansion` | 2.1.4 | **2.1.7** | Mevcut dar override aynı ana sürümde tutulur. |

Brace için bakımcı kayıtları
[parser özyinelemesi](https://github.com/juliangruber/brace-expansion/security/advisories/GHSA-6j4f-fj2g-mc7p),
[iç içe gruplar](https://github.com/juliangruber/brace-expansion/security/advisories/GHSA-qhr7-859c-m2p7)
ve [karesel işlem süresi](https://github.com/juliangruber/brace-expansion/security/advisories/GHSA-q2hr-2g5m-vwhr)
olarak ayrıdır; seçilen 1.1.21/2.1.7 üç kaydın etkilenen aralıkları dışındadır.
Paket bulgusu, ilgili saldırı yolunun Rapot'ta çalıştırıldığı anlamına gelmez.
Bu düzeltmede exploit testi, güvenlik istisnası veya audit atlaması yapılmadı.

Node **20.20.2** / npm **10.9.9** ile hedefli
`npm install --ignore-scripts --no-audit --no-fund` çalıştırıldı. Ardından
ayrı `npm run audit:dependencies`, prod/dev/optional/peer kapsamındaki
**482/482 düğümü, 0 bulguyla** doğruladı. Kurulumdaki `--no-audit`, zorunlu
ayrı tam audit kontrolünü kaldırmaz. Lock'ta paket ekleme/çıkarma yoktur;
yalnız **14 paket düğümü** değişti: Next ailesinin 12 düğümü (sekiz platform
SWC paketi dahil) ve iki brace düğümü. Kök Next/ESLint sürüm referansları da
güncellendi; başka bağımlılık, sürüm veya metadata değişimi yoktur.

Yeni lock **250.387 B**, SHA256
`3c3a47fce67f43df5484e78729f640ab8169bb407ca2021314dd44cf6f6b7be8`.
Git dışı yerel kanıtlar:

- Başarısız CI artifact'i: `runtime-data/ui3-ci-bc9bdc0e-npm.zip`, SHA256
  `d7bda99a290f96b88d5efc64a6dda01b7161493d7677ce24bbcb75b9c0154fa5`.
- Tam alan bazlı lock farkı: `runtime-data/ui3-20261002-dependency-lock-delta.json`.
- Yeni ham audit, kapsam manifesti ve özet:
  `runtime-data/ui3-20261002-security-fix-audit/`.

### Üretim kabulü

Son kaynak `db534fb47fabc6ff89b9ff42b0a80064f2552901` için
[CI 36990139903](https://github.com/Rapto0/Rapot/actions/runs/36990139903)
beş işi ve [imaj yayını 36991379299](https://github.com/Rapto0/Rapot/actions/runs/36991379299)
geçti. Yamalı ortamda 192 frontend testi, lint/typecheck, build ve standalone
doğrulandı. **09:52:39 UTC**'de yalnız frontend şu immutable imajla yenilendi:
`sha256:feaa0325b0079ad398a203fefd18fc0497594535ff80f110de056444c485af0a`.
Backend/Compose/current `279aa9f` korundu. Başarılı deployment kaydı
`runtime-data/ui3-20261002-frontend-deployment.json`, SHA256
`2d5e28febb7cb6843135cf89a2b1820929138b97202aaec20388bd58d55c3fb4`.

**09:53:24 UTC** salt okunur sürüm kabulü, aynı deployment receipt'ine bağlı
konteyner/imaj kimliğini önce ve sonra eşleştirdi: **Next 16.3.8**, **Node
v20.20.2**, **linux/x64**. Yalnız `next/package.json` ve Node process metadata'sı
okundu; Sharp/native binding, libvips, image decoding veya exploit testi
yapılmadı. Kayıt `runtime-data/ui3-20261002-native-version-acceptance.json`, SHA256
`a889426ad6ac619600e95e484ca427a3ce2a84b25d07656b3f583454b724276b`.

Dış HTTP kabulü beş sayfa/grafik URL'si ve **20 JS + 1 CSS** içerir;
canlı Sinyaller/Tarayıcı etkileşim kabulü ayrı kaydedildi. Tarayıcıdaki ek
metriklerin beklediği uyarısı devam ettiği için bu sonuç bütün sağlayıcı
yollarının kabulü değildir. Ayrıntılar [frontend rehberinde](FRONTEND.md#sinyaller-ve-tarayıcı--ui-3)
ve [devam planında](RAPOT_DEVAM_PLANI.md) tutulur. Aşağıdaki 13/20 Eylül
sürüm ve native test sonuçları kendi tarihli imajlarına aittir.

## 13 Eylül incelemesinin sonucu ve kapsamı

Başlangıç `npm audit` raporu **11 etkilenmiş paket adı ve 46 benzersiz advisory**
bildirdi. Bir paket birden fazla advisory içerir; `minimatch` kendi yeni advisory'si
yerine `brace-expansion` etkisini taşır. Bu sayılar, kanıtlanmış 11 veya 46 üretim
açığı anlamına gelmez. Başlangıç bağımlılık yollarında altı paket yalnız geliştirme
araçlarına, beş paket üretim bağımlılıklarına da bağlıdır.

46 kaydın etki ve düzeltilmiş sürüm alanları ayrı ayrı okundu. 43 kayıt için
bakımcı security advisory sayfası, üçü için bakımcı düzeltme/release kaydı da
kontrol edildi. Tablo satırları özgün kaynaklara bağlantı verir. Özellik
erişilebilirliği değerlendirmeleri Rapot kaynak kodundan yapılan **statik
çıkarımlardır**; saldırı denemesi veya üretimde istismar edilebilirlik testi
yapılmadı.

Next'in Windows dosya sistemi gerektiren kritik bulgusu, kayıtlı Alpine/Linux
üretim yapısının işletim sistemi koşuluyla uyuşmaz. Bu durum diğer Next
bulgularını elemez. Özellikle self-hosted WebSocket upgrade SSRF ve varsayılan
image optimizer yüzeyi statik incelemeyle güvenli ilan edilemez. Bu nedenle
Next ve geçişli bağımlılıklar, yalnız kullanılmadığı düşünülen özelliklere
dayanarak istisna tanımlanmadan yükseltildi.

## Rapot'ta incelenen yollar

Bu tablo 13 Eylül incelemesinin kaynak durumunu anlatır. 21 Eylül repo
temizliğinde referansı olmayan yedi public varlık (iki PNG dahil) kaldırıldı.
Beş tüketicisiz doğrudan bağımlılığın kaldırılmasıyla lock kapsamı 505'ten
482 pakete indi; kalan paketlerin sürüm, resolved ve integrity alanları değişmedi.
Yeni tam kapsamlı audit **482 paket / 0 bulgu** verdi; yerel kanıt
`runtime-data/20260921-cleanup-npm-security/` altındadır. Bu yerel temizlik,
aşağıdaki tarihli üretim imajı kabulünü değiştirmez.

| Kanıt | Çıkarım ve sınır |
|---|---|
| [Dockerfile](../frontend/Dockerfile), [Next yapılandırması](../frontend/next.config.ts) | `node:20.20.2-alpine`, `output: standalone`, `node server.js`; self-hosted Node sunucusu. Dockerfile tek başına canlı imaj kimliği kanıtı değildir. Yerel geliştirme Windows'tadır. |
| [App Router kökü](../frontend/src/app/layout.tsx), `frontend/src/app/` | App Router ve RSC altyapısı var. Kaynakta `use server`, `use cache`, Next middleware/proxy dosyası, Pages Router, Edge runtime veya App Route Handler bulunmadı. Bunların yokluğu çerçevenin bütün dahili uçlarını yok saymak için kullanılmadı. |
| [Next yapılandırması](../frontend/next.config.ts) | `cacheComponents`, `i18n`, CSP nonce veya özel image ayarı yok. Önceki yerel derlemenin config'inde `cacheComponents=false`, `unoptimized=false`, `remotePatterns=[]` ve yerel `**` deseni vardı; bu kayıt yeni üretim imajının kabulü değildir. |
| `frontend/src/`, `frontend/public/` | `next/image`, `next/script`, `beforeInteractive`, kullanıcı CSS yükleme/derleme veya `dangerouslySetInnerHTML` bulunmadı. Raster public dosyalar `Rapot.png`, `hero-bg.png`; SVG ikonlar da var, AVIF bulunmadı. Image optimizer açıkça kapatılmış değil; yalnız import/dosya aramasıyla erişilemez denmez. |
| [API fetch katmanı](../frontend/src/lib/api/core.ts), [provider](../frontend/src/components/providers.tsx), [WebSocket URL](../frontend/src/lib/realtime/url.ts) | Veriler client React Query üzerinden alınır; ortak `fetchApi` varsayılan `cache: no-store` kullanır. Kaynakta `fetch(new Request(...), farklıInit)` veya Next sunucusunda önbelleklenen POST veri akışı bulunmadı. HTTP ve WS aynı API proxy yolunu kullanabilir. |
| [Next rewrites](../frontend/next.config.ts) | Hedef host `API_PROXY_TARGET` / `HEALTH_PROXY_TARGET` ortam ayarından sabittir; istekten yalnız `:path*` eklenir. Hostname içine istek capture'ı yerleştirilmiyor. |
| [ESLint](../frontend/eslint.config.mjs), [PostCSS](../frontend/postcss.config.mjs), [CI](../.github/workflows/ci.yml) | Lint/derleme bağımlılıkları proje kaynak ve config dosyalarını işler. Uygulamada ziyaretçi girdisini Babel, YAML, glob, Browserslist veya PostCSS'e taşıyan bir API bulunmadı. Dış katkı/dependency kaynaklarının araç zincirine girmesi ayrı güven sınırıdır. |

## Next.js: 25 doğrudan advisory

Aşağıdaki bütün satırlar başlangıç `next@16.2.1` üretim bağımlılık yolundadır.
"Düzeltme" sütunu **16.x hattındaki ilk düzeltilmiş sürümü** gösterir; seçilen
`16.3.5` bütün bu aralıkların dışındadır. "Koşul bulunmadı" kaynak incelemesidir,
çerçeve endpointlerine karşı saldırı testi sonucu değildir.

| Advisory / etki | Gerekli koşul ve Rapot değerlendirmesi | Düzeltme |
|---|---|---|
| [GHSA-q4gf-8mx6-v5v3](https://github.com/vercel/next.js/security/advisories/GHSA-q4gf-8mx6-v5v3) — RSC CPU tüketimi | App Router Server Function deserialize yolu. App Router var; açık Server Action tanımı bulunmadı. Üretilen dahili yollar için yalnız kaynak araması yeterli değil. | 16.2.3 |
| [GHSA-8h8q-6873-q5fj](https://github.com/vercel/next.js/security/advisories/GHSA-8h8q-6873-q5fj) — diğer RSC CPU tüketimi | Aynı Server Function önkoşulu; ayrı upstream RSC açığı. Açık action bulunmadı, çalışma zamanı istismarı doğrulanmadı. | 16.2.5 |
| [GHSA-267c-6grr-h53f](https://github.com/vercel/next.js/security/advisories/GHSA-267c-6grr-h53f) — segment-prefetch yetki atlama | App Router middleware/proxy tabanlı yetki kontrolü gerektirir. Rapot'ta Next middleware/proxy yok; API yetkisi FastAPI'dedir. | 16.2.5 |
| [GHSA-26hh-7cqf-hhc6](https://github.com/vercel/next.js/security/advisories/GHSA-26hh-7cqf-hhc6) — önceki düzeltmenin Turbopack eksiği | Turbopack + `middleware.ts`. Turbopack kullanılır; middleware bulunmadığından birleşik koşul bulunmadı. | 16.2.6 |
| [GHSA-3g8h-86w9-wvmq](https://github.com/vercel/next.js/security/advisories/GHSA-3g8h-86w9-wvmq) — redirect cache zehirleme | Middleware redirect + 3xx yanıtlarını uygun ayrım olmadan saklayan ortak cache. Middleware redirect yok. `/tradingview` sayfasındaki normal `redirect('/ai')` aynı mekanizma değildir. | 16.2.5 |
| [GHSA-ffhc-5mcf-pf4q](https://github.com/vercel/next.js/security/advisories/GHSA-ffhc-5mcf-pf4q) — CSP nonce XSS | İstek kaynaklı nonce ve ortak HTML cache gerekir. Kaynakta nonce üretimi yok; canlı proxy'nin tüm header/cache davranışı bu statik taramayla doğrulanmadı. | 16.2.5 |
| [GHSA-vfv6-92ff-j949](https://github.com/vercel/next.js/security/advisories/GHSA-vfv6-92ff-j949) — RSC cache anahtarı çakışması | Ortak cache'in RSC varyantlarını yetersiz ayırması gerekir. RSC var; mevcut cache/header zincirinin tüm koşulları doğrulanmadığından etki belirsiz. | 16.2.5 |
| [GHSA-gx5p-jg67-6x7h](https://github.com/vercel/next.js/security/advisories/GHSA-gx5p-jg67-6x7h) — script XSS | Güvenilmeyen içerikle `beforeInteractive` script gerekir. `next/script` ve bu kullanım bulunmadı. | 16.2.5 |
| [GHSA-mg66-mrh9-m8jx](https://github.com/vercel/next.js/security/advisories/GHSA-mg66-mrh9-m8jx) — bağlantı tüketimi | Cache Components / Partial Prerendering ve action POST yolu gerekir. Özellik açık değil; açık action bulunmadı. | 16.2.5 |
| [GHSA-h64f-5h5j-jqjh](https://github.com/vercel/next.js/security/advisories/GHSA-h64f-5h5j-jqjh) — optimizer bellek tüketimi | Self-hosted varsayılan image loader, izinli büyük yerel kaynak. Bu çerçeve/config önkoşulları var; zararlı/büyük girdinin erişimi sınanmadı. `next/image` importu olmaması koruma kanıtı değildir. | 16.2.5 |
| [GHSA-c4j6-fc7j-m34r](https://github.com/vercel/next.js/security/advisories/GHSA-c4j6-fc7j-m34r) — WebSocket SSRF | Self-hosted dahili Node sunucusuna ulaşan upgrade isteği gerekir. Rapot standalone ve WS proxy kullanır; yerel topolojiyle elenemeyen üretim önceliğidir. | 16.2.5 |
| [GHSA-492v-c6pp-mqqv](https://github.com/vercel/next.js/security/advisories/GHSA-492v-c6pp-mqqv) — dinamik rota yetki atlama | Dinamik rotayı yalnız middleware ile koruma gerekir. Next middleware veya bu yetki modeli bulunmadı. | 16.2.5 |
| [GHSA-wfc6-r584-vfw7](https://github.com/vercel/next.js/security/advisories/GHSA-wfc6-r584-vfw7) — RSC yanıt cache zehirleme | RSC + ortak cache'in yanıt türlerini yanlış ayırması gerekir. RSC var; canlı cache zinciri ve istismar doğrulanmadı. | 16.2.5 |
| [GHSA-36qx-fr4f-26g5](https://github.com/vercel/next.js/security/advisories/GHSA-36qx-fr4f-26g5) — i18n veri rotası yetki atlama | Pages Router + i18n + middleware yetkisi gerekir. Üçü de kaynakta bulunmadı. | 16.2.5 |
| [GHSA-6gpp-xcg3-4w24](https://github.com/vercel/next.js/security/advisories/GHSA-6gpp-xcg3-4w24) — tek locale yetki atlama | App Router + Turbopack + tek `i18n.locales` + middleware yetkisi gerekir. İlk ikisi var; locale ve middleware koşulları yok. | 16.2.11 |
| [GHSA-m99w-x7hq-7vfj](https://github.com/vercel/next.js/security/advisories/GHSA-m99w-x7hq-7vfj) — Server Action CPU tüketimi | En az bir Server Action gerekir. `use server` bulunmadı; bakımcı actions kullanmayan uygulamaları kapsam dışında tanımlar. | 16.2.11 |
| [GHSA-89xv-2m56-2m9x](https://github.com/vercel/next.js/security/advisories/GHSA-89xv-2m56-2m9x) — custom server Action SSRF | Action ve istemcinin host header kontrolü gerekir. Action/custom server yok; bakımcı 14.2+ standalone sunucunun origin'i sabitlediğini ayrıca belirtir. | 16.2.11 |
| [GHSA-68g3-v927-f742](https://github.com/vercel/next.js/security/advisories/GHSA-68g3-v927-f742) — POST yanıt cache karışması | Sunucu `fetch` çağrısında `Request` ile ikinci init'in farklı olması gerekir. Bu kullanım bulunmadı; ortak fetch katmanı no-store'dur. | 16.2.11 |
| [GHSA-4633-3j49-mh5q](https://github.com/vercel/next.js/security/advisories/GHSA-4633-3j49-mh5q) — UTF-8 dışı POST cache karışması | Sunucuda cache'lenen farklı gövdeler/UTF-8 dışı baytlar gerekir. Böyle bir akış bulunmadı; browser API çağrıları ve FastAPI proxy'si Next data-cache kullanımının kanıtı değildir. | 16.2.11 |
| [GHSA-4c39-4ccg-62r3](https://github.com/vercel/next.js/security/advisories/GHSA-4c39-4ccg-62r3) — Edge Action bellek tüketimi | App Router Server Action'ın Edge runtime kullanması gerekir. Action/Edge tanımı bulunmadı. | 16.2.11 |
| [GHSA-p9j2-gv94-2wf4](https://github.com/vercel/next.js/security/advisories/GHSA-p9j2-gv94-2wf4) — rewrite SSRF/open redirect | İstek capture'ından dış hedef hostname üretilmesi gerekir. Rapot'ta hedef host ortamdan sabit, yalnız path dinamik; bildirilen koşul bulunmadı. | 16.2.11 |
| [GHSA-q8wf-6r8g-63ch](https://github.com/vercel/next.js/security/advisories/GHSA-q8wf-6r8g-63ch) — SVG optimizer CPU tüketimi | Bakımcı açıklamasında uzak image kaynaklarına `remotePatterns` ile izin verilmesi gerekir. Kaynakta bu ayar yok; önceki yerel config'te dizi boş. Başka image açıklarına genellenmez. | 16.2.11 |
| [GHSA-955p-x3mx-jcvp](https://github.com/vercel/next.js/security/advisories/GHSA-955p-x3mx-jcvp) — dahili action kimliği ifşası | `use server` / `use cache` endpoint referansları gerekir. İkisi de kaynakta bulunmadı; istemciye çıkan action ID'leri yetki sırrı olarak görülmemelidir. | 16.2.11 |
| [GHSA-p293-qw3h-jr36](https://github.com/vercel/next.js/security/advisories/GHSA-p293-qw3h-jr36) — kritik Windows RCE | Windows dosya sistemi ve Cache Components kullanmayan App/Pages sunucusu. Kayıtlı Linux üretim OS koşulunu sağlamaz; Windows yerel sunucu eski sürümle açılırsa bu gerekçe geçerli değildir. | 16.3.3 |
| [GHSA-2xp9-vwfh-vxw4](https://github.com/vercel/next.js/security/advisories/GHSA-2xp9-vwfh-vxw4) — kritik AVIF RCE | Image optimizer → sharp → libheif üzerinden AVIF işleme gerekir. Public AVIF veya upload yolu bulunmadı; optimizer etkinliği nedeniyle tam erişim reddi kanıtlanmadı. Next yaması AVIF optimizasyonunu kapatır; sharp da ayrıca yükseltildi. | 16.3.3 |

## Geçişli paketler: 21 benzersiz advisory

"Dev" başlangıç lock'unda yalnız araç zincirine bağlı; "prod + dev" her iki
bağımlılık yolunda demektir. Bu ayrım, ilgili modülün canlı standalone trace'e
dahil olduğunu veya ziyaretçi girdisini işlediğini kanıtlamaz. İlk düzeltilmiş
sürümler yalnız Rapot'un kullandığı major hatları için listelenir.

| Paket / kapsam | Advisory ve önkoşul | Rapot değerlendirmesi | İlk düzeltme |
|---|---|---|---|
| `@babel/core` / dev | [GHSA-4x5r-pxfx-6jf8](https://github.com/babel/babel/security/advisories/GHSA-4x5r-pxfx-6jf8): derlenen kötü niyetli kod, bilinen map yolu ve çıktıyı okuyabilme | React Hooks lint bağımlılığı. Ziyaretçi kodu derleyen API yok; CI'de derlenen dış katkı araç zinciri sınırındadır. | 7.29.6 |
| `@humanfs/node` / dev | [GHSA-p498-v437-472g](https://github.com/humanwhocodes/humanfs/security/advisories/GHSA-p498-v437-472g): saldırganın symlink yerleştirdiği ağacı `copy` / `copyAll` ile kopyalama | ESLint bağımlılığı; uygulamada çağrı yok. Düzeltme sürümü için aşağıdaki kaynak farkı kontrol edildi. | 0.16.8; aşağıdaki not |
| `baseline-browser-mapping` / prod + dev | [GHSA-w5vr-8v7q-w6rv](https://github.com/advisories/GHSA-w5vr-8v7q-w6rv): hatalı/çelişkili seçeneklerin `process.exit` çağırması; [bakımcı düzeltmesi](https://github.com/web-platform-dx/baseline-browser-mapping/commit/de733e2d8959559f7bb255d5927f3afcb6f31589) | Next ve Browserslist yolları. Ziyaretçi parametresinden mapping API'sine akış bulunmadı; production dependency etiketi HTTP erişimi kanıtı değildir. | 2.11.0 |
| `brace-expansion` / dev | [GHSA-3jxr-9vmj-r5cp](https://github.com/juliangruber/brace-expansion/security/advisories/GHSA-3jxr-9vmj-r5cp): güvenilmeyen glob'da aşırı CPU | ESLint/TypeScript ESTree minimatch yolları; uygulama pattern API'si yok. | 1.1.16 / 2.1.2 |
| `brace-expansion` / dev | [GHSA-mh99-v99m-4gvg](https://github.com/juliangruber/brace-expansion/security/advisories/GHSA-mh99-v99m-4gvg): genişlemenin uzunluğu sınırsız, OOM | Aynı araç zinciri; try/catch fatal OOM için güvence değildir. | 1.1.17 / 2.1.3 |
| `brace-expansion` / dev | [GHSA-rgw5-rvv9-x895](https://github.com/juliangruber/brace-expansion/security/advisories/GHSA-rgw5-rvv9-x895): ara diziler önceki sınırı aşar | Aynı araç zinciri; eski override değerleri güncellenmeden lock yenilemesi yetmez. | 1.1.18 / 2.1.4 |
| `browserslist` / dev | [GHSA-c83g-rgw3-j3cx](https://github.com/browserslist/browserslist/security/advisories/GHSA-c83g-rgw3-j3cx): uzun yaşayan süreçte çok sayıda farklı dış sorgu ve sınırsız cache | Babel compilation targets yolu. Ziyaretçi kontrollü sorgu/servis bulunmadı. | 4.28.7 |
| `browserslist` / dev | [GHSA-73wf-gq98-2v4g](https://github.com/browserslist/browserslist/security/advisories/GHSA-73wf-gq98-2v4g): kötü niyetli stats dosyası/options ile crash/prototype yazımı | Araç zinciri dış katkı/config girdisi önemlidir; yalnız varsayılan query seçmek dosya keşfini engellemez. | 4.28.7 |
| `js-yaml` / dev | [GHSA-h67p-54hq-rp68](https://github.com/nodeca/js-yaml/security/advisories/GHSA-h67p-54hq-rp68): tekrarlanan alias merge ile CPU | ESLint eslintrc yolu; uygulamada ziyaretçi YAML parsing endpoint'i yok. | 4.2.0 |
| `js-yaml` / dev | [GHSA-52cp-r559-cp3m](https://github.com/nodeca/js-yaml/security/advisories/GHSA-52cp-r559-cp3m): merge zincirinde karesel CPU | Aynı araç zinciri; merge bütçesi sonraki yamalarla birlikte değerlendirilir. | 4.3.0 |
| `js-yaml` / dev | [GHSA-5p4m-2wfm-xmqj](https://github.com/nodeca/js-yaml/security/advisories/GHSA-5p4m-2wfm-xmqj): varsayılan `!!omap` anahtar kontrolünde CPU | Aynı araç zinciri; özel schema gerekmiyor. | 4.3.1 |
| `js-yaml` / dev | [GHSA-2883-xcg3-v3hh](https://github.com/nodeca/js-yaml/security/advisories/GHSA-2883-xcg3-v3hh): boş merge kaynakları bütçeye sayılmıyor | Aynı araç zinciri; 4.3.0 tek başına bütün merge açıklarını kapatmaz. | 4.3.2 |
| `nanoid` / prod + dev | [GHSA-28wg-ghj8-5hjv](https://github.com/advisories/GHSA-28wg-ghj8-5hjv): non-secure generator'a negatif size; [3.x release](https://github.com/ai/nanoid/releases/tag/3.3.16) | PostCSS bağımlılığı; uygulamada nanoid veya dış size aktarımı bulunmadı. | 3.3.16 |
| `nanoid` / prod + dev | [GHSA-2v37-7h3g-55p8](https://github.com/advisories/GHSA-2v37-7h3g-55p8): custom generator'a sıfır size; [3.x release](https://github.com/ai/nanoid/releases/tag/3.3.18) | Aynı yol; generator/size API'si bulunmadı. | 3.3.18 |
| `nanoid` / prod + dev | [GHSA-xwg4-73v4-xw9w](https://github.com/ai/nanoid/security/advisories/GHSA-xwg4-73v4-xw9w): aşırı dış size ile rastgelelik havuzunu bozma | Ana JWT/token üretimi bu pakette değildir; kullanıcı kontrollü size yolu bulunmadı. | 3.3.12 |
| `postcss` / prod + dev | [GHSA-qx2v-qp2m-jg93](https://github.com/postcss/postcss/security/advisories/GHSA-qx2v-qp2m-jg93): güvenilmeyen CSS çıktısını HTML style içine gömme | Next ve Tailwind build yolları; kullanıcı CSS dönüştürme/gömme akışı bulunmadı. | 8.5.10 |
| `postcss` / prod + dev | [GHSA-6g55-p6wh-862q](https://github.com/postcss/postcss/security/advisories/GHSA-6g55-p6wh-862q): CSS sourceMappingURL üzerinden dosya okuma ve çıktıda ifşa | Güvenilmeyen CSS veya bağımlılık derleme girdisi gerekir; uygulama endpoint'i bulunmadı. | 8.5.12 |
| `postcss` / prod + dev | [GHSA-r28c-9q8g-f849](https://github.com/postcss/postcss/security/advisories/GHSA-r28c-9q8g-f849): kaynak map path traversal | Aynı girdi sınırı; yalnız `.map` uzantısı kontrolü yeterli değildir. | 8.5.18 |
| `postcss` / prod + dev | [GHSA-fxqj-rqcc-2cmp](https://github.com/postcss/postcss/security/advisories/GHSA-fxqj-rqcc-2cmp): `from` yokken map okuma kalıntısı | Aynı girdi sınırı; 8.5.22 son kalıntıyı kapatmaz. | 8.5.23 |
| `sharp` / prod, optional | [GHSA-f88m-g3jw-g9cj](https://github.com/lovell/sharp/security/advisories/GHSA-f88m-g3jw-g9cj): libvips'te güvenilmeyen image girdisi | Next optimizer yolu; uygulamanın doğrudan import etmemesi bu native parser'ın erişilemediğini kanıtlamaz. | 0.35.0 |
| `sharp` / prod, optional | [GHSA-rgj7-g3m4-5g8c](https://github.com/lovell/sharp/security/advisories/GHSA-rgj7-g3m4-5g8c): libheif/AVIF, bazı koşullarda RCE | Bakımcı özel RCE koşulunu glibc Linux ile sınırlar; Rapot Alpine/musl kaydı bütün decoder bellek risklerini yok saymaz. Girdi erişimi sınanmadı; prebuilt bağımlılık yükseltildi. | 0.35.4 |

**humanfs kaynak farkı:** Bakımcı advisory sayfasındaki `Patched versions` alanı
`None`, GitHub Advisory Database alanı ise `0.16.8` gösteriyordu. Yalnız bu
metadata'ya dayanılmadı: [bakımcı düzeltmesi
22bbaa4](https://github.com/humanwhocodes/humanfs/commit/22bbaa4487a3e6c1197ca619840de4615d0c3404)
ile yeni kurulumdaki `@humanfs/node/src/node-hfs.js` karşılaştırıldı.
`copy()` içinde `lstat`/`isSymbolicLink`, `copyAll()` içinde `entry.isSymlink`
dalları mevcut; kopyalama linki yeniden oluşturuyor. Bu statik düzeltme
doğrulamasıdır, dosya kopyalama veya exploit testi yapılmadı.

## Seçilen lock değişikliği

| Paket | Başlangıç | Yeni lock |
|---|---|---|
| next / eslint-config-next | 16.2.1 | 16.3.5 |
| @babel/core | 7.28.6 | 7.29.7 |
| @humanfs/node | 0.16.7 | 0.16.8 |
| baseline-browser-mapping | 2.10.10 | 2.11.23 |
| brace-expansion | 1.1.13 / 2.0.3 | 1.1.18 / 2.1.4 |
| browserslist | 4.28.1 | 4.28.9 |
| js-yaml | 4.1.1 | 4.3.2 |
| minimatch | 3.1.5 / 9.0.9 | Aynı; brace-expansion yolu düzeltildi |
| nanoid | 3.3.11 | 3.3.19 |
| postcss | 8.4.31 / 8.5.6 | 8.5.23; iki yol aynı düğümde |
| sharp | 0.34.5 | 0.35.4 |

Next ile `eslint-config-next` aynı sürüme sabitlendi. Brace-expansion için iki
dar minimatch override'ı yeni güvenli sürümlere taşındı. Ardından yalnız kalan
beş geçişli paket (`@babel/core`, `@humanfs/node`, `baseline-browser-mapping`,
`browserslist`, `js-yaml`) lock üzerinde yenilendi. Diğer doğrudan bağımlılık
sürümleri korunuyor; `npm audit fix --force` kullanılmadı. Lock farkında kök
dahil 506 kayıt ve 76 değişiklik kaydı vardır; bu sayı 76 güvenlik açığı demek
değildir.

`@img/sharp-libvips-*` paketinin `1.3.3` sürümü npm dağıtım paketinin sürümüdür;
native **libvips** kitaplığı sürümü değildir. Bakımcı sharp 0.35.4 prebuilt
dağıtımında **libheif 1.23.2** bildirir. Yeni yerel Windows kurulumunun
`sharp.versions` çıktısı sharp **0.35.4**, heif **1.23.2**, vips **8.18.6**
gösterdi; bu Windows native binary doğrulamasıdır. Linux üretim doğrulaması
aşağıdaki 20 Eylül kabulünde ayrıca kaydedilmiştir.

## Doğrulama ve kapanış sınırı

Lock üretimi sırasında npm sonucu **11 → 5 → 0** oldu. Yeni lock sürümleri bu
belge için doğrudan okundu. Node 20.20.2 / npm 10.9.9 ile yerel `npm ci`,
**113 frontend testi** (önceki 105 + audit denetimi için sekiz yeni test), lint,
typecheck, Next 16.3.5 build ve standalone HTTP/auth proxy/chart RSC/bot proxy/WS
kabulü geçti. Yeniden audit, kök hariç **505 lock paket düğümünü** kapsadı ve
**0 bulgu** bildirdi; lock SHA256
`508e4358715d32a25949f6a9fc1484ade3169d3cc47b4b853383f68bb29be42f`.
CI ve üretim kabulünün sürüm kimliği/sonuçları [devam planında](RAPOT_DEVAM_PLANI.md)
ayrı kaydedilir. Yeşil build tek başına advisory kapanışı değildir; sıfır npm
bulgusu da gelecekteki açıkların yokluğu değildir.

[Audit aracı](../frontend/scripts/audit-dependencies.mjs) prod/dev/optional/peer
kapsamlarını açıkça dahil eder ve `--offline=false` ile çevrimdışı tarama
atlamasını önler. Bulgu, eksik kapsam, bozuk JSON, araç/ağ hatası,
timeout, çelişkili çıkış kodu veya koşum sırasında değişen lock başarısızlık
sayılır. Ham rapor, lock hash'i, paket listesi ve özet saklanır. CI frontend job'u
bu denetimi çalıştırır ve raporu artifact olarak yükler; Python güvenlik
taramasındaki report-only politikadan ayrıdır.

**Kalan yerel araç uyarısı:** `npm ls --all`, `@img/sharp-wasm32` ve
`@emnapi/runtime` için `extraneous` bildiriyor. İki paket platforma bağlı
optional yolların ortak çocuklarıdır; version/resolved/integrity değerleri
proje lock'u ve npm'in hidden lock'uyla eşleşir, ikisi de 505 düğümlük audit
kapsamındadır. Bu durum npm Arborist'in [bakımcı PR 9221'de açıklanan
optional ortak bağımlılık sorunuyla](https://github.com/npm/cli/pull/9221)
örtüşür. Native Windows sharp yüklemesi ve build geçti; uyarı saklanır.
Bu görevde npm 10.9.9 değiştirilmedi veya düğümler elle silinmedi.

Üretimde Next çalıştığı için paket/lock güncellemesi **yeni frontend imajı ve
üretim kabulü** gerektirir. Kaynak dosyalarının sunucuya aktarılması bu koşulu
karşılamaz. Sabit 528 MiB disk rezervi, imaj katmanlarının ek alanı, taze yedek ve
çalışan servisler ölçülmeden deploy tamamlandı denmez. Bu inceleme PostgreSQL,
SQLite, backend imajı, borsa emirleri veya ücretli kapasite değişikliği gerektirmez.

### 20 Eylül üretim geçişi

Kaynak `bbd9377cfd3e8b74f6b02ba23c1c99282ba587bd` için
[CI 34757348090](https://github.com/Rapto0/Rapot/actions/runs/34757348090) ve
[imaj yayını 34757661535](https://github.com/Rapto0/Rapot/actions/runs/34757661535)
yeniden doğrulandı. Aynı gün Node 20.20.2/npm 10.9.9 ile taze audit
**505/505 düğüm, 0 bulgu** verdi. **08:10:01 UTC** kabulünde yalnız frontend
`bbd9377` imajına geçti; immutable digest
`sha256:e312d7aa5e682a7835e4dc7ba3e1b4263f04a64f872f47037814ec4b0ba1f4d0`.
Backend/Compose/current `279aa9f`, dört korunan konteyner ve ortam/Nginx
korundu. Sekiz sağlık/SSR GET geçti; deploy sonu boş alan **603.271.168 B**,
değişmeyen 528 MiB rezervin üzerindeydi. Exact deployment receipt SHA256:
`a676adc4549f26819e83874cd679bf9dacbdc04179e442ad9eca8a663f002701`.

**08:11:44 UTC** dış HTTPS v2 kabulünde **16 GET** geçti: chart/alarms HTML,
ETHUSDT/Kripto RSC props ve keşfedilen 14 JS + 1 CSS içinden 12 JS + 1 CSS;
toplam **948.746 B** okundu. İlk kontrol, yeni Next sürümünün `_rsc` sorgu
korumasındaki 307 yanıtında durdu. Sabit RSC URL'sine boş `_rsc` parametresi
eklenen v2 yönlendirmeleri otomatik takip etmedi; ilk başarısız kayıt korundu.
Bu sonuç tarayıcı/worker veya yerel alarm çalıştırması değildir.

**08:17:07 UTC** native v2 kabulü exact container/imaj/source kimliğine bağlı
Linux/x64/**musl** runtime'da Node **20.20.2**, Next **16.3.5**, Sharp
**0.35.4**, `sharp.versions` içinde heif **1.23.2** ve vips **8.18.6** okudu.
Sharp'ın seçtiği aktif binding, açıkça yüklenen native binding ile aynıydı;
`libvipsVersion()` **8.18.6**, `isGlobal=false`, `isWasm=false` verdi.
`@img/sharp-libvips-*` dağıtım paketinin **1.3.3** değeri ayrı tutuldu.
Standalone/default image loader, `cacheComponents=false`, `unoptimized=false`
ve boş remote patterns doğrulandı. Native kabul SHA256:
`f222c64b95d2577f3874ca63402fe952085b9f3b6e16d39048c5bd39d7c2f814`.
İlk helper stdin giriş koşulu yüzünden çalışmayıp boş çıktı üretmişti; bu
başarısız kayıt korundu. V2 yalnız metadata okudu; image decoding veya exploit
testi yapmadı. Önce/sonra servis kimlikleri ve config aynı kaldı.

Kapasite için kullanıcı üç somut kapalı günlük kopyasını onayladı. İşlem öncesi
ikisi zaten yoktu; yokluk nedeni doğrulanmadı. Yedeği tekrar doğrulanan yalnız
kalan bir dosya kaldırıldı; özel arşiv korundu. Ayrıntılı yetki, ölçüm ve
native kabul kanıtı [devam planında](RAPOT_DEVAM_PLANI.md) ayrı tutulur.
Backend imajı, veritabanları ve geri dönüş imajları korundu; ücretli kapasite
değişikliği yapılmadı.

Yerel kanıtlar Git dışında `runtime-data/` altında tutulur:

- Başlangıç audit: `p31-execution-npm-audit.json`, SHA256
  `cd1fc2e7b87a0f1816cbc512f9f5138ab9cbc1f7f57e7391e455b829f867e0ba`.
- Başlangıç paket yolları: `p31-execution-npm-triage.json`.
- Salt okunur kaynak notları: `p1g2-readonly-source-preflight.json`.
- 46 GitHub advisory yanıtı ve bakımcı kaynakları:
  `p1g2-advisory-source-review.json`.
- Seçilen lock farkı: `p1g2-lock-delta.json`.
- Yeni tam audit/lock kapsamı: `p1g2-npm-security/` içindeki `npm-audit.json`,
  `manifest.json`, `summary.json`; npm ağaç uyarısı: `p1g2-npm-tree.json`.
- 20 Eylül taze audit: `p1g2-20260920-npm-security/`; üretim kanıtları
  `p1g2-20260920-frontend-deployment.json`, `p1g2-20260920-native-acceptance-v2.json`,
  `p1g2-20260920-public-acceptance-v2.json` ve `p1g2-20260920-runtime-final-v2.json`.

Mevcut uygulamaya yönelik exploit veya image decoder saldırı testi çalıştırılmadı.
Advisory araştırmasının dış ağ okumaları paket registry ve açık bakımcı güvenlik
kaynaklarıyla sınırlıdır; üretim HTTPS okumaları yukarıda ayrı kaydedilir.
Paket sürümü, statik özellik koşulu ve üretim kabulü ayrı kanıtlardır.

## 14 Kasım 2026 — Takipçi yayını için dar minimatch düzeltmesi

Taze tam lock taraması 469 paket içinde sekiz moderate bulgu verdi; bunlar
`@typescript-eslint/typescript-estree` dalındaki tek gerçek `minimatch` düğümünün
üst bağımlılıklara aktarılmış sonuçlarıdır. Bakımcı/GitHub kaydı
[GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249),
7.0.0–11.0.0 sürümlerindeki glob işlem maliyeti artışını açıklar; düzeltme11.0.1.

Yalnız `@typescript-eslint/typescript-estree@8.72.0` altında `minimatch`10.2.6→11.0.1
override'ı uygulandı; yeni geçişli `@isaacs/nonrecursive-glob-match`1.1.0 eklendi.
Node18/20/>=22 engine koşulu mevcut Node20.20.2 ile uyumludur. Named CommonJS
`minimatch` fonksiyonu ve `{dot:true}` eşlemesi korunur. İki test gerçek parser
`projectService.allowDefaultProject` eşleşmesini, dışarıdaki dosyanın reddini
ve ayrı ESLint v3 tüketicisinin callable API'sini sınar. Next.js16.4.2 ve
doğrudan runtime bağımlılıkları değişmedi; major Next düşürme uygulanmadı.

Node20.20.2/npm10.9.9 temiz kurulum ve 324 frontend testi, lint/tip kontrolü
geçti. Son tam lock taraması **470 paket / sıfır bulgu**. Bu paket kapsamı,
yalnız bu Windows platformuna kurulmuş 391 paketlik npm ci özetinden ayrıdır.
İlk hatalı doğrudan script çağrısında seçili npm bağlamı bulunamadı; npm CLI
üzerinden yeniden çalıştırılan tam tarama geçti. Önceki bulgu kaydı korunur.

Özel kanıt dizini `runtime-data/20261114-scanner-stage1/`: `npm-audit/` ilk bulgu,
`npm-audit-after/` yeni tam kapsam, `npm-ci.log` ve `frontend-tests-final.log`.
Düzeltme `0e7489ce` frontend imajıyla **14 Kasım 18:32:59 UTC**'de yayımlandı.
GitHub kontrolleri ve temiz imaj yayını geçti. Ayrı yayın kabulü
[devam planında](RAPOT_DEVAM_PLANI.md#14-kasım--yayın-ve-kabul) kayıtlıdır.

## 2 Aralık 2026 — TypeScript ESLint minimatch yaması

Tam GitHub taramasındaki yedi bulgu, TypeScript ESLint altında tek
`minimatch@11.0.1` düğümüne bağlandı. Kayıt iki bakımcı bildirimini ve bunların
üst bağımlılıklara yansımasını içeriyor. Yalnız mevcut dar override ve ona ait
kilit düğümü `11.0.8` sürümüne taşındı. Node 20.20.2 yeni paketle uyumlu.
Mevcut parser sözleşmesi testi yeni sürümün CommonJS çağrısını, glob eşlemesini
ve proje dışı dosya davranışını doğruluyor.
[İlk GitHub taraması](https://github.com/Rapto0/Rapot/actions/runs/46838332253) ·
[GHSA-cf2h-pxjq-68xw](https://github.com/advisories/GHSA-cf2h-pxjq-68xw) ·
[GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)

## 7 Aralık 2026 — Borsapy kaldırma yayını

Temiz yayın denetimi önceki iki bildirimin yanında minimatch 11.0.8'i de
etkileyen yeni bir bildirim buldu. TypeScript ESLint altındaki dar kilit
11.0.10 sürümüne güncellendi. [GitHub Advisory](https://github.com/advisories/GHSA-3924-r96c-gp9w)
