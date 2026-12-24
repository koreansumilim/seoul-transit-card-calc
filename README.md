# SeoulTap — T-money vs Climate Card Pass Calculator + Show This

`https://koreansumilim.github.io/seoul-transit-card-calc/` · GitHub `koreansumilim/seoul-transit-card-calc` (Public · GitHub Pages `main` / root)

영문 기본(English) 무료 정적 웹툴 · 브랜드 **SeoulTap** · 배포 **KJI Studio** · 서버비 0원 · PWA(오프라인) · 쿠팡 배너 없음.

## 구성

| 파일 | 역할 |
|---|---|
| `index.html` | 랜딩 · 2탭(Pass Calculator / Show This) · 팁·커버리지·FAQ(8문항, JSON-LD FAQPage 일치)·가이드·출처·면책 |
| `styles.css` | 파스텔 스카이/코랄/민트/버터 여행 앱 UI (라운드 카드·필 탭·풀스크린 오버레이, 외부 폰트 0) |
| `config.js` | **단일 데이터 소스** — 요금·단기권 가격·제외 노선·커버리지·구매/충전 팁·확인 기준일(2026-12-24)·환율 3종(USD 1,337.6 · EUR 1,431.37 · JPY 8.2762, 2026-12-23 한국수출입은행 매매기준율)·긴급전화(1330/112/119)·Ko-fi URL·Show This 문구/알레르기/목적지 3슬롯/커스텀 카드·Seoul Local Lab 가이드 링크·출처·FAQ |
| `app.js` | 계산 로직(최적 일권 조합 DP) · USD/EUR/JPY 전환 · 렌더링 · URL 공유 · localStorage · 탭 · Show This 오버레이(Fullscreen API) · 목적지 3슬롯 · 커스텀 큰 글씨 · 서비스워커 등록 |
| `manifest.webmanifest` · `sw.js` · `icons/` | PWA 홈화면 추가 · 오프라인 캐시(홈 네비게이션 포함, `seoultap-v4` · `./a2hs.js` 포함) · 192/512/maskable/apple-touch 아이콘 |
| `a2hs.js` | 「Add to Home Screen」 버튼 공통 모듈(무의존성·외부 요청 0, `projects/shared/a2hs.js`와 바이트 동일) — 푸터 최상단에 작은 버튼 1개 |
| `previews/` | `og.png`(1200×630) · `landing.png` · `result.png` · `showthis_*.png` · `mobile_*.png` |
| `tests/verify.py` → `tests/report.json` | 로컬 Playwright 전수 검증 (116개 체크) |
| `tests/verify_a2hs.py` → `tests/report_a2hs.json` | 「Add to Home Screen」 버튼 로컬 검증 (46개 체크) |

## 기능

### 탭 1 · Pass Calculator
- 입력: 체류 일수(1–30일, 프리셋 1/2/3/5/7) · 하루 평균 탑승 횟수 · 평균 1회 요금(지하철 ₩1,550 / 버스 ₩1,500 칩) · **제외 노선 포함 여부**(하루 횟수 + 평균 요금, AREX T1 ₩4,750 / T2 ₩5,350 / 신분당선 ₩2,500 칩) · T-money 카드 보유 여부 · **해외카드 결제(+3.7% 수수료)** 토글 · 여행 프리셋 4종
- 출력: T-money 총액 vs 기후동행카드 최적 일권 조합(DP: 비용 최소 → 권종 수 최소 → 초과 일수 최소) + 실물카드 ₩3,000 + 해외카드 수수료 + 제외 노선 별도 요금 → **절약 금액(₩ · ≈ USD/EUR/JPY)** · 손익분기 탑승 횟수/일 · 권종별 내역 · 복사/공유 URL(`?d=&r=&f=&ex=&e=&ef=&tm=&fc=`) · localStorage 유지
- **통화 전환 칩(USD · EUR · JPY)**: 결과 카드 상단 칩으로 절약 금액·T-money/Climate 합계의 참고 외화 표시를 전환(기본 USD, 선택 localStorage 유지, 기준 환율 표시 `$1 ≈ ₩1,337.6`)
- 구매·충전 팁 4종(실물카드 판매처, 해외카드 3.7%, 현금/무인충전기·환불, iPhone vs Android) · 커버리지 포함/제외 · FAQ 8문항 · 확인 기준일 배지

### 탭 2 · Show This (큰 글씨 상황별 카드)
- **긴급 전화 원터치 (탭 상단)**: `1330` Korea Travel Hotline · 24h English · `112` Police · `119` Fire / Ambulance → `tel:1330` / `tel:112` / `tel:119` 원터치 버튼
- 카드 탭 → 화면 전체 오버레이(Fullscreen API 시도 + fixed 100%)에 **큰 한글 + 로마자 발음 + 영어**, 상·하단 큰 닫기 버튼(≥48px), Esc 닫기
- 4개 카테고리 · 문구 17장 + 특수 2종
  1. **Food / Dining** — 안 맵게 해주세요 · 고수 빼주세요 · 포장해 주세요 · 계산할게요 · **알레르기 체크**(견과류/해산물/땅콩/유제품/글루텐/돼지고기 복수 선택 → `견과류, 해산물 빼주세요` 한 장으로 조합, 로마자·영어·`알레르기가 있어요` 부제)
  2. **Pharmacy / Urgent** — 배탈 났어요 · 열이 나요 · 두통약이나 감기약 주세요 · 처방전 필요 없나요 · 병원 가야 해요
  3. **Taxi / Directions** — 여기로 가 주세요(**한글 목적지 직접 입력 → localStorage 저장**, 오버레이에 주소 표시) · 여기서 세워 주세요 · 카드로 결제할게요 · 트렁크 열어 주세요
  4. **Shopping / Basics** — 면세 되나요? · 봉투 주세요 · 이거 얼마예요? · 다른 색이나 사이즈 있나요?
- **택시 목적지 즐겨찾기 3슬롯**(`Hotel` · `Spot 1` · `Spot 2` — 라벨·한글 주소 저장/수정/Clear 삭제) · 슬롯의 **Show ▸** 탭 → 라벨 + `여기로 가 주세요` + 주소를 큰 글씨 전체 화면으로 즉시 표시 · 구버전 단일 `destination` 저장값은 슬롯 0으로 자동 호환
- **Custom big-text card (하단)**: 아무 한글이나 입력 → 큰 글씨 전체 화면 카드 / 영문 입력 후 `Open in Google Translate` · `Open in Papago` 새 탭 링크(URL 인코딩, 실시간 번역 API 0건)
- 알레르기 선택·목적지 3슬롯·커스텀 텍스트·통화 선택·계산 입력 모두 `localStorage("seoultap:v1")`에 저장(기기 밖 전송 없음)

### 연결 슬롯 — Seoul Local Lab 가이드 PDF (Ko-fi 실링크, HTTP 200 확인)
- No. 01 K-Pop & K-Drama Seoul Holy Grounds Guide `$7.90` — https://ko-fi.com/s/a59f1932cc
- No. 02 Seoul Travel & Shopping Guide `$9.90` — https://ko-fi.com/s/63d9e06591
- No. 03 Seoul with Baby & Toddler Travel Guide `$5.90` — https://ko-fi.com/s/ff4e318e78
- No. 04 Korean Postpartum Care at Home `$5.90` — https://ko-fi.com/s/359d8b9151
- 가이드 카드 아래 조용한 후원 한 줄: `Saved money on your Seoul trip?` [Buy us a coffee ☕] → https://ko-fi.com/seoullocallab (`target="_blank" rel="noopener noreferrer"`, HTTP 200 확인)

## 홈 화면에 추가 버튼 (`a2hs.js`)

푸터 최상단(`<footer class="site-footer">` 맨 위)에 **작은 `Add to Home Screen` 버튼 1개**가 보입니다(버튼 아래 상시 설명글 없음). `projects/shared/a2hs.js`를 그대로 복사한 공통 모듈(영문은 `<html lang="en">` 자동 판별)입니다.

- 이미 홈 화면 앱(`display-mode: standalone` / `navigator.standalone === true`)이거나 설치 직후에는 **자동 숨김**.
- Android·PC Chrome/Edge: `beforeinstallprompt`를 잡아 두고 버튼 탭 시 설치 프롬프트(`prompt()`).
- iPhone·iPad: 버튼 탭 시에만 2줄 시트 — `Tap Share (□↑), then choose / 'Add to Home Screen'.` (닫기 버튼·바깥 클릭·ESC 닫기).
- 그 외 브라우저: `Open the browser menu, then choose / 'Add to Home Screen'.` 안내 시트.

## 공식 기준 (확인 2026-12-24)

| 항목 | 값 | 출처 |
|---|---|---|
| 지하철 기본요금(교통카드, 성인, 10km) | ₩1,550 (1회용 ₩1,650 + 보증금 ₩500) | Visit Seoul / 서울시 (2026-06 기준 유지) |
| 시내버스(간선·지선) | ₩1,500 (마을 ₩1,200 · 광역 ₩3,000 · 심야 ₩2,500) | Visit Seoul / 서울시 |
| 기후동행카드 단기권 | 1일 ₩5,000 · 2일 ₩8,000 · 3일 ₩10,000 · 5일 ₩15,000 · 7일 ₩20,000 (청소년 7일 ₩13,000, ~2026-12-31) | 서울시 기후동행카드(단기권) 소개 (수정 2026-12-15) |
| 실물카드 | ₩3,000 (별도·재사용) | 서울시 |
| 30일권 | 2026-10-01 운영 종료 | 서울시 |
| 커버리지 (2026-10-01~) | 서울지역 지하철 + 인천공항 T1/T2 하차(AREX) · 서울시 면허 시내·마을·심야·순환·반딧불이버스 | 서울시 |
| 제외 | 신분당선 · GTX · 서울 외 지하철(김포·고양·과천·구리·성남·하남·남양주, 김포골드라인, 지축·장암·광명 등) · 광역/공항버스 · 타 지역 면허버스 · 인천공항 T1/T2 승차 · 따릉이 · 한강버스 | 서울시 |
| 해외카드 | 2026-03-17부터 1~8호선 신형 발매기에서 해외 Visa/Mastercard로 단기권·1회용권 구매·충전, 평균 3.7% 서비스이용료 | 서울시 보도자료 |
| AREX 일반열차 | 서울역→T1 ₩4,750 · T2 ₩5,350 (직통 ₩13,000) | AREX 공식 |
| 환율 (기준일 2026-12-24) | USD ₩1,337.60 · EUR ₩1,431.37 · JPY(100) ₩827.62 (= ¥1 ₩8.2762) | 한국수출입은행 매매기준율 2026-12-23 고시 |

- 면책: 독립 여행 도구, 서울시·서울교통공사·티머니·AREX와 무관. 요금·규정은 변동될 수 있음.
- `config.js`만 고치면 요금·문구·링크·기준일이 일괄 반영된다(`index.html`의 FAQ 정적 본문과 JSON-LD는 `config.js`의 `faq`로 생성된 사본).

## 검증

- 로컬 Playwright `python3 tests/verify.py` → **116/116 통과** (`tests/report.json`)
  - 계산 결과(기본 ₩34,000 vs ₩18,666 → 절약 ₩15,334 · ≈ $11.46) · 1/2/3/4/5/6/7/8/10/14/30일 최적 조합 · 제외 노선·해외카드·카드 보유·동률·T-money 우세 케이스 · JS↔Python 독립모델 12시나리오 일치 · URL 쿼리·localStorage
  - **신규**: USD/EUR/JPY 칩 3종 전환·환율 문구·통화 선택 유지 · 긴급전화 3종(`tel:`)·상단 배치·≥44px · 목적지 3슬롯 저장/수정/Clear/전체 화면/구버전 호환 · Custom big-text 오버레이·Google/Papago 인코딩 링크·영문 링크 갱신·새로고침 유지 · Ko-fi 한 줄 링크(`noopener noreferrer`) · config 단일 소스 검증
  - Show This 17문구 정확 일치 · 전체 화면 오버레이 크기/글자 크기 · 알레르기 복수 선택 조합(2·3개) · Esc·닫기
  - 1280/390/320 가로 스크롤 0 · 콘솔 에러 0 · 외부 요청 0 · 서비스워커 등록/제어/오프라인 재접속 동작(긴급번호·목적지 슬롯 포함)
- 로컬 「Add to Home Screen」 버튼 검증 `python3 tests/verify_a2hs.py` → **46/46 통과** (`tests/report_a2hs.json`)
  - 버튼 1개·상시 설명글 없음·390px 가로 스크롤 0·iPhone 2줄 시트 열림/닫기 3종·포커스 복귀·standalone 숨김 2종·beforeinstallprompt `prompt()`·accepted 후 숨김·fallback 시트·콘솔 에러 0·외부 요청 0
