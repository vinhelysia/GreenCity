import { Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import {
  CleanupReportStatusSchema,
  type CleanupReportStatus,
} from '@greencity/shared';
import type { Request } from 'express';
import type { AuthContext } from '../authz/auth-context';
import { CurrentUser } from '../authz/current-user.decorator';
import { getRequestId } from '../common/request-id';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Roles } from '../authz/roles.decorator';
import { RolesGuard } from '../authz/roles.guard';
import { CleanupService } from './cleanup.service';

const AdminCleanupReportQuerySchema = z.object({
  status: CleanupReportStatusSchema.optional(),
});

@Controller('admin/cleanup-reports')
@UseGuards(RolesGuard)
@Roles('ADMIN')
export class CleanupAdminController {
  constructor(private readonly cleanupService: CleanupService) {}

  @Get()
  async list(
    @Query(new ZodValidationPipe(AdminCleanupReportQuerySchema))
    query: { status?: CleanupReportStatus },
  ) {
    return this.cleanupService.adminList(query.status);
  }

  @Post(':id/verify')
  async verify(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.cleanupService.adminVerify(id, auth, getRequestId(req));
  }

  @Post(':id/reject')
  async reject(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.cleanupService.adminReject(id, auth, getRequestId(req));
  }
}
