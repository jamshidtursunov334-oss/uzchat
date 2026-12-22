const mongoose = require('mongoose');

const AdminMessageSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  userId: { type: String, required: true },
  userName: { type: String, default: 'Foydalanuvchi' },
  message: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('AdminMessage', AdminMessageSchema);
