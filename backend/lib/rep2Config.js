const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_RECENT_LIMIT = 50;

function getConfUserPath(dataDir) {
  return path.join(dataDir, 'pref', 'conf_user.srd.cgi');
}

function parsePhpSerialized(input) {
  let offset = 0;

  function expect(char) {
    if (input[offset] !== char) {
      throw new Error(`unexpected token at ${offset}: expected ${char}`);
    }
    offset += 1;
  }

  function readUntil(delimiter) {
    const next = input.indexOf(delimiter, offset);
    if (next === -1) {
      throw new Error(`delimiter not found: ${delimiter}`);
    }
    const value = input.slice(offset, next);
    offset = next + delimiter.length;
    return value;
  }

  function readNumber() {
    const raw = readUntil(';');
    return Number.parseInt(raw, 10);
  }

  function readValue() {
    const type = input[offset];
    offset += 2;

    switch (type) {
      case 'N':
        return null;
      case 'b':
        return readNumber() === 1;
      case 'i':
        return readNumber();
      case 'd':
        return Number.parseFloat(readUntil(';'));
      case 's': {
        const length = Number.parseInt(readUntil(':'), 10);
        expect('"');
        const value = input.slice(offset, offset + length);
        offset += length;
        expect('"');
        expect(';');
        return value;
      }
      case 'a': {
        const length = Number.parseInt(readUntil(':'), 10);
        expect('{');
        const value = {};
        for (let index = 0; index < length; index += 1) {
          const key = readValue();
          value[key] = readValue();
        }
        expect('}');
        return value;
      }
      default:
        throw new Error(`unsupported serialized type: ${type}`);
    }
  }

  return readValue();
}

function decryptConfUser(content, secretKeyHex) {
  if (!secretKeyHex || secretKeyHex.length !== 64) {
    return null;
  }

  const binary = Buffer.from(content.trim(), 'base64');
  const ivLength = 12;
  const tagLength = 16;
  if (binary.length < ivLength + tagLength) {
    return null;
  }

  const iv = binary.subarray(0, ivLength);
  const tag = binary.subarray(ivLength, ivLength + tagLength);
  const ciphertext = binary.subarray(ivLength + tagLength);
  const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(secretKeyHex, 'hex'), iv);
  decipher.setAuthTag(tag);

  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return plaintext.toString('utf8');
}

function readRecentLimit(dataDir) {
  const envLimit = Number.parseInt(process.env.RECENT_REC_NUM, 10);
  if (Number.isInteger(envLimit) && envLimit > 0) {
    return envLimit;
  }

  const confUserPath = getConfUserPath(dataDir);
  if (!fs.existsSync(confUserPath)) {
    return DEFAULT_RECENT_LIMIT;
  }

  try {
    const raw = fs.readFileSync(confUserPath, 'utf8');
    let serialized = null;

    try {
      serialized = decryptConfUser(raw, process.env.SECRET_KEY);
    } catch (error) {
      serialized = null;
    }

    const parsed = parsePhpSerialized(serialized || raw);
    const recentLimit = Number.parseInt(parsed?.rct_rec_num, 10);
    if (Number.isInteger(recentLimit) && recentLimit > 0) {
      return recentLimit;
    }
  } catch (error) {
    return DEFAULT_RECENT_LIMIT;
  }

  return DEFAULT_RECENT_LIMIT;
}

module.exports = {
  DEFAULT_RECENT_LIMIT,
  decryptConfUser,
  getConfUserPath,
  parsePhpSerialized,
  readRecentLimit,
};
