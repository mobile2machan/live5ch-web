/**
 * IDXファイルライター
 * rep2と同じ形式でIDXファイルを作成・更新する
 */
const fs = require('fs');
const path = require('path');
const iconv = require('iconv-lite');
const { lockFile } = require('./fileLock');

/**
 * IDXファイルを書き込む
 * フォーマット: タイトル<>スレキー<>(空)<>既読レス数<>(空)<>ローカルレス数<>お気に入りフラグ<>(空)<>(空)<>サーバーレス数<>ホスト<>板名
 * @param {string} idxPath
 * @param {Object} data
 */
async function writeIdxFile(idxPath, data) {
  const dir = path.dirname(idxPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const fields = [
    data.title || '',
    data.key || '',
    '',                              // 空フィールド
    String(data.readCount || 0),
    '',                              // 空フィールド
    String(data.localCount || 0),
    data.isFavorite ? '1' : '',
    '',                              // 空フィールド
    '',                              // 空フィールド
    String(data.serverCount || 0),
    data.host || '',
    data.board || '',
  ];

  const line = fields.join('<>') + '\n';
  const buf = iconv.encode(line, 'Shift_JIS');

  const release = await lockFile(idxPath);
  try {
    fs.writeFileSync(idxPath, buf);
  } finally {
    await release();
  }
}

/**
 * IDXファイルの既読数のみを更新（既存ファイルを読み取り→更新）
 * @param {string} idxPath
 * @param {number} readCount
 * @param {number} serverCount
 */
async function updateIdxReadCount(idxPath, readCount, serverCount) {
  const { parseIdxFile } = require('./idxParser');
  const existing = parseIdxFile(idxPath);

  if (existing) {
    existing.readCount = readCount;
    existing.localCount = readCount;
    existing.serverCount = serverCount;
    await writeIdxFile(idxPath, existing);
  }
}

module.exports = { writeIdxFile, updateIdxReadCount };
