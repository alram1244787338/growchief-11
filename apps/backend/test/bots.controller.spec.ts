import {
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { BotsController } from '../src/controllers/bots.controller';

describe('BotsController - cross-org validation', () => {
  let controller: BotsController;
  let mockBotsService: {
    assignProxy: jest.Mock;
    moveBotToGroup: jest.Mock;
    verifyGroupBelongsToOrg: jest.Mock;
    getBot: jest.Mock;
  };

  beforeEach(() => {
    mockBotsService = {
      assignProxy: jest.fn(),
      moveBotToGroup: jest.fn(),
      verifyGroupBelongsToOrg: jest.fn(),
      getBot: jest.fn(),
    };
    controller = new BotsController(mockBotsService as any);
  });

  describe('assignProxy - cross-org proxy assignment', () => {
    it('should throw ForbiddenException when proxy does not belong to org', async () => {
      mockBotsService.assignProxy.mockResolvedValue({
        error: 'Proxy not found or does not belong to this organization',
      });

      const organization = { id: 'org-A' } as any;

      await expect(
        controller.assignProxy(
          'bot-1',
          { proxyId: 'proxy-from-org-B' },
          organization,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should succeed when proxy belongs to same org', async () => {
      mockBotsService.assignProxy.mockResolvedValue({ count: 1 });

      const organization = { id: 'org-A' } as any;

      const result = await controller.assignProxy(
        'bot-1',
        { proxyId: 'proxy-from-org-A' },
        organization,
      );

      expect(result).toEqual({ count: 1 });
    });
  });

  describe('moveBotToGroup - cross-org group assignment', () => {
    it('should throw NotFoundException when group does not belong to org', async () => {
      mockBotsService.verifyGroupBelongsToOrg.mockResolvedValue(null);

      const organization = { id: 'org-A' } as any;

      await expect(
        controller.moveBotToGroup(
          'bot-1',
          { groupId: 'group-from-org-B' },
          organization,
        ),
      ).rejects.toThrow(NotFoundException);

      expect(mockBotsService.moveBotToGroup).not.toHaveBeenCalled();
    });

    it('should succeed when group belongs to same org', async () => {
      mockBotsService.verifyGroupBelongsToOrg.mockResolvedValue({
        id: 'group-A',
        name: 'Group A',
      });
      mockBotsService.moveBotToGroup.mockResolvedValue({ count: 1 });

      const organization = { id: 'org-A' } as any;

      const result = await controller.moveBotToGroup(
        'bot-1',
        { groupId: 'group-A' },
        organization,
      );

      expect(result).toEqual({ count: 1 });
      expect(mockBotsService.moveBotToGroup).toHaveBeenCalledWith(
        'bot-1',
        'org-A',
        'group-A',
      );
    });
  });

  describe('getBot - not found', () => {
    it('should throw NotFoundException when bot not in org', async () => {
      mockBotsService.getBot.mockResolvedValue(null);

      const organization = { id: 'org-A' } as any;

      await expect(
        controller.getBot('bot-from-org-B', organization),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
