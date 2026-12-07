import { Controller, Post, Param, Res, Logger, ForbiddenException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { CurrentUser } from '../core/decorators/current-user.decorator';
import { WalletService } from './wallet.service';

/**
 * Exposes Apple Wallet pass generation for the authenticated user's City Pass.
 */
@ApiTags('wallet')
@ApiBearerAuth()
@Controller('wallet')
export class WalletController {
  private readonly logger = new Logger(WalletController.name);

  constructor(private readonly walletService: WalletService) {}

  /**
   * Generates and returns a personalized Apple Wallet `.pkpass` for the authenticated user.
   */
  @Post('personalized/:userId')
  @ApiOperation({ summary: 'Generate personalized Apple Wallet pass for the authenticated user' })
  @ApiParam({ name: 'userId', description: 'Firebase user id (must match authenticated user)' })
  @ApiResponse({ status: 200, description: 'Signed Apple Wallet .pkpass file' })
  @ApiResponse({ status: 403, description: 'Forbidden — userId does not match authenticated user' })
  @ApiResponse({ status: 404, description: 'User not found' })
  public async getPersonalizedPass(
    @CurrentUser() actorUid: string | undefined,
    @Param('userId') userId: string,
    @Res() res: Response,
  ): Promise<Response> {
    this.logger.log(`POST /wallet/personalized/${userId}`);
    if (!actorUid || actorUid !== userId) {
      throw new ForbiddenException('You can only generate a pass for your own account');
    }
    const { customerId, passBuffer } =
      await this.walletService.generatePersonalizedPassForUser(userId);
    this.setPassHeaders(res, customerId);
    return res.send(passBuffer);
  }

  private setPassHeaders(res: Response, customerId: string): void {
    res.set({
      'Content-Type': 'application/vnd.apple.pkpass',
      'Content-Disposition': `attachment; filename=member-${customerId}.pkpass`,
    });
  }
}
