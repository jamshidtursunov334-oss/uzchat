const mongoose = require('mongoose');

const MessageSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  from: { type: String, required: true, index: true },
  to: { type: String, required: true, index: true },
  type: { type: String, enum: ['text', 'image', 'voice'], default: 'text' },
  content: { type: String, required: true },
  duration: { type: String, default: '' },
  reactions: { type: Object, default: {} },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Message', MessageSchema);
