import { Injectable, OnModuleInit, RawBodyRequest } from '@nestjs/common';
import { providerList } from '@growchief/shared-backend/billing/provider.list';
import { SubscriptionService } from '@growchief/shared-backend/database/subscription/subscription.service';
import { Organization, User } from '@prisma/client';
import { billingPlans } from '@growchief/shared-both/billing/billing.plans';
import { OrganizationService } from '@growchief/shared-backend/database/organizations/organization.service';
import {
  BillingInterface,
  Plans,
} from '@growchief/shared-both/billing/billing.interface';
import { v4 } from 'uuid';
import { TemporalService } from 'nestjs-temporal-core';
import { WebhookEventService } from '@growchief/shared-backend/database/webhook-event/webhook-event.service';
import { NotificationManager } from '@growchief/shared-backend/notifications/notification.manager';

@Injectable()
export class BillingProvider implements OnModuleInit {
  private _provider: BillingInterface;
  constructor(
    private _subscriptionService: SubscriptionService,
    private _organizationService: OrganizationService,
    private _temporalService: TemporalService,
    private _webhookEventService: WebhookEventService,
    private _notificationManager: NotificationManager,
  ) {}

  onModuleInit(): any {
    this._provider = providerList.find(
      (provider) => provider.identifier === process.env.BILLING_PROVIDER,
    )!;
  }

  async checkoutPage(
    user: User,
    organization: Organization,
    identifier: string,
    interval: 'year' | 'month',
    quantity: number = 1,
  ) {
    const customer = await this._provider.getCustomer(
      organization.paymentId!,
      user.email,
    );

    if (!organization.paymentId) {
      await this._subscriptionService.updateCustomerId(
        organization.id,
        customer,
      );
    }

    const plans = this.packages().find((p) => p.identifier === identifier);
    return this._provider.checkoutPage(
      customer,
      plans!,
      interval,
      organization.allowTrial,
      quantity,
    );
  }

  async updateSubscription(
    org: Organization,
    identifier: string,
    interval: 'year' | 'month',
    quantity: number = 1,
  ) {
    const customer = await this._provider.getCustomer(org.paymentId!);
    const plans = this.packages().find((p) => p.identifier === identifier);
    const sub = await this._provider.updateSubscriptionPlan(
      customer,
      plans!,
      interval,
      quantity,
    );
    await this._subscriptionService.changeSubscription(
      org.id,
      plans!,
      interval,
      false,
      quantity,
      'active',
    );
    return sub;
  }

  async changeSubscription(org: Organization, type: 'cancel' | 'enable') {
    const customer = await this._provider.getCustomer(org.paymentId!);
    const date = await this._provider.changeSubscription(customer, type);
    return this._subscriptionService.updateSubscriptionStatus(org.id, date);
  }

  async billingPortal(org: Organization) {
    const customer = await this._provider.getCustomer(org.paymentId!);
    return this._provider.checkBilling(customer);
  }

  /**
   * Process incoming webhook with full idempotency and ordering:
   *
   * 1. Verify signature (handled by provider — throws on failure)
   * 2. Check if event was already processed (idempotency)
   * 3. Look up organization by customer ID
   * 4. Handle event ordering — ignore stale events when possible
   * 5. Update subscription state atomically
   * 6. Send notifications with dedup
   * 7. Mark event as processed
   */
  async processWebhook(req: RawBodyRequest<Request>) {
    // Step 1: Parse and verify the webhook (throws on signature failure)
    const res = await this._provider.processWebhook(req);

    // Provider returns null for events we don't care about
    if (!res) {
      return { received: true, processed: false };
    }

    const { eventId, type, customer, status, eventCreated } = res;

    // Step 2: Idempotency — check if already processed
    const shouldProcess = await this._webhookEventService.tryAcquire(
      eventId,
      type,
      customer,
    );

    if (!shouldProcess) {
      // Already fully processed — ack without re-processing
      return { received: true, processed: false, reason: 'duplicate' };
    }

    // Step 3: Look up organization
    const organization =
      await this._organizationService.getOrganizationByPaymentId(customer);

    if (!organization) {
      console.warn(
        `[Webhook] No organization found for customer ${customer}, event ${eventId}`,
      );
      // Mark as processed anyway — retrying won't help if org doesn't exist
      await this._webhookEventService.markProcessed(eventId);
      return { received: true, processed: false, reason: 'no_organization' };
    }

    // Step 4: Check for stale events
    const currentSub = await this._subscriptionService.getSubscription(
      organization.id,
    );
    if (currentSub && currentSub.updatedAt) {
      const subUpdatedAtMs = currentSub.updatedAt.getTime() / 1000;
      // If the subscription was updated AFTER this event was created, skip
      // (a newer event already took effect). Allow delete events through
      // since they're terminal.
      if (
        eventCreated > 0 &&
        subUpdatedAtMs > eventCreated &&
        type !== 'delete'
      ) {
        console.info(
          `[Webhook] Skipping stale event ${eventId} (created ${eventCreated}) — subscription updated at ${subUpdatedAtMs}`,
        );
        await this._webhookEventService.markProcessed(eventId);
        return { received: true, processed: false, reason: 'stale' };
      }
    }

    try {
      // Step 5: Process by event type
      switch (type) {
        case 'create':
        case 'update': {
          await this._subscriptionService.changeSubscription(
            organization.id,
            res.plan,
            res.interval,
            res.isTrial,
            res.total || 1,
            status,
          );

          // Send notification for new subscription
          if (type === 'create') {
            const dedupKey = `sub-create-${organization.id}-${eventId}`;
            await this._notificationManager.sendNotification(
              organization.id,
              'Subscription Activated',
              `Your ${res.plan.name} subscription is now active.`,
              false,
              dedupKey,
            );
          }
          break;
        }

        case 'delete': {
          // Signal the Temporal workflow to deactivate the subscription
          await this._temporalService.signalWorkflow(
            'subscription-deactivate',
            'cancelSubscription',
            [{ organizationId: organization.id }],
          );

          const dedupKey = `sub-delete-${organization.id}-${eventId}`;
          await this._notificationManager.sendNotification(
            organization.id,
            'Subscription Canceled',
            'Your subscription has been canceled. You can resubscribe at any time.',
            true,
            dedupKey,
          );
          break;
        }

        case 'payment_failed': {
          // Update status to past_due but don't cancel yet
          await this._subscriptionService.updateSubscriptionState(
            organization.id,
            'past_due',
          );

          const dedupKey = `payment-failed-${organization.id}-${eventId}`;
          await this._notificationManager.sendNotification(
            organization.id,
            'Payment Failed',
            'Your recent payment could not be processed. Please update your payment method to avoid service interruption.',
            true,
            dedupKey,
          );
          break;
        }

        case 'trial_ending': {
          const dedupKey = `trial-ending-${organization.id}-${eventId}`;
          await this._notificationManager.sendNotification(
            organization.id,
            'Trial Ending Soon',
            'Your free trial is ending soon. Your subscription will begin automatically.',
            false,
            dedupKey,
          );
          break;
        }

        default:
          break;
      }

      // Step 7: Mark event as fully processed
      await this._webhookEventService.markProcessed(eventId);
      return { received: true, processed: true };
    } catch (err) {
      // Don't mark as processed — allow retry
      console.error(`[Webhook] Error processing event ${eventId}:`, err);
      throw err;
    }
  }

  packages(): Plans[] {
    return billingPlans.map((p) => ({ ...p }));
  }
}
