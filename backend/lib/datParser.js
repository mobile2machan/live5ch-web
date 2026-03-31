/**
 * DATファイルパーサー
 * rep2形式のDATファイル（Shift_JIS、<>区切り）を読み取りJSON化する
 */
const fs = require('fs');
const iconv = require('iconv-lite');

/**
 * DATファイルを読み込み、レス配列を返す
 * @param {string} datPath - DATファイルの絶対パス
 * @param {number} [fromNum=1] - 取得開始レス番号（1-indexed）
 * @returns {Object} { title, posts: [{num, name, mail, datetime, id, body}] }
 */
function parseDatFile(datPath, fromNum = 1) {
  if (!fs.existsSync(datPath)) {
    return null;
  }

  const buf = fs.readFileSync(datPath);
  const text = iconv.decode(buf, 'Shift_JIS');
  const allLines = text.split('\n');
  
  // Remove the last empty element if the file ends with a newline
  if (allLines.length > 0 && allLines[allLines.length - 1].trim() === '') {
    allLines.pop();
  }
  const lines = allLines;

  let title = '';
  const posts = [];

  for (let i = 0; i < lines.length; i++) {
    const num = i + 1;
    if (lines[i].trim() === '') {
      // Handle empty/aborn lines
      if (num >= fromNum) {
        posts.push({ num, name: '', mail: '', datetime: '', id: '', body: '（あぼーん）' });
      }
      continue;
    }
    const fields = lines[i].split('<>');

    // フィールド: 名前<>メール<>日時 ID<>本文<>タイトル(1レス目のみ)
    const name = fields[0] || '';
    const mail = fields[1] || '';
    const datetimeAndId = fields[2] || '';
    const body = fields[3] || '';

    if (i === 0 && fields[4]) {
      title = fields[4].trim();
    }

    // 日時とIDを分離
    let datetime = datetimeAndId;
    let id = '';
    const idMatch = datetimeAndId.match(/^(.+?)\s+ID:(\S+)$/);
    if (idMatch) {
      datetime = idMatch[1];
      id = idMatch[2];
    }

    if (num >= fromNum) {
      posts.push({ num, name, mail, datetime, id, body });
    }
  }

  return { title, totalCount: lines.length, posts };
}

/**
 * DATファイルの行数（レス数）だけを高速に取得
 * @param {string} datPath
 * @returns {number}
 */
function getDatLineCount(datPath) {
  if (!fs.existsSync(datPath)) return 0;
  const buf = fs.readFileSync(datPath);
  let count = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0x0A) count++;
  }
  return count;
}

module.exports = { parseDatFile, getDatLineCount };
