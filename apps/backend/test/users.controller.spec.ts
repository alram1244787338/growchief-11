import { ForbiddenException } from '@nestjs/common';
import { UsersController } from '../src/controllers/users.controller';

describe('UsersController - all-users endpoint restriction', () => {
  let controller: UsersController;
  let mockUserService: { getAllUsers: jest.Mock };

  beforeEach(() => {
    mockUserService = {
      getAllUsers: jest.fn().mockResolvedValue([]),
    };
    controller = new UsersController({} as any, mockUserService as any);
  });

  it('should throw ForbiddenException for non-super-admin', async () => {
    const user = { id: 'user-1', isSuperAdmin: false } as any;

    await expect(
      controller.getAllUsers({ search: 'test' }, user),
    ).rejects.toThrow(ForbiddenException);
  });

  it('should allow super admin to search all users', async () => {
    const user = { id: 'user-1', isSuperAdmin: true } as any;
    mockUserService.getAllUsers.mockResolvedValue([
      { id: 'u1', email: 'test@example.com' },
    ]);

    const result = await controller.getAllUsers({ search: 'test' }, user);

    expect(result).toEqual([{ id: 'u1', email: 'test@example.com' }]);
    expect(mockUserService.getAllUsers).toHaveBeenCalledWith('test');
  });
});
