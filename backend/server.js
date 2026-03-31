/**
 * Re:Live5ch バックエンドAPIサーバー
 * rep2のデータを直接読み取り、JSONで返すExpressサーバー
 */
const express = require('express');
const path = require('path');

const app = express();

// 設定
const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || '/ext/data';
const REP2_URL = process.env.REP2_URL || 'https://localhost:8443';
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend', 'dist');

app.set('dataDir', DATA_DIR);
app.set('rep2Url', REP2_URL);

// ミドルウェア
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// CORS（開発時）
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// APIルート
const boardsRouter = require('./routes/boards');
const threadsRouter = require('./routes/threads');
const postsRouter = require('./routes/posts');
const writeRouter = require('./routes/write');
const subjectRouter = require('./routes/subject');
const configRouter = require('./routes/config');

app.use('/api/boards', boardsRouter);
app.use('/api/threads', threadsRouter);
app.use('/api/posts', postsRouter);
app.use('/api/write', writeRouter);
app.use('/api/subject', subjectRouter);
app.use('/api/config', configRouter);

// フロントエンド静的ファイル
app.use(express.static(FRONTEND_DIR));

// SPA用フォールバック
app.get('*', (req, res) => {
  const indexPath = path.join(FRONTEND_DIR, 'index.html');
  if (require('fs').existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(404).json({ error: 'フロントエンドがビルドされていません' });
  }
});

// サーバー起動
app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  ┌──────────────────────────────────────┐`);
  console.log(`  │  Re:Live5ch サーバー起動              │`);
  console.log(`  │  ポート: ${PORT}                         │`);
  console.log(`  │  データ: ${DATA_DIR.substring(0, 25).padEnd(25)}│`);
  console.log(`  │  rep2:   ${REP2_URL.substring(0, 25).padEnd(25)}│`);
  console.log(`  └──────────────────────────────────────┘\n`);
});

module.exports = app;
