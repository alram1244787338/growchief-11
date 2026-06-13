import { Injectable } from '@nestjs/common';
import { SubscriptionRepository } from '@growchief/shared-backend/database/subscription/subscription.repository';
import { Plans } from '@growchief/shared-both/billing/billing.interface';

@Injectable()
export class SubscriptionService {
  constructor(private _subscriptionRepository: SubscriptionRepository) {}

  updateCustomerId(orgId: string, customerId: string) {
    return this._subscriptionRepository.updateCustomerId(orgId, customerId);
  }

  changeSubscription(
    orgId: string,
    plan: Plans,
    interval: 'year' | 'month',
    isTrial?: boolean,
    total?: number,
    status?: string,
  ) {
    return this._subscriptionRepository.changeSubscription(
      orgId,
      plan,
      interval,
      isTrial,
      total,
      status,
    );
  }

  async getCredits(organizationId: string) {
    return this._subscriptionRepository.getCredits(organizationId);
  }

  async consumeCredits(organizationId: string, credits: number) {
    return this._subscriptionRepository.consumeCredits(organizationId, credits);
  }

  deleteSubscription(orgId: string) {
    return this._subscriptionRepository.deleteSubscription(orgId);
  }

  updateSubscriptionStatus(orgId: string, date: Date | null) {
    return this._subscriptionRepository.updateSubscriptionStatus(orgId, date!);
  }

  /**
   * Update subscription status enum (active, past_due, canceled, etc.)
   */
  updateSubscriptionState(
    orgId: string,
    status: string,
    cancelAt?: Date | null,
  ) {
    return this._subscriptionRepository.updateSubscriptionState(
      orgId,
      status,
      cancelAt,
    );
  }

  /**
   * Get current subscription record for an org.
   */
  getSubscription(orgId: string) {
    return this._subscriptionRepository.getSubscription(orgId);
  }
}
