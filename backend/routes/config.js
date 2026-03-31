/**
 * コンフィグ管理API
 * NGリストなどのユーザー設定を永続化する
 */
const express = require('express');
const path = require('path');
const fs = require('fs');

const router = express.Router();

/**
 * GET /api/config/ng
 * NGリストを取得
 */
router.get('/ng', (req, res) => {
  const dataDir = req.app.get('dataDir');
  const configPath = path.join(dataDir, 'pref', 'live5ch_ng.json');

  if (!fs.existsSync(configPath)) {
    return res.json({ ids: [], names: [], words: [] });
  }

  try {
    const data = fs.readFileSync(configPath, 'utf-8');
    res.json(JSON.parse(data));
  } catch (e) {
    console.error('NG設定読み込みエラー:', e.message);
    res.status(500).json({ error: '設定の読み込みに失敗しました' });
  }
});

/**
 * POST /api/config/ng
 * NGリストを保存
 */
router.post('/ng', (req, res) => {
  const dataDir = req.app.get('dataDir');
  const configPath = path.join(dataDir, 'pref', 'live5ch_ng.json');
  const { ids, names, words } = req.body;

  try {
    const dir = path.dirname(configPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const data = JSON.stringify({
      ids: ids || [],
      names: names || [],
      words: words || [],
    }, null, 2);

    fs.writeFileSync(configPath, data, 'utf-8');
    res.json({ success: true });
  } catch (e) {
    console.error('NG設定保存エラー:', e.message);
    res.status(500).json({ error: '設定の保存に失敗しました' });
  }
});

module.exports = router;
