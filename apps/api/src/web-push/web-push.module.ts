import {
  Inject,
  Injectable,
  Logger,
  Module,
  ServiceUnavailableException,
  type OnModuleDestroy
} from "@nestjs/common";
import type {
  AnnouncementPushTarget,
  WebPushSubscriptionInput
} from "@roomlog/types";
import {
  WEB_PUSH_COORDINATOR,
  WebPushCoordinator
} from "./web-push.coordinator";
import { PrismaWebPushRepository } from "./prisma-web-push.repository";
import {
  WEB_PUSH_REPOSITORY,
  type ClaimedWebPushDelivery,
  type WebPushRepository
} from "./web-push.repository";
import {
  loadWebPushConfig,
  NodeWebPushSender,
  type WebPushConfig,
  type WebPushSender
} from "./web-push.sender";
import { WebPushWorker } from "./web-push.worker";

const WEB_PUSH_CONFIG = Symbol("WEB_PUSH_CONFIG");
const WEB_PUSH_SENDER = Symbol("WEB_PUSH_SENDER");
const logger = new Logger("WebPushModule");

class UnavailableWebPushRepository implements WebPushRepository {
  async upsertSubscription(
    _userId: string,
    _input: WebPushSubscriptionInput
  ): Promise<void> {
    throw new ServiceUnavailableException(
      "DATABASE_URL이 없어 앱 푸시 구독을 저장할 수 없습니다."
    );
  }
  async disableSubscription(): Promise<boolean> { return false; }
  async enqueue(_targets: readonly AnnouncementPushTarget[]): Promise<number> { return 0; }
  async claimPending(): Promise<ClaimedWebPushDelivery[]> { return []; }
  async markDelivered(): Promise<void> {}
  async reschedule(): Promise<void> {}
  async markFailed(): Promise<void> {}
  async disableExpiredSubscription(): Promise<void> {}
}

@Injectable()
class WebPushResourceLifecycle implements OnModuleDestroy {
  constructor(
    @Inject(WEB_PUSH_REPOSITORY)
    private readonly repository: WebPushRepository
  ) {}

  async onModuleDestroy(): Promise<void> {
    await this.repository.close?.();
  }
}

@Module({
  providers: [
    {
      provide: WEB_PUSH_CONFIG,
      useFactory: (): WebPushConfig | null => {
        const databaseUrl = process.env.DATABASE_URL?.trim();
        const config = loadWebPushConfig(process.env);
        if (!databaseUrl || !config) {
          logger.warn(
            "Web Push 비활성: DATABASE_URL과 VAPID 설정을 모두 확인해 주세요."
          );
          return null;
        }
        return config;
      }
    },
    {
      provide: WEB_PUSH_REPOSITORY,
      useFactory: (): WebPushRepository => {
        const databaseUrl = process.env.DATABASE_URL?.trim();
        return databaseUrl
          ? new PrismaWebPushRepository(databaseUrl)
          : new UnavailableWebPushRepository();
      }
    },
    {
      provide: WEB_PUSH_SENDER,
      inject: [WEB_PUSH_CONFIG],
      useFactory: (config: WebPushConfig | null): WebPushSender | null =>
        config ? new NodeWebPushSender(config) : null
    },
    {
      provide: WEB_PUSH_COORDINATOR,
      inject: [WEB_PUSH_REPOSITORY, WEB_PUSH_CONFIG],
      useFactory: (
        repository: WebPushRepository,
        config: WebPushConfig | null
      ) => new WebPushCoordinator(repository, config)
    },
    {
      provide: WebPushWorker,
      inject: [WEB_PUSH_REPOSITORY, WEB_PUSH_SENDER],
      useFactory: (
        repository: WebPushRepository,
        sender: WebPushSender | null
      ) => new WebPushWorker(repository, sender)
    },
    WebPushResourceLifecycle
  ],
  exports: [WEB_PUSH_COORDINATOR]
})
export class WebPushModule {}
