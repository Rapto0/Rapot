# BIST kapanış arşivleri

Rapot bu verileri özel yönetici ekranında tarihli geçmiş olarak gösterir.
Üçüncü taraf arşivler borsa tarafından onaylanmış bir yayın veya yeniden dağıtım izni anlamına gelmez.
Gün sonu kayıtları gerçek zamanlı alarm, emir ya da canlı fiyat kaynağı olarak kullanılmaz.

- [Labyrinth Momentum V2](https://github.com/labyrinthmomenta/labyrinth-momentum-v2) günlük OHLCV kaynağıdır.
  Yalnız güncel sembol eşlemesi ve doğrulanmış fiyat satırları okunur.
- [bist-veri](https://github.com/altuguven-lab/bist-veri/tree/main/data/arsiv/intraday15)
  seans sonrasında yayımlanan 15 dakikalık işlemleri sağlar. Açılış öncesi kayıtlar ve
  kapanış müzayedesi hesap dışındadır. Eksik bloklardan üst periyot üretilmez.
- [Gökhan Kesler'in Kaggle arşivi](https://www.kaggle.com/datasets/gokhankesler/borsa-istanbul-turkish-stock-exchange-dataset)
  yükleyici tarafından CC0 olarak etiketlenmiştir. `bist_historical_trades.csv` içinde yalnızca
  ISATR, ISKUR ve UMPAS için 2015–2021 arasındaki 2.002 tarihli işlem yer alır.
  stocks dizinindeki üç dosyada işlem sayısı ve hacim pozitif, işlem sırası açık ve
  fiyatlar geçerli olmalıdır. Çakışan tarihler ve hafta sonları çıkarılmıştır.
  Bu seri daha yeni günlük kaydı olmayan sembollerde açılır. Güncel sıralamaya girmez.
