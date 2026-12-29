# Kese

Kişisel bütçe, kart, borç ve birikim takibi. Kurulabilir web uygulaması (PWA): derleme adımı ve dış kütüphane yok. E-posta hesabı isteğe bağlıdır (Firebase ücretsiz plan); açılmazsa kayıtlar yalnızca cihazda durur.

## Yayınlama

Uygulama dosyalarında kişisel veri bulunmaz; kayıtlar yalnızca cihazda şifreli durur. **Yedek veya dışa aktarılan dosyaları depoya yüklemeyin.**

**GitHub Pages**
1. GitHub'da yeni bir depo açın (ücretsiz hesapta depo herkese açık olmalı).
2. Bu klasörün *içindekileri* depoya yükleyin.
3. Settings > Pages > "Deploy from a branch" > `main` ve `/ (root)` > Save.
4. Bir iki dakika sonra `https://KULLANICI.github.io/DEPO/` adresini açın.

**Cloudflare Pages**: Pages projesi oluşturup klasörü doğrudan yükleyin. Derleme komutu boş kalsın.

Adres seçimini baştan yapın: veriler adrese bağlıdır, adres değişirse yedek alıp yeni adreste geri yüklemeniz gerekir.

## Telefona kurulum

- **iPhone (Safari):** Paylaş > Ana Ekrana Ekle. PIN'i ve kayıtları **ana ekrandaki uygulamada** oluşturun; Safari sekmesinin deposu ayrı olabilir.
- **Android (Chrome):** Menü > Uygulamayı yükle.

İlk açılış internet ister, sonrası çevrimdışı çalışır.

## Güncelleme

1. Değişen dosyaları yükleyin.
2. `js/version.js` içindeki sürümü artırın. Artırmazsanız telefonlar eski sürümde kalır.
3. Uygulama "Yeni sürüm hazır" der. Kayıtlar IndexedDB'de durduğu için etkilenmez.

Veri yapısı değişirse `js/store.js` içindeki `VERSION` artırılır ve `migrate()` genişletilir.

## Geliştirme

    python3 -m http.server 8080   # http://localhost:8080
    npm test                      # Node 20+, hesaplama ve şifreleme testleri

| Dosya | Görev |
|---|---|
| `js/engine.js` | Tüm hesaplamalar (arayüzden bağımsız) |
| `js/store.js` | Şifreleme, IndexedDB, varsayılanlar, veri taşıma |
| `js/state.js` | Durum ve tek değişiklik kapısı (`commit`) |
| `js/forms.js` | Formlar ve işlemler |
| `js/views.js` | Ekranlar |
| `js/ui.js`, `js/charts.js` | Pencere, form, grafik |
| `js/io.js` | Excel, CSV, PDF, takvim, bildirim, fiyat |
| `sw.js` | Çevrimdışı çalışma |

Yeni bir `js` dosyası eklerseniz `sw.js` içindeki `FILES` listesine de yazın.

## Hesaplama kuralları

- **Ekstre** = devreden + faiz + vergi + harcama + taksit. Gerçek ekstre girilen ayda gerçek tutar kullanılır, tahmin karşılaştırma için kalır.
- **Faiz:** borcun tamamı ödenmezse, son ödeme gününde kalan tutara kesimden kesime gün sayısıyla işler (`oran / 30 × gün`). Asgarinin ödenmeyen kısmına son ödeme gününden sonra gecikme oranı uygulanır. KKDF ve BSMV faizin üzerine eklenir. Bankanın yöntemi farklı olabilir. Kart ayarından aylık sabit orana geçilebilir.
- **Toplam harcama:** "Toplamın içinde" kayıtlar yalnızca ayrıntıdır, "Toplama ekle" kayıtlar üstüne eklenir.
- **Nakit akışı** kart ödemesini, **harcama analizi** kart harcamasını sayar. İkisi hiçbir yerde toplanmaz. Transfer, varlık alım satımı ve kişisel borç ana parası gelir veya gider değildir.
- **Geciken** kişi, gider ve kredi ödemeleri cari ayın planına taşınır. Vadesi geçen ve kaydedilmeyen kart ödemesi yapılmamış sayılır, borç faiziyle devreder.
- **Kredi erken kapama:** çekilen tutar ve taksitlerden çözülen orana göre kalan taksitlerin bugünkü değeridir.

## Güvenlik ve sınırlar

- Veri AES-256-GCM ile şifrelenir; anahtar PIN'den PBKDF2-SHA256 (600.000 tur) ile korunur. Kısa sayısal PIN, cihaz verisi ele geçirilirse denenerek bulunabilir; harf ve rakam karışık uzun bir parola daha güvenlidir.
- Hesap: `js/config.js` içine Firebase web yapılandırması yazılır, `firestore.rules` yayınlanır. Boş bırakılırsa hesap özelliği görünmez. Şifre sıfırlanınca kayıtlar kaybolmasın diye hesaptaki kopya şifreyle kilitlenmez; Firebase projesinin sahibi teknik olarak okuyabilir.
- PIN isteğe bağlıdır. PIN'siz kullanımda anahtar tarayıcıda (dışa aktarılamaz biçimde) durur; telefonu açabilen kayıtları görebilir.
- PIN kurtarılamaz; hesabı olan yeniden giriş yapıp yeni PIN belirler. Gizli sekmede açılırsa tarayıcı kayıtları kapanınca siler. Tarayıcı verilerini silmek kayıtları da siler. Düzenli şifreli yedek alın.
- Excel, CSV, PDF ve takvim dosyaları şifresizdir.
- Sunucu olmadığı için uygulama kapalıyken bildirim garanti edilemez. Kesin hatırlatma için Ayarlar > Hatırlatma > Ödemeleri takvime ekle.
- "Fiyatları güncelle" yalnızca basıldığında open.er-api.com ve api.gold-api.com adreslerine bağlanır; kayıtlarınız gönderilmez.
- TCMB oran tablosu Aralık 2026 verisiyle gelir ve Ayarlar > Faiz oranları bölümünden elle güncellenir.

Yazı tipi: Hanken Grotesk (SIL OFL, `fonts/OFL.txt`).
