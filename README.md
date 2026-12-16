# AZBY 개인 홈페이지

순수 HTML/CSS/JS 정적 사이트입니다. 빌드 과정이 없습니다.

## 파일
- `index.html` — 내용 (소개 / 지금 / 기록 / 링크 / 연락)
- `style.css` — 디자인 (다크/라이트 자동 지원)
- `script.js` — 테마 전환, 연도 표시
- `CNAME` — GitHub Pages에 연결할 도메인

## 로컬에서 보기
`index.html`을 브라우저로 열면 됩니다.

## 배포 (GitHub Pages, 무료)
1. GitHub 저장소를 만들고 이 폴더를 push합니다.
2. 저장소 Settings → Pages → Source를 `main` 브랜치 `/ (root)`로 지정합니다.
3. 가비아 My가비아 → 도메인 → DNS 관리에서 아래 레코드를 입력합니다.

| 타입 | 호스트 | 값 |
|---|---|---|
| A | @ | 185.199.108.153 |
| A | @ | 185.199.109.153 |
| A | @ | 185.199.110.153 |
| A | @ | 185.199.111.153 |
| CNAME | www | `<GitHub 사용자명>.github.io` |

4. DNS가 반영되면(수 분~수 시간) Settings → Pages에서 "Enforce HTTPS"를 켭니다.
5. 이후에는 파일을 고쳐서 push하면 자동으로 배포됩니다.
