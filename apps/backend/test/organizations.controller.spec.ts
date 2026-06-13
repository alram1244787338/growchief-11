import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { OrganizationsController } from '../src/controllers/organizations.controller';

describe('OrganizationsController - changeOrg ownership validation', () => {
  let controller: OrganizationsController;
  let mockUserService: { getOrganizationsList: jest.Mock };

  beforeEach(() => {
    mockUserService = {
      getOrganizationsList: jest.fn(),
    };
    controller = new OrganizationsController(mockUserService as any);
  });

  it('should throw ForbiddenException when user does not belong to target org', async () => {
    mockUserService.getOrganizationsList.mockResolvedValue([
      { id: 'org-A', companyName: 'Org A' },
      { id: 'org-B', companyName: 'Org B' },
    ]);

    const user = { id: 'user-1' } as any;
    const response = { cookie: jest.fn() } as any;

    await expect(
      controller.changeOrg('org-X', user, response),
    ).rejects.toThrow(ForbiddenException);

    expect(response.cookie).not.toHaveBeenCalled();
  });

  it('should set cookie when user belongs to target org', async () => {
    mockUserService.getOrganizationsList.mockResolvedValue([
      { id: 'org-A', companyName: 'Org A' },
      { id: 'org-B', companyName: 'Org B' },
    ]);

    const user = { id: 'user-1' } as any;
    const cookie = jest.fn();
    const response = { cookie } as any;

    const result = await controller.changeOrg('org-B', user, response);

    expect(result).toEqual({ change: true });
    expect(cookie).toHaveBeenCalledWith(
      'showorg',
      'org-B',
      expect.any(Object),
    );
  });

  it('should throw ForbiddenException when user has no orgs at all', async () => {
    mockUserService.getOrganizationsList.mockResolvedValue([]);

    const user = { id: 'user-1' } as any;
    const response = { cookie: jest.fn() } as any;

    await expect(
      controller.changeOrg('org-A', user, response),
    ).rejects.toThrow(ForbiddenException);
  });

  it('should not allow switching to a deleted/disabled org that is not in list', async () => {
    // Only active orgs are returned by getOrganizationsList
    mockUserService.getOrganizationsList.mockResolvedValue([
      { id: 'org-A', companyName: 'Org A' },
    ]);

    const user = { id: 'user-1' } as any;
    const response = { cookie: jest.fn() } as any;

    await expect(
      controller.changeOrg('org-removed', user, response),
    ).rejects.toThrow(ForbiddenException);
  });
});
