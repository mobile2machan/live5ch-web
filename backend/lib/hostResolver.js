/**
 * ホスト名解決モジュール
 * rep2のキャッシュやprefファイルから板名（board）に対応するホスト名を解決する
 */
const fs = require('fs');
const path = require('path');
const iconv = require('iconv-lite');

function resolveHost(dataDir, board) {
  // 1. 最近見たスレ（p2_recent.idx）から探す
  try {
    const recentPath = path.join(dataDir, 'pref', 'p2_recent.idx');
    if (fs.existsSync(recentPath)) {
      const buf = fs.readFileSync(recentPath);
      const text = iconv.decode(buf, 'Shift_JIS');
      for (const line of text.split('\n')) {
        const parts = line.split('<>');
        if (parts.length >= 12 && parts[11].trim() === board && parts[10].trim()) {
          return parts[10].trim();
        }
      }
    }
  } catch (e) {}

  // 2. お気に入り板（p2_favita.brd）から探す
  // フォーマット: title<>url<>board<>...
  try {
    const favitaPath = path.join(dataDir, 'pref', 'p2_favita.brd');
    if (fs.existsSync(favitaPath)) {
      const buf = fs.readFileSync(favitaPath);
      const text = iconv.decode(buf, 'Shift_JIS');
      for (const line of text.split('\n')) {
        const parts = line.split('<>');
        if (parts.length >= 3 && parts[2].trim() === board) {
          const urlMatch = parts[1].match(/https?:\/\/([^\/]+)\//);
          if (urlMatch) return urlMatch[1];
        }
      }
    }
  } catch (e) {}

  // 3. キャッシュされたメニュー群（cache/*/bbsmenu.html.p2.brd）から探す
  try {
    const cacheDir = path.join(dataDir, 'cache');
    if (fs.existsSync(cacheDir)) {
      const dirs = fs.readdirSync(cacheDir, { withFileTypes: true });
      for (const d of dirs) {
        if (!d.isDirectory()) continue;
        const brdPath = path.join(cacheDir, d.name, 'bbsmenu.html.p2.brd');
        if (fs.existsSync(brdPath)) {
          const buf = fs.readFileSync(brdPath);
          const text = iconv.decode(buf, 'Shift_JIS');
          for (const line of text.split('\n')) {
            const parts = line.split('\t');
            // parts: [category, host, board, title]
            if (parts.length >= 3 && parts[2].trim() === board && parts[1].trim()) {
              return parts[1].trim();
            }
          }
        }
      }
    }
  } catch (e) {}

  // 4. フォールバック (実況・主要板のハードコード推測)
  if (board === 'livetbs') return 'sora.5ch.net'; // or .io based on current defaults, using well-known
  if (board === 'livecx') return 'sora.5ch.net';
  if (board === 'liveanb') return 'sora.5ch.net';
  if (board === 'livepx') return 'sora.5ch.net';
  if (board === 'livecx') return 'sora.5ch.net';
  if (board === 'news4vip') return 'mi.5ch.net';
  if (board === 'newsplus') return 'asahi.5ch.net';

  return null;
}

module.exports = { resolveHost };
