/**
 * 書き込みプロキシAPI
 * 5chのbbs.cgiに直接書き込みリクエストを送信する
 * UTF-8エンコードで送信（絵文字・環境依存文字対応）
 */
const express = require('express');
const https = require('https');
const iconv = require('iconv-lite');
const { USER_AGENT } = require('../lib/constants');

const router = express.Router();

/**
 * URLSearchParamsを使ってフォームボディを構築する
 * (application/x-www-form-urlencoded 仕様に完全準拠)
 * @param {Object} fields - キーと値のペア
 * @returns {string}
 */
function buildFormBody(fields) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) {
    // 改行を CRLF に統一 (application/x-www-form-urlencoded 仕様)
    const normalized = v.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, '\r\n');
    params.append(k, normalized);
  }
  return params.toString();
}

/**
 * POST /api/write
 * Body: { host, bbs, key, name, mail, message }
 */
router.post('/', async (req, res) => {
  const { host, bbs, key, name, mail, message } = req.body;

  if (!host || !bbs || !key || !message) {
    return res.status(400).json({ error: '必須パラメータが不足しています (host, bbs, key, message)' });
  }

  console.log(`[write] POST: ${host}/${bbs}/${key} (msg=${message.length}文字)`);

  try {
    const formFields = {
      'bbs': bbs,
      'key': key,
      'time': Math.floor(Date.now() / 1000).toString(),
      'FROM': name || '',
      'mail': mail || 'sage',
      'MESSAGE': message,
      'submit': '書き込む',
    };

    const postBody = buildFormBody(formFields);

    const postUrl = `https://${host}/test/bbs.cgi`;
    console.log(`5chに書き込み転送: ${postUrl} (bbs=${bbs}, key=${key})`);

    const url = new URL(postUrl);
    const bodyBuffer = Buffer.from(postBody, 'utf-8');

    const options = {
      hostname: url.hostname,
      port: 443,
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'Content-Length': bodyBuffer.length,
        'User-Agent': USER_AGENT,
        'Referer': `https://${host}/${bbs}/`,
        'Origin': `https://${host}`,
        'Connection': 'close',
        'Accept-Encoding': 'identity',
      },
      rejectUnauthorized: true,
    };

    const reqPost = https.request(options, (resPost) => {
      const chunks = [];
      resPost.on('data', (chunk) => { chunks.push(chunk); });
      resPost.on('end', () => {
        const rawBody = Buffer.concat(chunks);
        // レスポンスのエンコードを自動判定
        let responseText = decodeResponseBody(rawBody);

        console.log(`5ch応答: status=${resPost.statusCode}, body=${responseText.substring(0, 300)}`);

        const isSuccess = responseText.includes('書きこみました') ||
                           responseText.includes('書き込みました') ||
                           responseText.includes('書込み完了');
        const needConfirm = responseText.includes('書き込み確認') ||
                             responseText.includes('クッキー確認');

        if (isSuccess) {
          res.json({
            success: true,
            status: resPost.statusCode,
            message: '書き込みが完了しました',
            detail: responseText.substring(0, 1000),
          });
        } else if (needConfirm) {
          console.log('書き込み確認画面が出ました。自動で再送します...');
          autoConfirmPost(host, bbs, key, responseText, resPost.headers, res);
        } else {
          res.json({
            success: false,
            status: resPost.statusCode,
            message: '書き込みに失敗しました',
            detail: responseText.substring(0, 1000),
          });
        }
      });
    });

    reqPost.on('error', (e) => {
      console.error('書き込み転送エラー:', e.message);
      res.status(502).json({ error: '5chへの接続に失敗しました: ' + e.message });
    });

    reqPost.write(bodyBuffer);
    reqPost.end();

  } catch (e) {
    console.error('書き込み処理エラー:', e.message);
    res.status(500).json({ error: 'サーバー内部エラー: ' + e.message });
  }
});

/**
 * 5chのレスポンスボディをデコードする（UTF-8 / Shift_JIS 自動判定）
 */
function decodeResponseBody(rawBody) {
  // まずUTF-8でデコードを試み、HTMLのcharset指定を確認
  const utf8Text = rawBody.toString('utf-8');
  if (utf8Text.includes('charset=UTF-8') || utf8Text.includes('charset=utf-8')) {
    return utf8Text;
  }
  // Shift_JISの可能性がある場合
  try {
    const sjisText = iconv.decode(rawBody, 'Shift_JIS');
    // Shift_JISでデコードした結果に日本語が含まれていれば採用
    if (/[\u3000-\u9fff]/.test(sjisText)) {
      return sjisText;
    }
  } catch { /* ignore */ }
  return utf8Text;
}

/**
 * 書き込み確認画面（Cookie確認ページ）から自動で再送する
 */
function autoConfirmPost(host, bbs, key, html, responseHeaders, expressRes) {
  try {
    // hiddenフィールドを全て抽出
    const hiddenFields = {};
    const regex = /<input[^>]+type=["']?hidden["']?[^>]*>/gi;
    let match;
    while ((match = regex.exec(html)) !== null) {
      const nameMatch = match[0].match(/name=["']?([^"'\s>]+)/i);
      // value属性: クォート内の全文をキャプチャ（スペースや改行を含む）
      const valueMatch = match[0].match(/value="([^"]*)"/i) ||
                          match[0].match(/value='([^']*)'/i) ||
                          match[0].match(/value=([^\s>]*)/i);
      if (nameMatch) {
        hiddenFields[nameMatch[1]] = valueMatch ? valueMatch[1] : '';
      }
    }


    // Cookie（Set-Cookie）を取得
    const cookies = [];
    const setCookieHeaders = responseHeaders['set-cookie'] || [];
    for (const sc of setCookieHeaders) {
      const cookiePart = sc.split(';')[0];
      cookies.push(cookiePart);
    }

    // 再送用のフォームデータ
    const confirmFields = { ...hiddenFields, submit: '上記全てを承諾して書き込む' };
    const postBody = buildFormBody(confirmFields);

    const postUrl = `https://${host}/test/bbs.cgi`;
    console.log(`確認画面から再送: ${postUrl}`);

    const url = new URL(postUrl);
    const bodyBuffer = Buffer.from(postBody, 'utf-8');

    const options = {
      hostname: url.hostname,
      port: 443,
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'Content-Length': bodyBuffer.length,
        'User-Agent': USER_AGENT,
        'Referer': `https://${host}/test/bbs.cgi`,
        'Origin': `https://${host}`,
        'Cookie': cookies.join('; '),
        'Connection': 'close',
        'Accept-Encoding': 'identity',
      },
      rejectUnauthorized: true,
    };

    const reqPost = https.request(options, (resPost) => {
      const chunks = [];
      resPost.on('data', (chunk) => { chunks.push(chunk); });
      resPost.on('end', () => {
        const rawBody = Buffer.concat(chunks);
        let responseText = decodeResponseBody(rawBody);

        console.log(`5ch確認再送応答: status=${resPost.statusCode}, body=${responseText.substring(0, 300)}`);

        const isSuccess = responseText.includes('書きこみました') ||
                           responseText.includes('書き込みました') ||
                           responseText.includes('書込み完了');

        expressRes.json({
          success: isSuccess,
          status: resPost.statusCode,
          message: isSuccess ? '書き込みが完了しました' : '書き込みに失敗しました（確認画面再送後）',
          detail: responseText.substring(0, 1000),
        });
      });
    });

    reqPost.on('error', (e) => {
      console.error('確認再送エラー:', e.message);
      expressRes.status(502).json({ error: '5chへの再送に失敗しました: ' + e.message });
    });

    reqPost.write(bodyBuffer);
    reqPost.end();

  } catch (e) {
    console.error('確認再送処理エラー:', e.message);
    expressRes.status(500).json({ error: '確認画面処理エラー: ' + e.message });
  }
}

module.exports = router;
