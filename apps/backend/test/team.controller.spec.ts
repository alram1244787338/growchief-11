import { ForbiddenException } from '@nestjs/common';
import { TeamController } from '../src/controllers/team.controller';

describe('TeamController - role-based authorization', () => {
  let controller: TeamController;
  let mockOrgService: {
    inviteMember: jest.Mock;
    deleteMember: jest.Mock;
  };

  beforeEach(() => {
    mockOrgService = {
      inviteMember: jest.fn().mockResolvedValue({ id: 'invite-1' }),
      deleteMember: jest.fn().mockResolvedValue({ success: true }),
    };
    controller = new TeamController(mockOrgService as any);
  });

  describe('inviteMember', () => {
    it('should allow ADMIN to invite USER', () => {
      const org = {
        id: 'org-1',
        users: [{ role: 'ADMIN' }],
      } as any;
      const user = { id: 'user-1', isSuperAdmin: false } as any;

      expect(() =>
        controller.inviteMember(org, user, {
          email: 'new@example.com',
          role: 'USER' as any,
        }),
      ).not.toThrow();
    });

    it('should throw ForbiddenException for USER trying to invite', () => {
      const org = {
        id: 'org-1',
        users: [{ role: 'USER' }],
      } as any;
      const user = { id: 'user-1', isSuperAdmin: false } as any;

      expect(() =>
        controller.inviteMember(org, user, {
          email: 'new@example.com',
          role: 'USER' as any,
        }),
      ).toThrow(ForbiddenException);
    });

    it('should throw ForbiddenException for non-SUPERADMIN inviting SUPERADMIN', () => {
      const org = {
        id: 'org-1',
        users: [{ role: 'ADMIN' }],
      } as any;
      const user = { id: 'user-1', isSuperAdmin: false } as any;

      expect(() =>
        controller.inviteMember(org, user, {
          email: 'new@example.com',
          role: 'SUPERADMIN' as any,
        }),
      ).toThrow(ForbiddenException);
    });

    it('should allow platform super admin to invite anyone', () => {
      const org = {
        id: 'org-1',
        users: [{ role: 'USER' }],
      } as any;
      // Platform-level super admin (isSuperAdmin on User model)
      const user = { id: 'user-1', isSuperAdmin: true } as any;

      expect(() =>
        controller.inviteMember(org, user, {
          email: 'new@example.com',
          role: 'SUPERADMIN' as any,
        }),
      ).not.toThrow();
    });

    it('should throw ForbiddenException for USER trying to invite ADMIN', () => {
      const org = {
        id: 'org-1',
        users: [{ role: 'USER' }],
      } as any;
      const user = { id: 'user-1', isSuperAdmin: false } as any;

      expect(() =>
        controller.inviteMember(org, user, {
          email: 'new@example.com',
          role: 'ADMIN' as any,
        }),
      ).toThrow(ForbiddenException);
    });
  });

  describe('deleteInviteAndMember', () => {
    it('should allow ADMIN to remove member', () => {
      const org = {
        id: 'org-1',
        users: [{ role: 'ADMIN' }],
      } as any;
      const user = { id: 'user-1', isSuperAdmin: false } as any;

      expect(() =>
        controller.deleteInviteAndMember(
          { email: 'target@example.com' } as any,
          org,
          user,
        ),
      ).not.toThrow();
    });

    it('should throw ForbiddenException for USER trying to remove member', () => {
      const org = {
        id: 'org-1',
        users: [{ role: 'USER' }],
      } as any;
      const user = { id: 'user-1', isSuperAdmin: false } as any;

      expect(() =>
        controller.deleteInviteAndMember(
          { email: 'target@example.com' } as any,
          org,
          user,
        ),
      ).toThrow(ForbiddenException);
    });

    it('should allow platform super admin to remove any member', () => {
      const org = {
        id: 'org-1',
        users: [{ role: 'USER' }],
      } as any;
      const user = { id: 'user-1', isSuperAdmin: true } as any;

      expect(() =>
        controller.deleteInviteAndMember(
          { email: 'target@example.com' } as any,
          org,
          user,
        ),
      ).not.toThrow();
    });
  });
});
