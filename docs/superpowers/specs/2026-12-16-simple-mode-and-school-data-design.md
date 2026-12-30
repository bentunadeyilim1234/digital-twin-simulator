# Sade Mod, Okul Verisi ve Motor Sağlamlaştırma — Tasarım

Tarih: 2026-12-16 · Durum: taslak (onay bekliyor)

## 1. Amaç ve neden

Proje bugün araştırmacılar için yazılmış bir konsol: 16 değişken, nedensel grafik, belirsizlik, Sobol,
Bayes kalibrasyonu. İlk bakışta kimse ne olduğunu anlamıyor. Ayrıca Vercel'de hatalar tutarsız biçimde
çıkıyor. İstenen:

- **Varsayılan olarak sade bir ekran.** Herkesin anlayacağı dille konuşur. Ortasında güzel ve detaylı
  bir 3B okul durur. Kullanıcı kum havuzunda gibi değerlerle serbestçe oynar, hazır senaryoları
  seçer ve sonucu okulun üzerinde canlı izler. Okulun bugünkü durumunu görür ve öneri alır.
- **Gerçek bir okul seçebilmek.** Listeden bir okul seçilince yasal açık kaynaklardan toplanabilen her
  veri çekilir. Eksikler elle ya da yöneticinin yüklediği belgelerle tamamlanır. Hangi verinin nereden
  geldiği ve ne kadar güvenilir olduğu açıkça gösterilir.
- **Mevcut gelişmiş konsol kalır.** "Gelişmiş mod" ile açılır.
- **Arka plandaki model (simülasyon + kalibrasyon) hatasız ve tutarlı çalışır.**

Kitle sırasıyla: proje sahibi → öğretmenler → jüri → okul yöneticileri.

## 2. Hedefler, hedef olmayanlar, istenmeyenler

**Hedefler**
- G1. Vercel'de "not found" türü tutarsız hatalar biter. Veriler kalıcı olarak saklanır.
- G2. Tüm analiz uçları (simülasyon, karşılaştırma, belirsizlik, duyarlılık, LSQ, Bayes, doğrulama)
  geçerli girdilerle 200 döner. Hatalı girdilerle 4xx döner, asla 500 dönmez. JSON'da NaN veya Infinity
  olmaz. Varsayılan Bayes ayarları örnek veride yakınsar.
- G3. `/` adresinde sade mod: 3B okul, kaydırıcılar, hazır senaryolar, canlı oynatma, öneriler, çevre
  görselleştirmesi.
- G4. Okul seçici + toplayıcı + veri doluluk paneli + elle giriş + belge yükleme + KVKK metni.

**Hedef olmayanlar**
- Gerçek kat planı. 3B okul genel bir modeldir, okul verisine göre ölçeklenir.
- Taranmış (görüntü) PDF'leri okumak. Yalnızca metin içeren PDF, XLSX ve CSV okunur. Diğerleri için
  açık bir mesaj gösterilir.
- Kişisel veya bireysel düzeyde veri, bireysel risk puanı.

**İstenmeyenler (teknik olarak çalışsa bile başarısızlık sayılır)**
- Tahmini ya da varsayılan sayıların gerçek bir okulun ölçülmüş verisi gibi görünmesi.
- Yüklenen belgenin ya da içindeki kişisel verinin herhangi bir yerde saklanması.
- Çıktıların "şiddet ya da saldırı olasılığı" gibi okunabilmesi. Proje sınırı aynen geçerli.
- 3B modelde güvenlik unsurlarının (kamera, kilit, giriş/kaçış noktaları, hareket yolları)
  modellenmesi. Bu, mevcut proje kuralı (`frontend/lib/zones.ts`, `docs/LIMITATIONS.md`).

## 3. Kısıtlar

- Vercel'de iki servis var: Next.js frontend ve FastAPI backend (`vercel.json`). Backend fonksiyonu
  boyut sınırına daha önce takıldı. Yeni Python bağımlılıkları küçük ve saf Python olmalı.
- Ağır analizler (Bayes, Sobol) fonksiyon süre sınırına sığmalı. `vercel.json` içinde backend için
  `maxDuration` ayarlanabilir.
- Arayüz Türkçe varsayılan + İngilizce (mevcut i18n, `frontend/lib/i18n`). Sade mod da iki dilli olur.
- Tüm sayıları Python motoru üretir. Frontend matematik yapmaz (mevcut ilke, `frontend/package.json`
  açıklaması).
- Bu geliştirme ortamının ağı MEB ve Open-Meteo'ya kapalı. Toplayıcının gerçek sitelerle testi
  "digital-twin-simulator" ortamında açılacak yeni bir oturumda yapılır. Birim testleri kayıtlı örnek
  yanıtlarla (fixture) çalışır.

## 4. Yaklaşımlar ve seçilenler

| Karar | Seçenekler | Seçilen | Neden |
|---|---|---|---|
| Kalıcı kayıt | A) Neon Postgres (Vercel Marketplace, ücretsiz) · B) Backend'i Render'a taşı (kalıcı disk) | **A** | Tek domain ve tek dağıtım korunur. `DATABASE_URL` yoksa yerelde SQLite devam eder. B'de iki host ve soğuk başlangıç gecikmesi var. |
| Belge okuyucu | A) OpenAI uyumlu ince AI ara katmanı (NVIDIA ücretsiz API ile test) · B) Yalnızca tablo dosyaları, AI yok | **A** | Resmi evraklar serbest metin içeriyor, B bunları okuyamaz. |
| Sade arayüz | A) Aynı Next.js uygulamasında yeni ana sayfa + "Gelişmiş mod" · B) Ayrı uygulama | **A** | Mevcut API, i18n, 3B altyapısı ve bileşenler yeniden kullanılır, kod tekrarı olmaz. |
| Öneriler | Model tabanlı (her müdahaleyi dene, sırala) · Saf AI metni | **Model tabanlı**, AI yalnızca isteğe bağlı açıklama | Sayılar motordan gelir. AI uydurma sayı üretemez. |
| "Canlı" izleme | Ay ay oynatma, durdur ve hız (oyun hızı) | **Seçildi** | Motor aylık çalışıyor. Bütün ufuk tek seferde simüle edilir, oynatma frontend'de yapılır. |

## 5. Tasarım

### 5.1 Faz 1 — Motor ve kayıt sağlamlaştırma

**Kök neden 1: örnek kopyaya özel `/tmp` SQLite + rastgele kimlikler.** `_seed` şablon senaryolarına
ve örnek veri setine rastgele son ek veriyor (`api/main.py::_seed_unlocked`, `db.new_id`). Her Vercel
kopyası kendi `/tmp` veritabanını oluşturup farklı kimlikler üretiyor. Tarayıcı A kopyasından aldığı
kimliği B'ye sorunca 404 alıyor.
- Düzeltme 1: Seed kimlikleri deterministik olur: `f"{template_id.lower()}_{ws[:8]}"` ve örnek veri için
  `f"ds_seed_{ws[:8]}"`. Veritabanı olmadan da varsayılan içerik her kopyada aynıdır.
- Düzeltme 2: `api/db.py` `DATABASE_URL` tanımlıysa Postgres'e (`pg8000`, saf Python) bağlanır.
  Tanımlı değilse SQLite kullanır. SQL ifadeleri iki motorda ortak bir alt kümede tutulur. Yer
  tutucu farkı (`?` / `%s`) tek bir yardımcıda çözülür.
- Mevcut `conn()` sözleşmesi ve tüm `db.*` fonksiyon imzaları aynı kalır, çağıranlar değişmez.

**Kök neden 2: Bayes varsayılan ayarlarla yakınsamıyor** (örnek veride R̂ ≈ 1,29, yerelde ~9 sn).
Kurucu kök nedeni araştırır: başlangıç noktası, adaptasyon, zincir uzunluğu, parametre ölçekleme.
Kabul ölçütleri:
- Varsayılan ayarlarla `ds seed 42…46` örnek verilerinde tüm split-R̂ ≤ 1,1.
- Yerelde tek çağrı ≤ 8 sn (Vercel'de payla birlikte süre sınırının altında kalmalı).
- Gerçek parametre değeri (`truth`) %90 aralığında yer alır (sentetik veride geri kazanım testi).
- Yakınsamazsa sonuç bir hata değil, açık bir "yakınsamadı — daha uzun çalıştırın" durumudur
  (bugünkü gibi). Ancak varsayılan ayarlarla bu durum oluşmamalıdır.

**Kök neden 3 (tarama): tüm uçlarda kenar durumları.** Uç başına hızlı bir "kirli girdi" test seti
yazılır: boş veya eksik veri seti, holdout ≥ seri uzunluğu, tek aylık seri, tümü eksik sütun, bilinmeyen
parametre kimliği, sınırda değerler, büyük `n`. Beklenti: 200 ya da anlamlı 4xx, hiçbir zaman 500,
yanıtlarda NaN veya Infinity yok. Bulunan her hata kök nedeninde düzeltilir.

**Süre:** `vercel.json` içinde backend fonksiyonu için `maxDuration` (ör. 60 sn). Ağır uçların
varsayılanları bu sınırın rahatça altında kalacak şekilde ayarlanır.

### 5.2 Faz 2 — Sade mod

**Yönlendirme ve kabuk**
- `/` → sade mod (yeni `SimplePage`). Mevcut genel bakış sayfası `/overview` adresine taşınır.
  Diğer gelişmiş sayfalar kendi adreslerinde kalır.
- Sade modda yan menü yoktur, yalnızca sade bir üst çubuk olur: okul adı/seçici, dil, "Gelişmiş mod"
  düğmesi. Gelişmiş sayfalarda üst çubukta "Sade mod" düğmesi bulunur. Mod tercihi `localStorage`'da
  tutulur, ama `/` her zaman sade moddur.
- Sentetik/tahmini veri uyarısı sade modda da görünür, daha sade bir dille.

**Ekran düzeni (masaüstü)**
```
┌ Okul: [Örnek Okul ▾]   Veri: 3/16 gerçek kaynak · güvenilirlik düşük    TR|EN  [Gelişmiş mod] ┐
├──────────────────────────────────────────────┬──────────────────────────────────────────────┤
│                                              │  Okul Hazırlık Puanı   68 / 100   ▲ +4       │
│            3B OKUL (tam genişlik)            │  Bina ve ortam ●●●○  Okul iklimi ●●○○       │
│   gökyüzü/hava, ay, bölge renkleri           │  Yönetim ●●●○        Destek ●●○○            │
│                                              ├──────────────────────────────────────────────┤
│                                              │  Hazır senaryolar: [Bugünkü gidiş] [Erişim]… │
│  ◀◀  ▶  ▮▮   Ay 4 / 12  ━━━━●━━━━   hız 1x 2x 4x │  Eylemler (kaydırıcılar)                     │
├──────────────────────────────────────────────┤  Kum havuzu: başlangıç durumu & dış koşullar │
│  Öneriler: 1) Personel eğitimi … +6 puan /    │                                              │
│  24 saat/ay   2) …              [Açıkla (AI)] │                                              │
└──────────────────────────────────────────────┴──────────────────────────────────────────────┘
```
Mobilde paneller 3B'nin altına iner.

**Sade dil eşlemesi** (i18n'e yeni `simple.*` anahtarları olarak eklenir)
- Alanlar: ENV → "Bina ve ortam", SOC → "Okul iklimi", ORG → "Yönetim ve süreçler",
  SUP → "Destek ve hazırlık". TOTAL → "Okul Hazırlık Puanı" (0–100).
- Her değişkenin tek cümlelik sade açıklaması olur. Teknik adı yalnızca araç ipucunda yer alır.
- Müdahaleler "eylem kartları" olarak görünür: ad, ne işe yaradığı, aylık personel saati, şiddet
  kaydırıcısı (Kapalı / Az / Orta / Güçlü veya %).

**Kontroller (serbest düzenleme / kum havuzu)**
- Eylemler: altı müdahalenin şiddeti (`interventions`).
- Başlangıç durumu: 16 göstergenin başlangıç değeri, dört grup altında katlanır (`initial_state`).
  Seçili okulun değerleri burada önceden doludur ve kaynak etiketleri görünür.
- Dış koşullar: kaynak, personel devri, akademik yük (`external`).
- Süre: 6 / 12 / 24 ay (`horizon_months`).
- "Sıfırla" ve "Bunu senaryo olarak kaydet" (gelişmiş moddaki kütüphaneye düşer).
- Her değişiklikte (debounce ~250 ms) kaydedilmemiş senaryo gövdesiyle `/api/simulate` çağrılır ve
  aynı ayarlarda müdahalesiz referans da hesaplanır (`/api/compare` ya da iki çağrı). Değişim (▲/▼)
  referansa göre gösterilir.

**Canlı oynatma**
- Tüm ufuk tek seferde simüle edilir. Oynatıcı ay ay ilerler (1x = ayda ~0,8 sn), durdurulabilir ve
  sürüklenebilir. 3B renkler, puanlar ve gökyüzü o aya göre güncellenir.

**3B okul (yeniden tasarım, `SchoolScene` yerine yeni sahne; eski sahne gelişmiş modda kalır)**
- Detay: pencereli cepheler, çatı, giriş saçağı, merdiven kulesi, spor salonu, basketbol sahası,
  bahçe, ağaçlar (mevsime göre yaprak rengi), bayrak direği, otopark. Gölgeler açık, yumuşak ışık.
- Ölçek: seçili okulun derslik/kat sayısı biliniyorsa kanat uzunluğu ve kat sayısı ona göre ayarlanır
  (2–4 kat, kanat başına 4–10 derslik). Bilinmiyorsa varsayılan model kullanılır.
- Bölgeler mevcut `zones.ts` mantığıyla motor çıktılarına göre renklenir (yeşil iyi → kırmızı zayıf).
  Bölgeye tıklayınca sade açıklama ve bağlı göstergeler açılır.
- Güvenlik unsuru yoktur (§2).
- Performans: `frameloop="demand"` korunur, oynatma sırasında yalnızca ay değişince çizim yapılır.
  Hazır 3B dosya kullanılmaz, geometri prosedüreldir (bağımlılık eklenmez).

**Çevresel faktör görselleştirmesi**
- Gökyüzü ve ışık simüle edilen takvim ayına göre değişir (mevsim). Okul seçiliyse gerçek hava
  verisi kullanılır: sıcaklık, yağış/kar parçacıkları, bulut.
- Hava kalitesi (PM2.5/PM10) sahnede hafif pus olarak ve bir rozet olarak gösterilir.
- "Ortam" kartı: dış sıcaklık, nem, hava kalitesi, Çevresel konfor (E) değeri ve kaynağı.
- Dış hava verisi E'yi doğrudan ölçmez. Yalnızca E için düşük güvenilirlikli bir tahmin
  (`kaynak: tahmini — dış hava`) üretir. Bu dönüşüm basit, belgelenmiş bir kuralla yapılır (ör. yıllık
  konfor dışı gün oranı).

**Öneriler (model tabanlı)**
- Yeni uç `POST /api/recommendations`: mevcut ayarlar + her müdahaleyi tek tek "orta" şiddette
  ekleyerek simüle eder. Toplam puan artışı / aylık personel saati oranıyla sıralar, en zayıf alanı
  ayrıca belirtir. Yanıt sayısaldır.
- Sade metin şablonla üretilir ("Personel eğitimi 12 ayda puanı +6 artırıyor, ayda 24 saat istiyor").
- "Açıkla (AI)" düğmesi isteğe bağlıdır. AI'ya yalnızca bu sayısal özet gönderilir, okul verisi veya
  belge gönderilmez. AI yapılandırılmamışsa düğme görünmez.

### 5.3 Faz 3 — Okul verisi

**Paylaşım modeli: her tarayıcının kendi kopyası** (proje sahibi kararı). Okul profilleri, girilen
değerler ve belge çıkarımları mevcut çalışma alanına (`X-Workspace-Id`) bağlıdır. Giriş ve hesap yoktur.
Başkası bir okulun verisini değiştiremez, çünkü herkesin kopyası ayrıdır. Profili başkasına göstermek
için mevcut proje dışa/içe aktarma (`/api/export/project`, `/api/import/project`) okul verisini de
kapsayacak şekilde genişletilir. Yalnızca herkese açık MEB okul listesi önbelleği çalışma alanından
bağımsız, ortaktır.

**Veri modeli (yeni tablolar, `workspace` sütunlu)**
- `schools`: kurum kodu, ad, il, ilçe, tür, web adresi, enlem/boylam, derslik/öğrenci/öğretmen sayısı,
  oluşturma ve güncelleme zamanı.
- `school_values`: okul, değişken (16 göstergeden biri ya da `weather.*` gibi yardımcı), değer
  (0–1 ölçek + ham değer + birim), **kaynak** (`otomatik:<site>`, `elle`, `belge`, `tahmini`,
  `varsayılan`), güvenilirlik (yüksek/orta/düşük), not, zaman damgası, giren kişi (varsa).
- Belge dosyası hiçbir tabloda tutulmaz.

**Okul seçici**
- İl → ilçe → okul adı araması. Kaynak: MEB "Okullar ve Diğer Kurumlar" listesi
  (`meb.gov.tr/baglantilar/okullar`). Sayfa tabloyu sonradan yüklüyor. Kurucu, sayfanın kullandığı veri
  isteğini bulur ve backend'den onu çağırır. Sonuçlar veritabanında önbelleğe alınır
  (il başına, ör. 30 gün).
- Okul seçilince profil oluşur ve toplayıcı çalışır. İlerleme ekranda adım adım görünür.

**Toplayıcı (backend, `twin_engine` dışında yeni `api/collect/` modülü)**
- Kaynaklar (her biri ayrı, küçük bir fonksiyon; biri başarısız olsa diğerleri devam eder):
  1. MEB listesi: ad, adres, web sitesi, tür.
  2. Konum: önce MEB'deki harita bağlantısı, yoksa Open-Meteo geocoding (ilçe merkezi, güvenilirlik
     düşük).
  3. Open-Meteo hava durumu ve hava kalitesi: güncel değerler + son 12 ayın aylık özeti.
  4. Okul web sitesi (`*.meb.k12.tr`): "Okulumuz/Hakkımızda" sayfalarından öğrenci, öğretmen ve
     derslik sayısı, rehberlik servisi, kurulum yılı. Basit metin örüntüleriyle çıkarılır. İsteğe bağlı
     olarak AI çıkarımı kullanılır (yalnızca herkese açık sayfa metni).
- Kurallar: `robots.txt`'ye uyulur. Kendini tanıtan bir User-Agent kullanılır (kişisel bilgi içermez).
  İstek başına zaman aşımı vardır. Site başına en fazla birkaç sayfa okunur. Yalnızca herkese açık
  sayfalara gidilir, giriş gerektiren hiçbir şeye dokunulmaz.
- Toplanan her değer `school_values`'a kaynağıyla yazılır.

**Veri doluluk paneli**
- Üstte özet: "16 göstergeden X'i gerçek kaynaktan (otomatik/belge/elle), Y'si tahmini, Z'si
  varsayılan · Güvenilirlik: düşük / orta / yüksek". Eşikler kurucuya bırakılır, panelde açıklanır.
- Her gösterge için satır: değer, kaynak rozeti, tarih, "düzenle".
- Simülasyon bu değerleri başlangıç durumu olarak kullanır. Varsayılan değerler rozetle işaretli
  kalır, böylece tahmini sayılar ölçülmüş gibi görünmez (§2).

**Elle giriş**
- Her gösterge için ham birimle (ör. Likert ortalaması 3,8 ya da %72) veya 0–1 kaydırıcısıyla giriş.
  Ham değer mevcut normalizasyon motoruyla (`/api/normalize`) 0–1'e çevrilir.

**Belge yükleme**
- Kabul edilen türler: CSV, XLSX, metin içeren PDF. Boyut sınırı 10 MB.
- İşleyiş: dosya yalnızca bellekte okunur ve metne/tabloya çevrilir (`pypdf`, `openpyxl` — saf
  Python, küçük). Tablo dosyaları önce mevcut içe aktarma ve gizlilik korumasından
  (`twin_engine.datasets`) geçer. Serbest metin AI ara katmanına gönderilir ve AI'dan yalnızca şu
  istenir: "Bu belgede 16 göstergeden herhangi birine karşılık gelen toplu bir sayı var mı? Varsa
  değer, birim ve belgedeki ilgili cümle." Kişisel veri istenmez.
- Sonuç kullanıcıya **onay ekranı** olarak sunulur: önerilen değerler + kanıt cümlesi. Kullanıcı tek
  tek onaylar. Yalnızca onaylananlar `kaynak: belge` olarak kaydedilir. Dosya ve tam metin istek
  bitince bellekten atılır, diske, loga veya veritabanına yazılmaz.
- Yüklemeden önce onay kutusu: "Bu belge kişisel veri içermiyor / yalnızca toplu veriler var ve
  yükleme yetkim var". KVKK metnine bağlantı verilir.

**AI ara katmanı**
- Tek dosya, tek fonksiyon: OpenAI uyumlu `/chat/completions` çağrısı (standart kütüphane `urllib`
  veya mevcut `httpx`). Ortam değişkenleri: `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`. Testte NVIDIA
  (`https://integrate.api.nvidia.com/v1`). Yanıtta JSON şeması doğrulanır, geçersiz yanıt reddedilir.
- Yapılandırılmamışsa AI'ya bağlı özellikler gizlenir. Uygulama AI olmadan da tam çalışır.

**KVKK aydınlatma metni** (`/kvkk`, TR + EN)
- Hangi verilerin hangi kaynaktan toplandığı, belgelerin yalnızca işlenip silindiği, saklanan verinin
  yalnızca toplu göstergeler olduğu, AI hizmetine hangi metnin gönderildiği, saklama süresi, başvuru
  yolu. Metin taslak olarak yazılır, hukuki onayı proje sahibine aittir.

## 6. Test ve doğrulama

- Backend: mevcut 91 test + Faz 1 kirli girdi seti + Bayes yakınsama ve geri kazanım testleri +
  Postgres/SQLite ikili test (CI'da Postgres yoksa SQLite). Toplayıcı ve belge okuyucu kayıtlı örnek
  yanıtlarla test edilir (ağ ve gerçek AI çağrısı olmadan).
- Frontend: vitest birim testleri (sade dil eşlemesi, oynatıcı, doluluk özeti hesabı) + Playwright
  akışı: sade modda kaydırıcıyı oynat → puan değişir → oynat → gelişmiş moda geç → geri dön.
- Ekran görüntüleriyle görsel kontrol (masaüstü + mobil).
- Mevcut e2e akışı gelişmiş modda çalışmaya devam eder.

## 7. Kurucuya bırakılanlar

- Bayes iyileştirmesinin teknik yolu (kabul ölçütleri §5.1'de).
- 3B sahnenin geometri ayrıntıları ve renk paleti (§5.2'deki öğeler ve kısıtlar içinde).
- Doluluk ve güvenilirlik eşikleri, dış havadan E tahmini kuralı (belgelenmek şartıyla).
- Web sitesi metin örüntüleri.
- MEB listesinin veri isteğinin tam biçimi (keşfedilecek).

## 8. Kararlar ve proje sahibinin yapacakları

**Proje sahibinin kararları:** sıra (Faz 1 → 2 → 3); kayıt = Neon Postgres; belge okuyucu = AI ara
katmanı (NVIDIA ile test); sade mod aynı uygulamada; öneriler model tabanlı; canlı izleme oyun hızı
mantığıyla; paylaşım = her tarayıcının kendi kopyası.

**Kurucunun (Claude) kararları, itiraz edilebilir:** yalnızca ilkokul/ortaokul/lise; KVKK metni taslak,
veri sorumlusu bilgisi yer tutucu; mevcut genel bakış `/overview`'a taşınır; eski 3B sahne gelişmiş
modda kalır; dış havadan E için düşük güvenilirlikli tahmin; `pg8000`, `pypdf`, `openpyxl` dışında
yeni bağımlılık yok.

**Proje sahibinin yapacakları (Vercel paneli):** Neon Postgres entegrasyonunu projeye eklemek
(`DATABASE_URL`); `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` ortam değişkenlerini girmek. Faz 3'ün
gerçek sitelerle testi için yeni oturumu "digital-twin-simulator" ortamında açmak.
