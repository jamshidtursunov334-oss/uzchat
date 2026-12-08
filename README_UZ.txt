# UzChat — Tanishuv & Chat Telegram Mini App (v7)

## Ishga tushirish
1. `npm install`
2. `npm start`

## v7 yangilanishlari:
- **Bepul obuna muddati:** 7 kundan **5 kunga** o'zgartirildi (`5 * 24 * 60 * 60 * 1000` ms).
- **Admin sidebar:** `position: fixed` overlay ko'rinishida ochiladi — matnlar siqilmaydi va sidebar ortida qoladi. Tugma `×` (`fa-xmark`) ga almashtirildi; yopish uchun faqat `×` ni bosish shart emas — boshqa joyga yoki tabga bosilsa ham yopiladi.
- **To'lovlar:** `payments` arrayida obyektlar saqlanadi, `POST /api/payments` va `GET /api/payments/user/:userId` hamda `payments_updated` socket hodisasi orqali darhol yangilanadi.
- **Xarita:** Leaflet + OpenStreetMap tayllari (dark rejimda `filter: invert(92%) hue-rotate(180deg)`), pastida **Barchasi / Ayollar / Erkaklar** kategoriya filtrlari.
- **Banner:** Rasm qo'shish (yuklash), ixcham o'lcham (`height: 154px`) va **har 3 soniyada** avtomatik almashish.
- **Joylashtirish:** Tepada **Sevimlilar** tugmasi va **Online** hisoblagichi, **5 kunlik bepul obuna** kartasi esa **Profil** sahifasida.
