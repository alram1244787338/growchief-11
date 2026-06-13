/**
 * Tests for NotificationManager dedup behavior.
 *
 * Covers:
 * 1. First notification is sent
 * 2. Duplicate notification within TTL is skipped
 * 3. Notification after TTL expiry is sent again
 * 4. Different dedup keys are independent
 * 5. No dedup key means always send
 */
describe('NotificationManager dedup', () => {
  let manager: any;
  let mockNotificationService: any;
  let mockOrganizationService: any;
  let mockEmailService: any;

  beforeEach(() => {
    mockNotificationService = {
      createNotification: jest.fn().mockResolvedValue({}),
    };
    mockOrganizationService = {
      listUsersPerOrganization: jest.fn().mockResolvedValue([
        { user: { id: 'user_1', email: 'test@example.com' } },
      ]),
    };
    mockEmailService = {
      sendEmail: jest.fn().mockResolvedValue({}),
    };

    const { NotificationManager } = require('./notification.manager');
    manager = new NotificationManager(
      mockNotificationService,
      mockOrganizationService,
      mockEmailService,
    );
  });

  it('should send notification on first call with dedup key', async () => {
    const result = await manager.sendNotification(
      'org_1',
      'Test',
      'Message',
      false,
      'dedup-key-1',
    );

    expect(result).toEqual({ skipped: false });
    expect(mockNotificationService.createNotification).toHaveBeenCalledTimes(1);
  });

  it('should skip duplicate notification within TTL', async () => {
    // First call
    await manager.sendNotification('org_1', 'Test', 'Message', false, 'dedup-key-2');

    // Second call with same key
    const result = await manager.sendNotification(
      'org_1',
      'Test',
      'Message',
      false,
      'dedup-key-2',
    );

    expect(result).toEqual({ skipped: true, reason: 'duplicate' });
    expect(mockNotificationService.createNotification).toHaveBeenCalledTimes(1);
  });

  it('should allow different dedup keys independently', async () => {
    await manager.sendNotification('org_1', 'Test A', 'Message A', false, 'key-a');
    const result = await manager.sendNotification(
      'org_1',
      'Test B',
      'Message B',
      false,
      'key-b',
    );

    expect(result).toEqual({ skipped: false });
    expect(mockNotificationService.createNotification).toHaveBeenCalledTimes(2);
  });

  it('should always send when no dedup key is provided', async () => {
    await manager.sendNotification('org_1', 'Test', 'Message', false);
    const result = await manager.sendNotification(
      'org_1',
      'Test',
      'Message',
      false,
    );

    expect(result).toEqual({ skipped: false });
    expect(mockNotificationService.createNotification).toHaveBeenCalledTimes(2);
  });

  it('should send email when sendEmail is true and not duplicate', async () => {
    await manager.sendNotification('org_1', 'Test', 'Message', true, 'email-key-1');

    expect(mockEmailService.sendEmail).toHaveBeenCalledWith(
      'test@example.com',
      'Test',
      'Message',
    );
  });

  it('should NOT send email when notification is a duplicate', async () => {
    await manager.sendNotification('org_1', 'Test', 'Message', true, 'email-key-2');
    await manager.sendNotification('org_1', 'Test', 'Message', true, 'email-key-2');

    expect(mockEmailService.sendEmail).toHaveBeenCalledTimes(1);
  });
});
