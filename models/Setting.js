const mongoose = require('mongoose');

const SettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  cardNumber: { type: String, default: '8600 1234 5678 9010' },
  cardHolder: { type: String, default: 'ADMIN ISM FAMILIYA' },
  themeColor: { type: String, default: '#ec4899' },
  prices: {
    daily: { type: Number, default: 5000 },
    weekly: { type: Number, default: 15000 },
    monthly: { type: Number, default: 50000 }
  }
});

module.exports = mongoose.model('Setting', SettingSchema);
