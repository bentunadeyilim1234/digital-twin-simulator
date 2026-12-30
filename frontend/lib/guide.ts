// The user guide: one source for the /kilavuz page and for the PDF printed from it (scripts/guide.mjs).
// Numbers in the exercises come from the example school with default settings; backend/tests/test_adverse.py checks them.
import type { Lang } from "./types";

export type Block =
  | { p: string }
  | { steps: string[] }
  | { list: [string, string][] }
  | { img: string; alt: string }
  | { task: string; do: string[]; see: string }
  | { note: string };
export interface GuideSection { id: string; title: string; blocks: Block[] }

const tr: GuideSection[] = [
  { id: "nedir", title: "Bu simülatör ne işe yarar?", blocks: [
    { p: "Okul Hazırlık Simülatörü, bir okulun bilgisayardaki örneğidir. “Rehberlik servisine daha fazla personel ayrılırsa ne olur?” ya da “Sınav döneminde personel de azalırsa ne olur?” gibi soruları gerçek okula dokunmadan denemenizi sağlar. Bir seçim yaparsınız, ayları ilerletirsiniz ve okulun puanının nasıl değiştiğini görürsünüz." },
    { note: "Ekrandaki değerler gösterim içindir, gerçek bir okulun ölçümü değildir. Simülatör hiçbir kişi hakkında tahmin yapmaz ve bir olayın yaşanma ihtimalini hesaplamaz." },
  ] },
  { id: "baslangic", title: "İlk beş dakika", blocks: [
    { img: "ekran", alt: "Sade modun ana ekranı: solda üç boyutlu okul ve zaman çubuğu, sağda puan" },
    { steps: [
      "Siteyi açın. Üç boyutlu okul ve sağda Okul Hazırlık Puanı gelir. İlk açılışta çıkan “Turu başlat” düğmesi ekranı on adımda tanıtır.",
      "Hazır senaryolardan “S4 — Bütünleşik Önleme”yi seçin.",
      "Okulun altındaki Oynat düğmesine basın. Aylar geçerken puanı ve okulun üzerindeki renkli etiketleri izleyin.",
      "“Puan neden değişti?” bölümünden en çok hangi göstergelerin değiştiğine bakın.",
      "“S0 — Referans” senaryosuna dönün. Bu, okulun ek bir şey yapmadığı durumdur. Diğer her şey onunla karşılaştırılır.",
    ] },
  ] },
  { id: "ekran", title: "Ekranın bölümleri", blocks: [
    { list: [
      ["Üst çubuk", "Okul seçme, veri kaynakları, tur, kılavuz, dil ve gelişmiş mod."],
      ["3B okul", "Sürükleyerek döndürün, tekerlekle yaklaşın. Bir etikete dokununca o bölümün puanı ve ilgili göstergeler açılır."],
      ["Etki haritası", "Okulun sağ üstündeki düğmeyle açılır. Olumsuz durumların göstergeden göstergeye nasıl geçtiğini gösterir."],
      ["Zaman çubuğu", "Oynat, duraklat, başa dön. Çubuğu sürükleyerek istediğiniz aya gidin."],
      ["Puan paneli", "Toplam puan, dört alan ve puanın değişme nedenleri."],
      ["Sağdaki kontroller", "Hazır senaryolar, olumsuz durumlar, eylemler ve serbest düzenleme."],
      ["Öneriler", "Şu anki duruma göre en verimli üç eylem."],
    ] },
    { p: "Telefonda aynı bölümler alt alta dizilir." },
  ] },
  { id: "puan", title: "Puanı okumak", blocks: [
    { p: "Puan bir karne ortalaması gibidir. 16 gösterge dört alanda toplanır, dört alanın ağırlıklı ortalaması da okulun puanını verir." },
    { list: [
      ["zayıf (0–54)", "Önce buraya bakılmalı."],
      ["orta (55–69)", "İdare ediyor, gelişebilir."],
      ["iyi (70–100)", "Güçlü, korunmalı."],
    ] },
    { steps: [
      "Bir alana dokunun, dört göstergesi açılır.",
      "Bir göstergeye dokunun. Ne anlama geldiğini, başlangıçtan beri ne kadar değiştiğini ve onu nelerin etkilediğini okuyun.",
      "“Nasıl hesaplanır?” düğmesine basın. Pencere, ekrandaki puanı baştan sona sayılarla hesaplar.",
    ] },
    { img: "hesap", alt: "Puan nasıl hesaplanır penceresi" },
  ] },
  { id: "eylemler", title: "Senaryolar ve eylemler", blocks: [
    { p: "Hazır senaryolar, eylemlerin önceden seçilmiş birleşimleridir. S0’da hiçbir ek eylem yoktur. S1 desteğe ulaşmayı, S2 örgütsel hazırlığı, S3 destek kapasitesini öne alır. S4 hepsini birlikte dener." },
    { p: "Kendi planınızı kurmak için altı eylemden birini Az, Orta veya Güçlü yapın. Her eylemin yanında ayda kaç personel saati istediği yazar. Puanın altındaki fark satırı, planınızın hiçbir şey yapılmayan duruma göre kaç puan kazandırdığını gösterir." },
    { task: "Deney 1: İyi niyetli bir önlem neden yetmeyebilir?", do: ["S1’i seçin ve 12. aya gidin.", "Puana bakın.", "Şimdi S4’ü seçin."],
      see: "S1’de puan 62’dir, hiçbir şey yapılmayan durumdan (63) düşüktür. Desteğe ulaşmak kolaylaşınca daha çok talep gelir, ama personel artmadığı için bekleyen işler 23’ten 60’a çıkar. S4’te personel de arttığı için puan 74 olur." },
  ] },
  { id: "olumsuz", title: "Olumsuz durumlar", blocks: [
    { p: "Gerçek okullarda işler her zaman yolunda gitmez. Altı olumsuz durumdan birini veya birkaçını açabilirsiniz. Hepsi ilk üç ayda yavaş yavaş başlar ve süre sonuna kadar devam eder." },
    { list: [
      ["Bina bakımı aksıyor", "Bina bakımı, alanların uygunluğu ve duyuru sistemi kötüleşir."],
      ["Kurallar adil bulunmuyor", "Adalet duygusu düşer."],
      ["Eğitim ve takip duruyor", "Personel eğitimi azalır, iyileştirmeler yarım kalır."],
      ["Kaynaklar azalıyor", "Destek işlerine ayrılan bütçe ve malzeme azalır."],
      ["Personel sık değişiyor", "Destek personeli zamanı ve ekip çalışması düşer."],
      ["Sınav yoğunluğu artıyor", "Destek isteyen öğrenci sayısı artar."],
    ] },
    { p: "O1–O4 düğmeleri hazır birleşimlerdir. Açtığınız olumsuz durumlar, başka bir hazır senaryoya geçtiğinizde de açık kalır. Böylece aynı zor yılda farklı önlemleri karşılaştırabilirsiniz." },
    { p: "Puan panelinde ikinci bir fark satırı çıkar: olumsuz durumlar hiç yaşanmasaydı puan kaç olurdu, ona göre kaybı gösterir." },
  ] },
  { id: "harita", title: "Etki haritası: sorunlar birbirini nasıl etkiliyor?", blocks: [
    { img: "harita", alt: "Etki haritası: personel kaybı ve sınav yoğunluğundan başlayan kırmızı oklar" },
    { steps: [
      "Olumsuz durumlardan birini açın ve “Etki haritası”na geçin. Haritanın solundaki kutulara dokunarak da açıp kapatabilirsiniz.",
      "Oynat’a basın. Zarar soldan sağa yayılır. Kutu ne kadar kırmızıysa o kadar etkilenmiştir, ok ne kadar kalınsa etki o kadar güçlüdür.",
      "Bir kutuya dokunun. Yalnız onun bağlantıları kalır. Tekrar dokununca hepsi geri gelir.",
      "Kesik mavi ok, yükü hafifleten bir etkidir. Örneğin güven düşünce daha az öğrenci yardım ister, bekleyen iş azalır. Bu iyi bir haber değildir, çünkü ihtiyaç ortadan kalkmamıştır.",
    ] },
    { p: "Haritanın altındaki “Olumsuzluklar birbirini nasıl etkiliyor?” bölümü üç şeyi karşılaştırır: her sorunun tek başına kaybını, bu kayıpların toplamını ve hepsi birlikte yaşanınca oluşan kaybı." },
    { img: "etki", alt: "Tek tek ve birlikte kayıpları karşılaştıran çubuklar ve ikişerli etki tablosu" },
    { list: [
      ["Birlikteki kayıp toplamdan büyükse", "Sorunlar birbirini büyütüyor. Tabloda kırmızı, artı işaretli kutu."],
      ["Birlikteki kayıp toplamdan küçükse", "İkisi aynı göstergeleri zorluyor ve kayıplar çakışıyor. Tabloda mavi, eksi işaretli kutu."],
      ["Neredeyse eşitse", "Okulun farklı yerlerini etkiliyorlar. Tabloda koyu kutu."],
    ] },
    { task: "Deney 2: İki küçük sorun ne zaman büyür?", do: ["S3’ü seçin ve 12. aya gidin.", "“Personel sık değişiyor” durumunu açın, kaybı okuyun. Kapatıp “Sınav yoğunluğu artıyor”u açın.", "Şimdi ikisini birden açın (O1)."],
      see: "Tek tek kayıplar 0,8 ve 1,4 puandır. Birlikte kayıp 5,5 puana çıkar. Destek personeli bu sorunların birini karşılayabilir, ikisi birden gelince işler birikmeye başlar." },
    { note: "Bu büyüme seçilen örnek katsayılara bağlıdır. Katsayılar 1.000 kez değiştirildiğinde aynı ikili, denemelerin yaklaşık beşte birinde birbirini belirgin biçimde büyüttü. Haritayı bir okul için kesin sonuç olarak değil, neye dikkat edileceğini gösteren bir araç olarak okuyun." },
    { task: "Deney 3: Zor yılda hangi önlem dayanıklı?", do: ["O4’ü (Zor yıl) açın ve 12. aya gidin.", "S0’dan S4’e kadar senaryoları sırayla seçin.", "Puanları bir kâğıda yazın."],
      see: "S0’da puan 44, S4’te 52 olur. Zor yılda bütünleşik plan da puan kaybeder ama okulu en yüksek yerde o tutar." },
  ] },
  { id: "serbest", title: "Serbest düzenleme (kum havuzu)", blocks: [
    { p: "Bu bölümde okulun kendisini değiştirirsiniz. Yaptığınız değişiklik yalnızca sizin tarayıcınızdaki denemeyi etkiler." },
    { list: [
      ["Süre", "6, 12 veya 24 ay."],
      ["Dış koşullar", "Kaynak, personel değişimi ve akademik yük için kaydırıcılar."],
      ["Başlangıç durumu", "16 göstergenin ilk ayki değeri. Kendi okulunuza benzetmek için buradan ayarlayın."],
    ] },
    { p: "“Sıfırla” seçili senaryonun ilk hâline döndürür ve olumsuz durumları da kapatır. “Senaryo olarak kaydet” denemenizi gelişmiş moddaki Senaryo Kütüphanesi’ne ekler." },
  ] },
  { id: "veri", title: "Kendi okulunuzun verileri", blocks: [
    { steps: [
      "Üstteki “Örnek okul” düğmesine basın, ili seçin ve okulun adını yazıp arayın.",
      "Okulu seçin. Okul web sitesi, konum ve hava durumu gibi herkese açık bilgiler toplanır.",
      "“Veri” düğmesini açın. Hangi göstergenin gerçek kaynaktan geldiğini, hangisinin varsayılan olduğunu görürsünüz.",
      "Bildiğiniz değerleri “Düzenle” ile elle girin ya da toplu sonuç içeren bir belge (CSV, XLSX, PDF) yükleyin.",
      "Belgeden bulunan değerleri kontrol edin ve yalnız doğru olanları kaydedin.",
    ] },
    { note: "Öğrenci veya çalışan adı, numara, sağlık bilgisi gibi kişisel veriler içeren belge yüklemeyin. Belge bellekte okunup silinir, yalnız onayladığınız toplu değerler saklanır." },
    { p: "Panelde güvenilirlik düzeyi de yazar. 16 göstergeden beşten azı gerçek kaynaktan geliyorsa güvenilirlik düşüktür ve sonuç o okulu anlatmaz." },
  ] },
  { id: "oneriler", title: "Öneriler nasıl okunur?", blocks: [
    { p: "Simülatör altı eylemi tek tek, orta şiddette dener ve 100 personel saati başına kazandırdığı puana göre sıralar. Birinci sıradaki eylem en çok puan kazandıran değil, harcanan zamana göre en verimli olandır. Toplam kazancı da yanında yazar." },
    { p: "Olumsuz durumları açınca öneriler yeniden hesaplanır. Öneri bir karar değildir; hangi seçeneğin konuşulmaya değer olduğunu gösterir." },
  ] },
  { id: "gelismis", title: "Gelişmiş mod", blocks: [
    { p: "Modelin içini görmek isteyenler içindir. Sağ üstteki “Gelişmiş mod” düğmesiyle açılır, “Sade mod” ile geri dönülür." },
    { list: [
      ["Genel Bakış", "Dört alanın ve doğrulama kontrollerinin özeti."],
      ["3B Dijital İkiz", "Okulun kat kat planı ve bölümlerin göstergeleri."],
      ["Değişkenler", "16 göstergenin tanımı, ölçü birimi ve başlangıç değeri."],
      ["Nedensel Model", "Bütün ilişkiler, katsayılar ve kanıt düzeyleri."],
      ["Simülasyon Laboratuvarı", "Bir senaryonun her ayarı ve grafikleri. Olumsuz durumlar burada da açılabilir."],
      ["Senaryo Kütüphanesi", "Kayıtlı senaryolar: kopyala, adlandır, dışa aktar."],
      ["İleri Analizler", "Belirsizlik ve duyarlılık analizleri, kalibrasyon ve doğrulama."],
      ["Veri ve Araştırma", "Veri setleri ve kalite kontrolü."],
      ["Model Belgeleri", "Denklemler, varsayımlar ve kaynaklar."],
    ] },
  ] },
  { id: "sorular", title: "Sık sorulanlar", blocks: [
    { list: [
      ["Puan hiç değişmiyor.", "Zaman çubuğu 0. ayda olabilir. Oynat’a basın veya çubuğu sağa çekin. S0’da olumsuz durum yoksa puanın sabit kalması normaldir."],
      ["3B okul açılmıyor veya yavaş.", "“Yüksek kalite”yi kapatın. Tarayıcı 3B desteklemiyorsa puanlar ve kontroller yine çalışır."],
      ["Yaptığım değişiklikler kayboldu.", "Kaydedilmeyen deneme sayfa yenilenince sıfırlanır. Saklamak için “Senaryo olarak kaydet”i kullanın."],
      ["Arkadaşım senaryomu göremiyor.", "Her tarayıcının kendi kopyası vardır. Gelişmiş modda senaryoyu dışa aktarıp dosyayı paylaşabilirsiniz."],
      ["Okul listesine ulaşılamadı yazıyor.", "Liste herkese açık bir siteden gelir ve bazen yanıt vermez. Daha sonra deneyin ya da örnek okulla devam edin."],
      ["Sonuç gerçek hayatta da böyle mi olur?", "Bilinmiyor. İlişkilerin yönü araştırmalara veya açıkça yazılmış varsayımlara dayanır, katsayılar ise örnek değerlerdir. Gerçek okul verisiyle sınanmadan kesin sonuç olarak kullanılmamalıdır."],
    ] },
  ] },
];

const en: GuideSection[] = [
  { id: "nedir", title: "What is this simulator for?", blocks: [
    { p: "The School Readiness Simulator is a computer copy of a school. It lets you try questions such as “What if the counselling service had more staff time?” or “What if staff leave during the exam period?” without touching a real school. You make a choice, move the months forward and see how the school's score changes." },
    { note: "The values on the screen are for demonstration and are not measurements of a real school. The simulator makes no prediction about any person and does not calculate how likely an event is." },
  ] },
  { id: "baslangic", title: "The first five minutes", blocks: [
    { img: "ekran", alt: "Main screen of simple mode: the 3D school and time bar on the left, the score on the right" },
    { steps: [
      "Open the site. You see a 3D school and, on the right, the School Readiness Score. The “Start tour” button on the first visit shows you the screen in ten steps.",
      "Pick “S4” from the ready scenarios.",
      "Press Play below the school. Watch the score and the coloured labels on the school as the months pass.",
      "Look at “Why did the score change?” to see which indicators moved most.",
      "Go back to “S0”. There the school does nothing extra. Everything else is compared with it.",
    ] },
  ] },
  { id: "ekran", title: "Parts of the screen", blocks: [
    { list: [
      ["Top bar", "School choice, data sources, tour, guide, language and advanced mode."],
      ["3D school", "Drag to turn, scroll to zoom. Tap a label to open the score of that part and its indicators."],
      ["Impact map", "Opens with the button at the top right of the school. Shows how adverse conditions move from indicator to indicator."],
      ["Time bar", "Play, pause, restart. Drag the bar to go to any month."],
      ["Score panel", "Total score, the four areas and the reasons for a change."],
      ["Controls on the right", "Ready scenarios, adverse conditions, actions and free editing."],
      ["Suggestions", "The three most efficient actions for the current situation."],
    ] },
    { p: "On a phone the same parts are stacked." },
  ] },
  { id: "puan", title: "Reading the score", blocks: [
    { p: "The score works like a report card average. 16 indicators form four areas, and the weighted mean of the areas is the school's score." },
    { list: [["weak (0–54)", "Look here first."], ["fair (55–69)", "Getting by, can improve."], ["good (70–100)", "Strong, worth protecting."]] },
    { steps: [
      "Tap an area to open its four indicators.",
      "Tap an indicator to read what it means, how much it has changed and what influences it.",
      "Press “How is it calculated?”. The window works out the score on the screen from start to finish.",
    ] },
    { img: "hesap", alt: "The window that explains how the score is calculated" },
  ] },
  { id: "eylemler", title: "Scenarios and actions", blocks: [
    { p: "Ready scenarios are preset combinations of actions. S0 has no extra action. S1 puts access to support first, S2 organisational readiness, S3 support capacity. S4 tries them all together." },
    { p: "To build your own plan, set any of the six actions to light, medium or strong. Next to each action you see the staff hours it needs per month. The difference below the score shows how many points your plan gains compared with doing nothing." },
    { task: "Exercise 1: Why can a well-meant measure fall short?", do: ["Pick S1 and go to month 12.", "Look at the score.", "Now pick S4."],
      see: "With S1 the score is 62, lower than doing nothing (63). Easier access brings more requests, but there is no extra staff, so waiting work rises from 23 to 60. S4 also adds staff and reaches 74." },
  ] },
  { id: "olumsuz", title: "Adverse conditions", blocks: [
    { p: "In real schools things do not always go well. You can switch on one or several of six adverse conditions. Each builds up over the first three months and lasts until the end." },
    { list: [
      ["Building repairs are delayed", "Upkeep, suitability of spaces and the announcement system get worse."],
      ["Rules feel unfair", "The sense of fairness falls."],
      ["Training and follow-up stop", "Staff training falls and improvements stay unfinished."],
      ["Resources are cut", "The budget and materials for support work shrink."],
      ["Staff keep changing", "Support staff time and teamwork fall."],
      ["Exam pressure rises", "More students ask for support."],
    ] },
    { p: "The O1–O4 buttons are ready combinations. The conditions stay on when you move to another ready scenario, so you can compare measures in the same hard year." },
    { p: "A second difference appears in the score panel: the loss compared with a year without the adverse conditions." },
  ] },
  { id: "harita", title: "Impact map: how do problems affect each other?", blocks: [
    { img: "harita", alt: "Impact map: red arrows starting from staff changes and exam pressure" },
    { steps: [
      "Switch on an adverse condition and open the “Impact map”. You can also switch them by tapping the boxes on the left of the map.",
      "Press Play. The damage spreads from left to right. The redder a box, the more it is affected; the thicker an arrow, the stronger the effect.",
      "Tap a box to keep only its connections. Tap again to bring everything back.",
      "A dashed blue arrow eases the load. For example, when trust falls, fewer students ask for help and less work waits. That is not good news, because the need has not gone away.",
    ] },
    { p: "Below the map, “How do the problems affect each other?” compares three things: the loss from each problem alone, the sum of those losses, and the loss when they all happen together." },
    { img: "etki", alt: "Bars comparing separate and joint losses, and the table of pairs" },
    { list: [
      ["Joint loss larger than the sum", "The problems make each other worse. A red cell with a plus sign."],
      ["Joint loss smaller than the sum", "Both strain the same indicators and the losses overlap. A blue cell with a minus sign."],
      ["Almost equal", "They hit different parts of the school. A dark cell."],
    ] },
    { task: "Exercise 2: When do two small problems grow?", do: ["Pick S3 and go to month 12.", "Switch on “Staff keep changing” and read the loss. Switch it off and try “Exam pressure rises”.", "Now switch on both (O1)."],
      see: "Alone they cost 0.8 and 1.4 points. Together the loss is 5.5 points. Support staff can absorb one of these problems; when both arrive, work starts to pile up." },
    { note: "This growth depends on the example coefficients. When the coefficients were varied 1,000 times, the same pair clearly amplified each other in about one trial in five. Read the map as a guide to what deserves attention, not as a firm result for a school." },
    { task: "Exercise 3: Which measure holds up in a hard year?", do: ["Switch on O4 (Hard year) and go to month 12.", "Pick the scenarios from S0 to S4 one by one.", "Write the scores down."],
      see: "S0 ends at 44 and S4 at 52. The combined plan also loses points in a hard year, but it keeps the school highest." },
  ] },
  { id: "serbest", title: "Free editing (sandbox)", blocks: [
    { p: "Here you change the school itself. Your change affects only the trial in your own browser." },
    { list: [
      ["Duration", "6, 12 or 24 months."],
      ["Outside conditions", "Sliders for resources, staff turnover and academic load."],
      ["Starting state", "The first-month value of the 16 indicators. Set them here to resemble your own school."],
    ] },
    { p: "“Reset” returns to the chosen scenario and switches the adverse conditions off. “Save as scenario” adds your trial to the Scenario Library in advanced mode." },
  ] },
  { id: "veri", title: "Data of your own school", blocks: [
    { steps: [
      "Press “Example school” at the top, choose the province and search for the school's name.",
      "Pick the school. Public information such as its website, location and the weather is collected.",
      "Open the “Data” button. You see which indicators come from a real source and which are defaults.",
      "Enter values you know with “Edit”, or upload a document with aggregate results (CSV, XLSX, PDF).",
      "Check the values found in the document and save only the correct ones.",
    ] },
    { note: "Do not upload documents with personal data such as names, numbers or health information of students or staff. The document is read in memory and deleted; only the aggregate values you confirm are kept." },
    { p: "The panel also shows a reliability level. If fewer than five of the 16 indicators come from a real source, reliability is low and the result does not describe that school." },
  ] },
  { id: "oneriler", title: "Reading the suggestions", blocks: [
    { p: "The simulator tries the six actions one by one at medium strength and ranks them by points gained per 100 staff hours. The first action is not the one with the largest gain but the most efficient for the time spent. The total gain is shown next to it." },
    { p: "Suggestions are recalculated when you switch on adverse conditions. A suggestion is not a decision; it shows which option is worth discussing." },
  ] },
  { id: "gelismis", title: "Advanced mode", blocks: [
    { p: "For those who want to see inside the model. Open it with “Advanced mode” at the top right and return with “Simple mode”." },
    { list: [
      ["Overview", "Summary of the four areas and the verification checks."],
      ["3D Digital Twin", "Floor plans of the school and the indicators of its parts."],
      ["Variables", "Definition, unit and starting value of the 16 indicators."],
      ["Causal Model", "All relationships, coefficients and evidence levels."],
      ["Simulation Lab", "Every setting of a scenario and its charts. Adverse conditions can be switched on here too."],
      ["Scenario Library", "Saved scenarios: copy, rename, export."],
      ["Advanced Analytics", "Uncertainty and sensitivity analyses, calibration and validation."],
      ["Data & Research", "Datasets and quality checks."],
      ["Model Documentation", "Equations, assumptions and references."],
    ] },
  ] },
  { id: "sorular", title: "Common questions", blocks: [
    { list: [
      ["The score never changes.", "The time bar may be at month 0. Press Play or drag the bar to the right. In S0 without adverse conditions it is normal for the score to stay the same."],
      ["The 3D school does not open or is slow.", "Switch off “High quality”. If the browser has no 3D support, the scores and controls still work."],
      ["My changes are gone.", "An unsaved trial is reset when the page is reloaded. Use “Save as scenario” to keep it."],
      ["My friend cannot see my scenario.", "Each browser has its own copy. In advanced mode you can export a scenario and share the file."],
      ["It says the school list cannot be reached.", "The list comes from a public site that sometimes does not answer. Try later or continue with the example school."],
      ["Would it be like this in real life?", "That is not known. The direction of the relationships rests on research or on assumptions that are written down, but the coefficients are example values. Without a test on real school data they should not be used as firm results."],
    ] },
  ] },
];

export const GUIDE: Record<Lang, GuideSection[]> = { tr, en };
