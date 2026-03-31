/**
 * DATファイルライター
 * 5chから取得したDATデータをrep2と同じ形式（Shift_JIS）でrep2-dataに保存する
 */
const fs = require('fs');
const path = require('path');
const iconv = require('iconv-lite');
const { lockFile } = require('./fileLock');

/**
 * DATデータをファイルに保存（新規 or 追記）
 * @param {string} datPath - 保存先のDATファイルパス
 * @param {string} datContent - Shift_JISエンコード済みのBufferまたはUTF-8文字列
 * @param {boolean} [append=false] - trueなら追記
 */
async function writeDatFile(datPath, datContent, append = false) {
  const dir = path.dirname(datPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const release = await lockFile(datPath);
  try {
    let buf;
    if (Buffer.isBuffer(datContent)) {
      buf = datContent;
    } else {
      buf = iconv.encode(datContent, 'Shift_JIS');
    }

    if (append) {
      fs.appendFileSync(datPath, buf);
    } else {
      fs.writeFileSync(datPath, buf);
    }
  } finally {
    await release();
  }
}

/**
 * DATデータを差分追記（既存のバイト位置以降を追記）
 * @param {string} datPath
 * @param {Buffer} newData - 追記するShift_JISバイナリ
 */
async function appendDatData(datPath, newData) {
  const dir = path.dirname(datPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const release = await lockFile(datPath);
  try {
    fs.appendFileSync(datPath, newData);
  } finally {
    await release();
  }
}

/**
 * 差分取得の並走時に同じ内容を二重追記しないよう、ロック内でサイズと内容を再確認する。
 * @param {string} datPath
 * @param {Buffer} newData
 * @param {number} expectedSize
 * @returns {Promise<{ appendedBytes: number, skipped: boolean, reason: string }>}
 */
async function appendDatDataIfNeeded(datPath, newData, expectedSize) {
  const dir = path.dirname(datPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const release = await lockFile(datPath);
  try {
    const currentSize = fs.existsSync(datPath) ? fs.statSync(datPath).size : 0;

    if (newData.length === 0) {
      return { appendedBytes: 0, skipped: true, reason: 'empty' };
    }

    if (currentSize < expectedSize) {
      return { appendedBytes: 0, skipped: true, reason: 'size_regressed' };
    }

    if (currentSize === expectedSize) {
      fs.appendFileSync(datPath, newData);
      return { appendedBytes: newData.length, skipped: false, reason: 'appended_all' };
    }

    const overlap = currentSize - expectedSize;
    const compareLength = Math.min(overlap, newData.length);
    const fd = fs.openSync(datPath, 'r');

    try {
      if (compareLength > 0) {
        const existing = Buffer.alloc(compareLength);
        fs.readSync(fd, existing, 0, compareLength, expectedSize);

        if (!existing.equals(newData.subarray(0, compareLength))) {
          return { appendedBytes: 0, skipped: true, reason: 'content_mismatch' };
        }
      }
    } finally {
      fs.closeSync(fd);
    }

    if (overlap >= newData.length) {
      return { appendedBytes: 0, skipped: true, reason: 'already_applied' };
    }

    const remaining = newData.subarray(overlap);
    fs.appendFileSync(datPath, remaining);
    return { appendedBytes: remaining.length, skipped: false, reason: 'appended_tail' };
  } finally {
    await release();
  }
}

module.exports = { writeDatFile, appendDatData, appendDatDataIfNeeded };
