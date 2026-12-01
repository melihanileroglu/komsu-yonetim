# Komşu mobil uygulaması (iOS ve Android)

Uygulama [Capacitor](https://capacitorjs.com) ile yapılır: web arayüzü (`../dist`) iOS ve Android uygulamasının içine paketlenir. Sakinler ve yöneticiler aynı uygulamayı kullanır; giriş yapan hesabın rolüne göre sakin portalı veya yönetim paneli açılır.

Uygulama verileri telefona kopyalamaz; her açılışta sizin Komşu sunucunuza bağlanır. İlk girişte **Sunucu adresi** sorulur (ör. `https://yonetim.siteniz.com`). Oturum 30 gün geçerlidir ve uygulamada Bearer token ile tutulur; web sürümü ise HttpOnly çerez kullanmaya devam eder.

## Bulutta derleme (önerilen, bilgisayara kurulum gerekmez)

Uygulama GitHub Actions üzerinde derlenir (`.github/workflows/mobile.yml`). Bu derlemeler demo verileriyle kendi içinde çalışan sürümdür; sunucu gerekmez.

- **Android:** `src/` veya `mobile/` değiştiğinde her push'ta otomatik derlenir. GitHub'da **Actions → Mobil uygulama → son çalıştırma → Artifacts → Komsu-Android-APK** dosyasını indirip telefona kurun (Android, "bilinmeyen kaynaklardan yükleme" izni ister).
- **iOS:** macOS dakikası harcadığı için yalnızca elle başlatılır: **Actions → Mobil uygulama → Run workflow → "iOS simülatör sürümünü de derle"** işaretleyin. Çıkan `Komsu-iOS-Simulator.zip`, tarayıcıda çalışan bir iPhone simülatörüne (ör. appetize.io) yüklenerek denenebilir. Gerçek iPhone'a kurmak ve App Store'a göndermek için Apple Developer hesabı (yıllık ücretli) ve imzalama ayarı gerekir.
- **Kurulum gerektirmeyen yol (PWA):** Sitenin linkini telefonda açıp **Paylaş → Ana Ekrana Ekle** (iPhone) veya **⋮ → Uygulamayı yükle** (Android) deyin; uygulama simgesiyle tam ekran açılır.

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

- Sunucuyu **HTTPS** ile yayınlayın. `capacitor.config.json` içindeki `"cleartext": true` ve `"allowMixedContent": true` ayarları yalnızca yerel ağda HTTP ile denemek içindir; mağaza sürümünde kaldırın.
- `appId` (`com.komsu.yonetim`) ve `appName` değerlerini kendi şirketinize göre değiştirin; App Store ve Google Play'de bu kimlik sonradan değiştirilemez.
- iOS için Apple Developer hesabı (imzalama, TestFlight), Android için Google Play Console hesabı ve imzalama anahtarı gerekir.
- Makbuz ve borç dökümü uygulamada tam ekran önizleme olarak açılır; **Yazdır / PDF** düğmesi sistemin yazdırma penceresini çağırır. Bu, cihazda test edilmelidir: Android WebView yazdırmayı desteklemezse bir yazdırma eklentisi (ör. Capacitor için bir printer eklentisi) eklenmelidir.
