import {
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit
} from "@nestjs/common";
import type { WebPushRepository } from "./web-push.repository";
import type { WebPushSender } from "./web-push.sender";

const POLL_INTERVAL_MS = 5_000;
const LEASE_MS = 60_000;
const MAX_ATTEMPTS = 8;
const MAX_BACKOFF_MS = 5 * 60_000;

type Clock = () => Date;

interface Scheduler {
  setInterval(callback: () => void, intervalMs: number): unknown;
  clearInterval(handle: unknown): void;
}

const systemScheduler: Scheduler = {
  setInterval: (callback, intervalMs) => setInterval(callback, intervalMs),
  clearInterval: (handle) => clearInterval(handle as NodeJS.Timeout)
};

function retryDelay(attemptCount: number): number {
  const exponent = Math.max(0, Math.min(18, attemptCount - 1));
  return Math.min(MAX_BACKOFF_MS, 1_000 * 2 ** exponent);
}

function responseStatus(error: unknown): number | undefined {
  const statusCode = (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof statusCode === "number" ? statusCode : undefined;
}

function safeError(error: unknown): string {
  const status = responseStatus(error);
  return status === undefined
    ? "Web Push delivery failed without an HTTP status."
    : `Web Push delivery failed with HTTP ${status}.`;
}

function isTransient(error: unknown): boolean {
  const status = responseStatus(error);
  return status === undefined || status === 429 || status >= 500;
}

@Injectable()
export class WebPushWorker implements OnModuleInit, OnModuleDestroy {
  private timer: unknown;
  private activeDrain?: Promise<number>;

  constructor(
    private readonly repository: WebPushRepository,
    private readonly sender: WebPushSender | null,
    private readonly clock: Clock = () => new Date(),
    private readonly scheduler: Scheduler = systemScheduler
  ) {}

  onModuleInit(): void {
    if (!this.sender || this.timer !== undefined) return;
    void this.dispatchPending();
    this.timer = this.scheduler.setInterval(
      () => void this.dispatchPending(),
      POLL_INTERVAL_MS
    );
    (this.timer as { unref?: () => void } | undefined)?.unref?.();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer !== undefined) {
      this.scheduler.clearInterval(this.timer);
      this.timer = undefined;
    }
    await this.activeDrain?.catch(() => undefined);
  }

  dispatchPending(limit = 25): Promise<number> {
    if (!this.sender || this.activeDrain) return Promise.resolve(0);
    const drain = this.drain(limit).finally(() => {
      if (this.activeDrain === drain) this.activeDrain = undefined;
    });
    this.activeDrain = drain;
    return drain;
  }

  private async drain(limit: number): Promise<number> {
    const now = this.clock();
    const deliveries = await this.repository.claimPending(
      limit,
      now,
      new Date(now.getTime() + LEASE_MS)
    );

    await Promise.all(deliveries.map((delivery) => this.deliver(delivery)));

    return deliveries.length;
  }

  private async deliver(
    delivery: Awaited<ReturnType<WebPushRepository["claimPending"]>>[number]
  ): Promise<void> {
    try {
      await this.sender!.send(delivery.subscription, delivery.payload);
      await this.repository.markDelivered(
        delivery.id,
        delivery.lockToken,
        this.clock()
      );
    } catch (error) {
      const status = responseStatus(error);
      const message = safeError(error).slice(0, 2_000);
      if (status === 404 || status === 410) {
        await this.repository.disableExpiredSubscription(
          delivery.subscription.id,
          delivery.id,
          delivery.lockToken,
          message
        );
      } else if (isTransient(error) && delivery.attemptCount < MAX_ATTEMPTS) {
        await this.repository.reschedule(
          delivery.id,
          delivery.lockToken,
          new Date(this.clock().getTime() + retryDelay(delivery.attemptCount)),
          message
        );
      } else {
        await this.repository.markFailed(
          delivery.id,
          delivery.lockToken,
          message
        );
      }
    }
  }
}
