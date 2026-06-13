import Stripe from 'stripe';
import {
  BillingInterface,
  Plans,
  WebhookResult,
  WebhookEventType,
  SubscriptionStatusType,
} from '@growchief/shared-both/billing/billing.interface';
import { billingPlans } from '@growchief/shared-both/billing/billing.plans';
import { capitalize } from 'lodash';
import { RawBodyRequest } from '@nestjs/common';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || 'sk_', {
  apiVersion: '2025-07-30.basil',
});

/**
 * Map Stripe subscription status to our internal status enum.
 */
function mapStripeStatus(stripeStatus: string): SubscriptionStatusType {
  switch (stripeStatus) {
    case 'active':
      return 'active';
    case 'trialing':
      return 'trialing';
    case 'past_due':
      return 'past_due';
    case 'unpaid':
      return 'unpaid';
    case 'canceled':
      return 'canceled';
    case 'incomplete':
      return 'incomplete';
    case 'paused':
      return 'paused';
    default:
      return 'active';
  }
}

export class StripeProvider implements BillingInterface {
  identifier = 'stripe';
  trialLength = 7;
  planList = billingPlans;

  async getCustomer(id?: string, email?: string): Promise<string> {
    const customers = !id ? { id: '' } : await stripe.customers.retrieve(id);

    if (customers.id) {
      return customers.id;
    }

    return (await stripe.customers.create(email ? { email } : {})).id;
  }

  async getSubscription(customerId: string): Promise<string> {
    const subscriptions = await stripe.subscriptions.list({
      customer: customerId,
    });

    if (subscriptions.data.length > 0) {
      return subscriptions.data[0].id;
    }

    return '';
  }

  async getPlan(plan: Plans, interval: 'year' | 'month'): Promise<string> {
    const allProducts = await stripe.products.list({
      active: true,
      expand: ['data.prices'],
    });

    const findProduct =
      allProducts.data.find((product) => product.name === plan.name) ||
      (await stripe.products.create({
        active: true,
        name: plan.name,
        metadata: {
          identifier: plan.identifier,
        },
      }));

    const pricesList = await stripe.prices.list({
      active: true,
      product: findProduct.id,
    });

    const findPrice =
      pricesList.data.find(
        (p) =>
          p?.recurring?.interval?.toLowerCase() === interval &&
          p?.unit_amount === plan[interval].price * 100,
      ) ||
      (await stripe.prices.create({
        active: true,
        product: findProduct.id,
        metadata: {
          interval,
          identifier: plan.identifier,
        },
        currency: 'usd',
        nickname: plan.name + ' ' + capitalize(interval),
        unit_amount: plan[interval].price * 100,
        recurring: {
          interval: interval,
        },
      }));

    return findPrice.id;
  }

  async checkoutPage(
    customerId: string,
    plan: Plans,
    interval: 'month' | 'year',
    trial: boolean,
    quantity: number = 1,
  ): Promise<string> {
    const customerSubscription = await this.getSubscription(customerId);
    if (customerSubscription) {
      return '';
    }

    const getPlan = await this.getPlan(plan, interval);

    const { url } = await stripe.checkout.sessions.create({
      customer: customerId,
      cancel_url: process.env['FRONTEND_URL'] + `/billing?cancel=true`,
      success_url: process.env['FRONTEND_URL'] + `/analytics?onboarding=true`,
      mode: 'subscription',
      subscription_data: {
        ...(trial ? { trial_period_days: this.trialLength } : {}),
      },
      allow_promotion_codes: true,
      line_items: [
        {
          price: getPlan,
          quantity: quantity,
        },
      ],
    });

    return url as string;
  }

  async changeSubscription(
    customerId: string,
    type: 'cancel' | 'enable',
  ): Promise<Date | null> {
    const subscription = await this.getSubscription(customerId);
    if (!subscription) {
      return null;
    }

    const { cancel_at } = await stripe.subscriptions.update(subscription, {
      cancel_at_period_end: type === 'cancel',
    });

    if (type == 'enable') {
      return null;
    }

    return new Date(cancel_at! * 1000);
  }

  async updateSubscriptionPlan(
    customerId: string,
    plan: Plans,
    interval: 'month' | 'year',
    quantity: number = 1,
  ): Promise<string> {
    const subscription = await this.getSubscription(customerId);
    const getPlan = await this.getPlan(plan, interval);
    const items = await stripe.subscriptionItems.list({
      subscription,
    });

    await stripe.subscriptions.update(subscription, {
      proration_behavior: 'always_invoice',
      cancel_at_period_end: false,
      items: [
        {
          id: items.data[0].id,
          price: getPlan,
          quantity: quantity,
        },
      ],
    });

    return subscription;
  }

  async checkBilling(customerId: string): Promise<string> {
    return (
      await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: process.env['FRONTEND_URL'] + '/modify-billing',
      })
    ).url;
  }

  /**
   * Process a Stripe webhook event.
   *
   * - Validates the signature (throws on failure — caller must handle).
   * - Returns null for events we don't care about (caller should ack and skip).
   * - Returns a structured WebhookResult for subscription lifecycle events.
   */
  async processWebhook(
    req: RawBodyRequest<Request>,
  ): Promise<WebhookResult | null> {
    // constructEvent throws if signature is invalid — let it propagate
    const event = stripe.webhooks.constructEvent(
      // @ts-ignore
      req.rawBody,
      // @ts-ignore
      req.headers['stripe-signature'],
      process.env.STRIPE_SIGNING_KEY,
    );

    // Only handle subscription lifecycle events
    const handledEvents = [
      'customer.subscription.created',
      'customer.subscription.updated',
      'customer.subscription.deleted',
      'invoice.payment_failed',
      'customer.subscription.trial_will_end',
    ];

    if (!handledEvents.includes(event.type)) {
      return null;
    }

    // For invoice.payment_failed, we need to look up the subscription
    if (event.type === 'invoice.payment_failed') {
      return this._handlePaymentFailed(event);
    }

    if (event.type === 'customer.subscription.trial_will_end') {
      return this._handleTrialEnding(event);
    }

    // Subscription events have the subscription object directly
    const subscription = event.data.object as Stripe.Subscription;
    const price = subscription.items.data[0]?.price;

    if (!price) {
      return null;
    }

    // Look up the plan from price metadata
    const planIdentifier = price.metadata?.identifier;
    const interval = price.metadata?.interval as 'year' | 'month';
    const plan = this.planList.find((p) => p.identifier === planIdentifier);

    if (!plan) {
      // Unknown plan — log but don't fail (could be a plan from another system)
      console.warn(
        `[Stripe Webhook] Unknown plan identifier: ${planIdentifier}`,
      );
      return null;
    }

    let type: WebhookEventType;
    switch (event.type) {
      case 'customer.subscription.created':
        type = 'create';
        break;
      case 'customer.subscription.updated':
        type = 'update';
        break;
      case 'customer.subscription.deleted':
        type = 'delete';
        break;
      default:
        type = 'unknown';
    }

    return {
      eventId: event.id,
      customer: subscription.customer as string,
      plan,
      isTrial: subscription.status === 'trialing',
      interval: interval || 'month',
      total: subscription.items.data[0]?.quantity || 1,
      type,
      status: mapStripeStatus(subscription.status),
      eventCreated: event.created,
    };
  }

  private async _handlePaymentFailed(
    event: Stripe.Event,
  ): Promise<WebhookResult | null> {
    const invoice = event.data.object as Stripe.Invoice;
    if (!invoice.subscription) {
      return null;
    }

    // Fetch the subscription to get plan details
    const subscription = await stripe.subscriptions.retrieve(
      invoice.subscription as string,
    );
    const price = subscription.items.data[0]?.price;
    if (!price) return null;

    const planIdentifier = price.metadata?.identifier;
    const interval = price.metadata?.interval as 'year' | 'month';
    const plan = this.planList.find((p) => p.identifier === planIdentifier);

    return {
      eventId: event.id,
      customer: subscription.customer as string,
      plan: plan || this.planList[0],
      isTrial: subscription.status === 'trialing',
      interval: interval || 'month',
      total: subscription.items.data[0]?.quantity || 1,
      type: 'payment_failed',
      status: mapStripeStatus(subscription.status),
      eventCreated: event.created,
    };
  }

  private async _handleTrialEnding(
    event: Stripe.Event,
  ): Promise<WebhookResult | null> {
    const subscription = event.data.object as Stripe.Subscription;
    const price = subscription.items.data[0]?.price;
    if (!price) return null;

    const planIdentifier = price.metadata?.identifier;
    const interval = price.metadata?.interval as 'year' | 'month';
    const plan = this.planList.find((p) => p.identifier === planIdentifier);

    return {
      eventId: event.id,
      customer: subscription.customer as string,
      plan: plan || this.planList[0],
      isTrial: true,
      interval: interval || 'month',
      total: subscription.items.data[0]?.quantity || 1,
      type: 'trial_ending',
      status: 'trialing',
      eventCreated: event.created,
    };
  }
}
