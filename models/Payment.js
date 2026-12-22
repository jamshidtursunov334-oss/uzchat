const mongoose = require('mongoose');

const PaymentSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  userId: { type: String, required: true, index: true },
  userName: { type: String, default: 'Foydalanuvchi' },
  userAvatar: { type: String, default: '' },
  plan: { type: String, default: 'monthly' },
  amount: { type: Number, default: 50000 },
  screenshot: { type: String, default: '' },
  note: { type: String, default: '' },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Payment', PaymentSchema);
