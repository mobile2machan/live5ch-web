/**
 * lastmodify.txtライター
 * rep2形式のlastmodify.txtを更新する
 */
const fs = require('fs');
const path = require('path');
const iconv = require('iconv-lite');
const { lockFile } = require('./fileLock');

/**
 * lastmodify.txt を更新する
 * @param {string} lastmodifyPath - lastmodify.txtのパス
 * @param {Object} threadData - { key, title, count, size, mtime }
 */
async function updateLastmodify(lastmodifyPath, threadData) {
  const dir = path.dirname(lastmodifyPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const release = await lockFile(lastmodifyPath);
  try {
    let lines = [];
    if (fs.existsSync(lastmodifyPath)) {
      const buf = fs.readFileSync(lastmodifyPath);
      const text = iconv.decode(buf, 'Shift_JIS');
      lines = text.split('\n').filter(l => l.trim() !== '');
    }

    const datFile = `${threadData.key}.dat`;
    const mtime = threadData.mtime || new Date();
    const unixTime = Math.floor(mtime.getTime() / 1000);
    // 日時フォーマット: 2026/03/16(Mon) 22:03:36
    const dateStr = formatDate(mtime);

    // 新しい行の作成
    // フォーマット: {key}.dat<>タイトル<>レス数<>サイズ<>パーミッション<>UNIX時刻<>日時<>----<>
    const newLine = `${datFile}<>${threadData.title}<>${threadData.count}<>${threadData.size}<>0666<>${unixTime}<>${dateStr}<>----<>`;

    let found = false;
    const newLines = lines.map(line => {
      if (line.startsWith(`${datFile}<>`)) {
        found = true;
        return newLine;
      }
      return line;
    });

    if (!found) {
      // 既存にない場合は先頭に追加（Rep2の挙動に近い）
      newLines.unshift(newLine);
    }

    // 最大件数制限（例: 500件）
    const MAX_ENTRIES = 500;
    const finalLines = newLines.slice(0, MAX_ENTRIES);

    // 書き込み
    const outputText = finalLines.join('\n') + '\n';
    const outputBuf = iconv.encode(outputText, 'Shift_JIS');
    fs.writeFileSync(lastmodifyPath, outputBuf);

  } finally {
    await release();
  }
}

/**
 * Dateオブジェクトを rep2形式の文字列に変換
 * e.g. 2026/03/16(Mon) 22:03:36
 */
function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const day = dayNames[date.getDay()];
  
  return `${y}/${m}/${d}(${day}) ${h}:${min}:${s}`;
}

module.exports = { updateLastmodify };
