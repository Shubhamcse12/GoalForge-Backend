# GoalForge Backend

Lightweight Express proxy for LeetCode GraphQL API.

## Setup (2 minutes)

```bash
cd goalforge-backend
npm install
npm run dev
```

Server starts at: http://localhost:3000

## Test it

```bash
# Health check
curl http://localhost:3000/health

# Fetch your LeetCode profile
curl http://localhost:3000/api/leetcode/YOUR_USERNAME

# Verify username exists
curl http://localhost:3000/api/leetcode/YOUR_USERNAME/verify

# Recent submissions
curl http://localhost:3000/api/leetcode/YOUR_USERNAME/recent
```

## For production (deploy free on Render.com)

1. Push this folder to GitHub
2. Go to render.com → New Web Service
3. Connect your repo
4. Build command: `npm install`
5. Start command: `npm start`
6. Done — free tier, always on

## Update app config

In GoalForge app, set your backend URL:
- Development: http://localhost:3000
- Production:  https://your-app.onrender.com
