/**
 * 板一覧コンポーネント
 */
const BoardList = {
  container: null,

  init() {
    this.container = document.getElementById('boardList');
    this.load();
  },

  async load() {
    this.container.innerHTML = '<div class="loading">読み込み中</div>';
    try {
      const data = await API.getBoards();
      this.render(data.categories || []);
    } catch (e) {
      this.container.innerHTML = `<div class="error-message">${e.message}</div>`;
    }
  },

  render(categories) {
    this.container.innerHTML = '';
    let firstOpenedEl = null;
    
    for (const category of categories) {
      const detailsEl = document.createElement('details');
      detailsEl.className = 'board-category';
      // 実況用アプリのため、実況chなどの実況系カテゴリを優先して開いておく
      if (category.name === '実況ch' || category.name === '取得済み板' || category.name === '実況') {
        detailsEl.open = true;
        if (!firstOpenedEl) firstOpenedEl = detailsEl;
      }
      
      const summaryEl = document.createElement('summary');
      summaryEl.textContent = category.name;
      detailsEl.appendChild(summaryEl);
      
      const listEl = document.createElement('div');
      listEl.className = 'board-category-list';
      
      for (const board of category.boards) {
        const el = document.createElement('div');
        el.className = 'board-item';
        el.textContent = board.name;
        el.dataset.boardId = board.id;
        if (board.host) el.dataset.host = board.host;

        el.addEventListener('click', () => {
          // アクティブ状態の更新
          document.querySelectorAll('.board-item').forEach(b => b.classList.remove('active'));
          el.classList.add('active');
          // スレッド一覧を読み込む
          App.selectBoard(board.id, board.name, board.host);
        });
        
        listEl.appendChild(el);
      }
      
      detailsEl.appendChild(listEl);
      this.container.appendChild(detailsEl);
    }

    // 初期表示時に最初に開かれたカテゴリまでスクロールする
    if (firstOpenedEl) {
      setTimeout(() => {
        firstOpenedEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 50);
    }
  },
};
