# LoveHealth • Mehmet & Yaren

3 aylık kilo ve vücut sağlığı yarışması için geliştirilmiş, mobil öncelikli **PWA (Android & iOS uyumlu)** takip uygulaması.

## Özellikler
- **PIN Korumalı Canlı Bulut Senkronizasyonu:** 6 haneli özel PIN ile SHA-256 kasa anahtarı türetilir ve **Firebase Realtime Database** üzerinden iki telefon arasında ekstra ayar/token gerektirmeden anlık eşitlenir.
- **Ortak Rekabet Ana Sayfası:** 23 Aralık → 23 Mart geri sayımı, ortak yarış çubukları, önde olanda `⭐ Önde` rozeti, İlerleme % / Kilo grafiği ve günlük uyum özeti.
- **Kişisel Sayfalar (Mehmet & Yaren):**
  - **Zepp Life** tam metrik desteği (Vücut puanı, Vücut tipi, VKE, Vücut yağı %, Su %, Bazal metabolizma, Viseral yağ, Protein %, Kas kg, Kemik kütlesi kg).
  - **Türetilmiş Göstergeler:** Yağ kütlesi (kg), Yağsız kütle (LBM), Kas/Yağ oranı, Gerekli haftalık tempo, Tahmini bitiş tarihi, 7 günlük hareketli ortalama trend çizgisi.
  - Kişisel günlük Diyet / Spor check-in butonları, seri sayacı, yapılacaklar ve motivasyon notu.
- **Esnek Veri Girişi & Tablo:** Geçmiş tarihli kayıt ekleme, "Sadece Kilo" veya "Tüm Zepp Life" modu, "Öncekini Doldur" kolaylığı ve tüm kayıtları düzenleyip silebileceğiniz tablo ekranı.

## Local'de Çalıştırma
```bash
python -m http.server 8080
```
Tarayıcıda `http://localhost:8080` adresini açın.

## GitHub Pages'te Yayınlama
1. Bu klasörü GitHub'da bir repoya yükleyin (`git init`, `git add .`, `git commit -m "initial"`, `git push`).
2. **Settings → Pages → Deploy from a branch (`main` / `/(root)`)** seçin.
3. Android (Chrome → *Ana ekrana ekle*) ve iOS (Safari → *Paylaş → Ana Ekrana Ekle*) telefonlarınıza uygulama olarak kurun.
