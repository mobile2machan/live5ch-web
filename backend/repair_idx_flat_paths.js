const fs = require('fs');
const path = require('path');

const dataDir = process.env.DATA_DIR || '/ext/data';
const apply = process.argv.includes('--apply');
const idxRoot = path.join(dataDir, 'idx');

function isYearMonthDir(name) {
  return /^\d{6}$/.test(name);
}

function syncNestedIdxToFlat(boardDir, actions) {
  const entries = fs.readdirSync(boardDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || !isYearMonthDir(entry.name)) {
      continue;
    }

    const subdir = path.join(boardDir, entry.name);
    const files = fs.readdirSync(subdir, { withFileTypes: true });
    for (const file of files) {
      if (!file.isFile() || !/^\d+\.idx$/.test(file.name)) {
        continue;
      }

      const nestedPath = path.join(subdir, file.name);
      const flatPath = path.join(boardDir, file.name);
      const nestedStat = fs.statSync(nestedPath);

      let action = 'copy';
      if (fs.existsSync(flatPath)) {
        const flatStat = fs.statSync(flatPath);
        action = nestedStat.mtimeMs > flatStat.mtimeMs ? 'overwrite' : 'skip';
      }

      actions.push({ action, nestedPath, flatPath });

      if (!apply || action === 'skip') {
        continue;
      }

      fs.copyFileSync(nestedPath, flatPath);
      fs.utimesSync(flatPath, nestedStat.atime, nestedStat.mtime);
    }
  }
}

function main() {
  if (!fs.existsSync(idxRoot)) {
    throw new Error(`idx root not found: ${idxRoot}`);
  }

  const actions = [];
  const hostRoots = fs.readdirSync(idxRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(idxRoot, entry.name));

  for (const hostRoot of hostRoots) {
    const boards = fs.readdirSync(hostRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(hostRoot, entry.name));

    for (const boardDir of boards) {
      syncNestedIdxToFlat(boardDir, actions);
    }
  }

  const summary = actions.reduce((acc, item) => {
    acc[item.action] = (acc[item.action] || 0) + 1;
    return acc;
  }, {});

  console.log(JSON.stringify({
    mode: apply ? 'apply' : 'dry-run',
    dataDir,
    total: actions.length,
    summary,
    actions,
  }, null, 2));
}

main();
