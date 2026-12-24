const mongoose = require('mongoose');
const { Schema } = mongoose;

const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  resumeId: { type: Schema.Types.ObjectId, ref: 'Resume', required: true, index: true },
  jobRole: { type: String, required: true, maxlength: 120 },
  company: { type: String, maxlength: 120 },
  jobDescription: { type: String, required: true, maxlength: 15000 },
  keywords: [String],
  suggestions: [{ line: Number, replacement: String, reason: String, _id: false }],
  draft: { type: String, required: true, maxlength: 40000 },
}, { timestamps: true });
schema.index({ userId: 1, updatedAt: -1 });

module.exports = mongoose.model('TailoredResume', schema);
