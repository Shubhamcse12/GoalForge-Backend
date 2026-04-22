/**
 * routes/leetcode.js
 *
 * All LeetCode-related API endpoints.
 *
 * Endpoints:
 *   GET  /api/leetcode/:username          → full profile + stats + streak
 *   GET  /api/leetcode/:username/recent   → last 20 submissions
 *   GET  /api/leetcode/:username/verify   → check if username exists
 *   GET  /api/leetcode/search?q=two+sum   → search problems by title/number ← NEW
 *   GET  /api/leetcode/cache/clear        → clear cache (dev use)
 */

const express   = require('express');
const fetch     = require('node-fetch');
const NodeCache = require('node-cache');

const router = express.Router();

const cache = new NodeCache({
  stdTTL:      parseInt(process.env.CACHE_TTL) || 300,
  checkperiod: 60,
});

const LEETCODE_GRAPHQL = 'https://leetcode.com/graphql';

// ── Helper: send GraphQL query to LeetCode ────────────────────
const queryLeetCode = async (query, variables = {}) => {
  const response = await fetch(LEETCODE_GRAPHQL, {
    method:  'POST',
    headers: {
      'Content-Type':  'application/json',
      'Referer':       'https://leetcode.com',
      'User-Agent':    'Mozilla/5.0 (compatible; GoalForge/1.0)',
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) throw new Error(`LeetCode returned HTTP ${response.status}`);

  const data = await response.json();
  if (data.errors) throw new Error(data.errors[0]?.message || 'LeetCode GraphQL error');

  return data.data;
};

// ── Helper: map LeetCode topic tags → your app's topic names ──
const TAG_TO_TOPIC = {
  'array':                      'Arrays',
  'linked-list':                'Linked Lists',
  'tree':                       'Trees',
  'binary-tree':                'Trees',
  'binary-search-tree':         'Trees',
  'graph':                      'Graphs',
  'dynamic-programming':        'Dynamic Programming',
  'sorting':                    'Sorting',
  'binary-search':              'Binary Search',
  'backtracking':               'Backtracking',
  'heap-priority-queue':        'Heaps',
  'trie':                       'Tries',
  'stack':                      'Stack / Queue',
  'queue':                      'Stack / Queue',
  'monotonic-stack':            'Stack / Queue',
  'hash-table':                 'Hashing',
  'string':                     'Strings',
  'greedy':                     'Greedy',
  'math':                       'Math',
  'two-pointers':               'Arrays',
  'sliding-window':             'Arrays',
  'prefix-sum':                 'Arrays',
  'matrix':                     'Arrays',
  'bit-manipulation':           'Math',
  'recursion':                  'Backtracking',
  'divide-and-conquer':         'Dynamic Programming',
};

const mapTopic = (topicTags = []) => {
  for (const tag of topicTags) {
    const mapped = TAG_TO_TOPIC[tag.slug];
    if (mapped) return mapped;
  }
  return 'Arrays'; // default fallback
};

// ── Helper: calculate streak ──────────────────────────────────
const calculateStreaks = (calendarJson) => {
  try {
    const calendar = JSON.parse(calendarJson || '{}');
    const activeDates = new Set(
      Object.keys(calendar)
        .filter(ts => calendar[ts] > 0)
        .map(ts => new Date(parseInt(ts) * 1000).toISOString().split('T')[0])
    );

    const totalActiveDays = activeDates.size;
    if (totalActiveDays === 0) return { currentStreak: 0, longestStreak: 0, totalActiveDays: 0 };

    const sorted = Array.from(activeDates).sort();
    let longestStreak = 1, tempStreak = 1;

    for (let i = 1; i < sorted.length; i++) {
      const diff = (new Date(sorted[i]) - new Date(sorted[i - 1])) / 86400000;
      if (diff === 1) { tempStreak++; longestStreak = Math.max(longestStreak, tempStreak); }
      else tempStreak = 1;
    }

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString().split('T')[0];
    const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];

    let currentStreak = 0;
    if (activeDates.has(todayStr) || activeDates.has(yesterdayStr)) {
      let checkDate = new Date(activeDates.has(todayStr) ? today : yesterday);
      while (true) {
        const s = checkDate.toISOString().split('T')[0];
        if (activeDates.has(s)) { currentStreak++; checkDate.setDate(checkDate.getDate() - 1); }
        else break;
      }
    }

    return { currentStreak, longestStreak, totalActiveDays };
  } catch (err) {
    return { currentStreak: 0, longestStreak: 0, totalActiveDays: 0 };
  }
};

// ── Helper: format submission list ───────────────────────────
const formatSubmissions = (list = []) =>
  list.map(s => ({
    title:     s.title,
    slug:      s.titleSlug,
    status:    s.statusDisplay,
    language:  s.lang,
    timestamp: new Date(parseInt(s.timestamp) * 1000).toISOString().split('T')[0],
    url:       `https://leetcode.com/problems/${s.titleSlug}/`,
  }));

// ─────────────────────────────────────────────────────────────
// ROUTE 0: GET /api/leetcode/search?q=two+sum&limit=8
// Search problems by title or problem number
// Returns: title, number, difficulty, topic, link
// ─────────────────────────────────────────────────────────────
router.get('/search', async (req, res) => {
  const q     = (req.query.q || '').trim();
  const limit = Math.min(parseInt(req.query.limit) || 8, 20);

  if (!q || q.length < 2) {
    return res.json({ problems: [] });
  }

  const cacheKey = `search_${q.toLowerCase()}_${limit}`;
  const cached   = cache.get(cacheKey);
  if (cached) return res.json({ problems: cached, cached: true });

  try {
    const query = `
      query searchProblems($query: String!, $limit: Int!) {
        problemsetQuestionList: questionList(
          categorySlug: ""
          limit: $limit
          skip: 0
          filters: { searchKeywords: $query }
        ) {
          questions: data {
            questionFrontendId
            title
            titleSlug
            difficulty
            topicTags {
              name
              slug
            }
            status
            isPaidOnly
          }
        }
      }
    `;

    const data = await queryLeetCode(query, { query: q, limit });
    const questions = data?.problemsetQuestionList?.questions || [];

    const problems = questions
      .filter(p => !p.isPaidOnly) // skip locked problems
      .map(p => ({
        id:         p.questionFrontendId,
        title:      p.title,
        slug:       p.titleSlug,
        difficulty: p.difficulty?.toLowerCase() || 'medium',
        topic:      mapTopic(p.topicTags),
        tags:       p.topicTags?.map(t => t.name) || [],
        link:       `https://leetcode.com/problems/${p.titleSlug}/`,
        number:     parseInt(p.questionFrontendId) || 0,
      }));

    // Cache search results for 10 minutes (problems don't change often)
    cache.set(cacheKey, problems, 600);

    return res.json({ problems, cached: false });

  } catch (err) {
    console.error('[Search] Error:', err.message);
    return res.status(500).json({ error: err.message, problems: [] });
  }
});

// ─────────────────────────────────────────────────────────────
// ROUTE: GET /api/leetcode/cache/clear  (must be before /:username)
// ─────────────────────────────────────────────────────────────
router.get('/cache/clear', (req, res) => {
  cache.flushAll();
  res.json({ message: 'Cache cleared', keys: 0 });
});

// ─────────────────────────────────────────────────────────────
// ROUTE 1: GET /api/leetcode/:username
// Full profile — stats + streak + recent submissions
// ─────────────────────────────────────────────────────────────
router.get('/:username', async (req, res) => {
  const { username } = req.params;
  const cacheKey     = `profile_${username.toLowerCase()}`;

  const cached = cache.get(cacheKey);
  if (cached) {
    console.log(`[Cache HIT] ${username}`);
    return res.json({ ...cached, cached: true });
  }

  try {
    console.log(`[Fetch] LeetCode profile for: ${username}`);

    const profileQuery = `
      query getUserProfile($username: String!) {
        matchedUser(username: $username) {
          username
          profile { realName ranking userAvatar reputation starRating }
          submitStats {
            acSubmissionNum { difficulty count submissions }
            totalSubmissionNum { difficulty count submissions }
          }
          badges { id displayName icon }
        }
      }
    `;

    const calendarQuery = `
      query getSubmissionCalendar($username: String!) {
        matchedUser(username: $username) { submissionCalendar }
      }
    `;

    const recentQuery = `
      query getRecentSubmissions($username: String!, $limit: Int!) {
        recentSubmissionList(username: $username, limit: $limit) {
          title titleSlug timestamp statusDisplay lang
        }
      }
    `;

    const [profileData, calendarData, recentData] = await Promise.all([
      queryLeetCode(profileQuery,  { username }),
      queryLeetCode(calendarQuery, { username }),
      queryLeetCode(recentQuery,   { username, limit: 20 }),
    ]);

    if (!profileData.matchedUser) {
      return res.status(404).json({
        error: 'User not found',
        message: `No LeetCode user found with username "${username}".`,
      });
    }

    const user    = profileData.matchedUser;
    const acStats = user.submitStats?.acSubmissionNum || [];
    const findCount = (diff) => acStats.find(s => s.difficulty === diff)?.count || 0;

    const streaks = calculateStreaks(calendarData.matchedUser?.submissionCalendar || '{}');

    const result = {
      username:   user.username,
      realName:   user.profile?.realName || '',
      avatar:     user.profile?.userAvatar || '',
      ranking:    user.profile?.ranking || 0,
      reputation: user.profile?.reputation || 0,
      solved: {
        total:  findCount('All'),
        easy:   findCount('Easy'),
        medium: findCount('Medium'),
        hard:   findCount('Hard'),
      },
      streaks: {
        current:    streaks.currentStreak,
        longest:    streaks.longestStreak,
        activeDays: streaks.totalActiveDays,
      },
      recentSubmissions: formatSubmissions(recentData.recentSubmissionList || []),
      badges:     user.badges?.slice(0, 5) || [],
      fetchedAt:  new Date().toISOString(),
      cached:     false,
    };

    cache.set(cacheKey, result);
    return res.json(result);

  } catch (err) {
    console.error(`[Error] Fetching ${username}:`, err.message);
    if (err.message.includes('429')) {
      return res.status(429).json({ error: 'Rate limited', message: 'Please wait a few minutes.' });
    }
    return res.status(500).json({ error: 'Fetch failed', message: err.message });
  }
});

// ─────────────────────────────────────────────────────────────
// ROUTE 2: GET /api/leetcode/:username/recent
// ─────────────────────────────────────────────────────────────
router.get('/:username/recent', async (req, res) => {
  const { username } = req.params;
  const limit        = parseInt(req.query.limit) || 10;
  const cacheKey     = `recent_${username.toLowerCase()}_${limit}`;

  const cached = cache.get(cacheKey);
  if (cached) return res.json({ submissions: cached, cached: true });

  try {
    const query = `
      query getRecentSubmissions($username: String!, $limit: Int!) {
        recentSubmissionList(username: $username, limit: $limit) {
          title titleSlug timestamp statusDisplay lang
        }
      }
    `;
    const data = await queryLeetCode(query, { username, limit });
    const submissions = formatSubmissions(data.recentSubmissionList || []);
    cache.set(cacheKey, submissions);
    return res.json({ submissions, cached: false });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────
// ROUTE 3: GET /api/leetcode/:username/verify
// ─────────────────────────────────────────────────────────────
router.get('/:username/verify', async (req, res) => {
  const { username } = req.params;
  try {
    const query = `
      query verifyUser($username: String!) {
        matchedUser(username: $username) { username }
      }
    `;
    const data = await queryLeetCode(query, { username });
    return res.json(data.matchedUser
      ? { exists: true, username: data.matchedUser.username }
      : { exists: false }
    );
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;