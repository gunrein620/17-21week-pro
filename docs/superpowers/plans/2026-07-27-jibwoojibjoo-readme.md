# 집우집주 포트폴리오 README Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 저장소를 처음 방문한 사람이 집우집주의 제품 가치, 핵심 기능, 기술 구성, 실행 방법을 빠르게 이해할 수 있도록 루트 README를 개편한다.

**Architecture:** 문서 첫 부분은 문제와 해결 방식 중심의 제품 소개로 구성하고, 중간에는 핵심 기능과 역할별 흐름, 마지막에는 기술 스택과 실행 방법을 배치한다. 실제 라우트, API 모듈, `package.json`, Docker Compose에서 확인되는 내용만 사용한다.

**Tech Stack:** Markdown, Next.js 16, NestJS, PostgreSQL, Prisma, Docker Compose, OpenAI API, Three.js 기반 3D 웹 기능

## Global Constraints

- 서비스명은 `Roomlog` 대신 `집우집주`를 사용한다.
- `하자 처리 MVP`로 제품 범위를 축소해 표현하지 않는다.
- 이모지와 장식적인 배지는 사용하지 않는다.
- 스크린샷 영역은 이번 개편에서 추가하지 않는다.
- 실행 명령은 프로젝트의 Docker Compose 기준과 일치해야 한다.

---

### Task 1: 루트 README 개편

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: `package.json` scripts, `docker-compose.yml` service ports, `.env.example` integration keys, `apps/web/src/app` routes, `apps/api/src` modules
- Produces: 저장소 방문자를 위한 포트폴리오형 프로젝트 소개와 개발 실행 안내

- [x] **Step 1: 현재 구현과 README 설명을 대조한다**

Run:

```bash
rg --files apps/web/src/app apps/api/src
sed -n '1,220p' package.json
sed -n '1,240p' docker-compose.yml
```

Expected: 3D 도면, 가구 배치, 원격 투어, 역할별 부동산 관리 화면과 Docker 실행 구성을 확인한다.

- [x] **Step 2: README를 제품 소개 중심으로 다시 작성한다**

다음 제목 순서를 사용한다.

```markdown
# 집우집주
## 서비스 소개
## 핵심 기능
## 서비스 이용 흐름
## 기술 스택
## 시스템 구성
## 로컬 실행
## 프로젝트 구조
## 검증
```

각 기능은 한두 문장으로 설명하고, 운영 환경의 세부 트러블슈팅이나 장문의 환경변수 목록은 제거한다.

- [x] **Step 3: 문서 요구사항을 정적 검증한다**

Run:

```bash
rg -n '[😀-🙏🌀-🫿]|하자 처리 MVP|# Roomlog' README.md
rg -n '^# |^## ' README.md
git diff --check -- README.md
```

Expected: 첫 명령은 결과가 없고, 두 번째 명령은 계획한 제목 구조를 출력하며, `git diff --check`가 성공한다.

- [x] **Step 4: 실행 명령과 프로젝트 설정을 다시 대조한다**

Run:

```bash
rg -n '"docker:up"|"docker:down"|"test:api"|"test:web"' package.json
rg -n '3000|4000|5433' docker-compose.yml
```

Expected: README의 명령과 포트가 실제 설정과 일치한다.

- [x] **Step 5: 변경 내용을 검토한다**

Run:

```bash
git diff -- README.md
```

Expected: README가 포트폴리오 독자에게 필요한 내용만 포함하고, 이미지 자리표시자나 미완성 문구가 없다.
