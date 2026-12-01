# Komşu — Site yönetimi

React 19, TypeScript, Vite ve Node.js HTTP API + SQLite ile hazırlanmış, Türkçe bir apartman/site yönetim uygulaması.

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
- Mobil uyumlu görünüm, sunucuda kalıcı SQLite kayıtları.

## Doğrulama

```sh
npm test
npm run build
```

API testleri geçici ve izole bir SQLite veritabanı kullanır.

## Kapsam ve yayınlama

Referansın herkese açık ürün bilgileri incelenmiştir; `https://app.blokgorevlisi.com/request` ekranına erişilememiştir. Tasarım özgündür; referansın kapalı ekranlarının birebir kopyası değildir.

Bu sürüm yerel çalışan bir ilk üründür. Banka/kart ödemesi, SMS/e-posta, dosya yükleme, otomatik aidat planlayıcı, çoklu site ve e-posta ile kullanıcı davet akışları dahil değildir. Tahsilat kaydı banka üzerinden para hareketi yapmaz; duyurular yalnızca panelde saklanır. Kullanıcılar ekranından yönetici veya sakin hesabı açılabilir. Sakinler yalnızca kendi daire kayıtlarını ve genel duyuruları görür, talep oluşturabilir. E-posta ile davet ve şifre sıfırlama henüz yoktur. İlk şifreyi güvenli şekilde paylaşın.

Canlı ortam için HTTPS reverse proxy, `NODE_ENV=production`, süreç yönetimi, düzenli veritabanı yedeği ve şifre yenileme süreci kurulmalıdır. Sunucu varsayılan olarak yalnızca 127.0.0.1 üzerinde dinler. Node.js/SQLite arka ucu Sites'ın Cloudflare Worker barındırma biçimiyle doğrudan uyumlu olmadığından bu sürüm Sites'a yayınlanmamıştır; Node.js destekleyen bir sunucu kullanılabilir veya veritabanı D1'e taşınabilir.

## Bu bilgisayarda hızlı başlatma

`Baslat.command` dosyasına çift tıklayın; ardından tarayıcıda http://127.0.0.1:3001 adresini açın. Bu çalışma alanında resmi Node.js 22.23.5 ARM64 çalışma ortamı `.runtime/` içinde hazırlandı (SHA-256 doğrulandı). Derlenmiş `dist/` ve bağımlılıklar da yereldir. Terminal açık kaldığı sürece uygulama çalışır; durdurmak için Ctrl+C kullanın. `.runtime/` Mac ARM64 içindir, farklı sunucularda uygun Node.js sürümünü kurun.

## Yönetici ve sakin arayüzleri

Hesabın rolüne göre girişten sonra iki ayrı arayüz açılır:

- **Bina yöneticisi:** tüm daireler, muhasebe, kullanıcı hesapları, personel, demirbaş ve talep yönetimi.
- **Bina sakini:** kişisel hesap özeti, güncel borç, aylık aidatlar, geçmiş tahsilatlar, duyurular ve kendi talepleri. Başka dairelerin verileri sunucudan gönderilmez.

Sakin hesabı oluşturmak için yönetici olarak **Kullanıcılar → Kullanıcı ekle → Bina sakini** seçin. Önce Daireler ekranından dairenin kayıtlı olduğundan emin olun. Sakin, giriş ekranındaki **Sakin girişi** düğmesini seçerek kendi e-postası ve belirlediğiniz ilk şifreyle giriş yapar. Yönetici hesabı için **Yönetici girişi** seçilir.

Muhasebede borç veya tahsilat kaydederken ilgili dönemi (`YYYY-AA`) seçin. Borç için son ödeme tarihini, tahsilat için yöntemi de girin. Sakin aylık tabloda borçlandırma, ödenen, kalan ve durumu görür; ödeme geçmişinde her tahsilatın hangi dönemlere dağıtıldığını açabilir. Yıl/durum filtreleri ve CSV ekstre indirme kullanılabilir. Kayıtsız aylar “Kayıt yok” olarak gösterilir; gerçek ödeme sayılmaz.

Dönemi belirtilen tahsilat yalnızca o döneme uygulanır. Dönemi olmayan eski tahsilatlar en eski borçtan başlayarak dağıtılır. Artan tutar avans olarak ayrı gösterilir. Gecikme durumu yalnızca son ödeme tarihi girilmiş borçlar için hesaplanır; otomatik faiz uygulanmaz. Ödeme detayları yönetimin tahsilat kayıtlarıdır, resmi makbuz veya banka dekontu değildir.

Sol menü bağımsız kayar; hesap bilgisi ve açık **Çıkış yap** düğmesi alt bölümde sabit kalır. Mobil menülerde de aynı davranış korunur.

Araştırmada Apsiyon konut sakini ve YapıYön sakin portalı/aidat ekranlarının herkese açık açıklamaları incelendi:
- https://www.apsiyon.com/konut-sakini
- https://yapiyon.com/sakin-portali
- https://yapiyon.com/urun/aidat-ve-tahsilat

Tarayıcı QA için gerçek kayıtlardan ayrı geçici veritabanıyla `node tests/preview.mjs` kullanılabilir. Bu önizleme 3002 portunda açılır; çıkışta geçici veritabanını kaldırır. QA hesapları gerçek uygulamanıza eklenmez.


## GitHub kaynak deposu

Bu proje özel (private) depoda saklanır; GitHub Pages veya otomatik canlı yayın yapılandırması yoktur. Depoyu klonlayan kişi uygun Node.js sürümünü kurup `npm ci`, `npm run build`, `npm start` komutlarını çalıştırmalıdır.

Gerçek kullanıcı hesapları, şifre özetleri, oturumlar ve finans kayıtlarını içeren `data/` klasörü GitHub’a gönderilmez. `.env` dosyaları, yerel `.runtime/`, bağımlılıklar, derlenmiş dosyalar ve sistem dosyaları da kaynak kontrolü dışındadır. Test/önizleme dosyalarındaki bilgiler yalnızca geçici test veritabanlarına aittir. Bilgisayardaki mevcut hesapların şifreleri kaynak kodunda bulunmaz.
