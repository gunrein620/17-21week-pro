# 집우집주

집을 찾는 순간부터 계약, 거주, 수리까지 이어지는 과정을 하나로 연결하는 AI 부동산 관리 플랫폼입니다.

임차인, 관리인, 수리업체가 서로 다른 채널에서 처리하던 업무를 하나의 기록으로 연결하고, AI 에이전트와 3D 공간 기술을 활용해 반복적인 관리 업무와 비대면 매물 확인을 돕습니다.

## 서비스 소개

부동산 관리에는 매물 확인, 계약, 공지, 비용 관리, 하자 접수, 업체 배정처럼 여러 참여자가 함께 처리해야 하는 일이 많습니다. 하지만 정보가 전화와 메신저에 흩어지면 진행 상태를 확인하기 어렵고 같은 내용을 반복해서 전달하게 됩니다.

집우집주는 부동산과 관련된 공간 정보와 업무 기록을 한곳에 모읍니다. AI 에이전트가 필요한 정보를 정리하고 다음 작업을 연결하며, 중요한 발송·결제·업체 배정은 사용자의 확인을 거쳐 처리합니다.

### 주요 화면

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/service-floor-plan-3d.png" alt="집우집주 3D 도면" width="100%" />
      <br />
      <sub><b>AI 기반 3D 도면</b></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/service-furniture-placement.png" alt="집우집주 가구 배치 시뮬레이션" width="100%" />
      <br />
      <sub><b>가구 배치 시뮬레이션</b></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/service-object-scan.png" alt="집우집주 실물 가구 스캔" width="56%" />
      <br />
      <sub><b>실물 가구 3D 스캔</b></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/service-ar-placement.png" alt="집우집주 3D 공간 가구 배치" width="100%" />
      <br />
      <sub><b>3D 공간 배치 확인</b></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/service-manager-dashboard.png" alt="집우집주 관리자 통합 대시보드" width="100%" />
      <br />
      <sub><b>관리자 통합 대시보드</b></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/service-ai-assistant.png" alt="집우집주 음성 AI 비서" width="29%" />
      <br />
      <sub><b>음성 AI 관리 비서</b></sub>
    </td>
  </tr>
</table>

## 핵심 기능

### AI 부동산 관리 에이전트

음성과 텍스트로 티켓, 청구, 메시지, 업체 정보를 조회할 수 있습니다. 답변 초안 생성과 반복 업무를 지원하며, 비용이나 권한이 필요한 작업은 명시적인 확인 후 실행합니다.

### 하자 신고와 수리 관리

임차인이 사진과 설명으로 하자를 신고하면 AI가 내용을 분석하고 필요한 추가 정보를 안내합니다. 관리인은 접수된 티켓을 검토해 수리업체를 배정하고, 견적·일정·완료 보고까지 하나의 흐름에서 관리할 수 있습니다.

### AI 기반 3D 도면

업로드한 도면 이미지에서 벽과 공간 구조를 추출해 편집 가능한 도면으로 변환합니다. 2D 편집 결과를 3D 공간으로 확인하고 매물 정보와 연결할 수 있습니다.

### 가구 배치 시뮬레이션

3D 공간에 가구를 직접 배치해 크기와 동선을 미리 확인할 수 있습니다. 매물 등록자가 구성한 기본 배치를 공유하고, 사용자는 자신의 가구 배치를 별도로 저장할 수 있습니다.

### 원격 3D 투어

현장을 직접 방문하지 않아도 매물의 공간감을 확인할 수 있는 3D 투어를 제공합니다. 실측 도면과 3D 캡처 자산을 정합해 공간 구조, 가구, 이동 경로를 함께 보여줍니다.

### 통합 부동산 관리

계약, 청구와 납부, 공지와 메시지, 입주·퇴거, 수리업체 관리까지 임대 운영에 필요한 기능을 역할별 화면으로 제공합니다.

## 기술적 도전

### 복잡한 이미지 도면에서 실제 공간 구조 추출

선분 기반 벽 추출은 치수선과 가구 외곽선을 벽으로 잘못 인식하거나, 끊어진 선을 임의로 연결해 존재하지 않는 벽을 생성했습니다.

![이미지 도면의 벽 추출 문제](docs/assets/floor-plan-wall-extraction-challenge.png)

MitUNet과 YOLO Segmentation을 결합해 벽 영역을 먼저 분리한 뒤 닫힌 공간을 계산했습니다. 평균 방 개수를 정답 3.68개에 가까운 3.71개까지 개선했습니다.

![MitUNet과 YOLO Segmentation 도면 분석 결과](docs/assets/floor-plan-segmentation-result.png)

### 2D 영상에서 원격 투어용 3D 공간 복원

COLMAP은 낮은 포즈 매칭률로 복원에 자주 실패했고, hloc은 품질이 좋아도 부유 노이즈와 긴 처리 시간이 남았습니다. ARKit과 LiDAR의 카메라 포즈·깊이 정보를 결합해 처리 시간을 약 30분으로 줄이고 바늘형 Gaussian 비율을 62.4%에서 0.1%까지 낮췄습니다.

![2D 영상에서 3D Gaussian Splatting 공간을 복원한 과정](docs/assets/gaussian-splatting-reconstruction.png)

## 서비스 이용 흐름

```text
매물 등록 및 3D 공간 생성
        ↓
원격 투어와 가구 배치 확인
        ↓
계약 · 입주 · 청구 · 공지 관리
        ↓
하자 신고와 AI 분석
        ↓
관리인 검토 및 수리업체 배정
        ↓
견적 · 일정 · 수리 완료 · 비용 정산
```

- 임차인: 매물 탐색, 계약과 납부 확인, 하자 신고, 진행 상태 조회
- 관리인: 매물과 계약 관리, 청구와 공지, 티켓 검토, 업체 배정과 완료 승인
- 수리업체: 배정 작업 확인, 견적 제출, 방문 일정 등록, 완료 보고

## 기술 스택

| 영역 | 기술 |
| --- | --- |
| Frontend | Next.js 16, React 19, TypeScript |
| Backend | NestJS 11, Prisma |
| Database | PostgreSQL 18 |
| AI | OpenAI API, NVIDIA AI 모델 |
| 3D | Three.js, React Three Fiber, Gaussian Splatting |
| Realtime | Socket.IO, Web Push |
| Storage | Local Storage, AWS S3, CloudFront |
| Infrastructure | Docker Compose, AWS EC2, RDS, Route 53, ACM |

## 시스템 구성

![집우집주 시스템 아키텍처](docs/assets/system-architecture.png)

웹과 API는 `packages/types`의 공용 타입을 사용하며, `packages/ui`에서 역할별 화면의 디자인 시스템을 공유합니다.

## 로컬 실행

### 요구 사항

- Docker와 Docker Compose
- Node.js 24 이상
- Corepack
- pnpm 11.7.0

### 실행

```bash
corepack pnpm install
cp .env.example .env
pnpm docker:up
```

기본 접속 주소:

- Web: `http://localhost:3000`
- API: `http://localhost:4000`
- PostgreSQL: `localhost:5433`
- 3D 도면 편집기: `http://localhost:3000/floor-plan-3d`
- 원격 3D 투어: `http://localhost:3000/splat-tour`

스택을 종료하려면 다음 명령을 실행합니다.

```bash
pnpm docker:down
```

AI 분석과 외부 서비스 연동에는 별도의 API 키가 필요합니다. 키가 없는 환경에서도 일부 화면과 로컬 데모 데이터는 확인할 수 있습니다.

## 데모 계정

비밀번호는 모두 `password123!`입니다.

| 역할 | 계정 |
| --- | --- |
| 임차인 | `tenant@roomlog.test` |
| 관리인 | `manager@roomlog.test` |
| 수리업체 | `vendor@roomlog.test` |

## 프로젝트 구조

```text
roomlog/
├─ apps/
│  ├─ web/                # Next.js 프론트엔드
│  ├─ api/                # NestJS API
│  └─ capture-ios/        # 공간 캡처 iOS 앱
├─ packages/
│  ├─ types/              # 공용 도메인 타입
│  └─ ui/                 # 공용 UI와 디자인 토큰
├─ services/
│  ├─ mitunet/            # 도면 분석 서비스
│  └─ mesh-worker/        # 3D 메시 변환 워커
├─ prisma/                # 데이터베이스 스키마
├─ scripts/               # 검증과 데이터 처리 스크립트
└─ docker-compose.yml
```

## 검증

전체 프로젝트의 기본 검증:

```bash
bash scripts/verify.sh
```

영역별 테스트:

```bash
pnpm test:web
pnpm test:api
pnpm build:web
pnpm build:api
```
