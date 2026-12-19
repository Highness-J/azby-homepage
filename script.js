(function () {
  'use strict';

  /* ---------- 테마 / 연도 ---------- */
  var root = document.documentElement;
  var saved = localStorage.getItem('theme');
  var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  root.setAttribute('data-theme', saved || (prefersDark ? 'dark' : 'light'));

  document.getElementById('theme-toggle').addEventListener('click', function () {
    var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    localStorage.setItem('theme', next);
  });
  document.getElementById('year').textContent = new Date().getFullYear();

  /* ---------- 기록(Notes) ---------- */
  var REPO = 'Highness-J/azby-homepage';
  var FILE = 'notes.json';
  var NOW_FILE = 'now.json';
  var BRANCH = 'main';
  function api(file) { return 'https://api.github.com/repos/' + REPO + '/contents/' + file; }
  var AUTHOR = { name: 'Highness-J', email: '356596359+Highness-J@users.noreply.github.com' };
  var TOKEN_KEY = 'azby_gh_token';

  var $ = function (id) { return document.getElementById(id); };
  var listEl = $('notes-list'), adminBar = $('admin-bar'), statusEl = $('admin-status');
  var form = $('note-form'), dialog = $('admin-dialog');

  var notes = [];
  var sha = null;          // 관리자 모드에서 저장할 때 필요한 파일 버전 (notes.json)
  var nowSha = null;       // now.json 버전
  var now = emptyNow();
  var busy = false;

  function emptyNow() { return { updated: '', doing: [], learning: [], reading: [] }; }
  function token() { return localStorage.getItem(TOKEN_KEY); }
  function isAdmin() { return !!token() && sha !== null && nowSha !== null; }

  function decodeB64(b64) {
    var bin = atob(b64.replace(/\s/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }
  function encodeB64(text) {
    var bytes = new TextEncoder().encode(text), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function ghHeaders() {
    return { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + token() };
  }
  function clean(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.map(function (n) {
      return { id: String(n.id || ''), date: String(n.date || ''), title: String(n.title || ''), body: String(n.body || '') };
    });
  }
  var NOW_KEYS = ['doing', 'learning', 'reading'];
  var NOW_LIMIT = 5;
  var BOOK_MAX = 2000;
  var expanded = {};
  function cleanNow(o) {
    var out = emptyNow();
    o = o && typeof o === 'object' ? o : {};
    out.updated = String(o.updated || '');
    NOW_KEYS.forEach(function (k) {
      out[k] = (Array.isArray(o[k]) ? o[k] : []).map(function (x) {
        var item = { id: String(x.id || ''), text: String(x.text || '') };
        if (k === 'reading') {
          if (x.title) item.title = String(x.title);
          if (x.author) item.author = String(x.author);
          if (x.content) item.content = String(x.content).slice(0, BOOK_MAX);
          if (x.review) item.review = String(x.review);
          var r = parseInt(x.rating, 10);
          if (r >= 1 && r <= 5) item.rating = r;
        }
        return item;
      });
    });
    return out;
  }
  function todayStr() {
    var d = new Date(), p = function (x) { return String(x).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function setStatus(msg, isErr) {
    statusEl.textContent = msg || '';
    statusEl.style.color = isErr ? '#d33' : '';
  }

  /* 읽기: 방문자는 공개 파일, 관리자는 GitHub API(항상 최신) */
  function loadPublic() {
    return fetch(FILE, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('불러오기 실패 (' + r.status + ')');
      return r.json();
    }).then(function (data) { notes = clean(data); sha = null; });
  }
  function loadNowPublic() {
    return fetch(NOW_FILE, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('불러오기 실패 (' + r.status + ')');
      return r.json();
    }).then(function (data) { now = cleanNow(data); nowSha = null; });
  }
  function ghGet(file) {
    return fetch(api(file) + '?ref=' + BRANCH, { headers: ghHeaders(), cache: 'no-store' }).then(function (r) {
      if (r.status === 401 || r.status === 403) {
        localStorage.removeItem(TOKEN_KEY);
        throw new Error('토큰이 만료되었거나 권한이 없습니다. 다시 로그인하세요.');
      }
      if (!r.ok) throw new Error('불러오기 실패 (' + r.status + ')');
      return r.json();
    });
  }
  function loadAdmin() {
    return Promise.all([ghGet(FILE), ghGet(NOW_FILE)]).then(function (res) {
      notes = clean(JSON.parse(decodeB64(res[0].content)));
      sha = res[0].sha;
      now = cleanNow(JSON.parse(decodeB64(res[1].content)));
      nowSha = res[1].sha;
    });
  }
  function loadPublicAll() { return Promise.all([loadPublic(), loadNowPublic()]); }
  function load() {
    var p = token() ? loadAdmin().catch(function (e) {
      setStatus(e.message, true);
      return loadPublicAll();
    }) : loadPublicAll();
    return p.then(render).catch(function (e) {
      listEl.textContent = '';
      var li = document.createElement('li');
      li.className = 'muted';
      li.textContent = '기록을 불러오지 못했습니다. ' + e.message;
      listEl.appendChild(li);
    });
  }

  /* 쓰기: 바뀐 목록 전체를 notes.json 한 파일로 커밋 */
  function persist(next, message, file) {
    file = file || FILE;
    var isNow = file === NOW_FILE;
    if (busy) return Promise.reject(new Error('저장 중입니다. 잠시 기다려주세요.'));
    busy = true;
    setStatus('저장 중…');
    var body = {
      message: message,
      content: encodeB64(JSON.stringify(next, null, 2) + '\n'),
      sha: isNow ? nowSha : sha,
      branch: BRANCH,
      committer: AUTHOR,
      author: AUTHOR
    };
    return fetch(api(file), {
      method: 'PUT',
      headers: Object.assign({ 'Content-Type': 'application/json' }, ghHeaders()),
      body: JSON.stringify(body)
    }).then(function (r) {
      if (r.status === 409 || r.status === 422) {
        return loadAdmin().then(render).then(function () {
          throw new Error('다른 곳에서 먼저 수정되어 최신 내용으로 새로고침했습니다. 다시 시도하세요.');
        });
      }
      if (r.status === 401 || r.status === 403 || r.status === 404) {
        throw new Error('저장 권한이 없습니다. 토큰의 Contents 쓰기 권한을 확인하세요. (' + r.status + ')');
      }
      if (!r.ok) throw new Error('저장 실패 (' + r.status + ')');
      return r.json();
    }).then(function (res) {
      if (isNow) { nowSha = res.content.sha; now = next; } else { sha = res.content.sha; notes = next; }
      render();
      setStatus('저장되었습니다. 방문자 화면에는 1~2분 뒤 반영됩니다.');
    }).catch(function (e) {
      setStatus(e.message, true);
      throw e;
    }).then(function () { busy = false; }, function (e) { busy = false; throw e; });
  }

  /* 화면: 지금(Now) */
  function renderNow() {
    NOW_KEYS.forEach(function (k) {
      var ul = $('now-' + k);
      ul.textContent = '';
      var items = now[k];
      var collapsed = items.length > NOW_LIMIT && !expanded[k];
      items.forEach(function (it, idx) {
        if (collapsed && idx >= NOW_LIMIT) return;
        var li = document.createElement('li');
        var span = document.createElement('span');
        span.className = 'now-text';
        span.textContent = it.text;
        if (k === 'reading') {
          span.classList.add('clickable');
          span.tabIndex = 0;
          span.setAttribute('role', 'button');
          span.title = '자세히 보기';
          span.addEventListener('click', function () { openBook(it); });
          span.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openBook(it); }
          });
          if (it.rating) {
            var st = document.createElement('span');
            st.className = 'now-stars';
            st.textContent = '★'.repeat(it.rating);
            st.setAttribute('aria-label', '별점 ' + it.rating + '점');
            span.appendChild(document.createTextNode(' '));
            span.appendChild(st);
          }
        }
        li.appendChild(span);
        if (isAdmin()) {
          var act = document.createElement('span');
          act.className = 'now-item-actions';
          var edit = document.createElement('button');
          edit.type = 'button'; edit.textContent = '+'; edit.title = '수정'; edit.setAttribute('aria-label', '수정');
          edit.addEventListener('click', function () { editNow(k, it); });
          var del = document.createElement('button');
          del.type = 'button'; del.textContent = '−'; del.title = '삭제'; del.setAttribute('aria-label', '삭제');
          del.addEventListener('click', function () { removeNow(k, it); });
          act.appendChild(edit); act.appendChild(del);
          li.appendChild(act);
        }
        ul.appendChild(li);
      });
      var more = $('now-more-' + k);
      more.hidden = items.length <= NOW_LIMIT;
      more.textContent = expanded[k] ? '접기 −' : '더보기 + (' + (items.length - NOW_LIMIT) + ')';
    });
    document.querySelectorAll('.now-tools').forEach(function (b) { b.hidden = !isAdmin(); });
    var t = $('now-updated');
    if (now.updated) { t.textContent = now.updated; t.setAttribute('datetime', now.updated); }
  }
  function saveNow(mut, message) {
    var next = cleanNow(JSON.parse(JSON.stringify(now)));
    mut(next);
    next.updated = todayStr();
    return persist(next, message, NOW_FILE).then(function () { return true; }, function () { return false; });
  }
  function addNow(k) {
    if (k === 'reading') { openBook(null); return; }
    var text = prompt('추가할 내용을 입력하세요.');
    if (text === null || !text.trim()) return;
    text = text.trim().slice(0, 200);
    saveNow(function (n) { n[k].unshift({ id: 'i' + Date.now().toString(36), text: text }); }, '지금 추가: ' + text);
  }
  function editNow(k, it) {
    if (k === 'reading') { openBook(it); return; }
    var text = prompt('내용을 수정하세요.', it.text);
    if (text === null || !text.trim()) return;
    text = text.trim().slice(0, 200);
    saveNow(function (n) {
      n[k].forEach(function (x) { if (x.id === it.id) x.text = text; });
    }, '지금 수정: ' + text);
  }
  function removeNow(k, it) {
    if (!confirm('"' + it.text + '" 항목을 삭제할까요?')) return;
    saveNow(function (n) {
      n[k] = n[k].filter(function (x) { return x.id !== it.id; });
    }, '지금 삭제: ' + it.text);
  }
  NOW_KEYS.forEach(function (k) {
    $('now-more-' + k).addEventListener('click', function () { expanded[k] = !expanded[k]; renderNow(); });
  });
  document.querySelectorAll('.now-tools button').forEach(function (b) {
    b.addEventListener('click', function () { addNow(b.getAttribute('data-key')); });
  });

  /* 읽은 책 상세 화면 */
  var bookDlg = $('book-dialog'), bookForm = $('book-form');
  var bookStars = $('book-stars');
  var bookId = null, bookRating = 0, starBtns = [];

  for (var s = 1; s <= 5; s++) (function (n) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = '★';
    b.title = n + '점';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', n + '점');
    b.addEventListener('click', function () { setRating(bookRating === n ? 0 : n); });
    bookStars.appendChild(b);
    starBtns.push(b);
  })(s);

  function setRating(n) {
    bookRating = n;
    starBtns.forEach(function (b, i) {
      b.classList.toggle('on', i < n);
      b.setAttribute('aria-checked', i + 1 === n ? 'true' : 'false');
    });
    $('book-score').textContent = n + ' / 5';
  }
  function updateCount() {
    $('book-count').textContent = $('book-content').value.length + ' / ' + BOOK_MAX;
  }
  function splitText(text) {
    var i = text.indexOf('/');
    return i < 0 ? { title: text.trim(), author: '' }
      : { title: text.slice(0, i).trim(), author: text.slice(i + 1).trim() };
  }
  function openBook(it) {
    var admin = isAdmin();
    bookId = it ? it.id : null;
    var parts = it && it.title === undefined ? splitText(it.text) : null;
    $('book-title').value = it ? (it.title !== undefined ? it.title : parts.title) : '';
    $('book-author').value = it ? (it.author !== undefined ? it.author : (parts ? parts.author : '')) : '';
    $('book-content').value = it && it.content ? it.content : '';
    $('book-review').value = it && it.review ? it.review : '';
    setRating(it && it.rating ? it.rating : 0);
    updateCount();
    $('book-heading').textContent = it ? (admin ? '읽은 책 수정' : '읽은 책') : '읽은 책 추가';
    ['book-title', 'book-author', 'book-content', 'book-review'].forEach(function (id) { $(id).readOnly = !admin; });
    starBtns.forEach(function (b) { b.disabled = !admin; });
    $('book-save').hidden = !admin;
    $('book-error').textContent = '';
    bookDlg.showModal();
  }
  $('book-content').addEventListener('input', updateCount);
  $('book-close').addEventListener('click', function () { bookDlg.close(); });
  bookForm.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!isAdmin()) return;
    var title = $('book-title').value.trim();
    if (!title) { $('book-error').textContent = '책 제목을 입력하세요.'; return; }
    var author = $('book-author').value.trim();
    var entry = {
      id: bookId || 'i' + Date.now().toString(36),
      text: author ? title + '/ ' + author : title,
      title: title,
      author: author,
      content: $('book-content').value.trim().slice(0, BOOK_MAX),
      review: $('book-review').value.trim(),
      rating: bookRating
    };
    var saveBtn = $('book-save');
    saveBtn.disabled = true;
    saveNow(function (n) {
      if (bookId) {
        n.reading = n.reading.map(function (x) { return x.id === bookId ? entry : x; });
      } else {
        n.reading.unshift(entry);
      }
    }, (bookId ? '읽은 책 수정: ' : '읽은 책 추가: ') + entry.text).then(function (ok) {
      saveBtn.disabled = false;
      if (ok) bookDlg.close();
      else $('book-error').textContent = statusEl.textContent || '저장하지 못했습니다.';
    });
  });

  /* 화면: 기록 */
  function render() {
    renderNow();
    var sorted = notes.slice().sort(function (a, b) {
      return (b.date + b.id).localeCompare(a.date + a.id);
    });
    listEl.textContent = '';
    if (!sorted.length) {
      var empty = document.createElement('li');
      empty.className = 'muted';
      empty.textContent = '아직 기록이 없습니다.';
      listEl.appendChild(empty);
    }
    sorted.forEach(function (n) {
      var li = document.createElement('li');
      var time = document.createElement('time');
      time.textContent = n.date;
      time.setAttribute('datetime', n.date);
      var box = document.createElement('div');
      var h = document.createElement('h3');
      h.textContent = n.title;
      var p = document.createElement('p');
      p.className = 'note-body';
      p.textContent = n.body;
      box.appendChild(h);
      box.appendChild(p);
      if (isAdmin()) {
        var act = document.createElement('div');
        act.className = 'note-actions';
        var edit = document.createElement('button');
        edit.type = 'button'; edit.textContent = '수정';
        edit.addEventListener('click', function () { openForm(n); });
        var del = document.createElement('button');
        del.type = 'button'; del.textContent = '삭제';
        del.addEventListener('click', function () { removeNote(n); });
        act.appendChild(edit); act.appendChild(del);
        box.appendChild(act);
      }
      li.appendChild(time);
      li.appendChild(box);
      listEl.appendChild(li);
    });
    adminBar.hidden = !isAdmin();
  }

  function openForm(n) {
    form.hidden = false;
    $('note-id').value = n ? n.id : '';
    $('note-date').value = n ? n.date : todayStr();
    $('note-title').value = n ? n.title : '';
    $('note-body').value = n ? n.body : '';
    $('note-title').focus();
    form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function closeForm() { form.hidden = true; form.reset(); }

  function removeNote(n) {
    if (!confirm('"' + n.title + '" 글을 삭제할까요?\n(되돌릴 수는 없지만 GitHub 커밋 기록에는 남습니다.)')) return;
    persist(notes.filter(function (x) { return x.id !== n.id; }), '기록 삭제: ' + n.title).catch(function () {});
  }

  $('note-new').addEventListener('click', function () { openForm(null); });
  $('note-cancel').addEventListener('click', closeForm);
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var id = $('note-id').value;
    var entry = {
      id: id || 'n' + Date.now().toString(36),
      date: $('note-date').value,
      title: $('note-title').value.trim(),
      body: $('note-body').value.trim()
    };
    if (!entry.title || !entry.body) return;
    var next = id
      ? notes.map(function (x) { return x.id === id ? entry : x; })
      : notes.concat([entry]);
    var saveBtn = $('note-save');
    saveBtn.disabled = true;
    persist(next, (id ? '기록 수정: ' : '기록 추가: ') + entry.title)
      .then(closeForm, function () {})
      .then(function () { saveBtn.disabled = false; });
  });

  /* 관리자 로그인 */
  function refreshDialog() {
    var logged = !!token();
    $('admin-logout').hidden = !logged;
    $('admin-login').hidden = logged;
    $('admin-token').hidden = logged;
    $('admin-token').parentElement.hidden = logged;
    $('admin-error').textContent = '';
  }
  $('admin-link').addEventListener('click', function (e) {
    e.preventDefault();
    refreshDialog();
    dialog.showModal();
  });
  $('admin-close').addEventListener('click', function () { dialog.close(); });
  $('admin-logout').addEventListener('click', function () {
    localStorage.removeItem(TOKEN_KEY);
    sha = null; nowSha = null;
    dialog.close();
    closeForm();
    setStatus('');
    load();
  });
  $('admin-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var t = $('admin-token').value.trim();
    var err = $('admin-error');
    if (!t) return;
    err.textContent = '확인 중…';
    localStorage.setItem(TOKEN_KEY, t);
    loadAdmin().then(function () {
      $('admin-token').value = '';
      dialog.close();
      setStatus('관리자 모드입니다.');
      render();
    }).catch(function (e2) {
      localStorage.removeItem(TOKEN_KEY);
      sha = null; nowSha = null;
      err.textContent = e2.message;
    });
  });

  load();
})();
