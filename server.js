/**
 * GoalForge Backend — server.js
 *
 * A lightweight Express proxy server.
 * React Native cannot call LeetCode GraphQL directly (CORS blocked).
 * This server sits in between:
 *
 *   GoalForge App → POST /api/leetcode/:username → LeetCode GraphQL
 *
 * Features:
 *   - 5-minute response caching (avoid hammering LeetCode)
 *   - CORS configured for React Native
 *   - Clean error messages back to the app
 *   - Health check endpoint
 */

require('dotenv').config();

const express    = require('express');
const cors       = require('cors');
const helmet     = require('helmet');
const leetcodeRoutes = require('./routes/leetcode');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── Middleware ────────────────────────────────────────────────
app.use(helmet());   // security headers
app.use(cors({
  origin:  process.env.ALLOWED_ORIGINS || '*',
  methods: ['GET', 'POST'],
}));
app.use(express.json());

// ── Request logger (simple) ───────────────────────────────────
app.use((req, res, next) => {
  const time = new Date().toISOString();
  console.log(`[${time}] ${req.method} ${req.url}`);
  next();
});

// ── Routes ────────────────────────────────────────────────────
app.use('/api/leetcode', leetcodeRoutes);

// ── Health check ──────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    status:    'ok',
    app:       'GoalForge Backend',
    version:   '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// ── 404 handler ───────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// ── Global error handler ──────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[Server Error]', err);
  res.status(500).json({ error: 'Internal server error', message: err.message });
});

// ── Start ─────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n⚡ GoalForge Backend running on http://localhost:${PORT}`);
  console.log(`   Health check: http://localhost:${PORT}/health`);
  console.log(`   LeetCode API: http://localhost:${PORT}/api/leetcode/:username\n`);
});
