/**
 * Tests for BillingProvider.processWebhook
 *
 * Covers:
 * 1. Duplicate webhook (idempotency) — same eventId processed only once
 * 2. Unknown / unrecognized events — return null, skip processing
 * 3. Subscription create/update — upsert subscription with correct status
 * 4. Subscription delete — signal Temporal workflow
 * 5. Payment failed — update status to past_due
 * 6. Stale event ordering — skip outdated events
 * 7. Missing organization — gracefully skip
 * 8. Notification dedup — same notification not sent twice
 */

describe('BillingProvider.processWebhook', () => {
  let billingProvider: any;
  let mockSubscriptionService: any;
  let mockOrganizationService: any;
  let mockTemporalService: any;
  let mockWebhookEventService: any;
  let mockNotificationManager: any;
  let mockProvider: any;

  beforeEach(() => {
    mockSubscriptionService = {
      changeSubscription: jest.fn().mockResolvedValue({}),
      updateSubscriptionState: jest.fn().mockResolvedValue({}),
      getSubscription: jest.fn().mockResolvedValue(null),
    };

    mockOrganizationService = {
      getOrganizationByPaymentId: jest.fn().mockResolvedValue({
        id: 'org_123',
        paymentId: 'cus_abc',
      }),
    };

    mockTemporalService = {
      signalWorkflow: jest.fn().mockResolvedValue({}),
    };

    mockWebhookEventService = {
      tryAcquire: jest.fn().mockResolvedValue(true),
      markProcessed: jest.fn().mockResolvedValue(undefined),
    };

    mockNotificationManager = {
      sendNotification: jest.fn().mockResolvedValue({ skipped: false }),
    };

    mockProvider = {
      processWebhook: jest.fn(),
    };

    // Manually construct BillingProvider with mocks
    billingProvider = {
      _provider: mockProvider,
      _subscriptionService: mockSubscriptionService,
      _organizationService: mockOrganizationService,
      _temporalService: mockTemporalService,
      _webhookEventService: mockWebhookEventService,
      _notificationManager: mockNotificationManager,
    };

    // Bind the actual processWebhook method
    const { BillingProvider } = require('./billing.provider');
    billingProvider.processWebhook =
      BillingProvider.prototype.processWebhook.bind(billingProvider);
  });

  const makeReq = () => ({} as any);

  const makeWebhookResult = (overrides = {}) => ({
    eventId: 'evt_test_123',
    customer: 'cus_abc',
    plan: { identifier: 'normal', name: 'Ultimate', credits: 200, month: { price: 50, currency: 'usd' }, year: { price: 480, currency: 'usd' } },
    interval: 'month' as const,
    total: 1,
    type: 'create' as const,
    isTrial: false,
    status: 'active' as const,
    eventCreated: Math.floor(Date.now() / 1000),
    ...overrides,
  });

  // --- Test: Duplicate webhook ---
  it('should skip processing when event is already processed (idempotency)', async () => {
    mockProvider.processWebhook.mockResolvedValue(makeWebhookResult());
    mockWebhookEventService.tryAcquire.mockResolvedValue(false);

    const result = await billingProvider.processWebhook(makeReq());

    expect(result).toEqual({
      received: true,
      processed: false,
      reason: 'duplicate',
    });
    expect(mockSubscriptionService.changeSubscription).not.toHaveBeenCalled();
    expect(mockNotificationManager.sendNotification).not.toHaveBeenCalled();
  });

  // --- Test: Unknown/unrecognized events ---
  it('should return early when provider returns null (unrecognized event)', async () => {
    mockProvider.processWebhook.mockResolvedValue(null);

    const result = await billingProvider.processWebhook(makeReq());

    expect(result).toEqual({ received: true, processed: false });
    expect(mockWebhookEventService.tryAcquire).not.toHaveBeenCalled();
  });

  // --- Test: Create subscription ---
  it('should create subscription and send notification on create event', async () => {
    mockProvider.processWebhook.mockResolvedValue(makeWebhookResult());

    const result = await billingProvider.processWebhook(makeReq());

    expect(result).toEqual({ received: true, processed: true });
    expect(mockSubscriptionService.changeSubscription).toHaveBeenCalledWith(
      'org_123',
      expect.objectContaining({ identifier: 'normal' }),
      'month',
      false,
      1,
      'active',
    );
    expect(mockNotificationManager.sendNotification).toHaveBeenCalledWith(
      'org_123',
      'Subscription Activated',
      expect.stringContaining('Ultimate'),
      false,
      expect.stringContaining('sub-create-org_123'),
    );
    expect(mockWebhookEventService.markProcessed).toHaveBeenCalledWith('evt_test_123');
  });

  // --- Test: Update subscription ---
  it('should update subscription without create notification on update event', async () => {
    mockProvider.processWebhook.mockResolvedValue(
      makeWebhookResult({ type: 'update' }),
    );

    const result = await billingProvider.processWebhook(makeReq());

    expect(result).toEqual({ received: true, processed: true });
    expect(mockSubscriptionService.changeSubscription).toHaveBeenCalled();
    // No create notification for updates
    expect(mockNotificationManager.sendNotification).not.toHaveBeenCalled();
    expect(mockWebhookEventService.markProcessed).toHaveBeenCalled();
  });

  // --- Test: Delete subscription ---
  it('should signal Temporal workflow and notify on delete event', async () => {
    mockProvider.processWebhook.mockResolvedValue(
      makeWebhookResult({ type: 'delete' }),
    );

    const result = await billingProvider.processWebhook(makeReq());

    expect(result).toEqual({ received: true, processed: true });
    expect(mockTemporalService.signalWorkflow).toHaveBeenCalledWith(
      'subscription-deactivate',
      'cancelSubscription',
      [{ organizationId: 'org_123' }],
    );
    expect(mockNotificationManager.sendNotification).toHaveBeenCalledWith(
      'org_123',
      'Subscription Canceled',
      expect.stringContaining('canceled'),
      true,
      expect.stringContaining('sub-delete-org_123'),
    );
  });

  // --- Test: Payment failed ---
  it('should update status to past_due and notify on payment failure', async () => {
    mockProvider.processWebhook.mockResolvedValue(
      makeWebhookResult({ type: 'payment_failed', status: 'past_due' }),
    );

    const result = await billingProvider.processWebhook(makeReq());

    expect(result).toEqual({ received: true, processed: true });
    expect(mockSubscriptionService.updateSubscriptionState).toHaveBeenCalledWith(
      'org_123',
      'past_due',
    );
    expect(mockNotificationManager.sendNotification).toHaveBeenCalledWith(
      'org_123',
      'Payment Failed',
      expect.stringContaining('payment'),
      true,
      expect.stringContaining('payment-failed-org_123'),
    );
  });

  // --- Test: Trial ending ---
  it('should send trial ending notification', async () => {
    mockProvider.processWebhook.mockResolvedValue(
      makeWebhookResult({ type: 'trial_ending', status: 'trialing' }),
    );

    const result = await billingProvider.processWebhook(makeReq());

    expect(result).toEqual({ received: true, processed: true });
    expect(mockNotificationManager.sendNotification).toHaveBeenCalledWith(
      'org_123',
      'Trial Ending Soon',
      expect.stringContaining('trial'),
      false,
      expect.stringContaining('trial-ending-org_123'),
    );
  });

  // --- Test: Stale event ---
  it('should skip stale events when subscription was updated after event creation', async () => {
    const oldEvent = makeWebhookResult({ eventCreated: 1000 });
    mockProvider.processWebhook.mockResolvedValue(oldEvent);
    mockSubscriptionService.getSubscription.mockResolvedValue({
      updatedAt: new Date(2000 * 1000), // subscription updated at t=2000, event at t=1000
    });

    const result = await billingProvider.processWebhook(makeReq());

    expect(result).toEqual({
      received: true,
      processed: false,
      reason: 'stale',
    });
    expect(mockSubscriptionService.changeSubscription).not.toHaveBeenCalled();
    expect(mockWebhookEventService.markProcessed).toHaveBeenCalled();
  });

  // --- Test: Stale event still allows delete through ---
  it('should allow delete events even when stale', async () => {
    const oldEvent = makeWebhookResult({
      eventCreated: 1000,
      type: 'delete',
    });
    mockProvider.processWebhook.mockResolvedValue(oldEvent);
    mockSubscriptionService.getSubscription.mockResolvedValue({
      updatedAt: new Date(2000 * 1000),
    });

    const result = await billingProvider.processWebhook(makeReq());

    expect(result).toEqual({ received: true, processed: true });
    expect(mockTemporalService.signalWorkflow).toHaveBeenCalled();
  });

  // --- Test: Missing organization ---
  it('should skip processing when no organization found for customer', async () => {
    mockProvider.processWebhook.mockResolvedValue(makeWebhookResult());
    mockOrganizationService.getOrganizationByPaymentId.mockResolvedValue(null);

    const result = await billingProvider.processWebhook(makeReq());

    expect(result).toEqual({
      received: true,
      processed: false,
      reason: 'no_organization',
    });
    expect(mockSubscriptionService.changeSubscription).not.toHaveBeenCalled();
    expect(mockWebhookEventService.markProcessed).toHaveBeenCalled();
  });

  // --- Test: Processing error allows retry ---
  it('should not mark event as processed when processing fails (allows retry)', async () => {
    mockProvider.processWebhook.mockResolvedValue(makeWebhookResult());
    mockSubscriptionService.changeSubscription.mockRejectedValue(
      new Error('DB error'),
    );

    await expect(billingProvider.processWebhook(makeReq())).rejects.toThrow(
      'DB error',
    );
    expect(mockWebhookEventService.markProcessed).not.toHaveBeenCalled();
  });

  // --- Test: Notification dedup ---
  it('should pass dedup key to notification manager to prevent duplicates', async () => {
    mockProvider.processWebhook.mockResolvedValue(makeWebhookResult());

    await billingProvider.processWebhook(makeReq());

    // Verify the dedup key format
    const call = mockNotificationManager.sendNotification.mock.calls[0];
    const dedupKey = call[4];
    expect(dedupKey).toBe('sub-create-org_123-evt_test_123');
  });
});
