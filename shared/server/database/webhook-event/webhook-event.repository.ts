import { Injectable } from '@nestjs/common';
import { PrismaRepository } from '@growchief/shared-backend/database/prisma';

@Injectable()
export class WebhookEventRepository {
  constructor(private _webhookEvent: PrismaRepository<'webhookEvent'>) {}

  /**
   * Attempt to mark an event as being processed.
   * Returns true if this is the first time we see this eventId (caller should proceed).
   * Returns false if the event was already processed (caller should skip).
   * Uses unique constraint on eventId for atomicity.
   */
  async tryAcquireEvent(
    eventId: string,
    type: string,
    customerId?: string,
    organizationId?: string,
  ): Promise<boolean> {
    try {
      await this._webhookEvent.model.webhookEvent.create({
        data: {
          eventId,
          type,
          customerId,
          organizationId,
          processed: false,
        },
      });
      return true;
    } catch (err: any) {
      // Unique constraint violation means event was already recorded
      if (err?.code === 'P2002') {
        // Check if it was fully processed already
        const existing =
          await this._webhookEvent.model.webhookEvent.findUnique({
            where: { eventId },
          });
        if (existing?.processed) {
          return false;
        }
        // Event was recorded but not yet marked processed — allow re-processing
        return true;
      }
      throw err;
    }
  }

  /**
   * Mark an event as fully processed.
   */
  async markProcessed(eventId: string): Promise<void> {
    try {
      await this._webhookEvent.model.webhookEvent.update({
        where: { eventId },
        data: {
          processed: true,
          processedAt: new Date(),
        },
      });
    } catch {
      // Ignore if the record doesn't exist (defensive)
    }
  }

  /**
   * Check if an event has already been processed.
   */
  async isProcessed(eventId: string): Promise<boolean> {
    const event = await this._webhookEvent.model.webhookEvent.findUnique({
      where: { eventId },
      select: { processed: true },
    });
    return event?.processed ?? false;
  }
}
