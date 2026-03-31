/**
 * スレッド一覧コンポーネント
 */
const ThreadList = {
  container: null,
  boardNameEl: null,
  sortSelect: null,
  currentBoard: null,
  currentHost: null,

  init() {
    this.container = document.getElementById('threadList');
    this.boardNameEl = document.getElementById('currentBoardName');
    this.sortSelect = document.getElementById('sortSelect');

    this.sortSelect.addEventListener('change', () => {
      // ソート順が変更されたら、今選択中の「板一覧用の板」を再読み込み
      if (App.listBoard) {
        this.load(App.listBoard, App.listBoardName, App.listBoardHost);
      }
    });
  },

  async load(board, boardName, host) {
    this.currentBoard = board; // スレ一覧描画時の「所属する板」を記憶
    this.currentHost = host;   // 板のホスト情報を記憶
    if (boardName) {
      this.boardNameEl.textContent = boardName;
    }

    this.container.innerHTML = '<div class="loading">読み込み中</div>';
    const sort = this.sortSelect.value;

    try {
      const data = await API.getThreads(board, sort);
      this.render(data.threads);
      App.setStatus(`${boardName || board} — ${data.threads.length}スレッド`);
    } catch (e) {
      this.container.innerHTML = `<div class="error-message">${e.message}</div>`;
    }
  },

  render(threads) {
    this.container.innerHTML = '';
    for (const thread of threads) {
      const el = document.createElement('div');
      el.className = 'thread-item';
      el.dataset.key = thread.key;
      if (App.threadBoard === this.currentBoard && App.threadKey === thread.key) {
        el.classList.add('active');
      }

      // 勢いのランク
      let ikioiClass = 'low';
      if (thread.ikioi >= 1000) ikioiClass = 'max';
      else if (thread.ikioi >= 100) ikioiClass = 'high';
      else if (thread.ikioi >= 10) ikioiClass = 'mid';

      const readCount = Number(thread.readCount || 0);
      const localCount = Number(thread.localCount || 0);
      const totalCount = Number(thread.count || 0);
      const unreadCount = Math.max(0, totalCount - readCount);
      const newBadge = thread.hasNew
        ? `<span class="thread-item__new-badge">未読 ${unreadCount}</span>`
        : '';
      const finishedBadge = totalCount >= 1000
        ? '<span class="thread-item__status-badge">1000+</span>'
        : '';

      el.innerHTML = `
        <div class="thread-item__title">${this.escapeHtml(thread.title)}</div>
        <div class="thread-item__meta">
          <span class="thread-item__ikioi ${ikioiClass}">${thread.ikioi}</span>
          <span class="thread-item__counts">${localCount}/${totalCount}取得済</span>
          ${newBadge}
          ${finishedBadge}
        </div>
      `;

      el.addEventListener('click', () => {
        document.querySelectorAll('.thread-item').forEach(t => t.classList.remove('active'));
        el.classList.add('active');
        App.selectThread(this.currentBoard, thread.key, thread.title, this.currentHost);
      });

      this.container.appendChild(el);
    }
    // レンダリング直後にもハイライトを確実にする
    this.updateActive();
  },

  /**
   * スレッド一覧上の特定スレのカウントを更新する
   */
  updateThreadCounts(key, localCount, totalCount) {
    if (!this.container) return;
    const item = this.container.querySelector(`.thread-item[data-key="${key}"]`);
    if (item) {
      const countsEl = item.querySelector('.thread-item__counts');
      if (countsEl) {
        countsEl.textContent = `${localCount}/${totalCount}取得済`;
      }
      
      // 未読バッジの更新（簡易版：取得済＝既読とみなして消す）
      const badge = item.querySelector('.thread-item__new-badge');
      if (badge && localCount >= totalCount) {
        badge.remove();
      }
    }
  },

  /**
   * 現在選択中のスレを一覧上でハイライトする
   */
  updateActive() {
    if (!this.container) return;
    const items = this.container.querySelectorAll('.thread-item');
    items.forEach(el => {
      const isMatch = (App.threadBoard === this.currentBoard && el.dataset.key === App.threadKey);
      if (isMatch) {
        el.classList.add('active');
      } else {
        el.classList.remove('active');
      }
    });
  },

  escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  },
};
