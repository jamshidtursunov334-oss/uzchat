# UzChat — MongoDB + Node.js + Socket.IO

Ushbu loyiha **UzChat** ilovasini **MongoDB Atlas** bilan to‘liq ishlaydigan holatga keltiradi.

## Loyiha tarkibi
- `server.js` — Express + Socket.IO + Mongoose ulanishi va barcha API marshrutlari
- `package.json` — kerakli kutubxonalar (`express`, `mongoose`, `multer`, `socket.io`)
- `.env.example` — muhit o‘zgaruvchilari namunasi
- `models/` — `User`, `Message`, `Payment`, `Banner`, `AdminMessage`, `Setting` sxemalari
- `public/index.html` — frontend interfeys

## Render yoki boshqa serverda ishga tushirish
1. Loyihani ZIP’dan chiqaring va GitHub repozitoriyasiga yuklang.
2. Render’da **Environment Variables** bo‘limiga quyidagilarni qo‘shing:
   - `MONGODB_URI` = `mongodb+srv://jamshidtursunov334_db_user:Zw0vW7oBBQdGPjQ1@cluster0.k9qlkgt.mongodb.net/uzchat?retryWrites=true&w=majority`
   - `ADMIN_LOGIN` = `admin` (ixtiyoriy, o‘zingiz xohlagan login)
   - `ADMIN_PASS` = `admin123` (ixtiyoriy, o‘zingiz xohlagan parol)
3. **MongoDB Atlas** -> **Network Access** -> `0.0.0.0/0` (Allow Access from Anywhere) ruxsatini yoqing.
4. **Build Command:** `npm install`
   **Start Command:** `node server.js`
