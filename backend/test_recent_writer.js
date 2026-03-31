const fs = require('fs');
const path = require('path');
const iconv = require('iconv-lite');
const { getRecentIdxPath, writeRecentThread } = require('./lib/recentWriter');
const { parsePhpSerialized, readRecentLimit } = require('./lib/rep2Config');

async function main() {
  const tmpRoot = path.join(__dirname, '.tmp');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(tmpRoot, 'recent-writer-'));
  const dataDir = path.join(tmpDir, 'data');
  const recentPath = getRecentIdxPath(dataDir);

  fs.mkdirSync(path.dirname(recentPath), { recursive: true });
  const seed = [
    'old title<>111<><><><>10<><><><>11<>old.5ch.io<>oldboard',
    'dup title old<>222<><><><>20<><><><>21<>sora.5ch.io<>livetbs',
  ].join('\n') + '\n';
  fs.writeFileSync(recentPath, iconv.encode(seed, 'Shift_JIS'));

  await writeRecentThread(dataDir, {
    title: 'dup title new',
    key: '222',
    readCount: 1002,
    host: 'sora.5ch.io',
    board: 'livetbs',
  });

  const text = iconv.decode(fs.readFileSync(recentPath), 'Shift_JIS').trim();
  const lines = text.split('\n');

  if (lines.length !== 2) {
    throw new Error(`unexpected line count: ${lines.length}`);
  }
  if (!lines[0].startsWith('dup title new<>222<>')) {
    throw new Error(`unexpected first line: ${lines[0]}`);
  }
  if (!lines[1].startsWith('old title<>111<>')) {
    throw new Error(`unexpected second line: ${lines[1]}`);
  }

  console.log(text);

  const parsed = parsePhpSerialized('a:1:{s:11:"rct_rec_num";i:75;}');
  if (parsed.rct_rec_num !== 75) {
    throw new Error(`unexpected parsed config: ${JSON.stringify(parsed)}`);
  }

  const confUserPath = path.join(dataDir, 'pref', 'conf_user.srd.cgi');
  fs.writeFileSync(confUserPath, 'a:1:{s:11:"rct_rec_num";i:75;}');
  if (readRecentLimit(dataDir) !== 75) {
    throw new Error(`unexpected recent limit: ${readRecentLimit(dataDir)}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
