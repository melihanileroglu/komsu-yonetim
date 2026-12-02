# Sunucu kurulumu (Coolify) ve yeni firma açma

Her yönetim firması için aynı programdan ayrı bir kurulum açılır. Her kurulumun kendi adresi, kendi veritabanı, fotoğraf klasörü ve yedekleri olur.

## 1. Bir kez: sunucu ve Coolify

1. Türkiye'de bir sanal sunucu (VPS) kiralayın: en az 2 çekirdek, 4 GB RAM, 40 GB disk, Ubuntu 24.04.
2. Alan adınızın DNS ayarına iki kayıt ekleyin (sunucunun IP adresine):
   - `A  panel.ALANADI  →  SUNUCU_IP` (Coolify paneli)
   - `A  *.ALANADI      →  SUNUCU_IP` (firmalar: atlas.ALANADI, bizim.ALANADI …)
3. Sunucuya SSH ile bağlanıp Coolify'ı kurun:
   ```
   curl -fsSL https://cdn.coollabs.io/coolify/install.sh | sudo bash
   ```
4. Tarayıcıda `http://SUNUCU_IP:8000` adresini açın, yönetici hesabını oluşturun. **Settings → Instance's domain** alanına `https://panel.ALANADI` yazın.
5. **Sources → GitHub App** ile `melihanileroglu/komsu-yonetim` deposunu bağlayın.

## 2. Her yeni firma için (yaklaşık 5 dakika)

1. Coolify'da **Projects → + New → Komşu firmaları** (bir kez), içinde **+ New Resource → Public/Private Repository**.
2. Depo: `melihanileroglu/komsu-yonetim`, dal: `main`, **Build Pack: Dockerfile**.
3. **Domains:** `https://atlas.ALANADI` (firma kodu `atlas`). HTTPS sertifikası otomatik alınır.
4. **Ports Exposes:** `3001`.
5. **Storages → + Add → Volume:** adı `atlas-data`, hedef yol `/data`. Veritabanı, fotoğraflar ve yedekler burada kalıcı tutulur; bu adım atlanırsa her güncellemede veriler silinir.
6. **Environment Variables** (örnek için `.env.example`):
   - `FIRMA_ADI` — Atlas Site Yönetimi
   - `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` — firmanın ilk genel yönetici hesabı
   - SMS kullanılacaksa `NETGSM_USERCODE`, `NETGSM_PASSWORD`, `NETGSM_HEADER`
7. **Deploy.** Birkaç dakika sonra `https://atlas.ALANADI` açılır; yönetici yukarıdaki e-posta ve şifreyle girer, ilk girişte şifresini değiştirir.
8. Ayarlar → Lisans paketi'nden firmanın paketini (daire kotası) seçin.

Güncelleme: koda push yapıldığında Coolify her firmayı yeniden derler (Configuration → **Auto Deploy** açık). Veriler `/data` diskinde kaldığı için silinmez.

## 3. Mobil uygulama

Mağazada tek uygulama vardır. Sakin, yönetici veya görevli girişte **Firma kodu** alanına firmanın kodunu (`atlas`) yazar ve kendi firmasının sistemine bağlanır. Alan adı belli olunca mobil derlemede `KOMSU_TENANT_DOMAIN=ALANADI` tanımlanır; o zamana kadar kod yerine tam adres (`atlas.ALANADI`) yazılır.

## 4. Yedekler

- Program her gün veritabanının tutarlı bir kopyasını `/data/backups/komsu-YYYY-AA-GG.sqlite` olarak alır, son 14 günü saklar.
- Fotoğraflar `/data/photos` klasöründedir.
- Sunucu bozulmalarına karşı Coolify'da **Storages** bölümündeki diskin düzenli olarak başka bir yere (S3 uyumlu depolama) kopyalanması önerilir.

## 5. Kontrol

- `https://atlas.ALANADI/api/health` → `{"ok":true}`
- `https://atlas.ALANADI/api/info` → firma adı
