const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const multer = require('multer');
const { Server } = require('socket.io');

const User = require('./models/User.js');
const Message = require('./models/Message.js');
const Payment = require('./models/Payment.js');
const Banner = require('./models/Banner.js');
const AdminMessage = require('./models/AdminMessage.js');
const Setting = require('./models/Setting.js');

if (!MONGODB_URI) {
  console.error('MONGODB_URI is missing. Add it in Render > Environment.');
  process.exit(1);
}

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 15 * 1024 * 1024 });

const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI;

const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '.webm') || '.webm';
    cb(null, 'voice_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + ext);
  }
});
const upload = multer({ storage, limits: { fileSize: 15 * 1024 * 1024 } });

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use('/uploads', express.static(uploadsDir));
app.use(express.static(path.join(__dirname, 'public')));

// Optional TURN relay: configure these in Render environment variables for stronger NAT compatibility.
app.get('/api/rtc-config', (_req, res) => {
  const iceServers = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  if (process.env.TURN_URL && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL) {
    iceServers.push({ urls: process.env.TURN_URL.split(',').map(x => x.trim()), username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  }
  res.json({ iceServers });
});

const socketUserMap = new Map();
const rouletteQueue = new Map();
const roulettePairs = new Map();

function removeFromRoulette(socketId, notifyPeer = false) {
  rouletteQueue.delete(socketId);
  const peerId = roulettePairs.get(socketId);
  if (peerId) {
    roulettePairs.delete(socketId);
    roulettePairs.delete(peerId);
    if (notifyPeer) io.to(peerId).emit('roulette:peer-left');
  }
  return peerId;
}

async function ensureDefaults() {
  let setting = await Setting.findOne({ key: 'main' });
  if (!setting) {
    setting = await Setting.create({
      key: 'main',
      cardNumber: '8600 1234 5678 9010',
      cardHolder: 'ADMIN ISM FAMILIYA',
      themeColor: '#ec4899',
      prices: { daily: 5000, weekly: 15000, monthly: 50000 }
    });
  }
  const bannerCount = await Banner.countDocuments();
  if (bannerCount === 0) {
    await Banner.insertMany([
      {
        id: 'ban_default_1',
        title: 'UzChat’ga xush kelibsiz!',
        subtitle: 'Yangi tanishuvlar, jonli chat va xarita bir joyda.',
        badge: 'YANGI',
        image: ''
      },
      {
        id: 'ban_default_2',
        title: '5 kunlik bepul obuna',
        subtitle: 'Barcha chat va tanishuv funksiyalarini bepul sinab ko‘ring.',
        badge: 'BEPUL 5 KUN',
        image: ''
      }
    ]);
  }
  return setting;
}

async function getOnlineCount() {
  return await User.countDocuments({ isOnline: true });
}

app.post('/api/auth', async (req, res) => {
  try {
    const { id, name } = req.body || {};
    if (!id) return res.status(400).json({ error: 'User ID majburiy' });

    let user = await User.findOne({ id: String(id) });
    if (!user) {
      const now = Date.now();
      user = await User.create({
        id: String(id),
        name: name || 'Foydalanuvchi',
        trialEndsAt: now + 5 * 24 * 60 * 60 * 1000,
        subEndsAt: 0
      });
    } else if (name && (!user.name || user.name === 'Foydalanuvchi')) {
      user.name = name;
      await user.save();
    }

    const setting = await ensureDefaults();
    const banners = await Banner.find().sort({ createdAt: -1 });
    const onlineCount = await getOnlineCount();

    res.json({
      user,
      banners,
      settings: setting,
      onlineCount
    });
  } catch (err) {
    console.error('Auth error:', err);
    res.status(500).json({ error: 'Server xatoligi' });
  }
});

app.get('/api/users', async (_req, res) => {
  try {
    const users = await User.find().sort({ isOnline: -1, lastSeen: -1 });
    const banners = await Banner.find().sort({ createdAt: -1 });
    const setting = await Setting.findOne({ key: 'main' });
    const onlineCount = await getOnlineCount();
    res.json({
      users,
      banners,
      themeColor: setting ? setting.themeColor : '#ec4899',
      onlineCount
    });
  } catch (err) {
    console.error('Users error:', err);
    res.status(500).json({ error: 'Server xatoligi' });
  }
});

app.post('/api/profile', async (req, res) => {
  try {
    const { id, name, age, gender, city, hobby, bio, avatar, lat, lng } = req.body || {};
    if (!id) return res.status(400).json({ error: 'ID majburiy' });

    let user = await User.findOne({ id: String(id) });
    if (!user) {
      user = new User({ id: String(id) });
    }

    if (name !== undefined) user.name = String(name).trim();
    if (age !== undefined) user.age = String(age).trim();
    if (gender !== undefined) user.gender = gender === 'male' ? 'male' : 'female';
    if (city !== undefined) user.city = String(city).trim();
    if (hobby !== undefined) user.hobby = String(hobby).trim();
    if (bio !== undefined) user.bio = String(bio).trim();
    if (avatar !== undefined) user.avatar = avatar;
    if (typeof lat === 'number' && !Number.isNaN(lat)) user.lat = lat;
    if (typeof lng === 'number' && !Number.isNaN(lng)) user.lng = lng;

    user.isProfileComplete = Boolean(user.name && user.age && user.hobby && user.avatar);
    user.lastSeen = new Date();
    await user.save();

    io.emit('online_users');
    res.json({ success: true, user });
  } catch (err) {
    console.error('Profile error:', err);
    res.status(500).json({ error: 'Profilni saqlashda xatolik' });
  }
});

app.post('/api/favorites/toggle', async (req, res) => {
  try {
    const { userId, targetId } = req.body || {};
    const user = await User.findOne({ id: String(userId) });
    if (!user) return res.status(404).json({ error: 'Foydalanuvchi topilmadi' });

    const tid = String(targetId);
    const exists = user.favorites.includes(tid);
    if (exists) {
      user.favorites = user.favorites.filter(x => x !== tid);
    } else {
      user.favorites.push(tid);
    }
    await user.save();
    res.json({ success: true, favorites: user.favorites });
  } catch (err) {
    console.error('Favorites error:', err);
    res.status(500).json({ error: 'Server xatoligi' });
  }
});

app.get('/api/messages/:userId', async (req, res) => {
  try {
    const uid = String(req.params.userId);
    const messages = await Message.find({
      $or: [{ from: uid }, { to: uid }]
    }).sort({ createdAt: 1 });
    res.json({ messages });
  } catch (err) {
    console.error('Messages fetch error:', err);
    res.status(500).json({ error: 'Server xatoligi' });
  }
});

app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Fayl yuklanmadi' });
  res.json({ url: '/uploads/' + req.file.filename });
});

app.post('/api/admin-messages', async (req, res) => {
  try {
    const { userId, message } = req.body || {};
    if (!userId || !message) return res.status(400).json({ error: 'Ma’lumot to‘liq emas' });

    const user = await User.findOne({ id: String(userId) });
    const doc = await AdminMessage.create({
      id: 'amsg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      userId: String(userId),
      userName: user ? user.name : 'Foydalanuvchi',
      message: String(message).trim()
    });
    res.json({ success: true, message: doc });
  } catch (err) {
    console.error('Admin message error:', err);
    res.status(500).json({ error: 'Server xatoligi' });
  }
});

app.post('/api/payments', async (req, res) => {
  try {
    const { userId, plan, amount, screenshot, note } = req.body || {};
    if (!userId || !screenshot) return res.status(400).json({ error: 'Chek skrinshoti majburiy' });

    const user = await User.findOne({ id: String(userId) });
    const payment = await Payment.create({
      id: 'pay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      userId: String(userId),
      userName: user ? user.name : 'Foydalanuvchi',
      userAvatar: user ? user.avatar : '',
      plan: plan || 'monthly',
      amount: Number(amount) || 50000,
      screenshot,
      note: note || '',
      status: 'pending'
    });

    io.emit('payments_updated');
    res.json({ success: true, payment });
  } catch (err) {
    console.error('Payment create error:', err);
    res.status(500).json({ error: 'To‘lovni yuborishda xatolik' });
  }
});

app.get('/api/payments/user/:userId', async (req, res) => {
  try {
    const payments = await Payment.find({ userId: String(req.params.userId) }).sort({ createdAt: -1 });
    res.json({ payments });
  } catch (err) {
    console.error('User payments error:', err);
    res.status(500).json({ error: 'Server xatoligi' });
  }
});

app.post('/api/admin/login', (req, res) => {
  const { login, password } = req.body || {};
  const validLogin = process.env.ADMIN_LOGIN || 'admin';
  const validPass = process.env.ADMIN_PASS || 'admin123';
  if (login === validLogin && password === validPass) {
    return res.json({ success: true });
  }
  return res.status(401).json({ success: false, message: 'Login yoki parol noto‘g‘ri!' });
});

app.get('/api/admin/dashboard', async (_req, res) => {
  try {
    const users = await User.find().sort({ createdAt: -1 });
    const payments = await Payment.find().sort({ createdAt: -1 });
    const banners = await Banner.find().sort({ createdAt: -1 });
    const adminMessages = await AdminMessage.find().sort({ createdAt: -1 });
    const settings = await ensureDefaults();
    const onlineCount = await getOnlineCount();

    const totalChats = await Message.countDocuments();
    const totalRevenue = payments
      .filter(p => p.status === 'approved')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    res.json({
      onlineCount,
      totalUsers: users.length,
      totalChats,
      totalRevenue,
      settings,
      payments,
      banners,
      adminMessages,
      users
    });
  } catch (err) {
    console.error('Admin dashboard error:', err);
    res.status(500).json({ error: 'Server xatoligi' });
  }
});

app.post('/api/admin/payments/:id/approve', async (req, res) => {
  try {
    const payment = await Payment.findOne({ id: String(req.params.id) });
    if (!payment) return res.status(404).json({ error: 'To‘lov topilmadi' });

    payment.status = 'approved';
    await payment.save();

    const daysMap = { daily: 1, weekly: 7, monthly: 30 };
    const days = daysMap[payment.plan] || 30;
    const addMs = days * 24 * 60 * 60 * 1000;

    const user = await User.findOne({ id: String(payment.userId) });
    if (user) {
      const baseTime = Math.max(Date.now(), Number(user.subEndsAt || 0));
      user.subEndsAt = baseTime + addMs;
      await user.save();
    }

    io.emit('payments_updated');
    res.json({ success: true, payment });
  } catch (err) {
    console.error('Approve payment error:', err);
    res.status(500).json({ error: 'Server xatoligi' });
  }
});

app.post('/api/admin/banners', async (req, res) => {
  try {
    const { title, subtitle, badge, image } = req.body || {};
    if (!title) return res.status(400).json({ error: 'Sarlavha majburiy' });

    await Banner.create({
      id: 'ban_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      title: String(title).trim(),
      subtitle: String(subtitle || '').trim(),
      badge: String(badge || 'AKSIYA').trim(),
      image: image || ''
    });

    const banners = await Banner.find().sort({ createdAt: -1 });
    io.emit('banners_updated', banners);
    res.json({ success: true, banners });
  } catch (err) {
    console.error('Add banner error:', err);
    res.status(500).json({ error: 'Server xatoligi' });
  }
});

app.delete('/api/admin/banners/:id', async (req, res) => {
  try {
    await Banner.deleteOne({ id: String(req.params.id) });
    const banners = await Banner.find().sort({ createdAt: -1 });
    io.emit('banners_updated', banners);
    res.json({ success: true, banners });
  } catch (err) {
    console.error('Delete banner error:', err);
    res.status(500).json({ error: 'Server xatoligi' });
  }
});

app.delete('/api/admin/users/:id', async (req, res) => {
  try {
    const uid = String(req.params.id);
    await User.deleteOne({ id: uid });
    await Message.deleteMany({ $or: [{ from: uid }, { to: uid }] });
    io.emit('online_users');
    res.json({ success: true });
  } catch (err) {
    console.error('Delete user error:', err);
    res.status(500).json({ error: 'Server xatoligi' });
  }
});

app.post('/api/admin/settings', async (req, res) => {
  try {
    const { cardNumber, cardHolder, themeColor } = req.body || {};
    const setting = await ensureDefaults();
    if (cardNumber !== undefined) setting.cardNumber = String(cardNumber).trim();
    if (cardHolder !== undefined) setting.cardHolder = String(cardHolder).trim();
    if (themeColor !== undefined) setting.themeColor = String(themeColor).trim();
    await setting.save();

    io.emit('theme_updated', setting.themeColor);
    res.json({ success: true, settings: setting });
  } catch (err) {
    console.error('Settings error:', err);
    res.status(500).json({ error: 'Server xatoligi' });
  }
});

io.on('connection', (socket) => {
  socket.on('user_online', async (userId) => {
    if (!userId) return;
    const uid = String(userId);
    socketUserMap.set(socket.id, uid);
    try {
      await User.findOneAndUpdate(
        { id: uid },
        { $set: { isOnline: true, lastSeen: new Date() } },
        { upsert: true, new: true }
      );
      const count = await getOnlineCount();
      io.emit('online_count', count);
      io.emit('online_users');
    } catch (err) {
      console.error('user_online error:', err);
    }
  });

  socket.on('send_message', async (data) => {
    try {
      const { from, to, type, content, duration } = data || {};
      if (!from || !to || !content) return;

      const msg = await Message.create({
        id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        from: String(from),
        to: String(to),
        type: type || 'text',
        content,
        duration: duration || '',
        reactions: {}
      });

      io.emit('receive_message', msg);
    } catch (err) {
      console.error('send_message error:', err);
    }
  });

  socket.on('react_message', async ({ messageId, userId, emoji }) => {
    try {
      const msg = await Message.findOne({ id: String(messageId) });
      if (!msg) return;
      const rx = { ...(msg.reactions || {}) };
      if (rx[String(userId)] === emoji) {
        delete rx[String(userId)];
      } else {
        rx[String(userId)] = emoji;
      }
      msg.reactions = rx;
      msg.markModified('reactions');
      await msg.save();
      io.emit('message_updated', msg);
    } catch (err) {
      console.error('react_message error:', err);
    }
  });

  socket.on('delete_message', async ({ messageId }) => {
    try {
      await Message.deleteOne({ id: String(messageId) });
      io.emit('message_deleted', { messageId: String(messageId) });
    } catch (err) {
      console.error('delete_message error:', err);
    }
  });

  socket.on('call_signal', (data) => {
    if (!data || !data.to) return;
    const targetSocket = Array.from(socketUserMap.entries()).find(([, uid]) => uid === String(data.to));
    if (targetSocket) io.to(targetSocket[0]).emit('call_signal', { ...data, fromSocketId: socket.id });
  });

  // Random video matching: users are separated into under-18/adult cohorts.
  // The bot should verify age before opening the Mini App and keep the profile age accurate.
  socket.on('roulette:join', async ({ userId, province }) => {
    const uid = String(userId || socketUserMap.get(socket.id) || '');
    if (!uid || uid !== socketUserMap.get(socket.id)) return;
    try {
      const user = await User.findOne({ id: uid }).select('name age');
      const age = Number(user && user.age);
      if (!Number.isFinite(age) || age < 13 || age > 99) {
        socket.emit('roulette:error', 'Videochat uchun profilingizdagi yoshingizni bot orqali tasdiqlang.');
        return;
      }
      const ageGroup = age < 18 ? 'under18' : 'adult';
      removeFromRoulette(socket.id, false);
      const wantedProvince = String(province || 'all');
      let match = null;
      for (const [queuedId, queued] of rouletteQueue.entries()) {
        if (queuedId === socket.id || queued.ageGroup !== ageGroup) continue;
        if (queued.province !== 'all' && wantedProvince !== 'all' && queued.province !== wantedProvince) continue;
        match = [queuedId, queued];
        break;
      }
      if (!match) {
        rouletteQueue.set(socket.id, { userId: uid, name: (user && user.name) || 'Foydalanuvchi', province: wantedProvince, ageGroup });
        socket.emit('roulette:waiting');
        return;
      }
      const [peerId, peer] = match;
      rouletteQueue.delete(peerId);
      roulettePairs.set(socket.id, peerId);
      roulettePairs.set(peerId, socket.id);
      socket.emit('roulette:matched', { peerId, peerName: peer.name, initiator: true });
      io.to(peerId).emit('roulette:matched', { peerId: socket.id, peerName: (user && user.name) || 'Foydalanuvchi', initiator: false });
    } catch (err) {
      console.error('roulette join error:', err);
      socket.emit('roulette:error', 'Ulanishda xatolik. Qayta urinib ko‘ring.');
    }
  });

  socket.on('roulette:leave', () => { removeFromRoulette(socket.id, true); });
  socket.on('roulette:skip', ({ peerId } = {}) => {
    const actualPeer = roulettePairs.get(socket.id);
    if (actualPeer && (!peerId || peerId === actualPeer)) removeFromRoulette(socket.id, true);
  });
  socket.on('rtc:signal', ({ to, signal } = {}) => {
    if (!to || !signal || roulettePairs.get(socket.id) !== to) return;
    io.to(to).emit('rtc:signal', { from: socket.id, signal });
  });

  socket.on('disconnect', async () => {
    removeFromRoulette(socket.id, true);
    const uid = socketUserMap.get(socket.id);
    socketUserMap.delete(socket.id);
    if (!uid) return;

    const stillConnected = Array.from(socketUserMap.values()).includes(uid);
    if (!stillConnected) {
      try {
        await User.findOneAndUpdate(
          { id: uid },
          { $set: { isOnline: false, lastSeen: new Date() } }
        );
        const count = await getOnlineCount();
        io.emit('online_count', count);
        io.emit('online_users');
      } catch (err) {
        console.error('disconnect error:', err);
      }
    }
  });
});

mongoose.connect(MONGODB_URI)
  .then(async () => {
    console.log('MongoDB ulandi!');
    await ensureDefaults();
    server.listen(PORT, () => {
      console.log(`UzChat server http://localhost:${PORT} da ishlamoqda`);
    });
  })
  .catch((err) => {
    console.error('MongoDB ulanish xatoligi:', err);
    process.exit(1);
  });
