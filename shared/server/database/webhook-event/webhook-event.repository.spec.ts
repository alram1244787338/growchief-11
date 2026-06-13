import { WebhookEventRepository } from './webhook-event.repository';

/**
 * Unit tests for WebhookEventRepository.
 *
 * Covers:
 * - First-time event acquisition (should succeed)
 * - Duplicate event rejection (should return false)
 * - Unprocessed event re-acquisition (should allow retry)
 * - Marking events as processed
 * - isProcessed checks
 */
describe('WebhookEventRepository', () => {
  let repo: WebhookEventRepository;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      webhookEvent: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
    };
    repo = new WebhookEventRepository({ model: mockPrisma } as any);
  });

  describe('tryAcquireEvent', () => {
    it('should return true for a new event', async () => {
      mockPrisma.webhookEvent.create.mockResolvedValue({ id: '1' });

      const result = await repo.tryAcquireEvent(
        'evt_123',
        'create',
        'cus_abc',
        'org_1',
      );

      expect(result).toBe(true);
      expect(mockPrisma.webhookEvent.create).toHaveBeenCalledWith({
        data: {
          eventId: 'evt_123',
          type: 'create',
          customerId: 'cus_abc',
          organizationId: 'org_1',
          processed: false,
        },
      });
    });

    it('should return false when event is already processed', async () => {
      mockPrisma.webhookEvent.create.mockRejectedValue({
        code: 'P2002',
      });
      mockPrisma.webhookEvent.findUnique.mockResolvedValue({
        eventId: 'evt_123',
        processed: true,
      });

      const result = await repo.tryAcquireEvent(
        'evt_123',
        'create',
        'cus_abc',
      );

      expect(result).toBe(false);
    });

    it('should return true when event exists but not yet processed (allows retry)', async () => {
      mockPrisma.webhookEvent.create.mockRejectedValue({
        code: 'P2002',
      });
      mockPrisma.webhookEvent.findUnique.mockResolvedValue({
        eventId: 'evt_123',
        processed: false,
      });

      const result = await repo.tryAcquireEvent(
        'evt_123',
        'create',
        'cus_abc',
      );

      expect(result).toBe(true);
    });

    it('should throw on non-unique-constraint errors', async () => {
      mockPrisma.webhookEvent.create.mockRejectedValue({
        code: 'P2000',
        message: 'Some other DB error',
      });

      await expect(
        repo.tryAcquireEvent('evt_123', 'create'),
      ).rejects.toEqual({
        code: 'P2000',
        message: 'Some other DB error',
      });
    });
  });

  describe('markProcessed', () => {
    it('should update event as processed with timestamp', async () => {
      mockPrisma.webhookEvent.update.mockResolvedValue({});

      await repo.markProcessed('evt_123');

      expect(mockPrisma.webhookEvent.update).toHaveBeenCalledWith({
        where: { eventId: 'evt_123' },
        data: expect.objectContaining({
          processed: true,
          processedAt: expect.any(Date),
        }),
      });
    });

    it('should not throw if event does not exist', async () => {
      mockPrisma.webhookEvent.update.mockRejectedValue(new Error('Not found'));

      await expect(repo.markProcessed('evt_nonexistent')).resolves.toBeUndefined();
    });
  });

  describe('isProcessed', () => {
    it('should return true when event is processed', async () => {
      mockPrisma.webhookEvent.findUnique.mockResolvedValue({
        processed: true,
      });

      expect(await repo.isProcessed('evt_123')).toBe(true);
    });

    it('should return false when event is not processed', async () => {
      mockPrisma.webhookEvent.findUnique.mockResolvedValue({
        processed: false,
      });

      expect(await repo.isProcessed('evt_123')).toBe(false);
    });

    it('should return false when event does not exist', async () => {
      mockPrisma.webhookEvent.findUnique.mockResolvedValue(null);

      expect(await repo.isProcessed('evt_nonexistent')).toBe(false);
    });
  });
});
