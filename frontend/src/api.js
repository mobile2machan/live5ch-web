/**
 * APIクライアント
 * バックエンドAPIへのfetchラッパー
 */
const API = {
  baseUrl: '',  // 同一オリジン（プロダクション）

  /**
   * 板一覧を取得
   */
  async getBoards() {
    const res = await fetch(`${this.baseUrl}/api/boards`);
    if (!res.ok) throw new Error('板一覧の取得に失敗');
    return res.json();
  },

  /**
   * スレッド一覧を取得
   * @param {string} board - 板ID
   * @param {string} sort - ソート順 (ikioi/new/count)
   */
  async getThreads(board, sort = 'ikioi') {
    const res = await fetch(`${this.baseUrl}/api/threads/${board}?sort=${sort}`);
    if (!res.ok) throw new Error('スレッド一覧の取得に失敗');
    return res.json();
  },

  /**
   * スレッドのレスを取得
   * @param {string} board - 板ID
   * @param {string} key - スレキー
   * @param {number} [from] - 差分取得の開始レス番号
   */
  async getPosts(board, key, from = 1) {
    const url = from > 1
      ? `${this.baseUrl}/api/posts/${board}/${key}?from=${from}`
      : `${this.baseUrl}/api/posts/${board}/${key}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('スレッドの取得に失敗');
    return res.json();
  },

  /**
   * レスを書き込む
   * @param {Object} data - { host, bbs, key, name, mail, message }
   */
  async writePost(data) {
    const res = await fetch(`${this.baseUrl}/api/write`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(data),
    });
    return res.json();
  },

  /**
   * 5chから直接subject.txtを取得（次スレ検索用）
   * @param {string} board
   */
  async getRawSubject(board) {
    const res = await fetch(`${this.baseUrl}/api/subject/raw/${board}`);
    if (!res.ok) throw new Error('次スレ検索用データの取得に失敗');
    return res.json();
  },

  /**
   * NG設定を取得
   */
  async getNGConfig() {
    const res = await fetch(`${this.baseUrl}/api/config/ng`);
    if (!res.ok) throw new Error('NG設定の取得に失敗');
    return res.json();
  },

  /**
   * NG設定を保存
   */
  async saveNGConfig(config) {
    const res = await fetch(`${this.baseUrl}/api/config/ng`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
    if (!res.ok) throw new Error('NG設定の保存に失敗');
    return res.json();
  },
};
