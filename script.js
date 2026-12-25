(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  // 브라우저가 저장소를 막아도 화면은 동작하도록 감싼다
  const pref = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 저장 불가 */ } },
    remove(k) { try { localStorage.removeItem(k); } catch (e) { /* 저장 불가 */ } }
  };
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

  /* ---------- 테마 / 인사 ---------- */
  const root = document.documentElement;
  // 처음 테마는 index.html에서 정한다. 직접 고른 적이 없으면 기기 설정을 따라간다.
  function setTheme(theme) {
    root.dataset.theme = theme;
    drawSky();
  }
  $('theme-toggle').addEventListener('click', () => {
    setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
    pref.set('theme', root.dataset.theme);
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
    if (!pref.get('theme')) setTheme(e.matches ? 'dark' : 'light');
  });

  const now = new Date(), hour = now.getHours();
  $('date').textContent = now.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
  $('hello').textContent = hour < 5 ? '늦은 밤이에요' : hour < 11 ? '좋은 아침이에요' : hour < 18 ? '좋은 오후예요' : '편안한 저녁이에요';

  /* ---------- 날씨 (Open-Meteo, 키 없음) ---------- */
  const PLACES = {
    '서울': [37.5665, 126.978], '인천': [37.4563, 126.7052], '수원': [37.2636, 127.0286],
    '춘천': [37.8813, 127.7298], '강릉': [37.7519, 128.8761], '청주': [36.6424, 127.489],
    '대전': [36.3504, 127.3845], '전주': [35.8242, 127.148], '광주': [35.1595, 126.8526],
    '대구': [35.8714, 128.6014], '울산': [35.5384, 129.3114], '부산': [35.1796, 129.0756],
    '제주': [33.4996, 126.5312]
  };
  const WEATHER_KEY = 'azby_weather', PLACE_KEY = 'azby_place';

  function describe(code) {
    if (code === 0) return ['☀️', '맑음'];
    if (code <= 2) return ['🌤️', '구름 조금'];
    if (code === 3) return ['☁️', '흐림'];
    if (code <= 48) return ['🌫️', '안개'];
    if (code <= 57) return ['🌦️', '이슬비'];
    if (code <= 67) return ['🌧️', '비'];
    if (code <= 77) return ['🌨️', '눈'];
    if (code <= 82) return ['🌧️', '소나기'];
    if (code <= 86) return ['🌨️', '눈'];
    return ['⛈️', '뇌우'];
  }

  function drawWeather(daily) {
    const day = date => {
      const i = daily ? daily.time.indexOf(ymd(date)) : -1;
      if (i < 0 || daily.temperature_2m_max[i] == null || daily.weather_code[i] == null) return null;
      const [icon, text] = describe(daily.weather_code[i]);
      return {
        icon, text,
        high: Math.round(daily.temperature_2m_max[i]),
        low: Math.round(daily.temperature_2m_min[i]),
        rain: daily.precipitation_probability_max[i]
      };
    };
    const today = new Date();
    [['y', addDays(today, -1)], ['t', today]].forEach(([p, date]) => {
      const w = day(date);
      $(p + '-temp').textContent = w ? w.high + '° / ' + w.low + '°' : '–';
      $(p + '-text').textContent = w ? w.text + (p === 't' && w.rain != null ? ' · 비·눈 ' + w.rain + '%' : '') : '';
    });
    const monday = addDays(today, -((today.getDay() + 6) % 7));
    $('week').replaceChildren(...[0, 1, 2, 3, 4, 5, 6].map(n => {
      const date = addDays(monday, n), w = day(date);
      const li = el('li', ymd(date) === ymd(today) ? 'today' : '');
      const icon = el('span', 'icon', w ? w.icon : '·');
      if (w) { icon.setAttribute('role', 'img'); icon.setAttribute('aria-label', w.text); li.title = w.text; }
      li.append(
        el('span', 'sub', '월화수목금토일'[n] + ' ' + date.getDate()),
        icon,
        el('span', '', w ? w.high + '°' : '–'),
        el('span', 'sub', w ? w.low + '°' : '–')
      );
      return li;
    }));
  }

  /* ---------- 오늘의 밤하늘 ---------- */
  // 달: 그날 밤 9시에 밝은 면의 비율(k)과 차오르는 중인지(wax). 간단한 천문식이라 1~2% 오차가 있다.
  function moonOn(date) {
    const sin = deg => Math.sin(deg * Math.PI / 180);
    const days = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 21) / 864e5 - 10957.5;
    const sunM = 357.529 + 0.98560028 * days, moonM = 134.963 + 13.064993 * days;
    const sun = 280.46 + 0.9856474 * days + 1.915 * sin(sunM);
    const mean = 218.316 + 13.176396 * days, gap = mean - sun;
    const angle = gap + 6.289 * sin(moonM) + 1.274 * sin(2 * gap - moonM) + 0.658 * sin(2 * gap) - 0.186 * sin(sunM);
    return { k: (1 - Math.cos(angle * Math.PI / 180)) / 2, wax: sin(angle) > 0 };
  }
  function moonName({ k, wax }) {
    if (k < 0.03) return '달 없는 밤';
    if (k > 0.97) return '보름달';
    if (k < 0.4) return wax ? '초승달' : '그믐달';
    if (k < 0.6) return wax ? '상현달' : '하현달';
    return wax ? '차오르는 달' : '기우는 달';
  }
  function moonSvg({ k, wax }, big) {
    const lit = 'M0-48A48 48 0 0 1 0 48A' + 48 * Math.abs(1 - 2 * k) + ' 48 0 0 ' + (k > 0.5 ? 1 : 0) + ' 0-48';
    const flip = '<g transform="scale(' + (wax ? 1 : -1) + ' 1)">';
    if (!big) {
      return '<svg viewBox="-50 -50 100 100" aria-hidden="true"><circle r="48" fill="#3a3a40"/>' + flip +
        '<path d="' + lit + '" fill="#d2d2d6" stroke="#8c8c92" stroke-width="2"/></g></svg>';
    }
    // 큰 달: 실제 달 사진을 어둡게 깔고, 빛을 받는 쪽만 밝게 겹친다. 경계는 흐리게 해 둥글어 보이게 한다.
    const bright = 'M0-60A60 60 0 0 1 0 60V48A' + 48 * Math.abs(1 - 2 * k) + ' 48 0 0 ' + (k > 0.5 ? 1 : 0) + ' 0-48Z';
    const photo = '<image href="moon.webp?v=2" x="-48" y="-48" width="96" height="96"';
    return '<svg viewBox="-50 -50 100 100"><defs><radialGradient id="halo"><stop offset=".3" stop-color="#d6d8de" stop-opacity="' + 0.34 * k +
      '"/><stop offset="1" stop-color="#d6d8de" stop-opacity="0"/></radialGradient>' +
      '<filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.4"/></filter>' +
      '<mask id="lit" maskUnits="userSpaceOnUse" x="-50" y="-50" width="100" height="100">' + flip + '<path d="' + bright + '" fill="#fff" filter="url(#soft)"/></g></mask></defs>' +
      '<circle r="135" fill="url(#halo)"/><circle r="47.5" fill="#000"/>' + photo + ' opacity=".2"/>' + photo + ' mask="url(#lit)"/></svg>';
  }

  // 밤 8시부터 다음 날 새벽 4시까지의 구름 양을 날짜별로 평균 낸다
  function nightClouds(hourly) {
    const sums = {};
    hourly.time.forEach((time, i) => {
      const h = Number(time.slice(11, 13)), cloud = hourly.cloud_cover[i];
      if (cloud == null || (h > 4 && h < 20)) return;
      const [y, m, d] = time.slice(0, 10).split('-').map(Number);
      const key = ymd(new Date(y, m - 1, h < 20 ? d - 1 : d));
      const s = sums[key] || (sums[key] = [0, 0]);
      s[0] += cloud; s[1]++;
    });
    return Object.fromEntries(Object.entries(sums).map(([k, [sum, n]]) => [k, Math.round(sum / n)]));
  }
  const cloudWord = c => (c == null ? '–' : c > 70 ? '흐림' : c > 30 ? '구름' : '맑음');
  function nightVerdict(cloud, k) {
    if (cloud == null) return '구름 예보를 아직 받지 못했어요';
    if (cloud > 70) return '구름이 많아 별을 보기 어려워요';
    if (cloud > 30) return '구름 사이로 별이 조금 보여요';
    if (k > 0.5) return '맑지만 달이 밝아 은하수는 어려워요';
    if (k > 0.2) return '맑아서 별 보기 좋은 밤이에요';
    return '맑고 어두워 은하수 보기 좋은 밤이에요';
  }

  let tonight = { cloud: null, moon: moonOn(new Date()) };
  function drawNight(clouds) {
    const today = new Date(), monthDay = d => (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
    const nights = [0, 1, 2, 3, 4, 5, 6].map(n => {
      const date = addDays(today, n), moon = moonOn(date), c = clouds ? clouds[ymd(date)] : null;
      return { date, moon, cloud: c == null ? null : c, score: c == null ? -1 : (100 - c) * (1 - 0.8 * moon.k) };
    });
    tonight = nights[0];
    const { cloud, moon } = tonight;
    $('night-moon').innerHTML = moonSvg(moon);
    $('night-text').textContent = nightVerdict(cloud, moon.k);
    $('night-detail').textContent = moonName(moon) + ' · 달 밝기 ' + Math.round(moon.k * 100) + '%' + (cloud == null ? '' : ' · 구름 ' + cloud + '%');

    let n = 0;
    while (n < 31 && moonOn(addDays(today, n)).k >= 0.03) n++;
    while (moonOn(addDays(today, n + 1)).k < moonOn(addDays(today, n)).k) n++;
    $('night-next').textContent = moon.k < 0.03 ? '지금이 한 달 중 가장 어두운 때예요.' : '다음 달 없는 밤은 ' + monthDay(addDays(today, n)) + ' 무렵이에요.';

    const best = nights.reduce((a, b) => (b.score > a.score ? b : a));
    const clear = best.cloud != null && best.cloud <= 70;
    $('nights').replaceChildren(...nights.map(x => {
      const li = el('li', clear && x === best ? 'best' : ''), icon = el('span', 'moon');
      icon.innerHTML = moonSvg(x.moon);
      li.title = moonName(x.moon) + (x.cloud == null ? '' : ' · 구름 ' + x.cloud + '%');
      li.append(el('span', 'sub', '일월화수목금토'[x.date.getDay()] + ' ' + x.date.getDate()), icon, el('span', 'sub', cloudWord(x.cloud)));
      return li;
    }));
    $('night-best').textContent = best.cloud == null ? ''
      : clear ? '7일 가운데 별 보기 가장 나은 밤은 ' + monthDay(best.date) + '이에요. 도시 불빛이 없는 곳 기준이에요.'
        : '앞으로 7일은 밤마다 흐려서 별을 보기 어려워요.';
    drawSky();
  }

  // 밤하늘 테마의 배경. 달이 어둡고 맑을수록 별과 은하수가 또렷하고, 흐리면 구름이 낀다.
  function drawSky() {
    if (root.dataset.theme !== 'dark') return;
    const { moon } = tonight, cloud = tonight.cloud == null ? 0 : tonight.cloud;
    $('bigmoon').innerHTML = moonSvg(moon, true);
    $('bigmoon').style.opacity = moon.k < 0.03 ? 0 : cloud > 70 ? 0.18 : 1;

    const canvas = $('sky'), w = $('stage').clientWidth, h = $('stage').offsetHeight;
    // 긴 화면에서도 캔버스가 너무 커지지 않게 한다
    const scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(12e6 / (w * h)));
    canvas.width = w * scale;
    canvas.height = h * scale;
    const g = canvas.getContext('2d');
    g.scale(scale, scale);
    let seed = 7; // 다시 그려도 별자리가 바뀌지 않게 정해진 난수를 쓴다
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const star = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    const glow = (x, y, r, rgb, alpha) => {
      const a = g.createRadialGradient(x, y, 0, x, y, r);
      a.addColorStop(0, 'rgba(' + rgb + ',' + alpha + ')');
      a.addColorStop(1, 'rgba(' + rgb + ',0)');
      g.fillStyle = a;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
    const clear = 1 - cloud / 100, dark = 1 - moon.k, top = 760;

    const band = clear * (0.12 + 0.88 * dark), bandY = x => top * 0.72 - (x / w) * top * 0.62;
    if (band > 0.05) {
      for (let i = 0; i < 70; i++) {
        const x = rnd() * w, y = bandY(x) + (rnd() + rnd() - 1) * 110;
        glow(x, y, 50 + rnd() * 90, ['150,165,255', '205,160,235', '120,190,235'][i % 3], 0.075 * band);
      }
      g.fillStyle = '#fff';
      for (let i = 0; i < w * 1.1 * band; i++) {
        const x = rnd() * w, y = bandY(x) + (rnd() + rnd() + rnd() - 1.5) * 130;
        g.globalAlpha = 0.15 + rnd() * 0.5;
        g.fillRect(x, y, 1, 1);
      }
    }
    for (let i = 0; i < w * 0.32 * clear * (0.45 + 0.55 * dark); i++) {
      const x = rnd() * w, y = rnd() * top;
      g.globalAlpha = (0.35 + rnd() * 0.6) * (1 - y / top * 0.6);
      g.fillStyle = ['#fff', '#cfdcff', '#ffe9d6'][i % 3];
      star(x, y, 0.5 + rnd() ** 4 * 1.6);
    }
    // 글이 있는 가운데는 비우고 양옆에만 별을 둔다
    const side = (w - 940) / 2;
    if (side > 20) {
      g.fillStyle = '#dfe6ff';
      for (let i = 0; i < h / 9 * clear; i++) {
        const x = rnd() * side, y = top * 0.8 + rnd() * (h - top - 150);
        g.globalAlpha = 0.2 + rnd() * 0.5;
        star(i % 2 ? x : w - x, y, 0.5 + rnd() ** 3 * 1.1);
      }
    }
    g.globalAlpha = 1;
    if (cloud > 30) {
      for (let i = 0; i < 26; i++) {
        g.save();
        g.translate(rnd() * w, rnd() * 420);
        g.scale(1, 0.32);
        glow(0, 0, 110 + rnd() * 170, '112,122,165', 0.3 * cloud / 100);
        g.restore();
      }
    }
  }
  // 글을 펼치거나 창 크기를 바꾸면 하늘도 다시 그린다
  new ResizeObserver(() => drawSky()).observe($('stage'));

  let weatherSeq = 0;
  async function loadWeather() {
    const place = $('place').value, [lat, lon] = PLACES[place], seq = ++weatherSeq;
    let cached = null;
    try { cached = JSON.parse(pref.get(WEATHER_KEY)); } catch (e) { /* 손상된 캐시는 무시 */ }
    if (!cached || cached.place !== place) cached = null;
    drawWeather(cached && cached.daily);
    drawNight(cached && cached.clouds);
    $('wstatus').textContent = '날씨를 불러오는 중…';
    try {
      const res = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&hourly=cloud_cover' +
        '&timezone=Asia%2FSeoul&past_days=7&forecast_days=7');
      if (!res.ok) throw new Error(res.status);
      const { daily, hourly } = await res.json(), clouds = nightClouds(hourly);
      if (seq !== weatherSeq) return;
      drawWeather(daily);
      drawNight(clouds);
      pref.set(WEATHER_KEY, JSON.stringify({ place, daily, clouds, got: ymd(new Date()) }));
      $('wstatus').textContent = '';
    } catch (e) {
      if (seq !== weatherSeq) return;
      $('wstatus').textContent = cached
        ? '날씨를 새로 받지 못해 ' + cached.got + '에 받은 값을 보여줘요.'
        : '날씨를 불러오지 못했어요.';
    }
  }
  $('place').append(...Object.keys(PLACES).map(name => new Option(name, name)));
  $('place').value = PLACES[pref.get(PLACE_KEY)] ? pref.get(PLACE_KEY) : '서울';
  $('place').addEventListener('change', () => { pref.set(PLACE_KEY, $('place').value); loadWeather(); });

  /* ---------- 저장소 (GitHub의 data.json) ---------- */
  const REPO = 'Highness-J/azby-homepage';
  const FILE = 'data.json';
  const BRANCH = 'main';
  const AUTHOR = { name: 'Highness-J', email: '356596359+Highness-J@users.noreply.github.com' };
  const TOKEN_KEY = 'azby_gh_token';
  const API = 'https://api.github.com/repos/' + REPO;

  let data = normalize(null);
  let admin = false, loaded = false;
  let picked = null, editLink = null, editNote = null, editBook = null, editWish = null, editHope = null;

  const setStatus = msg => { $('status').textContent = msg; };
  const newId = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  function normalize(o) {
    const list = k => (o && Array.isArray(o[k]) ? o[k] : []);
    const photo = o && /^data:image\/jpeg;base64,/.test(o.photo) ? o.photo : '';
    const texts = (k, names) => Object.fromEntries(names.map(n => [n, o && o[k] && typeof o[k][n] === 'string' ? o[k][n] : '']));
    // 모르는 항목은 그대로 두어, 옛 화면에서 저장해도 새 기능의 기록이 지워지지 않게 한다
    return Object.assign({}, o, {
      profile: texts('profile', ['name', 'bio']),
      now: texts('now', ['doing', 'learning', 'reading']),
      links: list('links'), notes: list('notes'), books: list('books'), wishes: list('wishes'), hopes: list('hopes'), photo
    });
  }
  function decodeB64(b64) {
    return new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0)));
  }
  function encodeB64(text) {
    let bin = '';
    new TextEncoder().encode(text).forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin);
  }

  async function gh(url, options) {
    const res = await fetch(url, Object.assign({ cache: 'no-store' }, options, {
      headers: { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + pref.get(TOKEN_KEY) }
    }));
    if (res.ok) return res.json();
    const err = new Error(
      res.status === 401 ? '토큰이 만료되었거나 잘못됐어요. 다시 로그인하세요.'
        : res.status === 403 || res.status === 404 ? '권한이 없어요. 토큰의 Contents 읽기·쓰기 권한을 확인하세요. (' + res.status + ')'
          : 'GitHub 요청에 실패했어요. (' + res.status + ')');
    err.status = res.status;
    throw err;
  }

  async function fetchLatest() {
    const file = await gh(API + '/contents/' + FILE + '?ref=' + BRANCH);
    // 1MB가 넘으면 contents API는 내용을 비워 보내므로 blob으로 다시 받는다
    const content = file.content || (await gh(API + '/git/blobs/' + file.sha)).content;
    return { sha: file.sha, data: normalize(JSON.parse(decodeB64(content))) };
  }

  let loadSeq = 0;
  async function load() {
    const seq = ++loadSeq;
    admin = false;
    loaded = false;
    let notice = '보기 전용이에요. 아래 "로그인"을 누르면 쓰고 고칠 수 있어요.';
    if (pref.get(TOKEN_KEY)) {
      try {
        const latest = await fetchLatest();
        if (seq !== loadSeq) return;
        data = latest.data;
        admin = loaded = true;
        notice = '기록은 GitHub 저장소에 저장돼요.';
      } catch (e) {
        if (e.status === 401) pref.remove(TOKEN_KEY);
        notice = e.message;
      }
    }
    if (!loaded) {
      try {
        const res = await fetch(FILE, { cache: 'no-cache' });
        if (!res.ok) throw new Error(res.status);
        const json = await res.json();
        if (seq !== loadSeq) return;
        data = normalize(json);
        loaded = true;
      } catch (e) {
        notice = location.protocol === 'file:'
          ? '파일로 직접 열면 기록을 읽을 수 없어요. azby.co.kr이나 로컬 서버로 열어 주세요.'
          : '기록을 불러오지 못했어요. 새로고침해 주세요.';
      }
    }
    if (seq !== loadSeq) return;
    setStatus(notice);
    render();
  }

  // 저장은 차례대로: 최신 파일을 받아 이번 변경만 반영해 커밋한다 (다른 기기의 수정 보존)
  let queue = Promise.resolve();
  function save(change, message) {
    const job = queue.then(async () => {
      setStatus('저장 중…');
      for (let attempt = 0; ; attempt++) {
        const latest = await fetchLatest();
        change(latest.data);
        try {
          await gh(API + '/contents/' + FILE, {
            method: 'PUT',
            body: JSON.stringify({
              message, branch: BRANCH, sha: latest.sha, author: AUTHOR, committer: AUTHOR,
              content: encodeB64(JSON.stringify(latest.data, null, 2) + '\n')
            })
          });
        } catch (e) {
          if (e.status === 409 && attempt < 2) {
            await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
            continue;
          }
          throw e;
        }
        data = latest.data;
        render();
        setStatus('저장했어요. 로그인하지 않은 화면에는 1~2분 뒤 반영돼요.');
        return;
      }
    });
    queue = job.catch(() => {});
    return job.then(() => true, async e => {
      if (e.status === 401) {
        pref.remove(TOKEN_KEY);
        await load();
      }
      setStatus('저장하지 못했어요. ' + e.message);
      return false;
    });
  }

  const upsert = (list, item) => {
    const i = list.findIndex(x => x.id === item.id);
    if (i < 0) list.push(item); else list[i] = item;
  };

  const replace = (list, item) => {
    if (!list.some(x => x.id === item.id)) throw new Error('다른 곳에서 이미 지운 항목이에요. 취소를 누른 뒤 새로고침해 주세요.');
    upsert(list, item);
  };

  /* ---------- 화면 ---------- */
  const HUES = ['#4d6b63', '#6b3f69', '#3f5573', '#7a5140', '#55603a', '#7d3f4c'];
  const short = s => (s.length > 30 ? s.slice(0, 30) + '…' : s);

  function miniButton(label, onClick) {
    const b = el('button', 'mini', label);
    b.type = 'button';
    b.addEventListener('click', () => onClick(b));
    return b;
  }
  // 두 번 눌러야 지워진다
  function deleteButton(kind, item, name) {
    return miniButton('지우기', b => {
      if (!b.dataset.sure) {
        b.dataset.sure = 1;
        b.textContent = '한 번 더 누르면 지워요';
        return;
      }
      b.disabled = true;
      save(d => { d[kind] = d[kind].filter(x => x.id !== item.id); }, '삭제: ' + short(name)).then(ok => {
        if (!ok) { b.disabled = false; return; }
        if (editLink && editLink.id === item.id) resetLinkForm();
        if (editNote && editNote.id === item.id) resetNoteForm();
        if (editBook && editBook.id === item.id) resetBookForm();
        if (editWish && editWish.id === item.id) resetWishForm();
        if (editHope && editHope.id === item.id) resetHopeForm();
      });
    });
  }

  function renderLinks() {
    $('links').replaceChildren(...data.links.slice().sort((a, b) => a.at - b.at).map(l => {
      const d = el('div', 'link'), a = el('a', '', l.name);
      if (/^https?:\/\//i.test(l.url)) a.href = l.url;
      a.target = '_blank';
      a.rel = 'noopener';
      d.append(a);
      if (admin) d.append(miniButton('고치기', () => startLinkEdit(l)), deleteButton('links', l, l.name));
      return d;
    }));
  }

  const RECENT_NOTES = 5;
  let allNotes = false;
  function renderNotes() {
    const notes = data.notes.slice().sort((a, b) => b.at - a.at);
    const shown = allNotes ? notes : notes.slice(0, RECENT_NOTES);
    $('notes').replaceChildren(...shown.map(n => {
      const d = el('div', 'note'), meta = el('div', 'sub', new Date(n.at).toLocaleDateString('ko-KR'));
      meta.append(likeButton(n));
      if (admin) meta.append(miniButton('고치기', () => startNoteEdit(n)), deleteButton('notes', n, n.text.split('\n')[0]));
      d.append(el('div', 'text', n.text), meta);
      return d;
    }));
    if (loaded && !notes.length) $('notes').append(el('div', 'sub', '아직 적어둔 생각이 없어요.'));
    const more = $('notes-more');
    more.hidden = notes.length <= RECENT_NOTES;
    more.textContent = allNotes ? '접기' : '이전 생각 ' + (notes.length - RECENT_NOTES) + '개 더 보기';
    more.setAttribute('aria-expanded', allNotes);
    loadLikes(shown);
  }
  $('notes-more').addEventListener('click', () => {
    allNotes = !allNotes;
    renderNotes();
    // 접으면 글이 줄어드니 버튼이 화면 밖으로 나가지 않게 한다
    if (!allNotes) $('notes-more').scrollIntoView({ block: 'nearest' });
  });

  function renderPhoto() {
    const has = !!data.photo;
    if (has) $('photo').src = data.photo; else $('photo').removeAttribute('src');
    $('photo').hidden = !has;
    $('phototools').hidden = !admin;
    $('photobox').hidden = !has && !admin;
    $('photo-pick').textContent = has ? '바꾸기' : '사진 올리기';
    $('photo-remove').hidden = !has;
    $('photo-remove').textContent = '지우기';
    delete $('photo-remove').dataset.sure;
  }

  function renderIntro() {
    const { name, bio } = data.profile, box = $('intro');
    box.replaceChildren();
    if (name) box.append(el('strong', '', name));
    if (bio) box.append(el('span', 'sub', (name ? ' · ' : '') + bio));
    if (admin) box.append(miniButton(name || bio ? '고치기' : '소개 쓰기', startIntroEdit));
  }

  const NOW = [['doing', '하는 중'], ['learning', '배우는 중'], ['reading', '읽는 중']];
  function renderNow() {
    const filled = NOW.filter(([k]) => data.now[k]);
    $('now').replaceChildren(...filled.map(([k, label]) => {
      const d = el('div');
      d.append(el('dt', 'sub', label), el('dd', 'text', data.now[k]));
      return d;
    }));
    $('now-edit').hidden = !admin;
    $('nowbox').hidden = !filled.length && !admin;
  }

  function renderWishes() {
    const wishes = data.wishes.slice().sort((a, b) => a.at - b.at);
    $('wishes').replaceChildren(...wishes.map(w => {
      const li = el('li');
      li.append(el('strong', '', w.title));
      if (w.author) li.append(el('span', 'sub', ' · ' + w.author));
      if (admin) li.append(miniButton('고치기', () => startWishEdit(w)), deleteButton('wishes', w, w.title));
      if (w.memo) li.append(el('div', 'sub', w.memo));
      return li;
    }));
    $('wishbox').hidden = !wishes.length && !admin;
  }

  function renderHopes() {
    const hopes = data.hopes.slice().sort((a, b) => a.at - b.at);
    $('hopes').replaceChildren(...hopes.map(h => {
      const li = el('li');
      li.append(el('span', '', h.text));
      if (admin) li.append(miniButton('고치기', () => startHopeEdit(h)), deleteButton('hopes', h, h.text));
      if (h.memo) li.append(el('div', 'sub', h.memo));
      return li;
    }));
    $('hopebox').hidden = !hopes.length && !admin;
  }

  let shownBook = null;
  function renderBooks() {
    const books = data.books.slice().sort((a, b) => a.at - b.at);
    const current = books.find(b => b.id === picked) || books[books.length - 1];
    const shelf = $('shelf'), scrolled = shelf.scrollLeft;
    $('count').textContent = books.length ? books.length + '권' : '';
    shelf.replaceChildren(...books.map((b, i) => {
      const s = el('button', 'spine', b.title);
      s.type = 'button';
      s.style.background = HUES[i % HUES.length];
      s.style.height = 150 + (b.title.length * 17) % 40 + 'px';
      s.setAttribute('aria-pressed', b === current);
      s.title = b.title;
      s.addEventListener('click', () => { picked = b.id; renderBooks(); });
      return s;
    }));
    shelf.scrollLeft = scrolled;
    // 고른 책이 바뀌면 책장 안에서 보이도록 옮긴다
    if (current && current.id !== shownBook) {
      const spine = shelf.children[books.indexOf(current)];
      const box = shelf.getBoundingClientRect(), r = spine.getBoundingClientRect();
      if (r.right > box.right) shelf.scrollLeft += r.right - box.right;
      else if (r.left < box.left) shelf.scrollLeft -= box.left - r.left;
      shownBook = current.id;
    }

    const open = $('open');
    open.replaceChildren();
    if (!current) {
      if (loaded) open.append(el('div', 'sub', '아직 꽂은 책이 없어요.'));
      return;
    }
    open.append(el('strong', '', current.title));
    if (current.author) open.append(el('span', 'sub', ' · ' + current.author));
    if (current.rating) {
      const stars = el('div', 'stars', '★'.repeat(current.rating) + '☆'.repeat(5 - current.rating));
      stars.setAttribute('role', 'img');
      stars.setAttribute('aria-label', '별점 ' + current.rating + '점');
      open.append(stars);
    }
    if (current.review) open.append(el('div', 'review', '“' + current.review.replace(/^["“]|["”]$/g, '') + '”'));
    open.append(el('div', 'text', current.text || '아직 남긴 느낌이 없어요.'));
    if (admin) open.append(miniButton('고치기', () => startBookEdit(current)), deleteButton('books', current, current.title));
  }

  function render() {
    ['linkform', 'noteform', 'bookform', 'wishform', 'hopeform'].forEach(id => { $(id).hidden = !admin; });
    $('admin-link').textContent = pref.get(TOKEN_KEY) ? '로그아웃' : '로그인';
    if (!admin) $('introform').hidden = $('nowform').hidden = true;
    renderPhoto();
    renderIntro();
    renderNow();
    renderHopes();
    renderLinks();
    renderNotes();
    renderBooks();
    renderWishes();
  }

  /* ---------- 입력 ---------- */
  function resetLinkForm() {
    editLink = null;
    $('linkform').reset();
    $('link-save').textContent = '추가';
    $('link-cancel').hidden = true;
  }
  function startLinkEdit(l) {
    editLink = l;
    $('lname').value = l.name;
    $('lurl').value = l.url;
    $('link-save').textContent = '고치기';
    $('link-cancel').hidden = false;
    $('lname').focus();
  }
  function resetNoteForm() {
    editNote = null;
    $('noteform').reset();
    $('note-save').textContent = '적어두기';
    $('note-cancel').hidden = true;
  }
  function startNoteEdit(n) {
    editNote = n;
    $('note').value = n.text;
    $('note-save').textContent = '고치기';
    $('note-cancel').hidden = false;
    $('note').focus();
  }
  function resetBookForm() {
    editBook = null;
    $('bookform').reset();
    $('book-save').textContent = '책장에 꽂기';
    $('book-cancel').hidden = true;
  }
  function startBookEdit(b) {
    editBook = b;
    $('title').value = b.title;
    $('author').value = b.author || '';
    $('feel').value = b.text || '';
    $('review').value = b.review || '';
    $('rating').value = b.rating || 0;
    $('book-save').textContent = '고치기';
    $('book-cancel').hidden = false;
    $('title').focus();
  }
  function startIntroEdit() {
    $('pname').value = data.profile.name;
    $('pbio').value = data.profile.bio;
    $('introform').hidden = false;
    $('pname').focus();
  }
  function startNowEdit() {
    NOW.forEach(([k]) => { $('now-' + k).value = data.now[k]; });
    $('nowform').hidden = false;
    $('now-doing').focus();
  }
  function resetWishForm() {
    editWish = null;
    $('wishform').reset();
    $('wish-save').textContent = '목록에 넣기';
    $('wish-cancel').hidden = true;
  }
  function startWishEdit(w) {
    editWish = w;
    $('wtitle').value = w.title;
    $('wauthor').value = w.author || '';
    $('wmemo').value = w.memo || '';
    $('wish-save').textContent = '고치기';
    $('wish-cancel').hidden = false;
    $('wtitle').focus();
  }
  function resetHopeForm() {
    editHope = null;
    $('hopeform').reset();
    $('hope-save').textContent = '추가';
    $('hope-cancel').hidden = true;
  }
  function startHopeEdit(h) {
    editHope = h;
    $('htext').value = h.text;
    $('hmemo').value = h.memo || '';
    $('hope-save').textContent = '고치기';
    $('hope-cancel').hidden = false;
    $('htext').focus();
  }
  $('hope-cancel').addEventListener('click', resetHopeForm);
  $('now-edit').addEventListener('click', startNowEdit);
  $('intro-cancel').addEventListener('click', () => { $('introform').hidden = true; });
  $('now-cancel').addEventListener('click', () => { $('nowform').hidden = true; });
  $('wish-cancel').addEventListener('click', resetWishForm);
  $('link-cancel').addEventListener('click', resetLinkForm);
  $('note-cancel').addEventListener('click', resetNoteForm);
  $('book-cancel').addEventListener('click', resetBookForm);

  // 저장에 성공한 뒤에만 입력란을 비운다
  function onSubmit(formId, handler) {
    $(formId).addEventListener('submit', async e => {
      e.preventDefault();
      const button = e.target.querySelector('button:not([type="button"])');
      if (!admin || button.disabled) return;
      button.disabled = true;
      await handler();
      button.disabled = false;
    });
  }
  const val = id => $(id).value.trim();

  onSubmit('linkform', async () => {
    const name = val('lname'), old = editLink;
    let url = val('lurl');
    if (!name || !url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    const item = old ? Object.assign({}, old, { name, url }) : { id: newId(), at: Date.now(), name, url };
    const ok = await save(d => (old ? replace : upsert)(d.links, item), (old ? '링크 수정: ' : '링크 추가: ') + short(name));
    if (ok) resetLinkForm();
  });

  onSubmit('noteform', async () => {
    const text = val('note'), old = editNote;
    if (!text) return;
    const item = old ? Object.assign({}, old, { text }) : { id: newId(), at: Date.now(), text };
    const ok = await save(d => (old ? replace : upsert)(d.notes, item), (old ? '생각 수정: ' : '생각 추가: ') + short(text.split('\n')[0]));
    if (ok) resetNoteForm();
  });

  onSubmit('bookform', async () => {
    const title = val('title'), old = editBook;
    if (!title) return;
    const item = {
      id: old ? old.id : newId(),
      at: old ? old.at : Date.now(),
      title, author: val('author'), text: val('feel'), review: val('review'), rating: Number($('rating').value)
    };
    const ok = await save(d => (old ? replace : upsert)(d.books, item), (old ? '책 수정: ' : '책 추가: ') + short(title));
    if (ok) { picked = item.id; resetBookForm(); renderBooks(); }
  });

  onSubmit('introform', async () => {
    const profile = { name: val('pname'), bio: val('pbio') };
    if (await save(d => { d.profile = profile; }, '소개 수정')) $('introform').hidden = true;
  });

  onSubmit('nowform', async () => {
    const next = Object.fromEntries(NOW.map(([k]) => [k, val('now-' + k)]));
    if (await save(d => { d.now = next; }, '요즘 수정')) $('nowform').hidden = true;
  });

  onSubmit('wishform', async () => {
    const title = val('wtitle'), old = editWish;
    if (!title) return;
    const item = { id: old ? old.id : newId(), at: old ? old.at : Date.now(), title, author: val('wauthor'), memo: val('wmemo') };
    const ok = await save(d => (old ? replace : upsert)(d.wishes, item), (old ? '읽고 싶은 책 수정: ' : '읽고 싶은 책 추가: ') + short(title));
    if (ok) resetWishForm();
  });

  onSubmit('hopeform', async () => {
    const text = val('htext'), old = editHope;
    if (!text) return;
    const item = { id: old ? old.id : newId(), at: old ? old.at : Date.now(), text, memo: val('hmemo') };
    const ok = await save(d => (old ? replace : upsert)(d.hopes, item), (old ? '하고 싶은 것 수정: ' : '하고 싶은 것 추가: ') + short(text));
    if (ok) resetHopeForm();
  });

  /* ---------- 프로필 사진 ---------- */
  // 정사각형으로 잘라 작은 JPEG로 만든다. 세로 사진은 얼굴이 남도록 위쪽을 살린다.
  async function shrinkPhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const side = Math.min(img.naturalWidth, img.naturalHeight), size = 320;
      const canvas = el('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, size, size);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) * 0.15, side, side, 0, 0, size, size);
      return canvas.toDataURL('image/jpeg', 0.85);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function savePhoto(photo, message) {
    $('photo-pick').disabled = $('photo-remove').disabled = true;
    await save(d => { d.photo = photo; }, message);
    $('photo-pick').disabled = $('photo-remove').disabled = false;
  }
  $('photo-pick').addEventListener('click', () => $('photo-file').click());
  $('photo-file').addEventListener('change', async () => {
    const file = $('photo-file').files[0];
    $('photo-file').value = '';
    if (!admin || !file) return;
    let photo;
    try {
      photo = await shrinkPhoto(file);
    } catch (e) {
      setStatus('이 사진은 열 수 없어요. JPG나 PNG 파일로 올려 주세요.');
      return;
    }
    savePhoto(photo, data.photo ? '사진 수정' : '사진 추가');
  });
  $('photo-remove').addEventListener('click', () => {
    const b = $('photo-remove');
    if (!admin) return;
    if (!b.dataset.sure) {
      b.dataset.sure = 1;
      b.textContent = '한 번 더 누르면 지워요';
      return;
    }
    savePhoto('', '사진 삭제');
  });

  /* ---------- 방문자 수와 하트 (Abacus, 키 없음) ---------- */
  const COUNTER = 'https://abacus.jasoncameron.dev/', COUNTER_SPACE = 'azby-co-kr', VISIT_KEY = 'azby_visit';
  const LIVE = /(^|\.)azby\.co\.kr$/.test(location.hostname);
  async function count(action, key) {
    const res = await fetch(COUNTER + action + '/' + COUNTER_SPACE + '/' + key, { cache: 'no-store' });
    if (res.status === 404) return 0; // 아직 아무도 세지 않은 키
    if (!res.ok) throw new Error(res.status);
    return (await res.json()).value;
  }

  // 하트: 같은 브라우저는 글마다 한 번만 누를 수 있다. 로컬 미리보기에서 누른 것은 저장하지 않는다.
  const LIKED_KEY = 'azby_liked';
  const likes = new Map(), likeAsked = new Set();
  let liked = new Set();
  try { liked = new Set(JSON.parse(pref.get(LIKED_KEY))); } catch (e) { /* 손상된 기록은 무시 */ }

  function drawLike(b) {
    const on = liked.has(b.dataset.like), n = likes.get(b.dataset.like) || 0;
    b.textContent = (on ? '♥' : '♡') + (n ? ' ' + n.toLocaleString('ko-KR') : '');
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', '하트' + (n ? ' ' + n + '개' : ''));
  }
  // 저장 뒤 목록을 다시 그려도 지금 화면에 있는 버튼을 고친다
  function refreshLike(id) {
    document.querySelectorAll('.like').forEach(b => { if (b.dataset.like === id) drawLike(b); });
  }
  function likeButton(note) {
    const b = el('button', 'like');
    b.type = 'button';
    b.dataset.like = note.id;
    b.addEventListener('click', () => like(note.id));
    drawLike(b);
    return b;
  }
  async function like(id) {
    if (liked.has(id)) return;
    const before = likes.get(id) || 0;
    liked.add(id);
    likes.set(id, before + 1);
    refreshLike(id);
    if (!LIVE) return;
    try {
      const n = await count('hit', 'like-' + id);
      likes.set(id, Math.max(n, 1));
      pref.set(LIKED_KEY, JSON.stringify([...liked]));
    } catch (e) {
      liked.delete(id);
      likes.set(id, before);
      setStatus('하트를 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.');
    }
    refreshLike(id);
  }
  // 카운터가 10초에 30번까지만 받으므로 차례대로, 20개마다 쉬어 가며 읽는다
  let likeQueue = Promise.resolve(), likeReads = 0;
  function loadLikes(notes) {
    notes.filter(n => !likeAsked.has(n.id)).forEach(({ id }) => {
      likeAsked.add(id);
      likeQueue = likeQueue.then(async () => {
        if (likeReads && likeReads % 20 === 0) await new Promise(r => setTimeout(r, 10000));
        likeReads++;
        const n = await count('get', 'like-' + id);
        // 읽는 사이에 누른 하트를 되돌리지 않는다
        likes.set(id, Math.max(n, likes.get(id) || 0));
        refreshLike(id);
      }).catch(() => { likeAsked.delete(id); });
    });
  }

  // 방문자: 같은 브라우저는 하루에 한 번만 센다. 로그인한 브라우저(주인)와 로컬 미리보기는 세지 않는다.
  async function loadVisits() {
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
    const fresh = LIVE && !pref.get(TOKEN_KEY) && pref.get(VISIT_KEY) !== today;
    const action = fresh ? 'hit' : 'get';
    if (fresh) pref.set(VISIT_KEY, today);
    try {
      const [day, total] = await Promise.all([count(action, 'day-' + today), count(action, 'total')]);
      $('visits').textContent = '방문자 오늘 ' + day.toLocaleString('ko-KR') + ' · 전체 ' + total.toLocaleString('ko-KR');
      $('visits').hidden = false;
    } catch (e) { /* 카운터가 막히거나 멈추면 표시하지 않는다 */ }
  }

  /* ---------- 로그인 / 백업 ---------- */
  $('admin-link').addEventListener('click', () => {
    if (pref.get(TOKEN_KEY)) {
      pref.remove(TOKEN_KEY);
      resetLinkForm();
      resetNoteForm();
      resetBookForm();
      resetWishForm();
      resetHopeForm();
      load();
      return;
    }
    $('admin-error').textContent = '';
    $('admin-dialog').showModal();
  });
  $('admin-close').addEventListener('click', () => $('admin-dialog').close());
  $('admin-form').addEventListener('submit', async e => {
    e.preventDefault();
    const token = val('admin-token');
    if (!token) return;
    $('admin-error').textContent = '확인 중…';
    pref.set(TOKEN_KEY, token);
    try {
      await fetchLatest();
    } catch (err) {
      pref.remove(TOKEN_KEY);
      $('admin-error').textContent = err.message;
      return;
    }
    $('admin-token').value = '';
    $('admin-dialog').close();
    load();
  });

  $('export').addEventListener('click', () => {
    if (!loaded) return;
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'azby-backup-' + ymd(new Date()) + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  loadWeather();
  loadVisits();
  load();
})();
