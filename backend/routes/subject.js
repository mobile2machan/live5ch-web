/**
 * subject直接取得API（次スレ検索用バイパス）
 * rep2のキャッシュやウェイト制限を迂回し、最新のsubject.txtを5chから直接取得する
 */
const express = require('express');
const iconv = require('iconv-lite');
const path = require('path');
const { resolveHost } = require('../lib/hostResolver');
const { USER_AGENT } = require('../lib/constants');

const router = express.Router();

/**
 * GET /api/subject/raw/:board
 * 5chから最新のsubject.txtを直接取得してパースし、JSONで返す
 */
router.get('/raw/:board', async (req, res) => {
  const dataDir = req.app.get('dataDir');
  const board = req.params.board;
  const host = resolveHost(dataDir, board);

  if (!host) {
    return res.status(400).json({ error: 'ホスト名が解決できませんでした' });
  }

  const url = `https://${host}/${board}/subject.txt`;
  console.log(`次スレ検索バイパス: 5chからsubject.txtを直接取得 -> ${url}`);

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    const buf = Buffer.from(arrayBuffer);
    const text = iconv.decode(buf, 'Shift_JIS');
    const lines = text.split('\n').filter(line => line.trim() !== '');

    const threads = [];

    // パース
    for (const line of lines) {
      const parts = line.split('<>');
      if (parts.length < 2) continue;

      const key = parts[0].replace('.dat', '');
      const titleAndCount = parts[1];

      const match = titleAndCount.match(/^(.+?)\s*\((\d+)\)\s*$/);
      let title = titleAndCount;
      let count = 0;
      if (match) {
        title = match[1];
        count = parseInt(match[2], 10);
      }

      const createdAt = parseInt(key, 10);
      const now = Math.floor(Date.now() / 1000);
      const elapsed = now - createdAt;
      const ikioi = elapsed > 0 ? Math.round((count / elapsed) * 86400) : 0;

      threads.push({ key, title, count, createdAt, ikioi });
    }

    res.json({ board, host, threads });

  } catch (e) {
    console.error('subject.txtバイパス取得エラー:', e.message);
    res.status(502).json({ error: '5chからの次スレ取得に失敗しました: ' + e.message });
  }
});

module.exports = router;
