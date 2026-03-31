const path = require('path');
const fs = require('fs');

function getHostRootName(host) {
  if (!host) {
    return '2channel';
  }

  if (/\.(?:2ch\.net|5ch\.net|5ch\.io|bbspink\.com)$/i.test(host)) {
    return '2channel';
  }

  if (/\.open2ch\.net$/i.test(host)) {
    return 'open2ch';
  }

  if (/\.2ch\.sc$/i.test(host)) {
    return '2channel_sc';
  }

  if (/\.machi(?:bbs\.com|\.to)$/i.test(host)) {
    return 'machibbs.com';
  }

  if (host.includes('/')) {
    return host.replaceAll('/', path.sep);
  }

  return host;
}

function getKeySubdir(key) {
  if (/^\d+$/.test(key)) {
    const timestamp = Number.parseInt(key, 10) * 1000;
    const date = new Date(timestamp);
    const year = String(date.getFullYear()).padStart(4, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    return `${year}${month}`;
  }

  return '';
}

function getBoardDir(dataDir, type, host, board) {
  return path.join(dataDir, type, getHostRootName(host), board);
}

function getThreadFilePath(dataDir, type, host, board, key, ext) {
  const boardDir = getBoardDir(dataDir, type, host, board);
  return path.join(boardDir, `${key}.${ext}`);
}

function getNestedThreadFilePath(dataDir, type, host, board, key, ext) {
  const boardDir = getBoardDir(dataDir, type, host, board);
  const subdir = getKeySubdir(key);
  if (subdir) {
    return path.join(boardDir, subdir, `${key}.${ext}`);
  }
  return path.join(boardDir, `${key}.${ext}`);
}

function resolveExistingThreadFilePath(dataDir, type, host, board, key, ext) {
  const flatPath = getThreadFilePath(dataDir, type, host, board, key, ext);
  if (fs.existsSync(flatPath)) {
    return flatPath;
  }

  const nestedPath = getNestedThreadFilePath(dataDir, type, host, board, key, ext);
  if (fs.existsSync(nestedPath)) {
    return nestedPath;
  }

  return flatPath;
}

module.exports = {
  getBoardDir,
  getThreadFilePath,
  getNestedThreadFilePath,
  resolveExistingThreadFilePath,
  getHostRootName,
  getKeySubdir,
};
