# Sektör ve pazar araştırması: site ve apartman yönetim yazılımı (Aralık 2026)

Bu not, Komşu'nun daire sayısına göre kademeli fiyatlandırmasının (server/plans.mjs) gerekçesidir. Rakam ve fiyatlar Aralık 2026'da rakiplerin kendi sayfalarından ve kamuya açık kaynaklardan alınmıştır; fiyatlar sık değişir, satışa çıkmadan önce yeniden kontrol edilmelidir.

## 1. Pazarın büyüklüğü

- Tapu ve Kadastro Genel Müdürlüğü verisine göre Türkiye'de tapuda kayıtlı yaklaşık **25 milyon bağımsız bölüm** var (24.964.185).
- Yeni arz güçlü: 2025'te belediyeler **1.111.852 daireye yapı ruhsatı**, **673.575 daireye iskân** verdi. 2026'nın ilk çeyreğinde ruhsatlı daire sayısı bir önceki yılın aynı dönemine göre %37 arttı (232.252 daire). Her yeni site, yönetim yazılımı için yeni bir müşteri demek.
- Kat Mülkiyeti Kanunu'na göre 8'den fazla bağımsız bölümü olan yapılarda yönetici atanması zorunlu; yönetim profesyonel firmalara kayıyor. Armut'ta 1.590 site/bina yönetim firması listeleniyor. Bakanlık, profesyonel yönetim firmalarına yetki belgesi zorunluluğu getiren bir düzenleme hazırlıyor; bu, firmaların kayıt ve raporlama ihtiyacını artırır.
- Pazar lideri Apsiyon kendi sitesinde **22.666 yerleşke ve 1.596.673 bağımsız bölüm** yönettiğini söylüyor. Bu, toplam bağımsız bölümün yaklaşık %6'sı: pazar dijitalleşmenin başında.
- Yasal çerçeve ürünü doğrudan şekillendiriyor: KMK m. 20'ye göre ödenmeyen aidata **aylık %5 gecikme tazminatı** işler, yönetici kurul kararı olmadan icra takibi başlatabilir. Borçluların kişiye özel bilgilendirilmesi yönündeki son tartışmalar, panoya liste asmak yerine "kişiye özel SMS/e-posta ve güvenli malik paneli" ihtiyacını öne çıkarıyor. Komşu'nun sakinlere borç göstermeme kuralı bununla uyumlu.

**Kaba pazar tahmini (varsayım):** 25 milyon bağımsız bölümün yarısının 8+ bölümlü yönetimli yapılarda olduğunu ve bunların zamanla %30'unun ücretli yazılım kullanacağını varsayarsak ~3,75 milyon bağımsız bölüm eder. Ayda daire başı ortalama 7 ₺ ile bu yaklaşık **315 milyon ₺/yıl** yazılım geliri demek (tahsilat komisyonu ve SMS hariç). Bu bir büyüklük sırası tahminidir, ölçülmüş değer değildir.

## 2. Rakipler ve fiyatlar

| Ürün | Model | Yayımlanan fiyat |
|---|---|---|
| Apsiyon | Blue / Black paketleri, kurumsal paket | Fiyat yayımlamıyor, teklifle. Sakin kartla öderse işlem başı hizmet bedeli alınıyor (App Store yorumlarında 25-30 ₺ şikâyeti var) |
| UniSmart | Bağımsız bölüm başı | **6,40 ₺ / bölüm / ay**, KDV hariç; sakin uygulaması ücretsiz |
| IDN Apartman | Kademeli | 30 daireye kadar **499 ₺/ay sabit**; 31-150 daire **14 ₺/daire/ay**; 150+ ve firmalar **10 ₺/daire/ay** |
| sitex.tr | Daire başı, kademeli | Örnek: 11-30 daire kademesinde **45 ₺/daire/ay**; yıllık ödemede 2 ay indirim |
| eyon e-Yönetim | Daire başı, uzun lisans | 8-20 bölüm için **5,50 ₺/bölüm/ay**, 15 aylık lisans |
| Biyos | Ücretsiz + daire başı | Başlangıç ücretsiz; Standart **1 $/daire/ay**, Premium **2 $/daire/ay**; Pro teklifle |
| Apartman App | Sabit | **1.000 ₺/ay** veya **8.000 ₺/yıl**, sınırsız daire |
| Sinerji | Sabit | **990 ₺/yıl**, sınırsız daire |
| Huzurlu Yaşam | Ücretsiz + sabit | 33 daireye kadar ücretsiz, üstünde sabit aylık ücret |
| Unitify (yurt dışı) | Daire başı | Ücretsiz / 1 $ / 3 $ daire başı aylık |

Çıkarımlar:

1. Ciddi rakiplerin çoğu **daire (bağımsız bölüm) başı** fiyatlıyor; piyasa bandı **ayda daire başı ~5-15 ₺** (KDV hariç). Küçük apartmanlarda sabit ücret ya da ücretsiz kademe yaygın.
2. Liderin fiyatı gizli; şeffaf fiyat başlı başına bir satış argümanı.
3. Ücretsiz/çok ucuz ürünler (990 ₺/yıl, 33 daireye kadar ücretsiz) küçük apartman segmentinde fiyatı aşağı çekiyor. Bu segmentte para kazanmak zor; Komşu'nun farkı büyük sitelerde (çok blok, icra takibi, tedarikçi, 3B bina, bina sohbeti) anlam kazanıyor.

## 3. Önerilen paketler (ürüne işlendi)

Senin örneğin (250 daireye kadar 20 bin, 250-500 arası 50 bin) piyasayla karşılaştırıldı. Yıllık, KDV hariç:

| Paket | Daire | Yıllık ücret | Daire başı aylık |
|---|---|---|---|
| Apartman | 1-40 | 6.000 ₺ | 40 dairede 12,5 ₺ |
| Site | 41-120 | 12.000 ₺ | 8,3-24 ₺ |
| Site Plus | 121-250 | **20.000 ₺** (senin önerin) | 6,7-13,8 ₺ |
| Kampüs | 251-500 | **40.000 ₺** (öneri) | 6,7-13,3 ₺ |
| Kurumsal | 500+ ve yönetim firmaları | daire başı 80 ₺/yıl, teklifle | 6,7 ₺ |

- **20.000 ₺ / 250 daire** piyasaya oturuyor: aynı site UniSmart'ta ~19.200 ₺, IDN'de ~30.000 ₺ ödüyor.
- **50.000 ₺ / 251-500 daire** sınırda pahalı: 251 dairelik bir site için ayda daire başı 16,6 ₺ eder; UniSmart (6,40 ₺) ve IDN'nin (10 ₺) üstünde. Bu yüzden ürüne **40.000 ₺** girildi. 50.000 ₺'yi liste fiyatı yapıp yıllık peşin ödemede %20 indirimle 40.000 ₺'ye inmek de bir seçenek. Karar senin; değer server/plans.mjs içinde tek satır.
- Kademe atlamalarında "uçurum" olmasın diye her paketin üst sınırındaki daire başı fiyat bir sonrakinin alt sınırına yakın tutuldu.

**Üründe nasıl çalışıyor:** Genel yönetici Ayarlar'da paket kartını görür (kayıtlı daire, doluluk çubuğu, uygun paket önerisi). Seçili paketin sınırı aşılacaksa yeni daire eklemek ve Excel ile toplu yükleme, hangi pakete geçilmesi gerektiğini söyleyen bir mesajla durdurulur. Paket seçilmemişse deneme modundadır ve sınır yoktur. Demo "Kampüs" paketinde (172 daire).

## 4. Ek gelir kalemleri

- **Online aidat tahsilatı:** sanal POS komisyonu (Apsiyon modeli). En büyük ek gelir kalemi olabilir; sakin tarafında şeffaf ücret şart (yorumlardaki şikâyet).
- **SMS paketi:** Netgsm entegrasyonu hazır; kredi satışı.
- **Kurulum ve veri aktarımı:** Excel şablonu var; büyük sitelere ücretli taşıma hizmeti.
- **Yönetim firması paneli:** çok site tek hesapta (kurumsal paket).

## 5. Konumlandırma önerisi

- **Kimin için:** 100-1.000 daireli, çok bloklu siteler ve onları yöneten bölgesel yönetim firmaları. Başlangıç pazarı Kayseri (demo zaten Kayseri'de; yerel referans ve saha desteği avantajı).
- **Fark:** şeffaf fiyat; KMK'ya uygun gecikme tazminatı ve icra takibi; sakinlere borç gösterilmeyen, mahremiyeti koruyan bina sohbeti ve gündem; 3B bina ve harita.
- **Riskler:** Apsiyon'un ölçeği ve banka entegrasyonları; küçük apartmanlarda ücretsiz rakipler; isim ("Komşu" benzer markalarla çakışabilir, TÜRKPATENT kontrolü gerekiyor).

## Kaynaklar

- Apsiyon, yönetim firmaları sayfası: https://www.apsiyon.com/en/management
- Apsiyon 2025 aidat raporu haberi (Cumhuriyet): https://www.cumhuriyet.com.tr/is-dunyasi/aidat-artislari-2025-te-zirve-yapti-turkiye-de-site-yasaminin-maliyeti-rekor-kirdi-2431925
- Apsiyon App Store sayfası: https://apps.apple.com/tr/app/apsiyon/id742594884
- UniSmart fiyat: https://unismart.uniywell.com/
- IDN Apartman fiyat: https://idn.com.tr/apartman-yonetim-yazilimi
- sitex.tr: https://sitex.tr/
- eyon e-Yönetim: https://www.eyonetimnet.com/
- Biyos fiyatlar: https://www.biyos.net/en/fiyatlar
- Apartman App: https://apartmanapp.com/
- Sinerji: https://siteyonetimsistemi.com.tr/
- Huzurlu Yaşam karşılaştırması: https://huzurluyasam.net/blog/en-iyi-apartman-site-yonetim-programlari-2026/
- Unitify: https://unitify.com/pricing
- TKGM bağımsız bölüm sayısı (Ensonhaber/AA): https://www.ensonhaber.com/turkiyede-56-milyondan-fazla-kisinin-adina-tapu-kaydi-bulunuyor-h1488516
- 2025 ruhsat ve iskân (Posta): https://www.posta.com.tr/galeri/-ev-sahibi-olmak-isteyenler-dikkat-piyasada-dengeleri-degistirecek-1-1-milyon-detayi-2975865
- 2026 1. çeyrek ruhsat (Habertürk): https://www.haberturk.com/yapi-ruhsatlarinda-yuzde-26-artis-3886500-ekonomi
- Site yöneticiliği ve 8+ bölüm kuralı (Dünya): https://www.dunya.com/sektorler/emlak/site-yoneticiligi-anadolu039ya-yayginlasiyor-haberi-308846
- Armut, yönetim firmaları: https://armut.com/profesyonel-site-bina-ve-apartman-yonetimi
- Yetki belgesi düzenlemesi (Emlakkulisi): https://emlakkulisi.com/guncel/site-yonetim-programi/1459616
- KMK m. 20 gecikme tazminatı (Kulaçoğlu Hukuk): https://kulacoglu.av.tr/aidat-borcu-odenmezse-ne-olur/
- Kişiye özel borç bildirimi (Milliyet): https://www.milliyet.com.tr/7564212
