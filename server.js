const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));
app.use(express.static(__dirname));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '') || '.webm';
    cb(null, Date.now() + '-' + Math.round(Math.random() * 1e6) + ext);
  }
});
const upload = multer({ storage });

const DB_FILE = path.join(__dirname, 'data.json');
const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

const defaultData = {
  settings: {
    adminLogin: process.env.ADMIN_LOGIN || 'admin',
    adminPassword: process.env.ADMIN_PASSWORD || '24001214',
    cardNumber: '8600 1234 5678 9010',
    cardHolder: 'ADMIN ISM FAMILIYA',
    themeColor: '#ec4899',
    prices: { daily: 5000, weekly: 15000, monthly: 50000 }
  },
  banners: [],
  users: {},
  messages: [],
  payments: [],
  adminMessages: [],
  stats: { totalRevenue: 0 }
};

function readDB() {
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(defaultData, null, 2));
    return JSON.parse(JSON.stringify(defaultData));
  }
  try {
    const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    return {
      settings: {
        ...defaultData.settings,
        ...(raw.settings || {}),
        prices: {
          ...defaultData.settings.prices,
          ...((raw.settings && raw.settings.prices) || {})
        }
      },
      banners: Array.isArray(raw.banners) ? raw.banners : [],
      users: raw.users || {},
      messages: Array.isArray(raw.messages) ? raw.messages : [],
      payments: Array.isArray(raw.payments) ? raw.payments : [],
      adminMessages: Array.isArray(raw.adminMessages) ? raw.adminMessages : [],
      stats: { totalRevenue: (raw.stats && Number(raw.stats.totalRevenue)) || 0 }
    };
  } catch (e) {
    return JSON.parse(JSON.stringify(defaultData));
  }
}

function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

const socketToUser = new Map();
function getOnlineUserIds() {
  return Array.from(new Set(socketToUser.values()));
}

io.on('connection', (socket) => {
  socket.emit('online_count', getOnlineUserIds().length);

  socket.on('user_online', (userId) => {
    if (!userId) return;
    socketToUser.set(socket.id, String(userId));
    io.emit('online_count', getOnlineUserIds().length);
    io.emit('online_users', getOnlineUserIds());
  });

  socket.on('send_message', (msg) => {
    if (!msg || !msg.from || !msg.to || !msg.content) return;
    const db = readDB();
    const sender = db.users[String(msg.from)];
    const now = Date.now();
    const activeSub = sender && (now < Number(sender.trialEndsAt || 0) || now < Number(sender.subEndsAt || 0));
    if (!activeSub) {
      socket.emit('account_locked', { message: '5 kunlik bepul muddat tugagan. Akkaunt bloklangan.' });
      return;
    }

    const newMsg = {
      id: Date.now().toString() + '_' + Math.random().toString(36).slice(2, 7),
      from: String(msg.from),
      to: String(msg.to),
      type: msg.type || 'text',
      content: msg.content,
      duration: msg.duration || '',
      reactions: {},
      createdAt: new Date().toISOString()
    };
    db.messages.push(newMsg);
    writeDB(db);
    io.emit('receive_message', newMsg);
  });

  socket.on('react_message', ({ messageId, userId, emoji }) => {
    if (!messageId || !userId || !emoji) return;
    const db = readDB();
    const m = db.messages.find(x => x.id === messageId);
    if (!m) return;
    if (!m.reactions || typeof m.reactions !== 'object') m.reactions = {};
    if (m.reactions[String(userId)] === emoji) {
      delete m.reactions[String(userId)];
    } else {
      m.reactions[String(userId)] = emoji;
    }
    writeDB(db);
    io.emit('message_updated', m);
  });

  socket.on('delete_message', ({ messageId }) => {
    if (!messageId) return;
    const db = readDB();
    db.messages = db.messages.filter(x => x.id !== messageId);
    writeDB(db);
    io.emit('message_deleted', { messageId });
  });

  socket.on('call_signal', (data) => {
    if (!data || !data.to) return;
    io.emit('call_signal', data);
  });

  socket.on('disconnect', () => {
    socketToUser.delete(socket.id);
    io.emit('online_count', getOnlineUserIds().length);
    io.emit('online_users', getOnlineUserIds());
  });
});

app.post('/api/auth', (req, res) => {
  const { id, name } = req.body || {};
  if (!id) return res.status(400).json({ error: 'ID majburiy' });
  const db = readDB();
  const uid = String(id);
  if (!db.users[uid]) {
    db.users[uid] = {
      id: uid,
      name: (name || 'Foydalanuvchi').trim(),
      age: '',
      gender: 'female',
      city: '',
      hobby: '',
      bio: '',
      avatar: '',
      lat: 41.0011 + (Math.random() - 0.5) * 0.015,
      lng: 71.6683 + (Math.random() - 0.5) * 0.015,
      favorites: [],
      isProfileComplete: false,
      trialEndsAt: Date.now() + FIVE_DAYS_MS,
      subEndsAt: 0,
      createdAt: new Date().toISOString()
    };
    writeDB(db);
  }
  const u = db.users[uid];
  if (!Array.isArray(u.favorites)) u.favorites = [];
  u.isProfileComplete = Boolean(u.name && u.age && u.hobby && u.avatar);
  writeDB(db);

  res.json({
    user: u,
    banners: db.banners,
    settings: {
      cardNumber: db.settings.cardNumber,
      cardHolder: db.settings.cardHolder,
      themeColor: db.settings.themeColor || '#ec4899',
      prices: db.settings.prices
    },
    onlineCount: getOnlineUserIds().length
  });
});

app.post('/api/profile', (req, res) => {
  const { id, name, age, gender, city, hobby, bio, avatar, lat, lng } = req.body || {};
  const db = readDB();
  const uid = String(id || '');
  if (!uid) return res.status(400).json({ error: 'User ID yo‘q' });

  if (!db.users[uid]) {
    db.users[uid] = {
      id: uid,
      name: 'Foydalanuvchi',
      age: '',
      gender: 'female',
      city: '',
      hobby: '',
      bio: '',
      avatar: '',
      lat: 41.0011,
      lng: 71.6683,
      favorites: [],
      isProfileComplete: false,
      trialEndsAt: Date.now() + FIVE_DAYS_MS,
      subEndsAt: 0,
      createdAt: new Date().toISOString()
    };
  }

  const u = db.users[uid];
  if (name !== undefined) u.name = String(name).trim();
  if (age !== undefined) u.age = String(age).trim();
  if (gender !== undefined) u.gender = ['male', 'female'].includes(gender) ? gender : 'female';
  if (city !== undefined) u.city = String(city).trim();
  if (hobby !== undefined) u.hobby = String(hobby).trim();
  if (bio !== undefined) u.bio = String(bio).trim();
  if (avatar !== undefined) u.avatar = String(avatar).trim();
  if (typeof lat === 'number' && !Number.isNaN(lat)) u.lat = lat;
  if (typeof lng === 'number' && !Number.isNaN(lng)) u.lng = lng;
  if (!Array.isArray(u.favorites)) u.favorites = [];

  u.isProfileComplete = Boolean(u.name && u.age && u.hobby && u.avatar);
  writeDB(db);
  res.json({ success: true, user: u });
});

app.post('/api/favorites/toggle', (req, res) => {
  const { userId, targetId } = req.body || {};
  const db = readDB();
  const uid = String(userId || '');
  const tid = String(targetId || '');
  if (!db.users[uid] || !tid) return res.status(400).json({ error: 'Ma’lumot xato' });

  const u = db.users[uid];
  if (!Array.isArray(u.favorites)) u.favorites = [];
  const idx = u.favorites.indexOf(tid);
  let added = false;
  if (idx === -1) {
    u.favorites.push(tid);
    added = true;
  } else {
    u.favorites.splice(idx, 1);
    added = false;
  }
  writeDB(db);
  res.json({ success: true, added, favorites: u.favorites });
});

app.get('/api/users', (req, res) => {
  const db = readDB();
  const onlineIds = getOnlineUserIds();
  const users = Object.values(db.users).map(u => ({
    ...u,
    gender: u.gender || 'female',
    favorites: Array.isArray(u.favorites) ? u.favorites : [],
    isProfileComplete: Boolean(u.name && u.age && u.hobby && u.avatar),
    isOnline: onlineIds.includes(String(u.id)) || Boolean(u.isDemo)
  }));
  res.json({
    users,
    banners: db.banners,
    themeColor: db.settings.themeColor || '#ec4899',
    onlineCount: Math.max(onlineIds.length, 1)
  });
});

app.get('/api/messages/:userId', (req, res) => {
  const db = readDB();
  const uid = String(req.params.userId);
  const messages = db.messages.filter(m => String(m.from) === uid || String(m.to) === uid);
  res.json({ messages });
});

app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Fayl yuklanmadi' });
  res.json({ url: `/uploads/${req.file.filename}` });
});

app.post('/api/admin-messages', (req, res) => {
  const { userId, message } = req.body || {};
  if (!userId || !message || !String(message).trim()) {
    return res.status(400).json({ error: 'Xabar matnini kiriting!' });
  }
  const db = readDB();
  const uid = String(userId);
  const user = db.users[uid];
  const item = {
    id: Date.now().toString() + '_' + Math.random().toString(36).slice(2, 6),
    userId: uid,
    userName: user ? user.name : 'Foydalanuvchi',
    userAvatar: user ? user.avatar : '',
    message: String(message).trim(),
    createdAt: new Date().toISOString()
  };
  db.adminMessages.unshift(item);
  writeDB(db);
  res.json({ success: true, item });
});

app.post('/api/payments', (req, res) => {
  const { userId, plan, amount, screenshot, note } = req.body || {};
  if (!userId || !screenshot) {
    return res.status(400).json({ error: 'To‘lov cheki skrinshotini yuklang!' });
  }
  const db = readDB();
  const uid = String(userId);
  const user = db.users[uid];
  const validPlan = ['daily', 'weekly', 'monthly'].includes(plan) ? plan : 'monthly';
  const planAmount = Number(amount) || db.settings.prices[validPlan] || 50000;

  const payment = {
    id: Date.now().toString() + '_' + Math.random().toString(36).slice(2, 6),
    userId: uid,
    userName: (user && user.name) || 'Foydalanuvchi',
    userAvatar: (user && user.avatar) || '',
    plan: validPlan,
    amount: planAmount,
    screenshot: String(screenshot),
    note: String(note || '').trim(),
    status: 'pending',
    createdAt: new Date().toISOString()
  };
  if (!Array.isArray(db.payments)) db.payments = [];
  db.payments.unshift(payment);
  writeDB(db);
  io.emit('payments_updated', db.payments);
  res.json({ success: true, payment });
});

app.get('/api/payments/user/:userId', (req, res) => {
  const db = readDB();
  const uid = String(req.params.userId);
  const list = Array.isArray(db.payments) ? db.payments.filter(p => String(p.userId) === uid) : [];
  res.json({ payments: list });
});

// ================= ADMIN API =================
app.post('/api/admin/login', (req, res) => {
  const { login, password } = req.body || {};
  const db = readDB();
  const validLogin = String(db.settings.adminLogin || 'admin').trim();
  const validPass = String(db.settings.adminPassword || '24001214').trim();
  if (String(login || '').trim() === validLogin && String(password || '').trim() === validPass) {
    return res.json({ success: true });
  }
  return res.status(401).json({ success: false, message: 'Login yoki parol noto‘g‘ri!' });
});

app.get('/api/admin/dashboard', (req, res) => {
  const db = readDB();
  const chatPairs = new Set(
    db.messages.map(m => [String(m.from), String(m.to)].sort().join('__'))
  );
  res.json({
    onlineCount: getOnlineUserIds().length,
    totalUsers: Object.keys(db.users).length,
    totalChats: chatPairs.size,
    totalMessages: db.messages.length,
    totalRevenue: db.stats.totalRevenue || 0,
    payments: Array.isArray(db.payments) ? db.payments : [],
    banners: db.banners,
    adminMessages: db.adminMessages,
    settings: {
      cardNumber: db.settings.cardNumber,
      cardHolder: db.settings.cardHolder,
      themeColor: db.settings.themeColor || '#ec4899',
      prices: db.settings.prices
    },
    users: Object.values(db.users)
  });
});

app.post('/api/admin/settings', (req, res) => {
  const { cardNumber, cardHolder, themeColor, daily, weekly, monthly } = req.body || {};
  const db = readDB();
  if (cardNumber !== undefined) db.settings.cardNumber = String(cardNumber).trim();
  if (cardHolder !== undefined) db.settings.cardHolder = String(cardHolder).trim();
  if (themeColor !== undefined) db.settings.themeColor = String(themeColor).trim();
  if (daily !== undefined && Number(daily) > 0) db.settings.prices.daily = Number(daily);
  if (weekly !== undefined && Number(weekly) > 0) db.settings.prices.weekly = Number(weekly);
  if (monthly !== undefined && Number(monthly) > 0) db.settings.prices.monthly = Number(monthly);
  writeDB(db);
  io.emit('theme_updated', db.settings.themeColor);
  res.json({ success: true, settings: db.settings });
});

app.post('/api/admin/banners', (req, res) => {
  const { title, subtitle, badge, image } = req.body || {};
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: 'Banner sarlavhasi kerak' });
  }
  const db = readDB();
  const b = {
    id: 'b_' + Date.now().toString(36),
    title: String(title).trim(),
    subtitle: String(subtitle || '').trim(),
    badge: String(badge || 'AKSIYA').trim(),
    image: String(image || '').trim()
  };
  db.banners.unshift(b);
  writeDB(db);
  io.emit('banners_updated', db.banners);
  res.json({ success: true, banners: db.banners });
});

app.delete('/api/admin/banners/:id', (req, res) => {
  const db = readDB();
  db.banners = db.banners.filter(b => b.id !== req.params.id);
  writeDB(db);
  io.emit('banners_updated', db.banners);
  res.json({ success: true, banners: db.banners });
});

app.post('/api/admin/payments/:id/approve', (req, res) => {
  const db = readDB();
  const payment = db.payments.find(p => p.id === req.params.id);
  if (!payment) return res.status(404).json({ error: 'To‘lov topilmadi' });
  if (payment.status === 'approved') return res.json({ success: true });

  payment.status = 'approved';
  db.stats.totalRevenue = (Number(db.stats.totalRevenue) || 0) + Number(payment.amount || 0);

  const user = db.users[payment.userId];
  if (user) {
    const days = payment.plan === 'daily' ? 1 : payment.plan === 'weekly' ? 7 : 30;
    const base = Math.max(Date.now(), Number(user.subEndsAt || 0), Number(user.trialEndsAt || 0));
    user.subEndsAt = base + days * 24 * 60 * 60 * 1000;
  }
  writeDB(db);
  io.emit('payments_updated', db.payments);
  res.json({ success: true });
});

app.post('/api/admin/payments/:id/reject', (req, res) => {
  const db = readDB();
  const payment = db.payments.find(p => p.id === req.params.id);
  if (!payment) return res.status(404).json({ error: 'To‘lov topilmadi' });
  payment.status = 'rejected';
  writeDB(db);
  io.emit('payments_updated', db.payments);
  res.json({ success: true });
});

app.delete('/api/admin/users/:id', (req, res) => {
  const db = readDB();
  const targetId = String(req.params.id || '');
  if (!db.users[targetId]) {
    return res.status(404).json({ error: 'Foydalanuvchi topilmadi' });
  }
  delete db.users[targetId];
  db.messages = db.messages.filter(m => String(m.from) !== targetId && String(m.to) !== targetId);
  Object.values(db.users).forEach(u => {
    if (Array.isArray(u.favorites)) {
      u.favorites = u.favorites.filter(fid => String(fid) !== targetId);
    }
  });
  writeDB(db);
  io.emit('online_users', getOnlineUserIds());
  res.json({ success: true });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('UzChat Tanishuv Mini App v7 ishga tushdi:', PORT);
});
