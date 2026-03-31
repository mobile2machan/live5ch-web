/**
 * 書き込みフォームコンポーネント
 * 画面下部に常時表示、Ctrl+Enterで送信
 */
const PostForm = {
  nameEl: null,
  mailEl: null,
  messageEl: null,
  submitEl: null,

  currentBoard: null,
  currentKey: null,
  currentHost: null,

  isSubmitting: false, // 排他ロック: 書き込み中かどうか

  init() {
    this.nameEl = document.getElementById('postName');
    this.mailEl = document.getElementById('postMail');
    this.messageEl = document.getElementById('postMessage');
    this.submitEl = document.getElementById('postSubmit');

    // Ctrl+Enter で送信
    this.messageEl.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.key === 'Enter') {
        e.preventDefault();
        this.submit();
      }
    });

    this.submitEl.addEventListener('click', () => this.submit());
  },

  /**
   * 書き込み対象のスレッドを設定
   */
  setTarget(board, key, host) {
    this.currentBoard = board;
    this.currentKey = key;
    this.currentHost = host || '';
    // 書込中でなければボタンを有効化
    if (!this.isSubmitting) {
      this.submitEl.disabled = false;
    }
  },

  async submit() {
    // 排他ガード: 既に書き込み中なら何もしない
    if (this.isSubmitting) return;

    if (!this.currentBoard || !this.currentKey) {
      App.setStatus('書き込み先が選択されていません');
      return;
    }

    const message = this.messageEl.value.trim();
    if (!message) return;

    this.isSubmitting = true;
    this.submitEl.disabled = true;
    App.setStatus('書き込み中...');

    try {
      const result = await API.writePost({
        host: this.currentHost,
        bbs: this.currentBoard,
        key: this.currentKey,
        name: this.nameEl.value,
        mail: this.mailEl.value,
        message: message,
      });

      if (result.success) {
        this.messageEl.value = '';
        App.showToast('success', '書き込み完了', 'メッセージが投稿されました');
        // スレッドを再読み込み
        App.refreshThread();
        // 連続投稿防止のクールダウン（2秒）
        await new Promise(r => setTimeout(r, 2000));
      } else {
        // 5chからのエラー詳細を抽出
        let errorDetail = result.message || '不明なエラー';
        if (result.detail) {
          // HTMLからエラーメッセージを抽出
          const match = result.detail.match(/<b>(.*?)<\/b>/s);
          if (match) errorDetail = match[1].replace(/<br\s*\/?>/gi, ' ').trim();
        }
        App.showToast('error', '書き込み失敗', errorDetail);
      }
    } catch (e) {
      App.showToast('error', '書き込みエラー', '通信に失敗しました: ' + e.message);
    } finally {
      this.isSubmitting = false;
      this.submitEl.disabled = false;
    }
  },
};
