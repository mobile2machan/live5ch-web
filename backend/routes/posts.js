/**
 * レス取得API
 * DATファイルを直接読み込みスレッド内容をJSON返却
 * DATファイルが無い場合は5chから取得しrep2-dataに保存
 */
const express = require('express');
const path = require('path');
const fs = require('fs');
const { parseDatFile, getDatLineCount } = require('../lib/datParser');
const { writeDatFile, appendDatDataIfNeeded } = require('../lib/datWriter');
const { writeIdxFile } = require('../lib/idxWriter');
const { parseIdxFile } = require('../lib/idxParser');
const { updateLastmodify } = require('../lib/lastmodifyWriter');
const { resolveHost } = require('../lib/hostResolver');
const { getThreadFilePath, resolveExistingThreadFilePath, getBoardDir } = require('../lib/rep2Paths');
const { writeRecentThread } = require('../lib/recentWriter');
const { USER_AGENT } = require('../lib/constants');

const router = express.Router();

/**
 * GET /api/posts/:board/:key
 * スレッドのレス一覧を返す
 * クエリパラメータ:
 *   from=N - N番以降のレスのみ返却（差分取得）
 */
router.get('/:board/:key', async (req, res) => {
  const dataDir = req.app.get('dataDir');
  const { board, key } = req.params;
  const from = parseInt(req.query.from, 10) || 1;

  const datPath = resolveExistingThreadFilePath(dataDir, 'dat', resolveHost(dataDir, board, key), board, key, 'dat');

  // Cooldown logic: Don't hit 5ch if we just checked recently (e.g., 10 seconds)
  const COOLDOWN_MS = 10000;
  let shouldFetch = true;
  if (fs.existsSync(datPath)) {
    const stats = fs.statSync(datPath);
    const now = Date.now();
    if (now - stats.mtimeMs < COOLDOWN_MS) {
      shouldFetch = false;
    }
  }

  // 常に5chから差分または全件取得を試みる
  const host = resolveHost(dataDir, board, key);
  if (host && shouldFetch) {
    let existingSize = 0;
    if (fs.existsSync(datPath)) {
      existingSize = fs.statSync(datPath).size;
    }
    
    try {
      await fetchAndSaveDat(dataDir, host, board, key, existingSize);
    } catch (e) {
      if (e.message.includes('404')) {
        // DAT落ちまたはスレ終了の場合はログを抑制
        // console.log(`[INFO] スレ終了またはDAT落ち: ${board}/${key}`);
      } else {
        console.error(`スレ取得/更新エラー: ${board}/${key}`, e.message);
      }
      // 更新失敗しても、既存ファイルがあればフォールバックする
    }
  }

  let result = parseDatFile(datPath, from);

  if (!result) {
    return res.status(404).json({ error: 'スレッドが見つかりません' });
  }

  // IDXを更新（既読位置）
  try {
    const idxPath = resolveExistingThreadFilePath(dataDir, 'idx', host, board, key, 'idx');
    const existing = parseIdxFile(idxPath);
    if (existing) {
      // 既存IDXの既読数を更新
      existing.readCount = result.totalCount;
      existing.localCount = result.totalCount;
      existing.serverCount = result.totalCount;
      await writeIdxFile(idxPath, existing);
    } else {
      // 新規IDX作成
      await writeIdxFile(idxPath, {
        title: result.title,
        key: key,
        readCount: result.totalCount,
        localCount: result.totalCount,
        isFavorite: false,
        serverCount: result.totalCount,
        host: resolveHost(dataDir, board, key) || '',
        board: board,
      });
    }
  } catch (e) {
    console.error('IDX更新エラー:', e.message);
  }

  // lastmodify.txtを更新（Rep2互換のため）
  try {
    const boardDir = getBoardDir(dataDir, 'dat', host, board);
    const lastmodifyPath = path.join(boardDir, 'lastmodify.txt');
    const stats = fs.statSync(datPath);
    await updateLastmodify(lastmodifyPath, {
      key: key,
      title: result.title,
      count: result.totalCount,
      size: stats.size,
      mtime: stats.mtime,
    });
  } catch (e) {
    console.error('lastmodify更新エラー:', e.message);
  }

  try {
    if (host) {
      await writeRecentThread(dataDir, {
        title: result.title,
        key,
        readCount: result.totalCount,
        host,
        board,
      });
    }
  } catch (e) {
    console.error('recent write failed:', e.message);
  }

  res.json({
    board,
    key,
    host,
    title: result.title,
    totalCount: result.totalCount,
    posts: result.posts,
  });
});

/**
 * 5chからDATをダウンロード（差分または全件）しrep2-dataに保存
 */
async function fetchAndSaveDat(dataDir, host, board, key, existingSize = 0) {
  const url = `https://${host}/${board}/dat/${key}.dat`;
  const headers = { 'User-Agent': USER_AGENT };
  
  if (existingSize > 0) {
    // 差分取得を要求する際、5ch側の仕様上 bytes=${size - 1}- とする方が安全（あぼーん等でのズレ検知のため）な場合もあるが
    // 基本は単純追記のため bytes=${existingSize}- を指定する
    headers['Range'] = `bytes=${existingSize - 1}-`;
  }

  try {
    const response = await fetch(url, { headers });

    // 416 Requested Range Not Satisfiable の場合は新着レスなし（ファイル全体が取得済み）
    if (response.status === 416) {
      // console.log(`[DEBUG] 新着レスなし (416): ${key}`);
      return;
    }

    if (!response.ok && response.status !== 206) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    let datBuffer = Buffer.from(arrayBuffer);
    const datPath = getThreadFilePath(dataDir, 'dat', host, board, key, 'dat');

    if (response.status === 206 && existingSize > 0) {
      // 5chの差分応答の場合、最初の1バイトは既存ファイルの最後のバイト（改行コードの末尾や文字の末尾）と重複・置換チェックに使われることがある
      // 今回は単純な実装として bytes=${existingSize - 1}- でリクエストしたため先頭1バイトを取り除く（あるいはrep2流のパッチ処理）
      if (datBuffer.length > 0) {
        // 先頭1文字(重複取得した末尾バイト)を削除
        datBuffer = datBuffer.subarray(1);
      }
      
      if (datBuffer.length > 0) {
        await appendDatDataIfNeeded(datPath, datBuffer, existingSize);
        // console.log(`[DEBUG] DAT差分追記完了: ${datPath} (${datBuffer.length} bytes)`);
      }
    } else {
      // 200 OK の場合は全件取得（差分が効かなかった、または新規）
      await writeDatFile(datPath, datBuffer, false);
      // console.log(`[DEBUG] DAT(全件)保存完了: ${datPath}`);
    }
  } catch (e) {
    // console.error(`[ERROR] fetchAndSaveDat失敗 (${url}):`, e);
    throw e;
  }
}

module.exports = router;
