/**
 * ファイルロック管理
 * rep2との同時書き込み競合を回避するためにproper-lockfileを使用
 */
const lockfile = require('proper-lockfile');
const fs = require('fs');
const path = require('path');

/**
 * ファイルのロックを取得する
 * ファイルが存在しない場合はロックファイル用のディレクトリを作成する
 * @param {string} filePath - ロック対象のファイルパス
 * @returns {Function} release - ロック解除関数
 */
async function lockFile(filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  // ファイルが存在しない場合、空ファイルを作成（lockfileの要件）
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, '');
  }

  const release = await lockfile.lock(filePath, {
    retries: {
      retries: 5,
      factor: 2,
      minTimeout: 100,
      maxTimeout: 2000,
    },
    stale: 10000, // 10秒でstaleとみなす
  });

  return release;
}

/**
 * ファイルのロックを解除する（後方互換性のため残す）
 * @param {string} filePath
 */
async function unlockFile(filePath) {
  try {
    await lockfile.unlock(filePath);
  } catch (e) {
    // すでにアンロック済みの場合は無視
  }
}

module.exports = { lockFile, unlockFile };
