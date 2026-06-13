import { RawBodyRequest } from '@nestjs/common';

export type WebhookEventType =
  | 'create'
  | 'update'
  | 'delete'
  | 'payment_failed'
  | 'trial_ending'
  | 'unknown';

export type SubscriptionStatusType =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'unpaid'
  | 'canceled'
  | 'incomplete'
  | 'paused';

export interface WebhookResult {
  eventId: string;
  customer: string;
  plan: Plans;
  interval: 'year' | 'month';
  total: number;
  type: WebhookEventType;
  isTrial: boolean;
  status: SubscriptionStatusType;
  /** Timestamp of the event from the provider, used for ordering */
  eventCreated: number;
}

export interface BillingInterface {
  identifier: string;
  planList: Plans[];
  trialLength: number;
  checkoutPage(
    customerId: string,
    plan: Plans,
    interval: 'month' | 'year',
    trial: boolean,
    quantity?: number,
  ): Promise<string>;
  checkBilling(customerId: string): Promise<string>;
  getCustomer(id?: string, email?: string): Promise<string>;
  getSubscription(customerId: string): Promise<string>;
  getPlan(plan: Plans, interval: 'month' | 'year'): Promise<string>;
  updateSubscriptionPlan(
    customerId: string,
    plan: Plans,
    interval: 'month' | 'year',
    quantity?: number,
  ): Promise<string>;
  changeSubscription(
    customerId: string,
    type: 'cancel' | 'enable',
  ): Promise<Date | null>;
  processWebhook(req: RawBodyRequest<Request>): Promise<WebhookResult | null>;
}

export interface Plans {
  name: string;
  identifier: string;
  credits: number;
  month: {
    price: number;
    currency: string;
  };
  year: {
    price: number;
    currency: string;
  };
}
