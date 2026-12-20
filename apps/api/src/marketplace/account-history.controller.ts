import { Body, Controller, Get, Header, Post, Query } from '@nestjs/common';
import {
  AccountHistoryQuerySchema,
  ProjectShowcaseSchema,
  type ProjectShowcase,
  type AccountHistory,
  type AccountHistoryQuery,
} from '@greencity/shared';
import type { AuthContext } from '../authz/auth-context';
import { CurrentUser } from '../authz/current-user.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AccountHistoryService } from './account-history.service';

/** Account dashboard and private presentation drafts. */
@Controller('account')
export class AccountHistoryController {
  constructor(private readonly accountHistory: AccountHistoryService) {}

  @Get('statement')
  @Header('Cache-Control', 'private, no-store')
  statement(@CurrentUser() auth: AuthContext) {
    return this.accountHistory.getStatement(auth.user.id);
  }

  @Get('showcase')
  @Header('Cache-Control', 'private, no-store')
  showcase(@CurrentUser() auth: AuthContext) {
    return this.accountHistory.getShowcase(auth.user.id);
  }

  @Post('showcase')
  @Header('Cache-Control', 'private, no-store')
  saveShowcase(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(ProjectShowcaseSchema)) body: ProjectShowcase,
  ) {
    return this.accountHistory.saveShowcase(auth.user.id, body);
  }

  @Get('pickup-updates')
  @Header('Cache-Control', 'private, no-store')
  pickupUpdates(@CurrentUser() auth: AuthContext) {
    return this.accountHistory.getPickupUpdates(auth.user.id);
  }

  @Get('history')
  @Header('Cache-Control', 'private, no-store')
  history(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(AccountHistoryQuerySchema))
    query: AccountHistoryQuery,
  ): Promise<AccountHistory> {
    return this.accountHistory.getRecent(auth.user.id, query.limit);
  }
}
