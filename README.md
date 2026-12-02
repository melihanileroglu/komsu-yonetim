# Komşu — Site yönetimi

React 19, TypeScript, Vite ve Node.js HTTP API + SQLite ile hazırlanmış, Türkçe bir apartman/site yönetim uygulaması.

## Tasarım

Arayüz “Erciyes akşamı” temasını kullanır: gece mavisi-mor zemin, pencere ışığı kehribarı (birincil eylemler, seçili menü) ve ufuktaki gün batımı mercanı. Kimlik öğesi, pencereleri tek tek yanan apartmanlardır: giriş ekranında Erciyes önünde hareketli bir şehir sahnesi ve yerleşkelerden akan canlı olaylar, kenar çubuğunun altında ışıkları yanan bir siluet bulunur. Daire ve bina kodları kapı numarası plakalarıyla gösterilir. Telefonda alt sekme çubuğu açılır. Başlıklar Bricolage Grotesque, metinler Instrument Sans ile gösterilir. Tema `src/skin.css` (renk değişkenleri dosyanın başında) ve `src/theme.css` dosyalarındadır; giriş ekranı `src/Login.tsx`.

## Çalıştırma

Node.js 22.13 veya daha yeni bir sürüm gerekir.

```sh
npm install
npm run build
npm start
```

Adres: http://127.0.0.1:3001

İlk çalıştırmada `yonetici@komsu.local` hesabı oluşturulur. Rastgele üretilen şifre terminalde yalnızca ilk kurulumda gösterilir. Kurulumdan önce `ADMIN_EMAIL` ve `ADMIN_PASSWORD` ortam değişkenleriyle kendi bilgilerinizi verebilirsiniz. Şifreler scrypt ile özetlenir. Veritabanı `data/komsu.sqlite` içinde kalıcıdır; bu klasörü yedekleyin ve kaynak kontrolüne eklemeyin. İlk veriler kurgusal örneklerdir.

Geliştirme sırasında API için `npm start`, ayrı terminalde arayüz için `npm run dev` çalıştırın. Vite API isteklerini 3001 portuna iletir.

## Özellikler

- Oturum açma/kapama, HttpOnly çerezler, giriş deneme sınırı ve kaynak kontrolü.
- Talep ekleme, açıklama, öncelik, kategori, sorumlu atama, durum değiştirme; arama ve filtreler.
- Daire ve sakin bilgileri, aylık aidat tanımı; borçlandırma/tahsilattan hesaplanan bakiye.
- Manuel borçlandırma, tahsilat ve gider kayıtları; kasa özeti.
- Panel içi duyurular, personel ve demirbaş/bakım kayıtları.
- Listeleri filtrelenmiş halleriyle CSV olarak indirme.
- Birden çok yerleşke: **Site** (çok bloklu) veya **Apartman** (tek bina). Kenar çubuğundaki seçiciyle tüm ekranlar tek bir yerleşkeye daraltılır.
- **Siteler ve harita:** yerleşkeler adres ve konumlarıyla haritada; gecikme durumuna göre renkli işaretler, yerleşke özeti, formda haritaya tıklayarak konum seçme.
- **Tedarikçiler:** kategori, yetkili, iletişim, vergi bilgileri, IBAN, sözleşme tarihleri ve aylık ücret, hizmet verdiği binalar, puan; giderler tedarikçiye bağlanır, bu yıl ödenen tutar ve süresi dolan sözleşmeler görünür.
- Listelerde sayfalama; muhasebede borçlandırma/tahsilat/gider sekmeleri.
- Çoklu bina: her bina için ayrı tolerans süresi, icra takibi süresi ve gecikme faizi (günlük / aylık / yıllık).
- Borç takibi ekranı: geciken borçlar **Tolerans süresinde → İhtar → İcra takibi** aşamalarına otomatik ayrılır; yönetici bir daireyi elle bir aşamaya alabilir veya takip dışı bırakabilir.
- Seçilen borçlar için takip çıktısı (ihtarname / icra borç dökümü) ve her tahsilat için makbuz; yazdırma veya PDF olarak kaydetme.
- Aylık aidatı tek tıkla tüm dairelere (veya bir binaya) borçlandırma; aynı dönem iki kez yazılmaz.
- Kayıt ve kullanıcı silme (onaylı), şifre değiştirme.
- Sakin portalında son 12 ayın borç/ödeme grafiği ve ödeme oranı göstergesi.
- Mobil uyumlu görünüm, sunucuda kalıcı SQLite kayıtları.

## Mesajlar ve bina sohbeti

WhatsApp benzeri sohbet ekranı: solda sohbet listesi (Tümü / Bina / Kişiler), sağda konuşma; gün ayraçları, okundu işareti, okunmamış sayacı. Her binanın bir **bina sohbeti** vardır: sakin yalnızca kendi binasının sohbetine, bina yöneticisi yönettiği binalarınkine, genel yönetici hepsine yazar. Adını rehberde gizleyen sakin, komşularına grup sohbetinde "Komşu" olarak görünür. Borç ve ödeme bilgisi sohbette hiç paylaşılmaz.

## Bina gündemi fotoğrafları

Sakin talep açarken en fazla **3 fotoğraf** ekleyebilir. Fotoğraf cihazda en uzun kenarı 1280 px olacak şekilde küçültülüp JPEG'e çevrilir (konum gibi EXIF bilgileri silinir). Sunucu yalnızca JPEG/PNG/WebP kabul eder; tür dosyanın ilk baytlarından anlaşılır, en fazla 1,5 MB. Fotoğrafı talebi açan daire ve yetkili yöneticiler görür; gündemde paylaşılan taleplerde aynı binadaki sakinler de görür.

## 3B bina

Bina, kat ve daire sayısına göre CSS 3B ile çizilir: sıvalı cephe ve kat bantları, çerçeveli pencereler, cam korkuluklu balkonlar, granit kaplı zemin kat ve giriş kapısı, çatıda güneş panelleri; çevrede çim, kaldırım ve ağaçlar. Sürükleyerek döndürülür, daireye dokunulunca bilgisi açılır.

## Lisans paketleri

Ücret yönetilen toplam daire sayısına göre kademelidir (yıllık, KDV hariç): Apartman ≤40 daire 6.000 ₺, Site ≤120 daire 12.000 ₺, Site Plus ≤250 daire 20.000 ₺, Kampüs ≤500 daire 40.000 ₺, Kurumsal 500+ daire başı 80 ₺. Paket `server/plans.mjs` içindedir; sınır aşılırsa daire ekleme ve toplu yükleme durur. Gerekçe: [docs/pazar-arastirmasi.md](docs/pazar-arastirmasi.md).

## Güvenlik

- Tarayıcı güvenlik başlıkları: Content-Security-Policy (yalnızca kendi betikleri), `frame-ancestors 'none'`, Permissions-Policy (kamera/mikrofon/konum kapalı), COOP/CORP, `nosniff`; production'da HSTS. Statik demo aynı politikayı `<meta>` ile alır.
- Şifreler scrypt ile; oturum anahtarları veritabanında SHA-256 özetiyle saklanır (veritabanı sızsa bile oturum çalınamaz). Web oturumu HttpOnly + SameSite=Strict çerez, 24 saat.
- Giriş denemeleri: IP başına 10 dakikada 30 başarısız deneme; ayrıca hesap başına 15 dakikada 8 hatalı şifreden sonra geçici kilit. Hesap yoksa da şifre özeti hesaplanır, yanıt süresinden hesabın varlığı anlaşılmaz.
- Her istek sunucuda rol ve bina kapsamına göre denetlenir; istek gövdeleri boyut sınırlı; dosya sunumunda dizin dışına çıkma engellenir; fotoğraflar kendi kısıtlı CSP'leriyle sunulur.
- Yönetim işlemleri (kayıt ekleme/düzenleme/silme, toplu yükleme, paket değişikliği) `audit` tablosuna kullanıcı, IP ve zamanla yazılır.

## Görevler (görevliler)

Yönetici bir sakin talebini açıp **Görevliye ata** ile göreve dönüştürür ya da Görevler sayfasından yeni iş açar. Görevli (bina, temizlik, teknik) "Görevli" yetkisiyle açılan hesabıyla girer; yalnızca kendi görevlerini, bina sohbetini ve yönetimle mesajlarını görür, borç ve kişisel bilgileri görmez. Görev atanınca görevliye uygulama içi bildirim ve (Netgsm tanımlıysa) SMS gider. Görevli "İşe başladım" / "Tamamlandı" (ne yapıldığı notuyla) dediğinde yönetime bildirim gider; bağlı talep "Çözüldü" olur ve sakine bildirilir.

## Bildirimler

Her rolün üst çubuğunda bir zil var: yeni talep, görev, görev durumu, talep durumu ve planlı kesinti bildirimleri. Uygulama 30 saniyede bir yenilenir. Tarayıcıda izin verilirse masaüstü bildirimi, mobil uygulamada `@capacitor/local-notifications` ile telefon bildirimi gösterilir. **Uygulama tamamen kapalıyken** gelen anlık bildirimler (push) için Firebase Cloud Messaging (Android) ve APNs (iOS) anahtarları gerekir; bunlar tanımlandığında sunucudaki `notifyUsers` aynı noktadan push gönderecek şekilde genişletilir.

## Çevre ve planlı kesintiler

- Sakin ve yönetim, yerleşkenin konumuna göre 2,5 km içindeki eczaneleri, aile sağlığı merkezlerini, sağlık kuruluşlarını ve hastaneleri görür (OpenStreetMap / Overpass). **Rota göster** araç rotasını OSRM ile haritaya çizer (ücretsiz); telefonla arama bağlantısı vardır.
- Nöbetçi eczaneler: resmî liste e-Devlet'teki "TİTCK - Nöbetçi Eczane Sorgulama" hizmetinde yayımlanır; uygulama bu sayfaya bağlantı verir. Ücretli servis kullanılmaz. Türk Eczacıları Birliği veya Kayseri Eczacı Odası ile veri paylaşımı anlaşması yapılırsa liste doğrudan uygulamada gösterilebilir.
- Yol tarifi: haritada rota OSRM ile çizilir; "Google Haritalar" bağlantısı tarifi Google Haritalar'da (telefonda Haritalar uygulamasında) açar.
- Planlı kesintiler (elektrik, su, doğalgaz): yönetim dağıtım şirketinin duyurusunu ilçe + mahalle(ler) ve saatle girer; yerleşkenin adresindeki mahalleyle eşleşen binalardaki sakinlere, yöneticilere ve görevlilere bildirim gider. `OUTAGE_FEED_URL` (JSON) tanımlanırsa sunucu saatte bir otomatik çeker. KCETAŞ / KASKİ / Kayserigaz için resmî bir makine-okunur kaynak bulunduğunda bu adrese uyarlanır.

## Haftalık değerlendirme

Sakinler her hafta temizlik, güvenlik, sessizlik, bakım ve yönetim iletişimini 1-5 puanlar (aynı hafta içinde değiştirebilir). Yönetim yalnızca bina ortalamalarını, haftalık eğilimi ve adsız yorumları görür.

## İşlem kayıtları

Genel yönetici "İşlem kayıtları" sayfasında girişleri, eklemeleri, düzenlemeleri, silmeleri, görev ve puan işlemlerini görür. Varsayılan son 7 gündür; tarih, kişi, işlem türü ve metinle filtrelenir. Kayıtlar silinmez; liste 25'er satırlık sayfalarla (1 / 6 gibi) gösterilir.

## Firmalara kurulum (canlıya alma)

Her yönetim firması için aynı programdan ayrı bir kurulum açılır (kendi adresi, kendi SQLite veritabanı, fotoğraf klasörü ve günlük yedekleri). Sunucu `Dockerfile` ile Coolify'da çalışır; adım adım anlatım: [docs/kurulum.md](docs/kurulum.md). Fotoğraflar `DATA_DIR/photos` klasöründe, yedekler `DATA_DIR/backups` klasöründe tutulur. Mobil uygulamada girişte **Firma kodu** istenir.

## Doğrulama

```sh
npm test
npm run build
```

API testleri geçici ve izole bir SQLite veritabanı kullanır.

## Kapsam ve yayınlama

Referansın herkese açık ürün bilgileri incelenmiştir; `https://app.blokgorevlisi.com/request` ekranına erişilememiştir. Tasarım özgündür; referansın kapalı ekranlarının birebir kopyası değildir.

Bu sürüm yerel çalışan bir üründür. Banka/kart ödemesi, SMS/e-posta, dosya yükleme, zamanlanmış otomatik aidat ve e-posta ile kullanıcı davet akışları dahil değildir. Harita altlığı tarayıcıdan CARTO/OpenStreetMap karolarıyla yüklenir; internet bağlantısı yoksa harita ızgara olarak görünür, işaretler yine çalışır. Tahsilat kaydı banka üzerinden para hareketi yapmaz; duyurular yalnızca panelde saklanır. Kullanıcılar ekranından yönetici veya sakin hesabı açılabilir. Sakinler yalnızca kendi daire kayıtlarını ve genel duyuruları görür, talep oluşturabilir. E-posta ile davet ve şifre sıfırlama henüz yoktur. İlk şifreyi güvenli şekilde paylaşın.

Canlı ortam için HTTPS reverse proxy, `NODE_ENV=production`, süreç yönetimi, düzenli veritabanı yedeği ve şifre yenileme süreci kurulmalıdır. Sunucu varsayılan olarak yalnızca 127.0.0.1 üzerinde dinler. Node.js/SQLite arka ucu Sites'ın Cloudflare Worker barındırma biçimiyle doğrudan uyumlu olmadığından bu sürüm Sites'a yayınlanmamıştır; Node.js destekleyen bir sunucu kullanılabilir veya veritabanı D1'e taşınabilir.

## Hesap açma ve SMS doğrulama

- **Hesap aç:** Sakin giriş ekranında adı, soyadı, cep telefonu ve şifresiyle hesap açar. Telefonuna gelen 6 haneli kodla doğrular. Telefon numarası yönetimin yüklediği sakin listesinde (Daireler) varsa hesap o daireye otomatik bağlanır; yoksa hesap açılır ve yönetici **Kullanıcılar → Daireye bağla** ile daireyi seçene kadar “onay bekliyor” ekranı görünür.
- **İki adımlı giriş:** Telefonu kayıtlı her hesap (yönetici veya sakin) cep telefonu ya da e-posta + şifreyle girer, ardından SMS ile gelen tek kullanımlık kodu girer. Kod 5 dakika geçerlidir, 5 hatalı denemede iptal olur; aynı numaraya saatte en fazla 6 kod gönderilir.
- **SMS sağlayıcısı:** Gerçek SMS için Netgsm bilgilerini ortam değişkeni olarak verin: `NETGSM_USERCODE`, `NETGSM_PASSWORD`, `NETGSM_HEADER` (onaylı başlık). Tanımlı değilse geliştirme ortamında kod sunucu günlüğüne yazılır ve ekranda telefon bildirimi olarak gösterilir; `NODE_ENV=production` iken sağlayıcı yoksa SMS doğrulaması kapalıdır (girişler tek adımlı, kendi kendine hesap açma kapalı). Bkz. `server/sms.mjs`.
- **Yöneticinin açtığı hesaplar:** Kullanıcılar → Kullanıcı ekle: adı, soyadı, cep telefonu (veya e-posta), ilk şifre ve yetki.

## Excel ile toplu sakin yükleme

Daireler → **Excel'den yükle**. Şablon: `public/sablon/sakin-listesi-sablonu.xlsx` (Adı, Soyadı, Daire No, T.C. Kimlik No, Cep Telefonu, E-posta, Sakin Türü, Aylık Aidat). Bina seçilir, dosya (.xlsx veya .csv) yüklenir, satırlar önizlemede doğrulanır: T.C. kimlik numarasının kontrol haneleri, telefon biçimi, yinelenen daireler. Mevcut daireler güncellenir, yeniler eklenir; hiçbir daire silinmez. Bina yöneticisi yalnızca kendi binalarına yükleyebilir. T.C. kimlik numaraları listelerde maskeli gösterilir ve yalnızca yöneticilere gönderilir. Kurallar `server/people.mjs` dosyasındadır.

## Roller

| Rol | Ne görür / yapar |
| --- | --- |
| **Genel yönetici** (`admin`) | Tüm binalar, tüm daireler ve muhasebe, site geneli giderler ve duyurular, personel, site ayarları. Bina ekler/siler, bina yöneticisi ve genel yönetici hesabı açar, yöneticilere bina atar. Genel bakışta bina bazlı özet görür. |
| **Bina yöneticisi** (`manager`) | Yalnızca atandığı bina(lar): daireler, aidat/tahsilat, bina giderleri, borç takibi, talepler, bina duyuruları, demirbaşlar ve o binanın faiz/tolerans ayarı. Kendi binasındaki daireler için sakin hesabı açabilir. Site geneli giderleri ve duyuruları görür ama değiştiremez; personel listesi salt okunurdur. |
| **Sakin** (`resident`) | Yalnızca kendi dairesi; site geneli ve kendi binasına ait duyurular. |

Genel yönetici ve bina yöneticisi giriş ekranında **Yönetici girişi** ile girer. Kısıtlar sunucuda uygulanır: bina yöneticisinin isteğiyle başka binaya ait bir kayıt okunamaz veya değiştirilemez. Giderler, duyurular ve demirbaşlar bir binaya, bir yerleşkenin tamamına ya da (yalnızca genel yönetici) tüm yerleşkelere bağlanabilir. Bina yöneticisi bir yerleşkenin tüm binalarını yönetiyorsa o yerleşkenin genel kayıtlarını ve adres/konum bilgisini de düzenleyebilir. Tedarikçiler, hizmet verdikleri binaların yöneticilerine görünür; bir tedarikçiyi yalnızca tüm binalarını yöneten kişi düzenleyebilir.

## Yönetici ve sakin arayüzleri

Hesabın rolüne göre girişten sonra iki ayrı arayüz açılır:

- **Bina yöneticisi:** tüm daireler, muhasebe, kullanıcı hesapları, personel, demirbaş ve talep yönetimi.
- **Bina sakini:** kişisel hesap özeti, güncel borç, aylık aidatlar, geçmiş tahsilatlar, duyurular ve kendi talepleri. Başka dairelerin verileri sunucudan gönderilmez.

Sakin hesabı oluşturmak için yönetici olarak **Kullanıcılar → Kullanıcı ekle → Bina sakini** seçin. Önce Daireler ekranından dairenin kayıtlı olduğundan emin olun. Sakin, giriş ekranındaki **Sakin girişi** düğmesini seçerek kendi e-postası ve belirlediğiniz ilk şifreyle giriş yapar. Yönetici hesabı için **Yönetici girişi** seçilir.

Muhasebede borç veya tahsilat kaydederken ilgili dönemi (`YYYY-AA`) seçin. Borç için son ödeme tarihini, tahsilat için yöntemi de girin. Sakin aylık tabloda borçlandırma, ödenen, kalan ve durumu görür; ödeme geçmişinde her tahsilatın hangi dönemlere dağıtıldığını açabilir. Yıl/durum filtreleri ve CSV ekstre indirme kullanılabilir. Kayıtsız aylar “Kayıt yok” olarak gösterilir; gerçek ödeme sayılmaz.

Dönemi belirtilen tahsilat yalnızca o döneme uygulanır. Dönemi olmayan eski tahsilatlar en eski borçtan başlayarak dağıtılır. Artan tutar avans olarak ayrı gösterilir. Gecikme durumu yalnızca son ödeme tarihi girilmiş borçlar için hesaplanır. Makbuzlar yönetimin tahsilat kayıtlarından üretilir; banka dekontu yerine geçmez.

## Mobil kullanım ve herkese açık demo

Web arayüzü telefona uyumludur ve tarayıcıdan **Ana ekrana ekle** ile uygulama gibi kurulabilir (PWA). Sunucu, mobil uygulamalar için Bearer token ile giriş ve `capacitor://localhost` / `https://localhost` kökenlerine CORS izni sunar (`APP_ORIGINS` ile genişletilebilir); telefonların ağdan erişebilmesi için sunucuyu `HOST=0.0.0.0` ile başlatın, canlıda HTTPS kullanın.

**Herkese açık demo (GitHub Pages):** `.github/workflows/pages.yml` her push'ta demoyu derleyip `gh-pages` dalına yazar. Bu, sunucusuz çalışan statik bir demodur: API tarayıcının içinde, sunucuyla aynı kurallarla (`server/core.mjs`, `server/ledger.mjs`) ve aynı kurgusal verilerle çalışır; değişiklikler yalnızca ziyaretçinin tarayıcısında saklanır. Üretmek için `KOMSU_DEMO=1 npm run build` (çıktı: `dist-demo/`).

## Demo

Gerçek verilere dokunmadan denemek için:

```sh
npm run build
npm run demo
```

Adres: http://127.0.0.1:3003 Demo ayrı bir `data-demo/` veritabanında çalışır ve her açılışta baştan oluşturulur. İçinde 3 yerleşke vardır: **Güneş Evleri Sitesi** (Talas, Kayseri; A: 36, B: 32, C: 40 daire), **Lale Apartmanı** (Melikgazi; 16 daire) ve **Çınar Konutları** (Kocasinan; 2 blok, 48 daire), 11 tedarikçi ve son 12 ayın aidat, tahsilat ve gider kayıtları. Binaların kuralları farklıdır (A: 15 gün tolerans, aylık %5 · B: 10 gün, günlük %0,15 · C: 30 gün, yıllık %48 · Lale: 7 gün, aylık %3 · Çınar: 20 gün, yıllık %40). Daireler düzenli ödeyen, geç ama tolerans içinde ödeyen, avans yatırmış, kısmi ödemiş, tolerans süresinde, ihtar ve icra takibi aşamasında olanlar olarak dağıtılmıştır. Bir daire elle “Takip dışı” (ödeme planı), bir daire elle “İcra takibi” yapılmıştır. Tüm demo hesaplarının şifresi `Demo-komsu-2026`; hesaplar açılışta terminalde listelenir (genel yönetici Melih Anıl Eroğlu: `admin@komsu.local` veya `0532 000 38 38`, bina yöneticileri: `yonetici.a@komsu.local`, `yonetici.b@…`, `yonetici.c@…`, `yonetici.lale@…`, `yonetici.cinar@…`, sakinler: `sakin.duzenli1@komsu.local`, `sakin.avans1@…`, `sakin.ihtar1@…`, `sakin.icra1@…`). Tüm kişiler ve tutarlar kurgusaldır.

## Gecikme faizi, tolerans ve icra takibi

Kurallar **Binalar** ekranında, her bina için **Faiz ve tolerans** düğmesiyle ayarlanır:

| Ayar | Anlamı |
| --- | --- |
| Tolerans süresi (gün) | Son ödeme tarihinden sonraki bu süre içinde faiz işlemez; borç “Tolerans süresinde” görünür. |
| İcra takibi (gecikme günü) | Son ödeme tarihinden bu kadar gün geçince borç “İcra takibi” aşamasına geçer. Tolerans ile bu gün arasındaki borçlar “İhtar” aşamasındadır. |
| Faiz oranı ve dönemi | Yüzde oran; günlük, aylık (30 gün) veya yıllık (365 gün) olarak seçilir. |

Tolerans süresi aşıldığında faiz, kalan anapara üzerinden **son ödeme tarihinden bugüne** basit faizle hesaplanır (`anapara × oran × gün / dönem günü`). Faiz muhasebeye kayıt olarak yazılmaz; ekranlarda ve çıktılarda güncel tarih itibarıyla gösterilir. Eski veritabanlarında binalar daire numarasının ön ekinden (A-01 → A) otomatik oluşturulur ve faiz oranı 0 olarak başlar. Kat Mülkiyeti Kanunu (m. 20) aidat gecikmesi için aylık %5 gecikme tazminatı öngördüğünden, aylık karşılığı %5'i aşan oranlarda form uyarı verir; oranı yönetim planınıza göre belirleyin.

**Takip çıktısı ve makbuz:** Borç takibi ekranında daireleri seçip toplu çıktı alınabilir; daire **Hesap** penceresinde dönem seçilerek tek dairenin dökümü, tahsilatlar için makbuz alınır. **Yazdır** ve **PDF kaydet** düğmeleri tarayıcının yazdırma penceresini açar; PDF için hedef olarak “PDF olarak kaydet” seçilir. Sakinler de kendi makbuzlarını ve seçtikleri dönemlerin borç dökümünü alabilir.

Sol menü bağımsız kayar; hesap bilgisi ve açık **Çıkış yap** düğmesi alt bölümde sabit kalır. Mobil menülerde de aynı davranış korunur.

Araştırmada Apsiyon konut sakini ve YapıYön sakin portalı/aidat ekranlarının herkese açık açıklamaları incelendi:
- https://www.apsiyon.com/konut-sakini
- https://yapiyon.com/sakin-portali
- https://yapiyon.com/urun/aidat-ve-tahsilat

Tarayıcı QA için gerçek kayıtlardan ayrı geçici veritabanıyla `node tests/preview.mjs` kullanılabilir. Bu önizleme 3002 portunda açılır; çıkışta geçici veritabanını kaldırır. QA hesapları gerçek uygulamanıza eklenmez.


## GitHub kaynak deposu

Bu proje özel (private) depoda saklanır; GitHub Pages veya otomatik canlı yayın yapılandırması yoktur. Depoyu klonlayan kişi uygun Node.js sürümünü kurup `npm ci`, `npm run build`, `npm start` komutlarını çalıştırmalıdır.

Gerçek kullanıcı hesapları, şifre özetleri, oturumlar ve finans kayıtlarını içeren `data/` klasörü GitHub’a gönderilmez. `.env` dosyaları, yerel `.runtime/`, bağımlılıklar, derlenmiş dosyalar ve sistem dosyaları da kaynak kontrolü dışındadır. Test/önizleme dosyalarındaki bilgiler yalnızca geçici test veritabanlarına aittir. Bilgisayardaki mevcut hesapların şifreleri kaynak kodunda bulunmaz.
