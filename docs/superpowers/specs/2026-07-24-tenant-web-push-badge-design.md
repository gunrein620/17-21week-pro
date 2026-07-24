# 세입자 공지 Web Push·앱 배지 설계

## 1. 목표

관리자 또는 관리자 AI 비서가 공지를 발송하면 `https://woo-zu.com`을 홈 화면에 설치한 세입자 iPhone에 다음 결과를 제공한다.

- 앱이 닫혀 있거나 백그라운드여도 iOS 잠금 화면·알림 센터·상단 배너에 공지 알림이 나타난다.
- 룸로그 홈 화면 아이콘에는 읽지 않은 공지 수가 숫자 배지로 나타난다.
- 알림을 누르면 해당 공지 상세 화면으로 이동한다.
- 공지를 읽으면 앱 내부 미읽음 수와 홈 화면 아이콘 배지가 같은 값으로 갱신된다.

첫 지원 기준은 iPhone 17e와 iOS 26이다. 구현은 표준 Web Push, Push API, Notifications API, Service Worker, Badging API와 VAPID를 사용한다. Apple 개발자 계정이나 Firebase 같은 외부 메시징 제품은 사용하지 않는다.

## 2. 현재 상태

- 운영 도메인은 HTTPS이며 `/manifest.webmanifest`와 `/sw.js`가 정상 제공된다.
- manifest는 `display: "standalone"`이고 홈 화면 아이콘을 제공한다.
- 현재 서비스 워커는 설치·활성화·정적 캐시·fetch만 처리한다. `push`, `notificationclick`, 앱 배지 처리는 없다.
- 관리자 화면과 AI 비서의 공지 발송은 모두 `RoomlogMessagingDomain.sendManagerAnnouncementDraft()`를 통과한다.
- 공지 발송 시 세입자별 `MessagingAnnouncementDelivery`가 `unread` 상태로 생성된다.
- 임차인 홈의 `unreadAnnouncements`는 현재 실제 메시징 데이터가 아닌 `0`으로 고정되어 있다.
- 운영 manifest의 앱 이름은 현재 `집우집주`다.

## 3. 제품 규칙

### 3.1 권한과 설치

- 알림 권한은 홈 화면에 설치된 웹앱 안에서 세입자가 `알림 받기` 버튼을 직접 누른 경우에만 요청한다.
- 첫 페이지 진입이나 로그인 직후 자동으로 권한 창을 띄우지 않는다.
- 브라우저가 Push API 또는 Notifications API를 지원하지 않으면 알림 설정 영역에 지원 불가 안내를 표시하며, 공지 목록 사용은 막지 않는다.
- 사용자가 권한을 거절해도 앱 내부 공지 수신은 계속 동작한다.
- 알림 권한이 이미 거절된 경우 반복해서 시스템 권한 창을 시도하지 않고 iPhone 설정에서 변경하는 방법을 안내한다.

### 3.2 배지 숫자의 의미

- 첫 버전의 앱 아이콘 배지는 `state === "unread"`인 공지 수만 나타낸다.
- 채팅, 청구, 하자 등 다른 도메인의 미읽음 수는 포함하지 않는다.
- `confirmRequired` 공지를 열어 읽기만 한 경우 `read`가 되어 배지에서는 제외한다. 공지의 업무상 `confirmed` 상태는 별도로 유지한다.
- 미읽음 수가 0이면 배지를 지운다.
- 서버에서 계산한 미읽음 수를 단일 진실의 출처로 사용한다. 클라이언트가 수신한 푸시 개수만 누적해서 계산하지 않는다.

### 3.3 알림 내용

푸시 payload는 다음 필드만 포함한다.

- `type`: `announcement`
- `announcementId`
- `title`
- `body`
- `url`: `/tenant/messaging/02/<announcementId>`
- `category`: `urgent | life | event`
- `unreadCount`
- `sentAt`

세입자의 검수된 선호 언어 번역이 있으면 기존 공지 표시 규칙과 동일한 제목·본문을 사용한다. payload에는 세입자명, 호실, 전화번호, 계약정보 등 불필요한 개인정보를 넣지 않는다.

### 3.4 알림 표시

- 서비스 워커의 `push` 핸들러는 payload를 검증한 뒤 `registration.showNotification()`을 호출한다.
- `icon`은 기존 앱 아이콘을 사용한다.
- iOS 앱 아이콘 배지는 `navigator.setAppBadge(unreadCount)`로 설정하고 0이면 `navigator.clearAppBadge()`를 호출한다.
- 알림을 누르면 같은 origin에서 이미 열린 룸로그 창을 찾아 focus하고 공지 상세 URL로 이동한다. 열린 창이 없으면 새 창을 연다.
- 같은 공지의 중복 배너를 줄이기 위해 알림 `tag`에 공지 ID를 사용한다.
- payload가 없거나 올바르지 않아도 서비스 워커가 실패하지 않으며 일반적인 새 공지 안내와 공지 목록 URL을 폴백으로 사용한다.

## 4. 아키텍처

### 4.1 구독 등록

1. 세입자가 설치형 PWA에서 `알림 받기`를 누른다.
2. 웹은 `Notification.requestPermission()`을 호출한다.
3. 권한이 허용되면 기존 서비스 워커가 준비될 때까지 기다린다.
4. `registration.pushManager.subscribe()`를 `userVisibleOnly: true`와 VAPID 공개키로 호출한다.
5. 얻은 `PushSubscription`을 인증된 동일 origin BFF API로 전송한다.
6. NestJS API는 현재 로그인한 세입자 계정에 구독을 연결해 PostgreSQL에 upsert한다.

구독 endpoint는 기기·설치별 식별자다. endpoint, `p256dh`, `auth` 값은 로그에 남기지 않는다.

### 4.2 공지 발송

1. 관리자 수동 발송 또는 AI 비서 발송이 공통 공지 발송 도메인 경로를 지난다.
2. 서버는 기존 방식대로 공지와 세입자별 unread delivery를 먼저 저장한다.
3. 공지 저장 성공 후 Push coordinator가 각 대상 세입자의 활성 구독을 조회한다.
4. 각 구독에 대해 영속적인 Web Push delivery를 생성한다.
5. API 프로세스의 Web Push worker가 pending delivery를 짧은 주기로 가져와 VAPID 서명된 표준 Web Push 요청을 보낸다.
6. 푸시 서비스가 요청을 수락하면 delivery를 delivered로 기록한다.

푸시는 공지를 알리는 보조 채널이다. 푸시 전송 실패가 이미 저장된 공지 자체를 취소하거나 삭제해서는 안 된다. 앱 내부 공지 목록이 최종 원본이다.

### 4.3 읽음 처리와 배지 동기화

1. 세입자가 공지 상세를 열면 기존 읽음 API가 delivery를 `read`로 변경한다.
2. 응답에는 해당 세입자의 최신 `unreadAnnouncementCount`를 포함하거나, 읽음 처리 직후 전용 count API를 다시 조회한다.
3. 클라이언트는 반환된 숫자로 배지를 갱신한다.
4. 앱이 foreground로 돌아올 때도 count API를 조회해 배지를 재동기화한다.
5. 로그아웃할 때 현재 기기의 구독을 비활성화하고 배지를 지운다.

## 5. 데이터 모델

### 5.1 `WebPushSubscription`

- `id`
- `userId`
- `endpoint` — unique
- `p256dh`
- `auth`
- `enabled`
- `userAgent` — 선택적 진단 정보
- `createdAt`
- `updatedAt`
- `lastSeenAt`

한 사용자가 여러 기기를 사용할 수 있고 한 기기의 endpoint는 한 사용자에게만 연결된다. 같은 endpoint를 다시 등록하면 현재 로그인 사용자와 최신 키로 갱신한다.

### 5.2 `WebPushDelivery`

- `id`
- `announcementId`
- `subscriptionId`
- `payload`
- `state`: `PENDING | DELIVERED | FAILED`
- `attemptCount`
- `availableAt`
- `deliveredAt`
- `lastError`
- `createdAt`
- `updatedAt`

`announcementId + subscriptionId`를 unique로 두어 같은 공지의 중복 작업을 막는다. worker는 기존 domain-event worker와 같은 lease 기반 원자적 claim을 사용해 EC2 프로세스가 겹쳐 실행되어도 동일 delivery를 동시에 처리하지 않게 한다.

## 6. 서버 API

인증된 세입자 전용으로 다음 API를 제공한다.

- `GET /tenant/push/vapid-public-key`
- `POST /tenant/push/subscriptions`
- `DELETE /tenant/push/subscriptions`
- `GET /tenant/messaging/unread-announcement-count`

웹 브라우저는 기존 `/api/tenant/[...path]` BFF를 통해 호출하며 httpOnly 인증 쿠키를 직접 읽지 않는다.

구독 등록·삭제는 `TENANT` 역할만 허용한다. 요청 body의 사용자 ID를 신뢰하지 않고 인증 principal의 ID를 사용한다. 세입자는 다른 사용자의 endpoint를 조회하거나 삭제할 수 없다.

## 7. VAPID와 운영 설정

다음 값을 환경변수로 관리한다.

- `WEB_PUSH_VAPID_SUBJECT=https://woo-zu.com`
- `WEB_PUSH_VAPID_PUBLIC_KEY`
- `WEB_PUSH_VAPID_PRIVATE_KEY`

키 쌍은 한 번만 생성해 운영 환경에서 계속 사용한다. 비밀키는 저장소, Docker 이미지, 브라우저 번들, 로그에 포함하지 않는다. 공개키만 웹에 전달한다.

로컬 개발에서는 서비스 워커를 등록하지 않는 현재 정책을 유지한다. API 단위 테스트에는 전송 adapter를 주입해 실제 Apple Push endpoint를 호출하지 않는다. 실제 기기 검증은 운영 `woo-zu.com`에서 테스트용 세입자·관리자 계정과 테스트 공지를 사용해 수행한다.

EC2의 outbound HTTPS가 Apple Web Push endpoint에 접근 가능해야 한다. 별도 방화벽 allowlist를 운영한다면 `*.push.apple.com`을 허용한다.

## 8. 실패와 재시도

- HTTP `404` 또는 `410`은 만료된 구독으로 간주하고 구독을 비활성화하며 재시도하지 않는다.
- 인증·payload 오류 같은 영구 실패는 delivery를 `FAILED`로 종료하고 제한된 오류 코드만 저장한다.
- 네트워크 오류, `429`, `5xx`는 지수 backoff로 제한된 횟수만 재시도한다.
- 한 사용자의 한 기기 실패가 다른 기기나 다른 세입자의 전송을 막지 않는다.
- VAPID 설정이 없으면 push module을 비활성화하고 API 시작 로그에 설정 누락을 한 번 기록한다. 공지 저장은 계속 가능하되 관리자 결과와 서버 로그에서 push 미설정을 구분할 수 있어야 한다.
- 구독 endpoint와 암호키는 오류 메시지 및 애플리케이션 로그에서 마스킹한다.

## 9. manifest와 기존 설치

- manifest에 명시적인 `id: "/"`를 추가해 PWA 식별자를 고정한다.
- `id`의 기본값도 현재 `start_url`인 `/`이므로 이 추가는 현재 설치와 같은 정체성을 유지한다.
- 제품 표시 이름은 첫 구현에서 현재 운영값 `집우집주`를 유지한다. `룸로그`로 변경하는 일은 별도 브랜딩 결정으로 분리한다.
- 서비스 워커 캐시 버전을 올리고 즉시 활성화 흐름을 유지해 기존 설치 기기가 다음 앱 실행 시 새 worker를 받게 한다.

## 10. 테스트와 검증

### 10.1 단위·계약 테스트

- VAPID 공개키 변환과 Push API feature detection
- 권한이 `default`, `granted`, `denied`일 때의 UI 상태
- 같은 endpoint 재등록 시 upsert와 사용자 연결 갱신
- 다른 사용자의 구독 삭제 차단
- 공지 대상 세입자의 활성 구독에만 delivery 생성
- 미읽음 공지 count 계산
- 읽음 처리 후 count 감소
- 404/410 구독 비활성화
- 429/5xx 재시도
- 서비스 워커의 push payload 검증, 배너 옵션, 상세 URL, 배지 처리

### 10.2 저장소 검증

- `packages/types` 빌드
- Prisma migration 적용
- `pnpm test:api`
- `pnpm test:web`
- `bash scripts/verify.sh`

### 10.3 실제 iPhone 인수 테스트

1. iPhone 17e에서 기존 홈 화면 앱을 실행한다.
2. 세입자로 로그인하고 `알림 받기`를 눌러 권한을 허용한다.
3. 관리자가 AI 비서로 해당 세대에 공지를 발송한다.
4. 앱이 foreground, background, 완전히 닫힌 각 상태에서 배너 수신을 확인한다.
5. 잠금 화면과 알림 센터 표시를 확인한다.
6. 홈 화면 아이콘 숫자가 서버 미읽음 공지 수와 같은지 확인한다.
7. 알림을 눌러 정확한 공지 상세가 열리는지 확인한다.
8. 공지를 읽은 뒤 숫자가 감소하고 0에서 사라지는지 확인한다.
9. iPhone 설정에서 알림을 끈 경우 앱 내부 공지는 유지되고 오류가 발생하지 않는지 확인한다.

## 11. 범위 제외

- Android 전용 숫자 배지 보장
- App Store 네이티브 앱
- Firebase Cloud Messaging
- SMS·이메일 대체 발송
- 긴급 알림의 iOS Critical Alert 권한
- 채팅·청구·하자 알림을 배지 숫자에 합산
- 관리자용 푸시 알림
- 마케팅 알림과 예약 발송

## 12. 완료 조건

- 홈 화면에 설치된 `woo-zu.com` PWA에서 세입자가 명시적으로 알림을 활성화할 수 있다.
- 관리자 수동 공지와 AI 비서 공지가 동일한 푸시 경로를 사용한다.
- iPhone 17e에서 배너, 잠금 화면, 알림 센터 알림이 나타난다.
- 앱 아이콘 숫자는 서버의 unread 공지 수와 일치한다.
- 알림 선택 시 해당 공지 상세로 이동한다.
- 읽음 처리와 foreground 복귀 시 배지가 서버 값으로 재동기화된다.
- 만료 구독이나 일부 기기 실패가 공지 저장과 다른 수신자의 전송을 방해하지 않는다.
- 비밀 VAPID 키가 클라이언트, 저장소, 이미지, 로그에 노출되지 않는다.
