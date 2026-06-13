import { Injectable } from '@nestjs/common';
import { WebhookEventRepository } from '@growchief/shared-backend/database/webhook-event/webhook-event.repository';

@Injectable()
export class WebhookEventService {
  constructor(private _repository: WebhookEventRepository) {}

  /**
   * Attempt to acquire a lock on processing this event.
   * Returns true if caller should proceed with processing.
   * Returns false if event was already fully processed (skip).
   */
  async tryAcquire(
    eventId: string,
    type: string,
    customerId?: string,
    organizationId?: string,
  ): Promise<boolean> {
    return this._repository.tryAcquireEvent(
      eventId,
      type,
      customerId,
      organizationId,
    );
  }

  /**
   * Mark event as fully processed.
   */
  async markProcessed(eventId: string): Promise<void> {
    return this._repository.markProcessed(eventId);
  }

  /**
   * Check if an event has already been processed.
   */
  async isProcessed(eventId: string): Promise<boolean> {
    return this._repository.isProcessed(eventId);
  }
}
