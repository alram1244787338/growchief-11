import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Post,
} from '@nestjs/common';
import { OrganizationService } from '@growchief/shared-backend/database/organizations/organization.service';
import type { Organization, User, UserOrganization } from '@prisma/client';
import { GetOrganizationFromRequest } from '@growchief/backend/services/auth/org.from.request';
import { GetUserFromRequest } from '@growchief/backend/services/auth/user.from.request';
import { InviteDto } from '@growchief/shared-both/dto/team/invite.dto';
import { DeleteDto } from '@growchief/shared-both/dto/team/delete.dto';
import { SubscriptionRequired } from '@growchief/shared-backend/billing/billing.guard';

/**
 * Returns true if the user is an admin (ADMIN or SUPERADMIN) of the org.
 * Super admins (platform-level) always pass.
 */
function isAdmin(
  user: User,
  org: Organization & { users: UserOrganization[] },
): boolean {
  if (user.isSuperAdmin) return true;
  const role = org.users[0]?.role;
  return role === 'ADMIN' || role === 'SUPERADMIN';
}

@SubscriptionRequired()
@Controller('/teams')
export class TeamController {
  constructor(private _organizationService: OrganizationService) {}
  @Get('/list')
  async getList(@GetOrganizationFromRequest() organization: Organization) {
    const invites = await this._organizationService.listInvitesPerOrganization(
      organization.id,
    );
    const users = await this._organizationService.listUsersPerOrganization(
      organization.id,
    );
    return {
      users,
      invites,
    };
  }

  @Post('/invite')
  inviteMember(
    @GetOrganizationFromRequest()
    organization: Organization & { users: UserOrganization[] },
    @GetUserFromRequest() user: User,
    @Body() body: InviteDto,
  ) {
    // Only admins can invite new members
    if (!isAdmin(user, organization)) {
      throw new ForbiddenException(
        'Only admins can invite team members',
      );
    }

    // Prevent privilege escalation: a non-SUPERADMIN cannot invite a SUPERADMIN
    const userRole = organization.users[0]?.role;
    if (body.role === 'SUPERADMIN' && userRole !== 'SUPERADMIN' && !user.isSuperAdmin) {
      throw new ForbiddenException(
        'Only organization super admins can invite super admin members',
      );
    }

    if (body.role === 'ADMIN' && userRole === 'USER') {
      throw new ForbiddenException(
        'Only admins can invite admin members',
      );
    }

    return this._organizationService.inviteMember(
      organization.id,
      body.email,
      body.role,
    );
  }

  @Delete('/')
  deleteInviteAndMember(
    @Body() body: DeleteDto,
    @GetOrganizationFromRequest()
    organization: Organization & { users: UserOrganization[] },
    @GetUserFromRequest() user: User,
  ) {
    // Only admins can remove members
    if (!isAdmin(user, organization)) {
      throw new ForbiddenException(
        'Only admins can remove team members',
      );
    }

    return this._organizationService.deleteMember(organization.id, body.email);
  }
}
