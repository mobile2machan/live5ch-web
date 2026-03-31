/**
 * IDXファイルパーサー
 * rep2形式のIDXファイルをパースして既読情報をJSON化する
 */
const fs = require('fs');
const iconv = require('iconv-lite');

/**
 * IDXファイルを読み込みパースする
 * フォーマット: タイトル<>スレキー<>(空)<>既読レス数<>(空)<>ローカルレス数<>お気に入りフラグ<>(空)<>(空)<>サーバーレス数<>ホスト<>板名
 * @param {string} idxPath
 * @returns {Object|null}
 */
function parseIdxFile(idxPath) {
  if (!fs.existsSync(idxPath)) {
    return null;
  }

  const buf = fs.readFileSync(idxPath);
  const text = iconv.decode(buf, 'Shift_JIS');
  const lines = text.split('\n').filter(line => line.trim() !== '');

  if (lines.length === 0) return null;

  const fields = lines[0].split('<>');

  return {
    title: fields[0] || '',
    key: fields[1] || '',
    readCount: parseInt(fields[3], 10) || 0,
    localCount: parseInt(fields[5], 10) || 0,
    isFavorite: fields[6] === '1',
    serverCount: parseInt(fields[9], 10) || 0,
    host: fields[10] || '',
    board: fields[11] || '',
  };
}

module.exports = { parseIdxFile };
