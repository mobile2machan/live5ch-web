const fs = require('fs');
const path = require('path');
const iconv = require('iconv-lite');
const { lockFile } = require('./fileLock');
const { DEFAULT_RECENT_LIMIT, readRecentLimit } = require('./rep2Config');

function getRecentIdxPath(dataDir) {
  return path.join(dataDir, 'pref', 'p2_recent.idx');
}

function buildRecentLine({ title, key, readCount, host, board }) {
  const safeReadCount = Math.max(0, Number.parseInt(readCount, 10) || 0);
  const fields = [
    title || '',
    key || '',
    '',
    '',
    '',
    String(safeReadCount),
    '',
    '',
    '',
    String(safeReadCount + 1),
    host || '',
    board || '',
  ];
  return fields.join('<>');
}

function parseRecentLine(line) {
  const parts = line.split('<>');
  return {
    key: parts[1] || '',
    host: parts[10] || '',
    board: parts[11] || '',
  };
}

async function writeRecentThread(dataDir, thread, limit = DEFAULT_RECENT_LIMIT) {
  const recentIdxPath = getRecentIdxPath(dataDir);
  const dir = path.dirname(recentIdxPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const newLine = buildRecentLine(thread);
  const nextEntry = parseRecentLine(newLine);

  const release = await lockFile(recentIdxPath);
  try {
    let existingLines = [];
    if (fs.existsSync(recentIdxPath)) {
      const buffer = fs.readFileSync(recentIdxPath);
      const text = iconv.decode(buffer, 'Shift_JIS');
      existingLines = text.split('\n').filter((line) => line.trim() !== '');
    }

    const deduped = existingLines.filter((line) => {
      const entry = parseRecentLine(line);
      if (!entry.key || !entry.board) {
        return false;
      }
      return !(
        entry.key === nextEntry.key &&
        entry.host === nextEntry.host &&
        entry.board === nextEntry.board
      );
    });

    deduped.unshift(newLine);
    const effectiveLimit = Number.isInteger(limit) && limit > 0 ? limit : readRecentLimit(dataDir);
    const limited = deduped.slice(0, effectiveLimit);
    const content = limited.length > 0 ? `${limited.join('\n')}\n` : '';
    fs.writeFileSync(recentIdxPath, iconv.encode(content, 'Shift_JIS'));
  } finally {
    await release();
  }
}

module.exports = {
  DEFAULT_RECENT_LIMIT,
  buildRecentLine,
  getRecentIdxPath,
  writeRecentThread,
};
