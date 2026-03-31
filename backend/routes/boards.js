/**
 * 板一覧API
 * rep2-data 以下の bbsmenu.html.p2.brd キャッシュを読み込んで全板一覧をカテゴリー付きで返す
 * 万一キャッシュが存在しない場合は「過去に開いた板」一覧を代わりにする
 */
const express = require('express');
const fs = require('fs');
const path = require('path');
const iconv = require('iconv-lite');

const router = express.Router();

function getCachedBbsMenu(dataDir) {
  const cacheDir = path.join(dataDir, 'cache');
  if (!fs.existsSync(cacheDir)) return null;

  try {
    const dirs = fs.readdirSync(cacheDir, { withFileTypes: true });
    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      const brdPath = path.join(cacheDir, d.name, 'bbsmenu.html.p2.brd');
      if (fs.existsSync(brdPath)) {
        return brdPath;
      }
    }
  } catch (e) {
    console.warn('bbsmenu パス取得エラー:', e.message);
  }
  return null;
}

/**
 * GET /api/boards
 * 板一覧を返す（カテゴリごとにグループ化）
 */
router.get('/', (req, res) => {
  const dataDir = req.app.get('dataDir');
  const bbsMenuPath = getCachedBbsMenu(dataDir);
  const categories = [];

  if (bbsMenuPath) {
    try {
      const buf = fs.readFileSync(bbsMenuPath);
      const text = iconv.decode(buf, 'Shift_JIS');
      
      let currentCategory = null;
      
      for (const line of text.split('\n')) {
        const parts = line.split('\t');
        
        // カテゴリ名行の場合: "ニュース\t0\r"など
        if (parts.length >= 2 && parts[1].trim() === '0') {
          const catName = parts[0].trim();
          if (catName) {
            currentCategory = { name: catName, boards: [] };
            categories.push(currentCategory);
          }
          continue;
        }

        // 板行の場合: "\thost.5ch.net\tnewsplus\tニュース速報+\r"など
        if (parts.length >= 4 && !parts[0].trim()) {
          const host = parts[1].trim();
          const id = parts[2].trim();
          const name = parts[3] ? parts[3].trim() : id;

          if (host && id && currentCategory) {
            currentCategory.boards.push({ id, name, host });
          }
        }
      }

      // 空のカテゴリを削除
      const validCategories = categories.filter(c => c.boards.length > 0);
      return res.json({ categories: validCategories });
    } catch (e) {
      console.error('bbsmenu パースエラー:', e.message);
    }
  }

  // フォールバック: キャッシュがない場合は取得済みディレクトリから読み取る
  const datDir = path.join(dataDir, 'dat', '2channel');
  const fallbackCategory = { name: '取得済み板', boards: [] };

  if (fs.existsSync(datDir)) {
    const entries = fs.readdirSync(datDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      
      const boardName = entry.name;
      let displayName = boardName;
      
      const settingPath = path.join(datDir, boardName, 'SETTING.TXT');
      if (fs.existsSync(settingPath)) {
        try {
          const buf = fs.readFileSync(settingPath);
          const text = iconv.decode(buf, 'Shift_JIS');
          const match = text.match(/^BBS_TITLE=(.+)$/m);
          if (match) displayName = match[1].trim();
        } catch (e) {}
      }
      
      fallbackCategory.boards.push({ id: boardName, name: displayName, host: '' });
    }
    fallbackCategory.boards.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  }
  
  if (fallbackCategory.boards.length > 0) {
    categories.push(fallbackCategory);
  }

  res.json({ categories });
});

module.exports = router;
