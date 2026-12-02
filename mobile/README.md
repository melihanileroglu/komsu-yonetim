# Komşu mobil uygulaması (iOS ve Android)

Uygulama [Capacitor](https://capacitorjs.com) ile yapılır: web arayüzü (`../dist`) iOS ve Android uygulamasının içine paketlenir. Sakinler, yöneticiler ve görevliler aynı uygulamayı kullanır; giriş yapan hesabın rolüne göre sakin portalı, yönetim paneli veya görevli ekranı açılır.

## Uygulamada neler var

- **Açılış:** Sunucu adresi sorulur (ör. `https://yonetim.siteniz.com`). Sunucusu olmayanlar **Demo ile deneyin** der; demo verileri yalnızca telefonda tutulur, "Sunucuya bağlan" ile çıkılır.
- **Oturum:** 30 gün geçerli, cihazda Bearer token ile tutulur.
- **Telefon özellikleri:** marka renginde açılış ekranı ve simge, durum çubuğu rengi, Android geri tuşu (önce açık pencere/sohbet kapanır, sonra ana sayfaya döner, en sonda uygulamadan çıkar), uygulama öne gelince verilerin yenilenmesi, iOS çentik/güvenli alan desteği.
- **Bildirimler:** uygulama açıkken yeni bildirimler telefon bildirimi olarak görünür (`@capacitor/local-notifications`). Uygulama kapalıyken gelen bildirimler (Firebase/APNs) ürünün son aşamasında eklenecek.
- **Dosyalar:** CSV dışa aktarma, Excel şablonu ve makbuz/borç dökümü telefonda paylaşım menüsüyle açılır (WhatsApp, e-posta, Dosyalar). Fotoğraf eklerken kamera veya galeri kullanılır.
- **Dış bağlantılar:** Google Haritalar yol tarifi Haritalar uygulamasında, e-Devlet nöbetçi eczane sayfası sistem tarayıcısında açılır.

## Bulutta derleme (bilgisayara kurulum gerekmez)

Her push'ta `.github/workflows/mobile.yml` çalışır:

- **Android:** **Actions → Mobil uygulama → son çalıştırma → Artifacts → Komsu-Android-APK**. ZIP içindeki `.apk` dosyasını telefona atıp açın (Android "bilinmeyen kaynaklardan yükleme" izni ister). Test sürümleri hep aynı anahtarla (`debug.keystore`, yalnızca test içindir) imzalanır; yeni APK eskisinin üzerine kurulur.
- **iOS:** **Artifacts → Komsu-iOS-Simulator**. Bu, Mac'teki iPhone simülatöründe veya appetize.io gibi tarayıcıda çalışan simülatörlerde açılır. Gerçek iPhone'a kurmak (TestFlight) ve App Store için **Apple Developer hesabı** (yıllık ücretli) ile imzalama gerekir.
- **Mağazalara çıkış:** Google Play için Play Console hesabı ve ayrı bir yükleme anahtarı (GitHub Secrets'ta saklanır), App Store için Apple Developer hesabı ve sertifikalar gerekir. Bu adımlar ürün tamamlandığında yapılacak.
- **Kurulum gerektirmeyen yol (PWA):** Sitenin linkini telefonda açıp **Paylaş → Ana Ekrana Ekle** (iPhone) veya **⋮ → Uygulamayı yükle** (Android).

## Kendi bilgisayarınızda derlemek (isteğe bağlı)

### Gerekenler

- macOS ve Xcode (iOS için; iOS simülatörü ~8 GB yer kaplar)
- Android Studio (Android için)
- Node.js 22.13+

## İlk kurulum

```sh
# 1) Web arayüzünü derleyin (proje kök klasöründe)
npm ci
npm run build

# 2) Mobil araçları kurun ve platformları ekleyin
cd mobile
npm install
npx cap add ios
npx cap add android

# 3) Web dosyalarını platformlara kopyalayın ve açın
npx cap sync
npx cap open ios       # Xcode açılır: bir simülatör seçip ▶ ile çalıştırın
npx cap open android   # Android Studio açılır: bir emülatör seçip ▶ ile çalıştırın
```

Arayüzde değişiklik yaptıktan sonra `npm run sync` (mobile klasöründe) yeterlidir.

## Demo sunucusuna telefondan bağlanmak

1. Mac'te proje klasöründeki `Demo-Telefon.command` dosyasına çift tıklayın (veya `HOST=0.0.0.0 npm run demo`). Terminal, telefona girilecek adresi yazar.
2. Telefon ve Mac aynı Wi-Fi ağında olmalıdır.
3. Uygulamada **Sunucu adresi** olarak bu adresi girin, ör. `http://192.168.1.24:3003`.
   - iOS simülatöründe `http://127.0.0.1:3003`, Android emülatöründe `http://10.0.2.2:3003` kullanılır.
4. Demo hesaplarıyla giriş yapın (şifre `Demo-komsu-2026`).

## Canlıya çıkmadan önce

- Sunucuyu **HTTPS** ile yayınlayın; uygulama HTTP bağlantıya izin vermez.
- `appId` (`com.komsu.yonetim`) ve `appName` değerlerini kendi şirketinize göre değiştirin; App Store ve Google Play'de bu kimlik sonradan değiştirilemez.
- iOS için Apple Developer hesabı (imzalama, TestFlight), Android için Google Play Console hesabı ve imzalama anahtarı gerekir.
- Makbuz ve borç dökümü uygulamada tam ekran önizleme olarak açılır; **Yazdır / PDF** düğmesi sistemin yazdırma penceresini çağırır. Bu, cihazda test edilmelidir: Android WebView yazdırmayı desteklemezse bir yazdırma eklentisi (ör. Capacitor için bir printer eklentisi) eklenmelidir.
