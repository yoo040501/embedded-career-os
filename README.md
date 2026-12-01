# Embedded Career OS

C·STM32 중심 임베디드 펌웨어 취업 준비 대시보드.

사용 중인 비공개 사이트: https://embedded-career-os.zanybench128.chatgpt.site

## 채용탐색 연동

추천 공고, 지원 상태, 관심 표시, 제외 여부 및 공고별 메모는 Cloudflare D1에 저장합니다. 채용탐색은 연결된 개인 플러그인의 `career_list_jobs`, `career_sync_jobs`, `career_update_job` 도구를 사용합니다. 초기 연결 및 예약 실행 검증을 완료해야 자동 반영이 동작합니다. 운영 절차는 [AUTOMATION.md](AUTOMATION.md)를 참고하세요.

- 원문 URL로 중복을 구분하며, 추적 파라미터와 사람인 모바일/PC 링크를 정규화합니다.
- 검색 결과 갱신 시 지원 상태·메모·제외·사용자 수정은 유지합니다.
- 마감 여부는 지원 상태와 별도로 관리합니다. 목록에 없다는 이유로 삭제하지 않습니다.
- 앱은 진입 시, 창에 다시 포커스할 때, 편집 중이 아닌 경우 60초 간격으로 최신 공고를 읽습니다.
- 동시 수정은 revision으로 검사합니다. 충돌 시 다시 조회해야 합니다.
- 기업·면접 메모, 경험 카드, 학습 항목 등 나머지 화면 상태는 기존 브라우저 localStorage에 유지합니다.
- 처음 열면 기존 브라우저 데이터를 백업하고 직접 추가·변경한 공고만 서버로 가져옵니다. 변경하지 않은 샘플 공고는 실제 추천 목록에 넣지 않습니다.

## 실행 및 검증

Node.js 22.13 이상에서:

```sh
npm ci
npm test
npm run build
node scripts/preview.mjs
```

로컬 주소: http://127.0.0.1:4173

로컬 미리보기는 메모리 SQLite와 로컬 전용 모의 로그인으로 동작합니다. 종료하면 미리보기 데이터가 사라집니다. 실제 사이트의 D1 데이터에는 접근하지 않습니다.

## 소스 구성

| 경로 | 역할 |
| --- | --- |
| dist/index.html | 웹앱 UI 소스 |
| worker/index.js | 인증, 공고 API 및 MCP 서버 |
| db/schema.ts | 데이터베이스 스키마 |
| drizzle/ | 생성된 D1 마이그레이션 |
| scripts/build.mjs | UI를 Worker에 포함하는 빌드 |
| tests/sync.test.mjs | 중복·보존·충돌·인증 회귀 검사 |
| .openai/hosting.json | 기존 Sites ID 및 DB/MCP 설정 |

스키마 변경 후 `npm run db:generate`로 새 마이그레이션을 추가합니다. 적용된 마이그레이션은 수정하지 않습니다.

## 배포

Sites 기존 프로젝트 `appgprj_6b0d11e96a2c819188616ee6311f5491`로 빌드된 Worker를 배포합니다. D1 마이그레이션은 Sites 배포가 적용합니다. GitHub push 자체의 자동 배포는 설정하지 않았습니다. 공고 데이터 갱신에는 재배포가 필요 없습니다.

접근은 기존 비공개 Sites 정책과 서버의 소유자 검사를 따릅니다. 배포되는 Worker에는 로컬 모의 인증 코드가 포함되지 않습니다. 비밀키는 저장소와 클라이언트에 저장하지 않습니다.
