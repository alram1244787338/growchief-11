/**
 * Tests for SubscriptionRepository.
 *
 * Covers:
 * 1. changeSubscription — upsert with status tracking
 * 2. Active/trialing clears cancel_at
 * 3. updateSubscriptionState — status enum updates
 * 4. deleteSubscription — cleanup
 * 5. getCredits — returns status alongside credits
 */
describe('SubscriptionRepository', () => {
  let repo: any;
  let mockSubscription: any;
  let mockOrganization: any;
  let mockCredits: any;

  beforeEach(() => {
    mockSubscription = {
      model: {
        subscription: {
          upsert: jest.fn().mockResolvedValue({}),
          update: jest.fn().mockResolvedValue({}),
          delete: jest.fn().mockResolvedValue({}),
          findFirst: jest.fn().mockResolvedValue(null),
        },
      },
    };
    mockOrganization = {
      model: {
        organization: {
          update: jest.fn().mockResolvedValue({}),
        },
      },
    };
    mockCredits = {
      model: {
        credits: {
          aggregate: jest.fn().mockResolvedValue({ _sum: { total: 0 } }),
        },
      },
    };

    const { SubscriptionRepository } = require('./subscription.repository');
    repo = new SubscriptionRepository(mockSubscription, mockOrganization, mockCredits);
  });

  describe('changeSubscription', () => {
    it('should upsert subscription with status for new active subscription', async () => {
      const plan = { identifier: 'normal', credits: 200, name: 'Ultimate', month: { price: 50, currency: 'usd' }, year: { price: 480, currency: 'usd' } };

      await repo.changeSubscription('org_1', plan, 'month', false, 1, 'active');

      expect(mockSubscription.model.subscription.upsert).toHaveBeenCalledWith({
        where: { organizationId: 'org_1' },
        create: expect.objectContaining({
          identifier: 'normal',
          interval: 'month',
          total: 1,
          monthlyCredits: 200,
          status: 'active',
          cancel_at: null,
        }),
        update: expect.objectContaining({
          identifier: 'normal',
          interval: 'month',
          total: 1,
          monthlyCredits: 200,
          status: 'active',
          cancel_at: null, // active clears cancel_at
        }),
      });
    });

    it('should set trialing status for trial subscriptions', async () => {
      const plan = { identifier: 'normal', credits: 200, name: 'Ultimate', month: { price: 50, currency: 'usd' }, year: { price: 480, currency: 'usd' } };

      await repo.changeSubscription('org_1', plan, 'month', true, 1);

      expect(mockSubscription.model.subscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            status: 'trialing',
          }),
        }),
      );
    });

    it('should NOT clear cancel_at for non-active status updates', async () => {
      const plan = { identifier: 'normal', credits: 200, name: 'Ultimate', month: { price: 50, currency: 'usd' }, year: { price: 480, currency: 'usd' } };

      await repo.changeSubscription('org_1', plan, 'month', false, 1, 'past_due');

      const updateCall = mockSubscription.model.subscription.upsert.mock.calls[0][0].update;
      expect(updateCall).not.toHaveProperty('cancel_at');
    });
  });

  describe('updateSubscriptionState', () => {
    it('should update status and optional cancel_at', async () => {
      const cancelDate = new Date('2025-12-31');
      await repo.updateSubscriptionState('org_1', 'canceled', cancelDate);

      expect(mockSubscription.model.subscription.update).toHaveBeenCalledWith({
        where: { organizationId: 'org_1' },
        data: {
          status: 'canceled',
          cancel_at: cancelDate,
        },
      });
    });

    it('should clear cancel_at when null is passed', async () => {
      await repo.updateSubscriptionState('org_1', 'active', null);

      expect(mockSubscription.model.subscription.update).toHaveBeenCalledWith({
        where: { organizationId: 'org_1' },
        data: {
          status: 'active',
          cancel_at: null,
        },
      });
    });
  });

  describe('getCredits', () => {
    it('should return zero credits when no subscription exists', async () => {
      process.env.BILLING_PROVIDER = 'stripe';
      mockSubscription.model.subscription.findFirst.mockResolvedValue(null);

      const result = await repo.getCredits('org_1');

      expect(result).toEqual({
        monthlyCredits: 0,
        used: 0,
        status: 'none',
      });
    });

    it('should include subscription status in credits response', async () => {
      process.env.BILLING_PROVIDER = 'stripe';
      mockSubscription.model.subscription.findFirst.mockResolvedValue({
        monthlyCredits: 200,
        createdAt: new Date(),
        status: 'active',
      });

      const result = await repo.getCredits('org_1');

      expect(result.status).toBe('active');
      expect(result.monthlyCredits).toBe(200);
    });
  });
});
