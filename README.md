# jaethropic

## 소개

이 프로젝트는 **학업 생산성을 극대화하기 위해 GPT를 전략적으로 활용하는 도구/템플릿 모음**입니다.
과제 정리, 개념 이해, 시험 준비 등 다양한 학업 상황에서 ChatGPT를 더 똑똑하게 쓸 수 있도록 설계되었습니다.

## 주요 기능

- **프롬프트 템플릿 제공** – 과제 요약, 개념 설명 요청, 논문 분석 등 상황별 최적화된 GPT 프롬프트 제공
- **학습 자동화 워크플로우** – 강의 노트 정리, 퀴즈 생성, 오답 분석 등 반복 작업을 GPT로 자동화
- **시험 대비 도우미** – 핵심 키워드 추출 및 예상 문제 생성 기능

## 사용 방법

### 다운로드

```bash
git clone https://github.com/jaehong1229ft/jaethropic.git
cd jaethropic
```

### 실행

1. 원하는 프롬프트 템플릿 파일을 열어 상황에 맞게 내용을 수정하세요.
2. 수정한 프롬프트를 ChatGPT에 붙여넣어 사용하세요.
3. 결과를 학습 노트나 과제에 활용하세요.

## 쇼기(일본 장기) 게임

`shogi/` 폴더에 픽셀 캐릭터 Clawd와 마주 앉아 두는 쇼기 게임이 있습니다. Clawd는 형세에 따라 표정을 바꾸고, 팔을 뻗어 기물을 옮기고, 날짜와 날씨에 맞춰 옷과 음료를 바꿉니다.

- `shogi/index.html`: 화면과 진행. 브라우저로 열면 바로 실행됩니다. 로컬에서 열면 내장 엔진이 수를 고르고 Clawd는 준비된 대사만 합니다. claude.ai의 페이지에서는 Claude가 수를 고르고 대화합니다.
- `shogi/clawd.js`: Clawd의 표정, 변장, 방 소품, 기념일 계산(음력 포함), 준비된 대사.
- `shogi/engine.js`: 규칙 판정과 수 탐색. 외부 라이브러리를 쓰지 않습니다.
- `shogi/tests/`: 규칙 시험, 변장·대사 시험, `python-shogi`와의 대조, 난이도 측정, 브라우저 시험.

```bash
node --test shogi/tests/rules.test.js shogi/tests/clawd.test.js
```

날씨를 모를 때 쓰는 기온은 서울의 월별 낮 기온을 어림한 값이며 공식 평년값과 대조하지 않았습니다.

## 겹(사진 편집 맥 앱)

`gyeop/` 폴더에 레이어로 사진을 고치는 맥 앱이 있습니다. Claude나 GPT와 대화하면서 같은 문서를 함께 고칩니다. 혼자 쓰려고 새로 만든 앱이며 Adobe, Anthropic, OpenAI와 관계가 없습니다.

macOS 13 이상에서 저장소를 받은 뒤 아래 한 줄을 실행하면 공식 Electron을 받아 그 맥에서 앱을 조립합니다.

```bash
bash gyeop/install.sh
```

- 두 회사의 로고는 상표라서 저장소에 넣지 않았습니다. 없으면 단추에 C와 G가 나옵니다.
- AI 기능에는 Claude Code나 Codex 로그인, 또는 API 키가 필요하고 요금은 각자의 계정에서 나갑니다.
- 고치는 방법과 시험은 `gyeop/CLAUDE.md`, 쓴 공개 부품의 조건은 `gyeop/LICENSES.md`에 있습니다.

## 가락(음악 만들기 맥 앱)

`garak/` 폴더에 트랙을 쌓아 곡을 만드는 맥 앱이 있습니다. 녹음, 피아노 롤, 드럼 스텝, 라이브 루프, 믹서, 음정 맞추기, 보컬 분리를 한 창에서 하고, Claude나 GPT와 대화하면서 같은 곡을 함께 고칩니다. 혼자 쓰려고 새로 만든 앱이며 Apple, Anthropic, OpenAI와 관계가 없습니다. 로직 프로의 코드, 그림, 소리는 쓰지 않았습니다.

macOS 13 이상에서 저장소를 받은 뒤 아래 한 줄을 실행하면 공식 Electron과 악기 소리를 받아 그 맥에서 앱을 조립합니다.

```bash
bash garak/install.sh
```

- 두 회사의 로고는 상표라서 저장소에 넣지 않았습니다. 없으면 단추에 C와 G가 나오고, 앱의 AI 연결 설정에서 그림을 고를 수 있습니다.
- AI 기능에는 Claude Code나 Codex 로그인, 또는 API 키가 필요하고 요금은 각자의 계정에서 나갑니다.
- 고치는 방법과 시험은 `garak/CLAUDE.md`, 쓴 공개 부품의 조건은 `garak/LICENSES.md`에 있습니다.

## 라이선스

MIT License

## Mac 모니터

`mac-monitor/` 폴더에 CPU 코어별 부하, GPU, NPU, 메모리, 배터리 소모를 1초마다 보여 주는 프로그램이 있습니다. 실행 방법과 숫자 읽는 법은 [mac-monitor/README.md](mac-monitor/README.md)에 있습니다.
