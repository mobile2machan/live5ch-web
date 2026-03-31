const iconv = require('iconv-lite');

const formFields = {
  'MESSAGE': '>>699\nアンカーテスト',
};

const encodedParts = [];
for (const [k, v] of Object.entries(formFields)) {
  const normalizedValue = v.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');
  const sjisBytes = iconv.encode(normalizedValue, 'Shift_JIS');
  let encoded = '';
  for (const byte of sjisBytes) {
    if ((byte >= 0x30 && byte <= 0x39) || // 0-9
        (byte >= 0x41 && byte <= 0x5A) || // A-Z
        (byte >= 0x61 && byte <= 0x7A) || // a-z
        byte === 0x2A || byte === 0x2D || byte === 0x2E || byte === 0x5F) { // * - . _
      encoded += String.fromCharCode(byte);
    } else if (byte === 0x20) { // space
      encoded += '+';
    } else {
      encoded += '%' + byte.toString(16).toUpperCase().padStart(2, '0');
    }
  }
  encodedParts.push(`${k}=${encoded}`);
}

console.log('Original Text:\n', formFields.MESSAGE);
console.log('Encoded String:\n', encodedParts.join('&'));
