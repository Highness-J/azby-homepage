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
  var expanded = {};
  var selected = {};      // 카드별로 선택된 항목 id
  function cleanNow(o) {
    var out = emptyNow();
    o = o && typeof o === 'object' ? o : {};
    out.updated = String(o.updated || '');
    NOW_KEYS.forEach(function (k) {
      out[k] = (Array.isArray(o[k]) ? o[k] : []).map(function (x) {
        return { id: String(x.id || ''), text: String(x.text || '') };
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
        li.textContent = it.text;
        if (isAdmin()) {
          li.className = 'selectable' + (selected[k] === it.id ? ' selected' : '');
          li.tabIndex = 0;
          var pick = function () { selected[k] = selected[k] === it.id ? null : it.id; renderNow(); };
          li.addEventListener('click', pick);
          li.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
          });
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
    return persist(next, message, NOW_FILE).catch(function () {});
  }
  function addNow(k) {
    var text = prompt('추가할 내용을 입력하세요.');
    if (text === null || !text.trim()) return;
    text = text.trim().slice(0, 200);
    saveNow(function (n) { n[k].unshift({ id: 'i' + Date.now().toString(36), text: text }); }, '지금 추가: ' + text);
  }
  function selectedItem(k) {
    var found = now[k].filter(function (x) { return x.id === selected[k]; })[0];
    if (!found) setStatus('먼저 목록에서 항목을 눌러 선택하세요.', true);
    return found;
  }
  function editNow(k, it) {
    var text = prompt('내용을 수정하세요.', it.text);
    if (text === null || !text.trim()) return;
    text = text.trim().slice(0, 200);
    saveNow(function (n) {
      n[k].forEach(function (x) { if (x.id === it.id) x.text = text; });
    }, '지금 수정: ' + text);
  }
  function removeNow(k, it) {
    if (!confirm('"' + it.text + '" 항목을 삭제할까요?')) return;
    selected[k] = null;
    saveNow(function (n) {
      n[k] = n[k].filter(function (x) { return x.id !== it.id; });
    }, '지금 삭제: ' + it.text);
  }
  NOW_KEYS.forEach(function (k) {
    $('now-more-' + k).addEventListener('click', function () { expanded[k] = !expanded[k]; renderNow(); });
  });
  document.querySelectorAll('.now-tools button').forEach(function (b) {
    b.addEventListener('click', function () {
      var k = b.getAttribute('data-key'), act = b.getAttribute('data-act');
      if (act === 'add') return addNow(k);
      var it = selectedItem(k);
      if (!it) return;
      setStatus('');
      if (act === 'edit') editNow(k, it); else removeNow(k, it);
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
