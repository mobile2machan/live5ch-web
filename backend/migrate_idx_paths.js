const fs = require('fs');
const path = require('path');
const { getKeySubdir } = require('./lib/rep2Paths');

const dataDir = process.env.DATA_DIR || '/ext/data';
const apply = process.argv.includes('--apply');
const idxRoot = path.join(dataDir, 'idx', '2channel');

function isThreadIdxFile(name) {
  return /^\d+\.idx$/.test(name);
}

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function compareByMtime(sourcePath, destPath) {
  const sourceMtime = fs.statSync(sourcePath).mtimeMs;
  const destMtime = fs.statSync(destPath).mtimeMs;
  return sourceMtime - destMtime;
}

function migrateBoard(boardDir) {
  const board = path.basename(boardDir);
  const entries = fs.readdirSync(boardDir, { withFileTypes: true });
  const actions = [];

  for (const entry of entries) {
    if (!entry.isFile() || !isThreadIdxFile(entry.name)) {
      continue;
    }

    const key = entry.name.slice(0, -4);
    const subdir = getKeySubdir(key);
    if (!subdir) {
      continue;
    }

    const sourcePath = path.join(boardDir, entry.name);
    const destDir = path.join(boardDir, subdir);
    const destPath = path.join(destDir, entry.name);

    if (sourcePath === destPath) {
      continue;
    }

    let action = 'move';
    if (fs.existsSync(destPath)) {
      action = compareByMtime(sourcePath, destPath) > 0 ? 'overwrite' : 'skip';
    }

    actions.push({ board, key, action, sourcePath, destPath });

    if (!apply) {
      continue;
    }

    ensureDir(destDir);

    if (action === 'move') {
      fs.renameSync(sourcePath, destPath);
    } else if (action === 'overwrite') {
      fs.copyFileSync(sourcePath, destPath);
      fs.unlinkSync(sourcePath);
    } else if (action === 'skip') {
      fs.unlinkSync(sourcePath);
    }
  }

  return actions;
}

function main() {
  if (!fs.existsSync(idxRoot)) {
    throw new Error(`idx root not found: ${idxRoot}`);
  }

  const boards = fs.readdirSync(idxRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(idxRoot, entry.name));

  const actions = boards.flatMap(migrateBoard);

  const summary = {
    move: actions.filter((item) => item.action === 'move').length,
    overwrite: actions.filter((item) => item.action === 'overwrite').length,
    skip: actions.filter((item) => item.action === 'skip').length,
  };

  console.log(JSON.stringify({
    mode: apply ? 'apply' : 'dry-run',
    dataDir,
    total: actions.length,
    summary,
    actions,
  }, null, 2));
}

main();
