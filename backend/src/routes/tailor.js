const router = require('express').Router();
const { protect } = require('../middleware/auth');
const Resume = require('../models/Resume');
const Version = require('../models/TailoredResume');
const { callGemini } = require('../services/aiService');
const { sourceLines, buildPrompt, validate } = require('../services/tailorService');

router.use(protect);
const route = handler => (req, res, next) => handler(req, res).catch(next);
const owned = req => ({ _id: req.params.id, userId: req.user._id });
const validId = id => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);
const missing = res => res.status(404).json({ message: 'Resume or draft unavailable.' });
router.param('id', (req, res, next, id) => validId(id) ? next() : missing(res));

router.get('/', route(async (req, res) => {
  const versions = await Version.find({ userId: req.user._id })
    .select('jobRole company updatedAt').sort({ updatedAt: -1 }).lean();
  res.json(versions);
}));

// LaTeX stays in the browser. Only editable passages are sent for review.
router.post('/latex', route(async (req, res) => {
  const { lines, jobRole, jobDescription } = req.body || {};
  if (!Array.isArray(lines) || !lines.length || lines.length > 100 ||
      lines.some(line => typeof line !== 'string' || !line.trim() || line.length > 1200) ||
      lines.join(' ').length > 30000 || typeof jobRole !== 'string' ||
      jobRole.trim().length < 2 || jobRole.length > 120 ||
      typeof jobDescription !== 'string' || jobDescription.trim().length < 40 ||
      jobDescription.length > 15000) {
    return res.status(400).json({ message: 'Check the role, description and selected passages (maximum 100, 30,000 characters total).' });
  }
  const prompt = 'Keep each [[number]] marker exactly once in its original order. ' +
    'These mark protected formatted phrases. Retain their meaning and keep the rewrite close to the original length. ' +
    buildPrompt(lines, jobRole, jobDescription);
  try {
    res.json(validate(await callGemini(prompt), lines, jobDescription));
  } catch {
    res.status(502).json({ message: 'Could not generate suggestions. Retry with fewer passages.' });
  }
}));

router.post('/', route(async (req, res) => {
  const { resumeId, jobRole, jobDescription, company = '' } = req.body || {};
  if (!validId(resumeId) || typeof jobRole !== 'string' || jobRole.trim().length < 2 ||
      jobRole.length > 120 || typeof company !== 'string' || company.length > 120 ||
      typeof jobDescription !== 'string' || jobDescription.trim().length < 40 || jobDescription.length > 15000) {
    return res.status(400).json({ message: 'Select a resume, role and a description of 40–15,000 characters.' });
  }
  const userId = req.user._id;
  const source = await Resume.findOne({ _id: resumeId, userId });
  if (!source) return missing(res);
  const lines = sourceLines(source.parsedText || '');
  const draft = lines.join('\n');
  if (!draft || draft.length > 30000) {
    return res.status(400).json({ message: 'Use a text PDF with up to 30,000 characters.' });
  }
  let result;
  try {
    result = validate(await callGemini(buildPrompt(lines, jobRole, jobDescription)), lines, jobDescription);
  } catch {
    return res.status(502).json({ message: 'Could not generate a valid draft. Please retry.' });
  }
  if (!await Resume.exists({ _id: resumeId, userId })) return missing(res);
  const version = await Version.create({ userId, resumeId, jobRole, company, jobDescription, draft, ...result });
  res.status(201).json({ ...version.toObject(), lines });
}));

router.get('/:id', route(async (req, res) => {
  const version = await Version.findOne(owned(req)).lean();
  if (!version) return missing(res);
  const source = await Resume.findOne({ _id: version.resumeId, userId: req.user._id });
  if (!source) return missing(res);
  res.json({ ...version, lines: sourceLines(source.parsedText) });
}));

router.patch('/:id', route(async (req, res) => {
  const { draft, revision } = req.body || {};
  if (typeof draft !== 'string' || !draft.trim() || draft.length > 40000 || !Number.isInteger(revision)) {
    return res.status(400).json({ message: 'Enter a resume of up to 40,000 characters.' });
  }
  const version = await Version.findOneAndUpdate({ ...owned(req), __v: revision },
    { $set: { draft }, $inc: { __v: 1 } }, { new: true, runValidators: true });
  if (!version) return res.status(409).json({ message: 'Draft changed or deleted. Copy your edits before reopening.' });
  res.json(version);
}));

router.delete('/:id', route(async (req, res) => {
  await Version.deleteOne(owned(req));
  res.sendStatus(204);
}));

module.exports = router;
