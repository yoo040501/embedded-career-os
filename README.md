# Embedded Career OS

C·STM32 중심의 신입·주니어 임베디드 펌웨어 취업 준비를 관리하는 개인용 웹앱입니다.

## 사용 중인 사이트

https://embedded-career-os.zanybench128.chatgpt.site

현재 Sites 배포는 소유자 전용 비공개입니다. GitHub 저장소도 비공개로 생성했습니다.

## 주요 기능

- 채용 공고 추가, 검색, 필터, 지원 상태 및 우선순위 관리
- 기업 비교와 지원 전략 정리
- 프로젝트 경험·증거 카드 관리
- 부족 기술 및 학습 항목 추적
- 면접 질문 체크리스트와 메모

초기 채용 데이터는 샘플입니다. 실제 모집 여부와 마감일은 원문 공고에서 확인하세요.
실시간 채용 수집이나 AI API 호출은 연결되어 있지 않습니다.

## 파일 구성

| 파일 | 역할 |
| --- | --- |
| `dist/index.html` | HTML·CSS·JavaScript를 포함한 웹앱 전체 |
| `.openai/hosting.json` | 기존 Sites 프로젝트 ID와 정적 배포 경로 |
| `.gitignore` | 로컬 환경 파일 및 임시 파일 제외 |

별도의 패키지 설치나 빌드가 필요하지 않습니다.

## 로컬 실행

Git과 Python 3가 설치된 환경에서:

```sh
git clone https://github.com/yoo040501/embedded-career-os.git
cd embedded-career-os
python -m http.server 8000 --directory dist
```

Windows에서 `python` 명령이 없으면 `py -m http.server 8000 --directory dist`,
macOS/Linux에서는 `python3 -m http.server 8000 --directory dist`를 사용할 수 있습니다.

브라우저에서 http://localhost:8000 을 엽니다.

## 데이터 저장 방식

입력한 공고·메모·체크리스트는 현재 브라우저의 `localStorage`에 저장됩니다.
저장 키는 `embedded-career-os-state-v1`입니다.

- GitHub에는 앱 코드와 초기 데이터가 저장됩니다.
- 브라우저에서 추가한 데이터는 GitHub나 서버에 자동 동기화되지 않습니다.
- 다른 기기, 브라우저, 사이트 주소에서는 별도 데이터로 동작합니다.
- 브라우저 사이트 데이터를 삭제하면 입력한 데이터도 지워질 수 있습니다.

## 수정 및 배포

`dist/index.html`을 수정하고 GitHub에 커밋해 관리합니다.

이 저장소에 push하는 것만으로 Sites가 자동 배포되지는 않습니다.
Sites 배포를 갱신할 때는 `.openai/hosting.json`에 저장된 기존 프로젝트
`appgprj_6b0d11e96a2c819188616ee6311f5491`을 재사용해야 합니다.

GitHub Pages 및 GitHub Actions 자동 배포는 설정하지 않았습니다.
