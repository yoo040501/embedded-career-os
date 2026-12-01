# 채용탐색 연동

기존 Sites 프로젝트: `appgprj_6b0d11e96a2c819188616ee6311f5491`

사이트: https://embedded-career-os.zanybench128.chatgpt.site

설치된 개인 플러그인: `plugin_asdk_app_sites_959fd30c7dd48191a036d91fa72bca09` (Embedded Career OS)

연결 상태: 플러그인 설치는 확인했지만 작성 중인 대화에는 신규 도구가 아직 노출되지 않아 실제 클라우드 쓰기/읽기 검증과 기존 예약 작업의 프롬프트 갱신은 보류 중이다. 새 대화에서 도구를 확인하고 아래 절차를 검증한 뒤 기존 작업을 변경한다.

기존 채용탐색 작업: `6aaf595a4c7c8191a34078036ebdb0e3`

일정: 월·수·금 오전 9시, Asia/Seoul. 기존 작업을 재사용하며 중복 작업을 만들지 않는다.

## 검색 및 반영

1. 연결된 Embedded Career OS의 `career_list_jobs(includeExcluded=true)`로 저장된 원문 URL, 제외 여부, 사용자 수정 및 지원 상태를 확인한다.
2. 기존 검색 조건에 맞는 신규 추천 공고를 조사한다. 공고 원문에서 확인한 사실만 기록한다. 제외한 공고는 추천에서 빼고, 지원완료 공고를 새 공고로 재추천하지 않는다.
3. `career_sync_jobs`로 그 회차 추천 공고 전부를 저장한다. `runId`는 회차별로 고유하게 지정하고, 동일한 입력의 재시도에만 같은 값을 사용한다. company, role, sourceUrl, checkedAt는 필수이며 나머지 필드도 확인한 범위에서 채운다. posted/deadline은 미확인이면 null이다. entryLevel은 신입 지원 가능 여부를 설명한다. 원문 확인 시각은 ISO 8601이다.
4. 기존 공고가 변경되었다면 함께 갱신한다. sourceUrl은 원문 정규 URL을 사용한다. 검색에서 발견되지 않았다는 이유만으로 마감 처리하지 않는다. 원문에서 마감을 확인한 경우 publicationState=closed로 갱신한다. 자동 갱신은 사용자 지원 상태, 선택, 공고 메모, 제외, 명시적 수정을 덮어쓰지 않는다.
5. `career_list_jobs`로 실제 저장 결과를 다시 읽고 회사·원문·확인 시각을 검증한 뒤, 기존 채용탐색 대화에 보고한다. 공고 0건인 회차도 빈 jobs 배열과 summary로 정상 완료 시각을 기록할 수 있다.

채팅에서 사용자가 특정 공고의 제외·수정을 요청하면 먼저 목록에서 정확한 id와 revision을 조회하고 `career_update_job`을 사용한다. 제외는 patch.excluded=true, 복원은 false다. 삭제하지 않는다. 동시 수정 충돌은 다시 읽고 사용자가 요청한 필드만 재적용한다.

## 연결 및 실패 처리

Sites가 생성한 개인 플러그인을 연결한다. 도구가 없으면 Sites get_site에 위 project_id와 include_mcp_connection=true를 주고 반환된 plugin_id를 설치/연결한다. 연결이 필요한 경우 사용자에게 알리고 완료까지 기다린다. 인증 토큰을 코드·채팅·작업 지시에 넣지 않는다.

예약 실행은 연결된 클라우드 MCP 도구로 저장하므로 사용자 PC, 브라우저, 로컬 파일 경로, Git push 또는 재배포에 의존하지 않는다. 연결/저장/검증 실패 시 웹앱 반영 성공이라고 보고하지 않는다. 검색 결과는 채팅에 유지하고 실패 이유를 알린다.
