const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, default: 'Foydalanuvchi' },
  age: { type: String, default: '' },
  gender: { type: String, default: 'female' },
  city: { type: String, default: '' },
  hobby: { type: String, default: '' },
  bio: { type: String, default: '' },
  avatar: { type: String, default: '' },
  lat: { type: Number, default: 41.0011 },
  lng: { type: Number, default: 71.6683 },
  isOnline: { type: Boolean, default: false },
  lastSeen: { type: Date, default: Date.now },
  isProfileComplete: { type: Boolean, default: false },
  favorites: { type: [String], default: [] },
  trialEndsAt: { type: Number, default: () => Date.now() + 5 * 24 * 60 * 60 * 1000 },
  subEndsAt: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('User', UserSchema);
