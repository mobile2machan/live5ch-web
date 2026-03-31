/**
 * スレッド一覧API
 * subject.txtをパースしてスレ一覧を返す
 */
const express = require('express');
const path = require('path');
const fs = require('fs');
const { parseSubjectTxt } = require('../lib/subjectParser');
const { parseIdxFile } = require('../lib/idxParser');
const { resolveHost } = require('../lib/hostResolver');
const { USER_AGENT } = require('../lib/constants');

const router = express.Router();

/**
 * GET /api/threads/:board
 * 指定板のスレッド一覧を返す
 */
router.get('/:board', async (req, res) => {
  const dataDir = req.app.get('dataDir');
  const board = req.params.board;

  const boardDir = getBoardDir(dataDir, 'dat', resolveHost(dataDir, board), board);
  const subjectPath = path.join(boardDir, 'subject.txt');

  // 常に5chから直接取得して更新を試みる
  const host = resolveHost(dataDir, board);
  let fetchError = false;

  if (host) {
    try {
      if (!fs.existsSync(boardDir)) {
        fs.mkdirSync(boardDir, { recursive: true });
      }
      
      const url = `https://${host}/${board}/subject.txt`;
      // console.log(`subject.txt を直接取得して更新: ${url}`);
      
      const headers = { 'User-Agent': USER_AGENT };
      if (fs.existsSync(subjectPath)) {
        const stat = fs.statSync(subjectPath);
        headers['If-Modified-Since'] = stat.mtime.toUTCString();
      }
      
      const response = await fetch(url, { headers });

      if (response.status === 304) {
        // 変更なし
      } else {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        
        const arrayBuffer = await response.arrayBuffer();
        const buf = Buffer.from(arrayBuffer);
        fs.writeFileSync(subjectPath, buf); // Shift_JISのまま保存
        
        const lastModified = response.headers.get('last-modified');
        if (lastModified) {
          const mtime = new Date(lastModified);
          if (!isNaN(mtime.getTime())) {
            fs.utimesSync(subjectPath, new Date(), mtime);
          }
        }
      }
    } catch (e) {
      console.error('subject.txt直接取得エラー:', e.message);
      fetchError = true;
    }
  } else {
    fetchError = true;
  }

  if (fetchError && !fs.existsSync(subjectPath)) {
    return res.status(502).json({ error: 'スレッド一覧の取得に失敗しました（ホスト不明または通信エラー）' });
  }

  let threads = [];
  try {
    threads = parseSubjectTxt(subjectPath);
  } catch (e) {
    console.error('parseSubjectTxt error:', e);
    return res.status(500).json({ error: 'スレッド一覧の解析に失敗しました' });
  }

  // 各スレッドのIDX情報（既読数等）を付加
  for (const thread of threads) {
    const idxPath = resolveExistingThreadFilePath(dataDir, 'idx', host, board, thread.key, 'idx');
    const idx = parseIdxFile(idxPath);
    if (idx) {
      thread.readCount = idx.readCount;
      thread.localCount = idx.localCount;
      thread.serverCount = idx.serverCount;
      thread.isFavorite = idx.isFavorite;
    } else {
      thread.readCount = 0;
      thread.localCount = 0;
      thread.serverCount = 0;
      thread.isFavorite = false;
    }
    thread.hasNew = thread.count > thread.readCount;
  }

  // ソート: デフォルトは勢い順
  const sort = req.query.sort || 'ikioi';
  if (sort === 'ikioi') {
    threads.sort((a, b) => b.ikioi - a.ikioi);
  } else if (sort === 'new') {
    threads.sort((a, b) => b.createdAt - a.createdAt);
  } else if (sort === 'count') {
    threads.sort((a, b) => b.count - a.count);
  }

  res.json({ board, threads });
});

module.exports = router;
