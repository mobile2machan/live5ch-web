/**
 * subject.txtパーサー
 * rep2のキャッシュ済みsubject.txtとlastmodify.txtを解析する
 */
const fs = require('fs');
const iconv = require('iconv-lite');

/**
 * subject.txtをパースしてスレッド一覧を返す
 * フォーマット: {スレキー}.dat<>タイトル (レス数)
 * @param {string} subjectPath
 * @returns {Array<Object>} [{key, title, count}]
 */
function parseSubjectTxt(subjectPath) {
  if (!fs.existsSync(subjectPath)) {
    return [];
  }

  const buf = fs.readFileSync(subjectPath);
  const text = iconv.decode(buf, 'Shift_JIS');
  const lines = text.split('\n').filter(line => line.trim() !== '');

  const threads = [];

  for (const line of lines) {
    const parts = line.split('<>');
    if (parts.length < 2) continue;

    const datFile = parts[0]; // e.g. "1772827699.dat"
    const titleAndCount = parts[1];

    // キーからスレキーを抽出
    const key = datFile.replace('.dat', '');

    // タイトルとレス数を分離: "タイトル (123)"
    const match = titleAndCount.match(/^(.+?)\s*\((\d+)\)\s*$/);
    let title = titleAndCount;
    let count = 0;
    if (match) {
      title = match[1];
      count = parseInt(match[2], 10);
    }

    // スレキー（UNIXタイムスタンプ）からスレ立て時刻を算出し「勢い」を計算
    const createdAt = parseInt(key, 10);
    const now = Math.floor(Date.now() / 1000);
    const elapsed = now - createdAt;
    const ikioi = elapsed > 0 ? Math.round((count / elapsed) * 86400) : 0;

    threads.push({ key, title, count, createdAt, ikioi });
  }

  return threads;
}

/**
 * lastmodify.txtをパースしてスレッド詳細情報を返す
 * フォーマット: {キー}.dat<>タイトル<>レス数<>サイズ<>パーミッション<>UNIX時刻<>日時<>----<>
 * @param {string} lastmodifyPath
 * @returns {Array<Object>}
 */
function parseLastmodifyTxt(lastmodifyPath) {
  if (!fs.existsSync(lastmodifyPath)) {
    return [];
  }

  const buf = fs.readFileSync(lastmodifyPath);
  const text = iconv.decode(buf, 'Shift_JIS');
  const lines = text.split('\n').filter(line => line.trim() !== '');

  const threads = [];

  for (const line of lines) {
    const fields = line.split('<>');
    if (fields.length < 6) continue;

    const key = (fields[0] || '').replace('.dat', '');
    const title = fields[1] || '';
    const count = parseInt(fields[2], 10) || 0;
    const size = parseInt(fields[3], 10) || 0;
    const lastModified = parseInt(fields[5], 10) || 0;
    const lastModifiedStr = fields[6] || '';

    threads.push({ key, title, count, size, lastModified, lastModifiedStr });
  }

  return threads;
}

module.exports = { parseSubjectTxt, parseLastmodifyTxt };
