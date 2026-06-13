import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import type { Organization, User } from '@prisma/client';
import { UsersService } from '@growchief/shared-backend/database/users/users.service';
import { GetOrganizationFromRequest } from '@growchief/backend/services/auth/org.from.request';
import { GetUserFromRequest } from '@growchief/backend/services/auth/user.from.request';
import { getUrlFromDomain } from '@growchief/shared-both/utils/get.url.from.domain';

@Controller('/organizations')
export class OrganizationsController {
  constructor(private _userService: UsersService) {}
  @Get('/current')
  async getCurrentOrganization(
    @GetOrganizationFromRequest() organization: Organization,
  ) {
    return organization;
  }

  @Get('/list')
  getList(@GetUserFromRequest() user: User) {
    return this._userService.getOrganizationsList(user.id);
  }

  @Post('/change')
  async changeOrg(
    @Body('id') id: string,
    @GetUserFromRequest() user: User,
    @Res({ passthrough: true }) response: Response,
  ) {
    // Verify the user actually belongs to the target organization
    // to prevent switching to an org the user has no membership in.
    const userOrgs = await this._userService.getOrganizationsList(user.id);
    const belongs = userOrgs.some((org: { id: string }) => org.id === id);
    if (!belongs) {
      throw new ForbiddenException(
        'You do not belong to the target organization',
      );
    }

    response.cookie('showorg', id, {
      domain: getUrlFromDomain(process.env.FRONTEND_URL!),
      secure: true,
      httpOnly: true,
      sameSite: 'none',
    });
    return { change: true };
  }
}
