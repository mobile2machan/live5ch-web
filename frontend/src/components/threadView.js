/**
 * スレッド本文表示コンポーネント
 * アンカーポップアップ機能つき
 */
const ThreadView = {
  postListEl: null,
  headerEl: null,
  titleEl: null,
  infoEl: null,
  mediaListEl: null,
  paneMediaEl: null,
  imageModalEl: null,
  currentPosts: [],   // 現在表示中の全レスを保持（アンカー参照用）
  isLoadingDiff: false, // loadDiff の排他ロック
  popupTimers: new Map(),
  repliesMap: new Map(), // レス番号(親) -> Set<レス番号(子)> のマッピング
  contextMenuEl: null,
  contextMenuTarget: null, // 右クリック対象のレス情報 { num, name, id, body }
  ngList: {
    ids: new Set(),
    names: new Set(),
    words: new Set(),
  },

  init() {
    this.postListEl = document.getElementById('postList');
    this.headerEl = document.getElementById('threadHeader');
    this.titleEl = document.getElementById('threadTitle');
    this.infoEl = document.getElementById('threadInfo');
    this.mediaListEl = document.getElementById('mediaList');
    
    // 設定読み込み
    this.loadSettings();
    this.paneMediaEl = document.getElementById('paneMedia');
    this.imageModalEl = document.getElementById('imageModal');

    // 画像モーダルを閉じる
    if (this.imageModalEl) {
      this.imageModalEl.addEventListener('click', () => {
        this.imageModalEl.style.display = 'none';
      });
    }

    // コンテキストメニューの初期化
    this.contextMenuEl = document.getElementById('postContextMenu');
    if (this.contextMenuEl) {
      // メニュー項目クリック
      this.contextMenuEl.querySelectorAll('.context-menu__item').forEach(item => {
        item.addEventListener('click', (e) => {
          const action = item.dataset.action;
          this.handleContextMenuAction(action);
          this.hideContextMenu();
        });
      });
      // メニュー外クリックで閉じる
      document.addEventListener('click', (e) => {
        if (!this.contextMenuEl.contains(e.target)) {
          this.hideContextMenu();
        }
      });
      // Escで閉じる
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') this.hideContextMenu();
      });
      // スクロールで閉じる
      if (this.postListEl) {
        this.postListEl.addEventListener('scroll', () => this.hideContextMenu());
      }
    }
  },

  showImageModal(url) {
    if (!this.imageModalEl) return;
    const imgEl = this.imageModalEl.querySelector('#imageModalImg');
    if (imgEl) imgEl.src = url;
    this.imageModalEl.style.display = 'flex';
  },

  async load(board, key, title) {
    this.headerEl.style.display = 'block';
    this.titleEl.textContent = title || '読み込み中...';
    this.infoEl.textContent = '';
    this.postListEl.innerHTML = '<div class="loading">読み込み中</div>';

    // 前回の状態をリセット
    this.currentPosts = [];
    this.repliesMap.clear();
    if (this.mediaListEl) this.mediaListEl.innerHTML = '';
    if (this.paneMediaEl) this.paneMediaEl.style.display = 'none';

    try {
      const data = await API.getPosts(board, key);
      if (data.host && App.threadBoard === board && App.threadKey === key) {
        App.threadHost = data.host;
        if (!App.listBoardHost) {
          App.listBoardHost = data.host;
        }
        PostForm.setTarget(board, key, data.host);
      }
      this.titleEl.textContent = data.title || title;
      this.infoEl.textContent = `${data.totalCount}レス — ${board}/${key}`;
      this.currentPosts = data.posts;
      this.render(data.posts);
      this.scrollToBottomInstant();

      // 画像遅延読み込みでスクロール位置がずれるのを防ぐ
      this.postListEl.querySelectorAll('img').forEach(img => {
        img.addEventListener('load', () => this.scrollToBottomInstant());
      });
      
      // 1000レス到達チェック
      this.checkThreadEnd(data.totalCount);
      
      // スレッド一覧側の表示も更新
      if (typeof ThreadList !== 'undefined' && ThreadList.updateThreadCounts) {
        ThreadList.updateThreadCounts(key, data.totalCount, data.totalCount);
      }
      
    } catch (e) {
      this.postListEl.innerHTML = `<div class="error-message">${e.message}</div>`;
      App.showToast('error', 'スレッド読み込み失敗', e.message);
    }
  },

  /**
   * 差分レスのみを取得して追加（自動リロード用）
   */
  async loadDiff(board, key) {
    if (this.currentPosts.length === 0) return;
    if (this.isLoadingDiff) return; // 排他: 既にリクエスト中ならスキップ
    this.isLoadingDiff = true;
    const fromNum = this.currentPosts.length + 1;
    
    try {
      const data = await API.getPosts(board, key, fromNum);
      if (data.host && App.threadBoard === board && App.threadKey === key) {
        App.threadHost = data.host;
        PostForm.setTarget(board, key, data.host);
      }
      if (data.posts && data.posts.length > 0) {
        this.infoEl.textContent = `${data.totalCount}レス — ${board}/${key}`;
        this.appendPosts(data.posts, true);
        this.checkThreadEnd(data.totalCount);
        // スレッド一覧側の表示も更新
        if (typeof ThreadList !== 'undefined' && ThreadList.updateThreadCounts) {
          ThreadList.updateThreadCounts(key, data.totalCount, data.totalCount);
        }
      }
    } catch (e) {
      // 404 (DAT落ち) の場合は自動更新を停止
      if (e.message && e.message.includes('404')) {
        App.disableAutoReload('スレッドが終了（DAT落ち）したため自動更新を停止しました');
      } else {
        // その他のエラーはバックグラウンドなので警告レベル
        App.showToast('warning', 'スレ取得/更新エラー', e.message, 3000);
      }
    } finally {
      this.isLoadingDiff = false;
    }
  },

  /**
   * スレッド終了（1000レス）を判定し、次スレ検索をキック
   */
  checkThreadEnd(totalCount) {
    if (totalCount >= 1000) {
      if (App.isAutoReloadEnabled) {
        App.disableAutoReload('1000レスに達したため自動更新を停止しました');
      }
      setTimeout(() => App.handleThreadEnd(), 1000);
    }
  },

  render(posts) {
    this.postListEl.innerHTML = '';
    for (const post of posts) {
      this.addPostToDOM(post, false, false, false);
    }
  },

  /**
   * 差分レスを末尾に追加（実況モード向け）
   */
  appendPosts(newPosts, autoScroll = false) {
    const isScrolledToBottom = this.isScrolledToBottom();
    
    // 前回の新着ハイライトをすべて解除する
    if (this.postListEl) {
      this.postListEl.querySelectorAll('.post--new').forEach(el => {
        el.classList.remove('post--new');
      });
    }
    
    // 既存レス番号のセットを作成（重複防止）
    const existingNums = new Set(this.currentPosts.map(p => p.num));
    
    for (const post of newPosts) {
      if (existingNums.has(post.num)) continue; // 重複スキップ
      this.currentPosts.push(post);
      this.addPostToDOM(post, true, autoScroll, isScrolledToBottom);
    }

    // 自動スクロールが指定されている、かつ元々一番下にいた場合のみ追従
    if (autoScroll && isScrolledToBottom) {
      this.scrollToBottom();
    }
  },

  addPostToDOM(post, isNew, autoScroll, isScrolledToBottom) {
    // 1. 本文からアンカー先を抽出し、repliesMap を更新＆親のUIを更新
    const anchors = this.extractAnchors(post.body);
    for (const targetNum of anchors) {
      if (targetNum < post.num) { // 未来へのアンカーは無視（無限ループ・不整合防止）
        if (!this.repliesMap.has(targetNum)) {
          this.repliesMap.set(targetNum, new Set());
        }
        this.repliesMap.get(targetNum).add(post.num);
        
        // 親レスがすでにDOMにある場合は、そのヘッダを(has-replies)にしてクリッカブルにする
        const parentHeaders = this.postListEl.querySelectorAll(`.post[data-num="${targetNum}"] > .post__header:not(.has-replies)`);
        parentHeaders.forEach(el => {
          el.classList.add('has-replies');
          el.title = 'クリックして返信レスを展開';
          const numEl = el.querySelector('.post__num');
          if (numEl) numEl.classList.add('has-replies');
        });
        
        // すでに展開表示されている親なら、動的にそこへもレスを追加する（リアルタイム性）
        const parentPosts = this.postListEl.querySelectorAll(`.post[data-num="${targetNum}"]`);
        parentPosts.forEach(parentEl => {
          if (parentEl.dataset.expanded === "true") {
            const repliesContainer = parentEl.querySelector(':scope > .post__replies');
            if (repliesContainer) {
              const inlineEl = this.createPostElement(post, isNew, true);
              repliesContainer.appendChild(inlineEl);
            }
          }
        });
      }
    }

    // 2. 本流（Main）の要素を作成して追加
    const mainEl = this.createPostElement(post, isNew, false);
    this.postListEl.appendChild(mainEl);

    if (autoScroll && isScrolledToBottom) {
      mainEl.querySelectorAll('img').forEach(img => {
        img.addEventListener('load', () => this.scrollToBottom());
      });
    }
  },

  extractAnchors(body) {
    const anchors = new Set();
    const regex = /(?:>>|&gt;&gt;)(\d+)/g;
    let match;
    while ((match = regex.exec(body)) !== null) {
      anchors.add(parseInt(match[1], 10));
    }
    return Array.from(anchors);
  },

  createPostElement(post, isNew = false, isInline = false) {
    const el = document.createElement('div');
    const isOp = post.num === 1 ? ' post--op' : '';
    const isNewClass = isNew ? ' post--new' : '';
    const isInlineClass = isInline ? ' post--inline' : '';
    el.className = 'post' + isOp + isNewClass + isInlineClass;
    if (!isInline) {
      el.id = `post-${post.num}`;
    }
    el.dataset.num = post.num;

    const bodyHtml = this.processBody(post.body, post.num, isInline);
    const hasRepliesClass = (this.repliesMap.has(post.num) && this.repliesMap.get(post.num).size > 0) ? ' has-replies' : '';

    // NG判定
    const ngReason = this.checkNG(post);
    if (ngReason) {
      el.classList.add('post--ng');
      el.innerHTML = `
        <div class="post__header">
          <span class="post__num">${post.num}</span>
          <span class="post__ng-message">あぼーん (${ngReason})</span>
        </div>
      `;
      return el;
    }

    // メールの表示形式: sage -> ▼, その他 -> □, 空 -> なし
    let mailHtml = '';
    if (post.mail) {
      if (post.mail.toLowerCase() === 'sage') {
        mailHtml = `<span class="post__mail" title="sage">▼</span>`;
      } else {
        mailHtml = `<span class="post__mail" title="${this.escapeHtml(post.mail)}">□</span>`;
      }
    }

    el.innerHTML = `
      <div class="post__header${hasRepliesClass}" title="${hasRepliesClass ? 'クリックして返信レスを展開' : ''}">
        <span class="post__num${hasRepliesClass}">${post.num}</span>
        <span class="post__name" title="${this.escapeHtml(post.name)}">${this.sanitizeName(post.name)}</span>
        ${mailHtml}
        <span class="post__datetime" title="${this.escapeHtml(post.datetime)}">${this.escapeHtml(post.datetime)}</span>
        ${post.id ? `<span class="post__id" data-id="${this.escapeHtml(post.id)}" title="ID:${this.escapeHtml(post.id)}">ID:${this.escapeHtml(post.id)}</span>` : ''}
      </div>
      <div class="post__body">${bodyHtml}</div>
      <div class="post__replies" style="display: none;"></div>
    `;

    this.bindPostEvents(el);

    return el;
  },

  bindPostEvents(el) {
    el.querySelectorAll('.anchor-link').forEach(anchor => {
      // マウスオーバーでポップアップ
      anchor.addEventListener('mouseenter', (e) => {
        // 所属している親ポップアップがあれば、自身の表示前に維持タイマーをかける
        let parentPopup = anchor.closest('.anchor-popup');
        if (parentPopup) this.keepAliveTree(parentPopup);
        this.showAnchorPopup(e, anchor);
      });
      // マウスが外れたらポップアップ非表示（タイマー始動）
      anchor.addEventListener('mouseleave', () => {
        this.hideAnchorPopup(anchor);
        // 親ポップアップにも非表示タイマーをかける（そのまま外へ出た場合を考慮）
        let parentPopup = anchor.closest('.anchor-popup');
        if (parentPopup) this.startHideTree(parentPopup);
      });
      
      // クリックで該当レスへスクロール
      anchor.addEventListener('click', (e) => {
        e.preventDefault();
        const num = anchor.dataset.num;
        const target = document.getElementById(`post-${num}`);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          target.style.transition = 'background 0.3s ease';
          const origBg = target.style.background;
          target.style.background = 'rgba(88, 166, 255, 0.4)';
          setTimeout(() => { target.style.background = origBg; }, 1000);
        }
      });
    });

    el.querySelectorAll('.clickable-img').forEach(img => {
      img.addEventListener('click', (e) => {
        e.preventDefault();
        this.showImageModal(img.dataset.url);
      });
    });

    // レスヘッダ全体クリック時のツリー（インライン）展開/格納イベント
    const headerEl = el.querySelector(':scope > .post__header');
    if (headerEl) {
      headerEl.addEventListener('click', (e) => {
        // IDやアンカー等の他リンククリック時を除外
        if (e.target.closest('.anchor-link') || e.target.closest('a')) return;
        
        // テキスト選択中の誤クリックを除外
        if (window.getSelection().toString().length > 0) return;

        if (!headerEl.classList.contains('has-replies')) return;
        
        const isExpanded = el.dataset.expanded === "true";
        const repliesContainer = el.querySelector(':scope > .post__replies');
        if (!repliesContainer) return;

        if (isExpanded) {
          repliesContainer.style.display = 'none';
          el.dataset.expanded = "false";
        } else {
          // 初期展開（中身が空なら、repliesMapから検索して全て挿入）
          if (repliesContainer.children.length === 0) {
            const num = parseInt(el.dataset.num, 10);
            const childNums = this.repliesMap.get(num) || new Set();
            for (const cNum of childNums) {
              const cPost = this.currentPosts.find(p => p.num === cNum);
              if (cPost) {
                // 子レスを展開追加（isNew=false，isInline=true）
                const childEl = this.createPostElement(cPost, false, true);
                repliesContainer.appendChild(childEl);
              }
            }
          }
          repliesContainer.style.display = 'flex';
          el.dataset.expanded = "true";
        }
      });
    }

    // IDクリックでそのIDのレスを抽出
    const idEl = el.querySelector(':scope > .post__header .post__id');
    if (idEl) {
      idEl.addEventListener('click', (e) => {
        e.preventDefault();
        // IDクリック時は抽出（ハイライト）を優先実行
        const id = idEl.dataset.id;
        if (id) {
          this.filterPostsById(id);
        }
      });
    }

    // レス番号の右クリックでコンテキストメニューを表示
    const numEl = el.querySelector(':scope > .post__header .post__num');
    if (numEl) {
      numEl.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const num = parseInt(el.dataset.num, 10);
        const post = this.currentPosts.find(p => p.num === num);
        if (post) {
          this.contextMenuTarget = {
            num: post.num,
            name: post.name,
            id: post.id || '',
            body: post.body,
          };
          this.showContextMenu(e.clientX, e.clientY);
        }
      });
    }
  },

  /**
   * レス本文のHTML処理
   * - 画像リンク（.jpg, .png etc）をインライン画像に変換＆メディアパレットへ追加
   * - アンカー（>>1 等）をクリッカブルなリンクに変換
   */
  processBody(html, postNum, isInline = false) {
    let processed = html;

    // 1. 本文からすべてのURL（プレーンテキスト・タグ両方）を抽出してメディア一覧に登録（本流のみ）
    if (!isInline) {
      const allUrls = html.match(/https?:\/\/[^\s<>"']+/gi) || [];
      const addedUrls = new Set();
      allUrls.forEach(url => {
         if (/\.(?:jpg|jpeg|png|gif|webp|bmp)(?:\?[^\s<>"']*)?$/i.test(url)) {
            if (!addedUrls.has(url)) {
               this.addMediaItem(url, postNum);
               addedUrls.add(url);
            }
         }
      });
    }

    // 2. rep2式の <a>タグ画像リンク にプレビュー付与
    const aTagImgRegex = /<a href="([^"]+\.(?:jpg|jpeg|png|gif|webp|bmp)(?:\?[^"]*)?)"[^>]*>.*?<\/a>/gi;
    processed = processed.replace(aTagImgRegex, (match, url) => {
      return `${match}<div class="post__image-preview"><a href="${url}" target="_blank"><img src="${url}" loading="lazy" alt="image" onerror="this.style.display='none'"></a></div>`;
    });

    // 3. リンク化されていないプレーンテキストのURLをリンク化
    // <a>タグのhref属性やinnerTextを二重置換しないための安全な正規表現
    // (?<!>) は直前に > がないこと、(?![^<]*>) はタグ属性の中にいないことを担保
    const plainUrlRegex = /(?<!>)(https?:\/\/[^\s<>"']+)(?![^<]*>)/gi;
    processed = processed.replace(plainUrlRegex, (url) => {
       // 画像ならプレビューもつける
       if (/\.(?:jpg|jpeg|png|gif|webp|bmp)(?:\?[^\s<>"']*)?$/i.test(url)) {
          return `<a href="${url}" target="_blank" class="post__link--image">${url}</a><div class="post__image-preview"><a href="${url}" target="_blank"><img src="${url}" loading="lazy" alt="image" onerror="this.style.display='none'"></a></div>`;
       }
       return `<a href="${url}" target="_blank">${url}</a>`;
    });

    // 4. 既存のアンカーリンク（rep2のDAT内にある <a> タグ）およびプレーンテキストのアンカー
    processed = processed.replace(
      /&gt;&gt;(\d+)/g,
      '<span class="anchor-link" data-num="$1">&gt;&gt;$1</span>'
    );
    processed = processed.replace(
      />>(\d+)/g,
      '<span class="anchor-link" data-num="$1">&gt;&gt;$1</span>'
    );

    return processed;
  },

  /**
   * 右側ペイン（メディア一覧）に画像サムネイルを追加する
   */
  addMediaItem(url, postNum) {
    if (!this.mediaListEl || !this.paneMediaEl) return;
    
    // 画像が1枚以上見つかったらペインを表示
    if (this.paneMediaEl.style.display === 'none') {
      this.paneMediaEl.style.display = 'flex';
    }
    
    const itemEl = document.createElement('div');
    itemEl.className = 'media-item';
    
    itemEl.innerHTML = `
      <img src="${url}" loading="lazy" onerror="this.parentElement.style.display='none'" class="media-thumbnail">
      <div class="media-item__badge" title="該当レスへ移動">>>${postNum}</div>
    `;

    // 画像クリックで拡大
    const thumbEl = itemEl.querySelector('.media-thumbnail');
    if (thumbEl) {
      thumbEl.addEventListener('click', () => {
        this.showImageModal(url);
      });
    }

    // バッジクリックで該当レスへスクロール
    const badgeEl = itemEl.querySelector('.media-item__badge');
    if (badgeEl) {
      badgeEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = document.getElementById(`post-${postNum}`);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          target.style.transition = 'background 0.3s ease';
          const origBg = target.style.background;
          target.style.background = 'rgba(88, 166, 255, 0.4)';
          setTimeout(() => { target.style.background = origBg; }, 1000);
        }
      });
    }

    this.mediaListEl.appendChild(itemEl);
  },

  showAnchorPopup(event, anchorEl) {
    const num = parseInt(anchorEl.dataset.num, 10);
    const targetPost = this.currentPosts.find(p => p.num === num);
    if (!targetPost) return;

    // キャンセル破棄タイマーがあれば解除
    if (this.popupTimers.has(anchorEl)) {
      clearTimeout(this.popupTimers.get(anchorEl));
      this.popupTimers.delete(anchorEl);
    }
    // すでにこのアンカー用のポップアップがあれば無視
    if (anchorEl._popupEl) return;

    const popupEl = document.createElement('div');
    popupEl.className = 'anchor-popup';
    popupEl.sourceAnchor = anchorEl;
    popupEl.parentPopup = anchorEl.closest('.anchor-popup');
    
    // Popupの中身もisInline扱いで再展開（無限再帰を防ぐためrepliesコンテナは付けない）
    const bodyHtml = this.processBody(targetPost.body, targetPost.num, true);
    const hasRepliesClass = (this.repliesMap.has(targetPost.num) && this.repliesMap.get(targetPost.num).size > 0) ? ' has-replies' : '';

    popupEl.dataset.num = targetPost.num;
    popupEl.innerHTML = `
      <div class="post__header${hasRepliesClass}" title="${hasRepliesClass ? 'クリックして返信レスを展開' : ''}">
        <span class="post__num${hasRepliesClass}">${targetPost.num}</span>
        <span class="post__name">${this.sanitizeName(targetPost.name)}</span>
        <span class="post__datetime">${this.escapeHtml(targetPost.datetime)}</span>
        ${targetPost.id ? `<span class="post__id" data-id="${this.escapeHtml(targetPost.id)}">ID:${this.escapeHtml(targetPost.id)}</span>` : ''}
      </div>
      <div class="post__body">${bodyHtml}</div>
      <div class="post__replies" style="display: none;"></div>
    `;

    this.bindPostEvents(popupEl);

    // ポップアップ自身に乗ったら破棄を全キャンセル（親ツリー含め）
    popupEl.addEventListener('mouseenter', () => {
      this.keepAliveTree(popupEl);
    });
    // 出たら破棄タイマー始動（親ツリー含め）
    popupEl.addEventListener('mouseleave', () => {
      this.startHideTree(popupEl);
    });

    document.body.appendChild(popupEl);
    anchorEl._popupEl = popupEl;

    // 位置設定 (ビューポート基準)
    popupEl.style.display = 'block';
    const rect = anchorEl.getBoundingClientRect();
    let left = rect.left;
    let top = rect.bottom + 4;

    // DOMに追加してからサイズを取得
    const pRect = popupEl.getBoundingClientRect();
    if (left + pRect.width > window.innerWidth) {
      left = window.innerWidth - pRect.width - 10;
    }
    if (top + pRect.height > window.innerHeight) {
      top = rect.top - pRect.height - 4; // 上に出す
    }
    
    popupEl.style.left = Math.max(0, left) + 'px';
    popupEl.style.top = Math.max(0, top) + 'px';
  },

  keepAliveTree(popupEl) {
    let p = popupEl;
    while (p) {
      if (p.sourceAnchor && this.popupTimers.has(p.sourceAnchor)) {
        clearTimeout(this.popupTimers.get(p.sourceAnchor));
        this.popupTimers.delete(p.sourceAnchor);
      }
      p = p.parentPopup;
    }
  },

  startHideTree(popupEl) {
    let p = popupEl;
    while (p) {
      if (p.sourceAnchor) {
        this.hideAnchorPopup(p.sourceAnchor);
      }
      p = p.parentPopup;
    }
  },

  hideAnchorPopup(anchorEl) {
    if (this.popupTimers.has(anchorEl)) {
      clearTimeout(this.popupTimers.get(anchorEl));
    }
    // すぐに消さず猶予を持たせる
    const timer = setTimeout(() => {
      if (anchorEl._popupEl) {
        anchorEl._popupEl.remove();
        anchorEl._popupEl = null;
      }
      this.popupTimers.delete(anchorEl);
    }, 400); // マウス移動を考慮し猶予を少し長めに設定
    this.popupTimers.set(anchorEl, timer);
  },

  scrollToBottom() {
    this.postListEl.scrollTo({ top: this.postListEl.scrollHeight, behavior: 'smooth' });
  },

  scrollToBottomInstant() {
    this.postListEl.scrollTop = this.postListEl.scrollHeight;
  },

  isScrolledToBottom() {
    // スクロール位置が末尾から50px以内なら「一番下にいる」と判定
    const { scrollTop, scrollHeight, clientHeight } = this.postListEl;
    return scrollHeight - scrollTop - clientHeight < 50;
  },

  escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  },

  /**
   * 名前欄用のHTMLサニタイズ
   * 5chのDAT名前欄には <b>, </b>, <span style="..."> 等が含まれるため、
   * これらの安全なタグのみ許可し、それ以外はエスケープする
   */
  sanitizeName(str) {
    if (!str) return '';
    // 許可するタグ: <b>, </b>, <span ...>, </span>, <font ...>, </font>
    // それ以外のタグは &lt;tag&gt; にエスケープ
    return str.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g, (match, slash, tag, attrs) => {
      const lowerTag = tag.toLowerCase();
      if (['b', 'span', 'font', 'i', 'small'].includes(lowerTag)) {
        // style属性のみ許可（on*イベント系を除去）
        const safeAttrs = attrs.replace(/\s*on\w+\s*=\s*["'][^"']*["']/gi, '');
        return `<${slash}${tag}${safeAttrs}>`;
      }
      // 許可されないタグはエスケープ
      return this.escapeHtml(match);
    });
  },

  // ========== コンテキストメニュー ==========

  showContextMenu(x, y) {
    if (!this.contextMenuEl) return;
    this.contextMenuEl.style.display = 'block';

    // 画面外にはみ出さないよう位置を調整
    const rect = this.contextMenuEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (x + rect.width > vw) x = vw - rect.width - 8;
    if (y + rect.height > vh) y = vh - rect.height - 8;
    if (x < 0) x = 8;
    if (y < 0) y = 8;

    this.contextMenuEl.style.left = x + 'px';
    this.contextMenuEl.style.top = y + 'px';
  },

  hideContextMenu() {
    if (this.contextMenuEl) {
      this.contextMenuEl.style.display = 'none';
    }
  },

  handleContextMenuAction(action) {
    const t = this.contextMenuTarget;
    if (!t) return;

    const messageEl = document.getElementById('postMessage');

    switch (action) {
      case 'reply': {
        // >>N を書き込みフォームに挿入
        if (messageEl) {
          const anchor = `>>${t.num}\n`;
          messageEl.value += anchor;
          messageEl.focus();
          messageEl.setSelectionRange(messageEl.value.length, messageEl.value.length);
        }
        break;
      }

      case 'quote': {
        // >>N + 本文を引用（>付き）で書き込みフォームに挿入
        if (messageEl) {
          const plainBody = this.htmlToText(t.body);
          const quoted = plainBody.split('\n').map(l => `>${l}`).join('\n');
          messageEl.value += `>>${t.num}\n${quoted}\n`;
          messageEl.focus();
          messageEl.setSelectionRange(messageEl.value.length, messageEl.value.length);
        }
        break;
      }

      case 'quoteNameReply': {
        // >>N + 名前引用
        if (messageEl) {
          messageEl.value += `>>${t.num}\n>${t.name}\n`;
          messageEl.focus();
          messageEl.setSelectionRange(messageEl.value.length, messageEl.value.length);
        }
        break;
      }

      case 'copyUrl': {
        // このレスのURLをクリップボードにコピー
        const board = App.threadBoard;
        const key = App.threadKey;
        const host = App.threadHost || 'sora.5ch.io';
        const url = `https://${host}/test/read.cgi/${board}/${key}/${t.num}`;
        navigator.clipboard.writeText(url).then(() => {
          App.showToast('success', 'コピー完了', `レス${t.num}のURLをコピーしました`);
        }).catch(() => {
          App.showToast('error', 'コピー失敗', 'クリップボードへのアクセスができませんでした');
        });
        break;
      }

      case 'copyQuote': {
        // 引用符付きでクリップボードにコピー
        const plainBody = this.htmlToText(t.body);
        const quoted = plainBody.split('\n').map(l => `>${l}`).join('\n');
        const text = `${t.num} ${t.name}\n${quoted}`;
        navigator.clipboard.writeText(text).then(() => {
          App.showToast('success', 'コピー完了', `レス${t.num}を引用形式でコピーしました`);
        }).catch(() => {
          App.showToast('error', 'コピー失敗', 'クリップボードへのアクセスができませんでした');
        });
        break;
      }

      case 'ngId': {
        if (t.id) {
          this.ngList.ids.add(t.id);
          this.applyNG();
          App.showToast('info', 'NG ID追加', `ID:${t.id} をNGリストに追加しました`);
        } else {
          App.showToast('warning', 'NG ID追加', 'このレスにはIDがありません');
        }
        break;
      }

      case 'ngName': {
        this.ngList.names.add(t.name);
        this.applyNG();
        App.showToast('info', 'NG名前追加', `「${t.name}」をNGリストに追加しました`);
        break;
      }

      case 'filterById': {
        if (t.id) {
          // 全レスの中からこのIDのレスのみハイライト
          this.filterPostsById(t.id);
          App.showToast('info', 'IDフィルタ', `ID:${t.id} のレスをハイライト中`);
        } else {
          App.showToast('warning', 'IDフィルタ', 'このレスにはIDがありません');
        }
        break;
      }
    }
  },

  /**
   * HTMLタグを除去してプレーンテキストに変換
   */
  htmlToText(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return tmp.textContent || tmp.innerText || '';
  },

  /**
   * 特定IDのレスだけをハイライト表示する
   */
  filterPostsById(targetId) {
    // すべての post 要素を取得
    const allPosts = this.postListEl.querySelectorAll('.post');
    let matchCount = 0;

    allPosts.forEach(postEl => {
      const idEl = postEl.querySelector('.post__id');
      const postId = idEl ? idEl.dataset.id : '';
      if (postId === targetId) {
        postEl.classList.add('post--highlight');
        postEl.classList.remove('post--dimmed');
        matchCount++;
      } else {
        postEl.classList.remove('post--highlight');
        postEl.classList.add('post--dimmed');
      }
    });

    // 解除用のクリックリスナー（1回だけ、あるいはEsc）
    const restoreHandler = (e) => {
      // ハイライト中の要素以外をクリックしたら解除、または特定操作
      allPosts.forEach(p => {
        p.classList.remove('post--highlight', 'post--dimmed');
      });
      App.showToast('info', 'IDフィルタ解除', '全レスの表示を復元しました');
      document.removeEventListener('keydown', escHandler);
      // document.removeEventListener('click', restoreHandler); // 必要に応じて
    };

    const escHandler = (e) => {
      if (e.key === 'Escape') restoreHandler();
    };

    document.addEventListener('keydown', escHandler, { once: true });

    App.showToast('info', 'IDフィルタ', `ID:${targetId} → ${matchCount}件をハイライト中（Escで解除）`);
  },

  /**
   * NG判定を行う
   * @returns {string|null} NG理由（ヒットしなければnull）
   */
  checkNG(post) {
    if (this.ngList.ids.has(post.id)) return 'ID';
    if (this.ngList.names.has(post.name)) return '名前';
    for (const word of this.ngList.words) {
      if (post.body.includes(word)) return 'ワード';
    }
    return null;
  },

  /**
   * 現在表示中のレスにNG設定を再適用する（あぼーん化）
   */
  async applyNG() {
    // サーバーに保存
    try {
      await API.saveNGConfig({
        ids: Array.from(this.ngList.ids),
        names: Array.from(this.ngList.names),
        words: Array.from(this.ngList.words),
      });
    } catch (e) {
      console.error('NG設定保存エラー:', e);
    }
    
    // 再レンダリング
    this.render(this.currentPosts);
    // スクロール位置は維持したい場合は工夫が必要だが、一旦シンプルに
  },

  /**
   * サーバーから設定を読み込む
   */
  async loadSettings() {
    try {
      const config = await API.getNGConfig();
      this.ngList.ids = new Set(config.ids || []);
      this.ngList.names = new Set(config.names || []);
      this.ngList.words = new Set(config.words || []);
    } catch (e) {
      console.error('設定読み込み失敗:', e);
    }
  },
};
