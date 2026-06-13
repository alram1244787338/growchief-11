import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { ProxiesController } from '../src/controllers/proxies.controller';

describe('ProxiesController - error handling consistency', () => {
  let controller: ProxiesController;
  let mockProxiesService: {
    getProxyById: jest.Mock;
    deleteProxy: jest.Mock;
    getProxiesByOrganization: jest.Mock;
    getProxiesCount: jest.Mock;
    createCustomProxy: jest.Mock;
  };

  beforeEach(() => {
    mockProxiesService = {
      getProxyById: jest.fn(),
      deleteProxy: jest.fn(),
      getProxiesByOrganization: jest.fn(),
      getProxiesCount: jest.fn(),
      createCustomProxy: jest.fn(),
    };
    controller = new ProxiesController(
      mockProxiesService as any,
      {} as any,
    );
  });

  describe('getProxy', () => {
    it('should throw NotFoundException when proxy not found', async () => {
      mockProxiesService.getProxyById.mockResolvedValue(null);
      const org = { id: 'org-1' } as any;

      await expect(
        controller.getProxy('proxy-1', org),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('deleteCustomProxy', () => {
    it('should throw NotFoundException when proxy not found', async () => {
      mockProxiesService.getProxyById.mockResolvedValue(null);
      const org = { id: 'org-1' } as any;

      await expect(
        controller.deleteCustomProxy('proxy-1', org),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when proxy is not custom', async () => {
      mockProxiesService.getProxyById.mockResolvedValue({
        provider: 'brightdata',
        ip: '1.2.3.4',
      });
      const org = { id: 'org-1' } as any;

      await expect(
        controller.deleteCustomProxy('proxy-1', org),
      ).rejects.toThrow(BadRequestException);

      expect(mockProxiesService.deleteProxy).not.toHaveBeenCalled();
    });

    it('should succeed when proxy is custom and belongs to org', async () => {
      mockProxiesService.getProxyById.mockResolvedValue({
        provider: 'custom',
        ip: '1.2.3.4',
      });
      mockProxiesService.deleteProxy.mockResolvedValue(undefined);
      const org = { id: 'org-1' } as any;

      const result = await controller.deleteCustomProxy('proxy-1', org);

      expect(result).toEqual({ success: true });
      expect(mockProxiesService.deleteProxy).toHaveBeenCalledWith(
        'org-1',
        '1.2.3.4',
      );
    });
  });
});
