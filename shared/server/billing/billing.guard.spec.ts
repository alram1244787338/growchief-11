/**
 * Tests for SubscriptionGuard.
 *
 * Covers:
 * 1. Active subscription allows access
 * 2. Trialing subscription allows access
 * 3. Past_due subscription allows access (grace period)
 * 4. Canceled subscription blocks access
 * 5. No subscription blocks access
 * 6. Subscription with past cancel_at blocks access
 * 7. Subscription with future cancel_at allows access
 * 8. Super admin bypasses check
 * 9. No billing provider configured bypasses check
 */
describe('SubscriptionGuard', () => {
  let guard: any;
  let mockContext: any;

  beforeEach(() => {
    const { SubscriptionGuard } = require('./billing.guard');
    guard = new SubscriptionGuard();

    mockContext = {
      switchToHttp: () => ({
        getRequest: () => ({
          user: { isSuperAdmin: false },
          org: {
            subscription: null,
            users: [],
          },
        }),
      }),
    };
  });

  function setSubscription(sub: any) {
    mockContext = {
      switchToHttp: () => ({
        getRequest: () => ({
          user: { isSuperAdmin: false },
          org: {
            subscription: sub,
            users: [],
          },
        }),
      }),
    };
  }

  it('should allow access for active subscription', async () => {
    setSubscription({ status: 'active', cancel_at: null });
    process.env.BILLING_PROVIDER = 'stripe';
    expect(await guard.canActivate(mockContext)).toBe(true);
  });

  it('should allow access for trialing subscription', async () => {
    setSubscription({ status: 'trialing', cancel_at: null });
    process.env.BILLING_PROVIDER = 'stripe';
    expect(await guard.canActivate(mockContext)).toBe(true);
  });

  it('should allow access for past_due subscription (grace period)', async () => {
    setSubscription({ status: 'past_due', cancel_at: null });
    process.env.BILLING_PROVIDER = 'stripe';
    expect(await guard.canActivate(mockContext)).toBe(true);
  });

  it('should block access for canceled subscription', async () => {
    setSubscription({ status: 'canceled', cancel_at: null });
    process.env.BILLING_PROVIDER = 'stripe';
    expect(await guard.canActivate(mockContext)).toBe(false);
  });

  it('should block access for unpaid subscription', async () => {
    setSubscription({ status: 'unpaid', cancel_at: null });
    process.env.BILLING_PROVIDER = 'stripe';
    expect(await guard.canActivate(mockContext)).toBe(false);
  });

  it('should block access when no subscription exists', async () => {
    setSubscription(null);
    process.env.BILLING_PROVIDER = 'stripe';
    expect(await guard.canActivate(mockContext)).toBe(false);
  });

  it('should block access when cancel_at is in the past', async () => {
    setSubscription({
      status: 'active',
      cancel_at: new Date(Date.now() - 86400000), // yesterday
    });
    process.env.BILLING_PROVIDER = 'stripe';
    expect(await guard.canActivate(mockContext)).toBe(false);
  });

  it('should allow access when cancel_at is in the future', async () => {
    setSubscription({
      status: 'active',
      cancel_at: new Date(Date.now() + 86400000), // tomorrow
    });
    process.env.BILLING_PROVIDER = 'stripe';
    expect(await guard.canActivate(mockContext)).toBe(true);
  });

  it('should bypass check for super admin', async () => {
    setSubscription(null);
    mockContext = {
      switchToHttp: () => ({
        getRequest: () => ({
          user: { isSuperAdmin: true },
          org: { subscription: null, users: [] },
        }),
      }),
    };
    process.env.BILLING_PROVIDER = 'stripe';
    expect(await guard.canActivate(mockContext)).toBe(true);
  });

  it('should bypass check when no billing provider configured', async () => {
    setSubscription(null);
    delete process.env.BILLING_PROVIDER;
    expect(await guard.canActivate(mockContext)).toBe(true);
  });
});
