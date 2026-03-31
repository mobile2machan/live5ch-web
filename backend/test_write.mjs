import fetch from 'node-fetch'; // We can use global fetch if node > 18. live5ch-web uses node:20

async function testPost() {
  const formData = new URLSearchParams();
  formData.append('host', 'sora.5ch.io');
  formData.append('bbs', 'livetbs');
  formData.append('key', '1773083198'); // I need a valid key, or whatever
  formData.append('FROM', 'テスト');
  formData.append('mail', 'sage');
  formData.append('MESSAGE', 'テスト書き込み ' + new Date().toISOString());
  formData.append('submit', '書き込む');

  const postUrl = `http://localhost:10088/post.php`; // Or the relevant URL
  console.log(`rep2に書き込みテスト: ${postUrl}`);

  const response = await fetch(postUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: formData.toString(),
  });

  const responseText = await response.text();
  console.log('Status:', response.status);
  console.log('Result length:', responseText.length);
  console.log('Preview:', responseText.substring(0, 500));
}

testPost();
