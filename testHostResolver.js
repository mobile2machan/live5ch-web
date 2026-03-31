const { resolveHost } = require('./backend/lib/hostResolver');
const path = require('path');

const dataDir = path.join(__dirname, 'rep2-data', 'data');
const board = 'livetbs';

console.log('Resolving host for board:', board);
const host = resolveHost(dataDir, board);
console.log('Result:', host);
