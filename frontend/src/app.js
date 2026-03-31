/**
 * Main application controller.
 */
const App = {
  listBoard: null,
  listBoardName: null,
  listBoardHost: null,

  threadBoard: null,
  threadKey: null,
  threadTitle: null,
  threadHost: null,

  statusBarEl: null,
  toastContainerEl: null,

  autoReloadTimer: null,
  autoReloadInterval: 5000,
  isAutoReloadEnabled: false,
  isSearchingNextThread: false,
  
  lastActivityTime: Date.now(),
  IDLE_TIMEOUT_MS: 5 * 60 * 1000, // 5 minutes

  init() {
    this.statusBarEl = document.getElementById('statusBar');
    this.toastContainerEl = document.getElementById('toastContainer');

    // Monitor user activity to prevent redundant traffic when idle
    const updateActivity = () => { this.lastActivityTime = Date.now(); };
    window.addEventListener('mousemove', updateActivity, { passive: true });
    window.addEventListener('keydown', updateActivity, { passive: true });
    window.addEventListener('scroll', updateActivity, { passive: true });
    window.addEventListener('click', updateActivity, { passive: true });

    BoardList.init();
    ThreadList.init();
    ThreadView.init();
    PostForm.init();

    const toggleEl = document.getElementById('autoReloadToggle');
    if (toggleEl) {
      toggleEl.addEventListener('change', (e) => {
        this.isAutoReloadEnabled = e.target.checked;
        if (this.isAutoReloadEnabled) {
          this.startAutoReload();
          this.setStatus('自動リロードを有効にしました');
        } else {
          this.stopAutoReload();
          this.setStatus('自動リロードを無効にしました');
        }
      });
    }

    const compactToggleEl = document.getElementById('compactModeToggle');
    const layoutEl = document.querySelector('.app-layout');
    if (compactToggleEl && layoutEl) {
      compactToggleEl.addEventListener('change', (e) => {
        if (e.target.checked) {
          layoutEl.classList.add('compact-mode');
          this.setStatus('1行表示モードを有効にしました');
        } else {
          layoutEl.classList.remove('compact-mode');
          this.setStatus('1行表示モードを無効にしました');
        }
      });
    }

    const reloadThreadListBtn = document.getElementById('reloadThreadList');
    if (reloadThreadListBtn) {
      reloadThreadListBtn.addEventListener('click', () => this.refreshThreadList());
    }

    const reloadThreadBtn = document.getElementById('reloadThread');
    if (reloadThreadBtn) {
      reloadThreadBtn.addEventListener('click', () => this.refreshThread());
    }

    const searchNextThreadBtn = document.getElementById('searchNextThread');
    if (searchNextThreadBtn) {
      searchNextThreadBtn.addEventListener('click', () => this.handleThreadEnd(true));
    }

    const toggleBoardsBtn = document.getElementById('toggleBoards');
    const paneBoardsEl = document.getElementById('paneBoards');
    if (toggleBoardsBtn && paneBoardsEl) {
      toggleBoardsBtn.addEventListener('click', () => {
        paneBoardsEl.classList.toggle('collapsed');
      });
    }

    const toggleThreadsBtn = document.getElementById('toggleThreads');
    const paneThreadsEl = document.getElementById('paneThreads');
    if (toggleThreadsBtn && paneThreadsEl) {
      toggleThreadsBtn.addEventListener('click', () => {
        paneThreadsEl.classList.toggle('collapsed');
      });
    }

    // 折りたたみ: メディア
    const toggleMediaBtn = document.getElementById('toggleMedia');
    const paneMediaEl = document.getElementById('paneMedia');
    if (toggleMediaBtn && paneMediaEl) {
      toggleMediaBtn.addEventListener('click', () => {
        paneMediaEl.classList.toggle('collapsed');
      });
    }

    this.setStatus('準備完了 - 板を選択してください');
  },

  selectBoard(boardId, boardName, host) {
    this.listBoard = boardId;
    this.listBoardName = boardName;
    this.listBoardHost = host;
    ThreadList.load(boardId, boardName, host);
  },

  selectThread(board, key, title, host) {
    if (host) {
      this.listBoardHost = host;
    }
    this.isSearchingNextThread = false;
    this.isAutoReloadEnabled = true;
    this.threadBoard = board;
    this.threadKey = key;
    this.threadTitle = title;
    this.threadHost = host || this.threadHost || this.listBoardHost || '';

    const toggleEl = document.getElementById('autoReloadToggle');
    if (toggleEl) {
      toggleEl.checked = true;
    }

    ThreadView.load(board, key, title);
    PostForm.setTarget(board, key, this.threadHost);
    this.setStatus(`${title} を表示中`);

    this.startAutoReload();
    ThreadList.updateActive();
  },

  refreshThread() {
    if (!this.threadBoard || !this.threadKey) return;

    if (this.isAutoReloadEnabled) {
      this.startAutoReload();
    }
    ThreadView.loadDiff(this.threadBoard, this.threadKey);
  },

  async refreshThreadList() {
    if (!this.listBoard) return;
    return ThreadList.load(this.listBoard, this.listBoardName, this.listBoardHost);
  },

  startAutoReload() {
    this.stopAutoReload();
    if (!this.threadBoard || !this.threadKey) return;

    this.autoReloadTimer = setInterval(() => {
      if (!this.isAutoReloadEnabled) return;

      // 1. Skip if tab is hidden (Visibility API)
      if (document.hidden) {
        // console.log('[AutoReload] Tab hidden, skipping update.');
        return;
      }

      // 2. Skip if user is idle (Activity detection)
      const idleTime = Date.now() - this.lastActivityTime;
      if (idleTime > this.IDLE_TIMEOUT_MS) {
        // console.log('[AutoReload] User idle, skipping update.');
        this.setStatus('放置中のため自動更新を一時停止しています');
        return;
      }

      if (this.threadBoard && this.threadKey && !this.isSearchingNextThread) {
        ThreadView.loadDiff(this.threadBoard, this.threadKey);
      }
    }, this.autoReloadInterval);
  },

  stopAutoReload() {
    if (this.autoReloadTimer) {
      clearInterval(this.autoReloadTimer);
      this.autoReloadTimer = null;
    }
  },

  disableAutoReload(statusMessage = null) {
    this.isAutoReloadEnabled = false;
    this.stopAutoReload();

    const toggleEl = document.getElementById('autoReloadToggle');
    if (toggleEl) {
      toggleEl.checked = false;
    }

    if (statusMessage) {
      this.setStatus(statusMessage);
    }
  },

  async handleThreadEnd(force = false) {
    if (this.isSearchingNextThread) return;
    if (!force && !this.isAutoReloadEnabled) return;
    if (!this.threadBoard || !this.threadTitle) return;

    this.isSearchingNextThread = true;
    if (!force) {
      this.stopAutoReload();
      this.setStatus('1000レス以上を検知: 次スレを検索しています...');
    } else {
      this.setStatus('次スレを再検索しています...');
    }

    try {
      await this.refreshThreadList();
      const data = await API.getRawSubject(this.threadBoard);
      const nextThread =
        this.findNextThreadFromPosts(data) ||
        this.findNextThreadFromTitle(data);

      if (!nextThread) {
        if (force) {
          this.setStatus('次スレはまだ見つかりませんでした');
        } else {
          this.disableAutoReload('次スレが見つからなかったため、自動更新を停止しました');
        }
        this.isSearchingNextThread = false;
        return;
      }

      const nextHost = data.host || this.threadHost || this.listBoardHost || '';
      this.listBoardHost = nextHost;
      this.setStatus(`次スレを発見: ${nextThread.title} に移動します`);

      setTimeout(async () => {
        await this.refreshThreadList();
        if (force) {
          this.isAutoReloadEnabled = true;
          const toggleEl = document.getElementById('autoReloadToggle');
          if (toggleEl) {
            toggleEl.checked = true;
          }
        }
        this.selectThread(this.threadBoard, nextThread.key, nextThread.title, nextHost);
        this.isSearchingNextThread = false;
      }, 3000);
    } catch (e) {
      await this.refreshThreadList();
      if (force) {
        this.setStatus('次スレ検索エラー: ' + e.message);
      } else {
        this.disableAutoReload('次スレ検索エラーのため、自動更新を停止しました: ' + e.message);
      }
      this.isSearchingNextThread = false;
    }
  },

  findNextThreadFromPosts(subjectData) {
    const currentBoard = String(this.threadBoard || '');
    const currentKey = String(this.threadKey || '');
    const candidates = new Map();
    const recentPosts = Array.isArray(ThreadView.currentPosts)
      ? ThreadView.currentPosts.slice(-30)
      : [];

    for (const post of recentPosts) {
      const links = this.extractThreadLinks(post.body);
      for (const link of links) {
        if (link.board !== currentBoard || link.key === currentKey) {
          continue;
        }
        const thread = subjectData.threads.find((item) => item.key === link.key);
        if (thread) {
          candidates.set(thread.key, thread);
        }
      }
    }

    return Array.from(candidates.values()).sort((a, b) => b.ikioi - a.ikioi)[0] || null;
  },

  findNextThreadFromTitle(subjectData) {
    const current = this.parseThreadTitlePart(this.threadTitle);
    if (!current) {
      this.setStatus('次スレの判定ができませんでした（パート番号無し）');
      return null;
    }

    const expectedPart = current.part + 1;
    const normalizedBase = this.normalizeThreadTitle(current.base);

    const candidates = subjectData.threads.filter((thread) => {
      if (thread.key === String(this.threadKey)) {
        return false;
      }

      const parsed = this.parseThreadTitlePart(thread.title);
      if (!parsed || parsed.part !== expectedPart) {
        return false;
      }

      return this.normalizeThreadTitle(parsed.base) === normalizedBase;
    });

    candidates.sort((a, b) => b.ikioi - a.ikioi);
    return candidates[0] || null;
  },

  parseThreadTitlePart(title) {
    if (!title) return null;
    const normalized = this.normalizePartNotation(title);

    const patterns = [
      /^(.*?)(?:\s+|[-_])(?:part|pt)\.?\s*(\d+)(.*)$/i,
      /^(.*?)(?:\s+|[-_])#\s*(\d+)(.*)$/i,
      /^(.*?)(?:\s+|[-_])(?:その|其の)\s*(\d+)(.*)$/i,
      /^(.*?)(?:\s+|[-_])(?:ver|version)\.?\s*(\d+)(.*)$/i,
      /^(.*?)[★☆◆◇■□●○◎]\s*(\d+)(.*)$/i,
      /^(.*?)[\(（【\[]\s*(\d+)\s*[\)）】\]](.*)$/i,
      /^(.*?)(\d+)(?!.*\d)(.*)$/i,
    ];

    for (const pattern of patterns) {
      const match = normalized.match(pattern);
      if (!match) continue;

      const part = Number.parseInt(match[2], 10);
      if (!Number.isFinite(part)) continue;

      const base = `${match[1]} ${match[3]}`.trim();
      if (!base) continue;

      return { base, part };
    }

    return null;
  },

  normalizeThreadTitle(title) {
    return this.normalizePartNotation(title)
      .replace(/\[[^\]]*\]|\([^\)]*\)|（[^）]*）|【[^】]*】/g, ' ')
      .replace(/[★☆◆◇■□●○◎]/g, ' ')
      .replace(/\b(?:part|pt)\.?\s*\d+\b/gi, ' ')
      .replace(/\b(?:ver|version)\.?\s*\d+\b/gi, ' ')
      .replace(/(?:その|其の)\s*\d+/gi, ' ')
      .replace(/#\s*\d+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  },

  normalizePartNotation(title) {
    return String(title || '')
      .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
      .replace(/[＃]/g, '#')
      .replace(/[．]/g, '.')
      .replace(/[　]/g, ' ');
  },

  extractThreadLinks(body) {
    const text = String(body || '')
      .replace(/&amp;/g, '&')
      .replace(/&gt;/g, '>')
      .replace(/&lt;/g, '<')
      .replace(/<br\s*\/?>/gi, '\n');
    const links = [];
    const patterns = [
      /https?:\/\/[^\/]+\/test\/read\.cgi\/([^\/]+)\/(\d+)/gi,
      /https?:\/\/itest\.(?:5ch\.net|2ch\.net)\/[^\/]+\/test\/read\.cgi\/([^\/]+)\/(\d+)/gi,
      /https?:\/\/c\.5ch\.net\/test\/-\/([^\/]+)\/(\d+)/gi,
      /(?:^|[^/])\/test\/read\.cgi\/([^\/]+)\/(\d+)/gi,
      /(?:^|[^/])\/([^\/]+)\/dat\/(\d+)\.dat/gi,
    ];

    for (const pattern of patterns) {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        links.push({ board: match[1], key: match[2] });
      }
    }

    return links;
  },

  setStatus(message) {
    if (this.statusBarEl) {
      this.statusBarEl.textContent = message;
    }
  },

  showToast(type, title, message, duration = 5000) {
    if (!this.toastContainerEl) return;

    const icons = {
      error: '!',
      success: '+',
      info: 'i',
      warning: '*',
    };

    const el = document.createElement('div');
    el.className = `toast toast--${type}`;
    el.innerHTML = `
      <span class="toast__icon">${icons[type] || 'i'}</span>
      <div class="toast__body">
        <div class="toast__title">${title}</div>
        <div class="toast__message">${message}</div>
      </div>
    `;

    el.addEventListener('click', () => removeToast(el));
    this.toastContainerEl.appendChild(el);

    while (this.toastContainerEl.children.length > 5) {
      this.toastContainerEl.removeChild(this.toastContainerEl.firstChild);
    }

    setTimeout(() => removeToast(el), duration);
    this.setStatus(`${title}: ${message}`);

    function removeToast(toastEl) {
      if (!toastEl.parentNode) return;
      toastEl.classList.add('toast--removing');
      setTimeout(() => {
        if (toastEl.parentNode) toastEl.parentNode.removeChild(toastEl);
      }, 300);
    }
  },
};

document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
