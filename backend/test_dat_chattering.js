const fs = require('fs');
const path = require('path');
const { appendDatDataIfNeeded } = require('./lib/datWriter');

async function main() {
  const tmpRoot = path.join(__dirname, '.tmp');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(tmpRoot, 'live5ch-web-'));
  const datPath = path.join(tmpDir, 'sample.dat');

  fs.writeFileSync(datPath, Buffer.from('abc'));

  const expectedSize = fs.statSync(datPath).size;
  const diff = Buffer.from('def\nghi\n');

  await Promise.all([
    appendDatDataIfNeeded(datPath, diff, expectedSize),
    appendDatDataIfNeeded(datPath, diff, expectedSize),
  ]);

  const result = fs.readFileSync(datPath).toString('utf8');
  console.log(result);

  if (result !== 'abcdef\nghi\n') {
    throw new Error(`unexpected result: ${JSON.stringify(result)}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
