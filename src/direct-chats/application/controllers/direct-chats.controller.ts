import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
  Header,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { AuthGuard } from '../../../core/guards/auth.guard';
import { RolesGuard } from '../../../core/guards/roles.guard';
import { Roles } from '../../../core/decorators/roles.decorator';
import { DirectChatsService } from '../services/direct-chats.service';
import { FeatureFlagsService } from '../../../feature-flags/application/services/feature-flags.service';
import { FeatureFlag } from '../../../feature-flags/domain/enums/feature-flag.enum';
import { FeatureFlagGuard } from '../../../feature-flags/application/guards/feature-flag.guard';
import { RequireFeatureFlag } from '../../../feature-flags/decorators/require-feature-flag.decorator';
import { CreateDirectChatDto } from '../dtos/create-direct-chat.dto';
import { UpdateDirectChatSettingsDto } from '../dtos/update-direct-chat-settings.dto';

@ApiTags('direct-chats')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('direct-chats')
export class DirectChatsController {
  constructor(
    private readonly directChatsService: DirectChatsService,
    private readonly featureFlagsService: FeatureFlagsService,
  ) {}

  /** @deprecated Use `GET /feature-flags/direct-chat` instead. */
  @Get('settings')
  @Header('Deprecation', 'true')
  @ApiOperation({ summary: 'Get direct chat feature settings', deprecated: true })
  @ApiResponse({ status: 200, description: 'Feature settings' })
  async getSettings() {
    return this.featureFlagsService.getFlag(FeatureFlag.DIRECT_CHAT);
  }

  /** @deprecated Use `PATCH /feature-flags/direct-chat` instead. */
  @Patch('settings')
  @Header('Deprecation', 'true')
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  @ApiOperation({ summary: 'Update direct chat feature settings (Admin only)', deprecated: true })
  @ApiResponse({ status: 200, description: 'Settings updated successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized - Admin access required' })
  async updateSettings(@Request() req: any, @Body() dto: UpdateDirectChatSettingsDto) {
    const updatedBy = req.user.uid;
    return this.featureFlagsService.updateFlag(FeatureFlag.DIRECT_CHAT, dto.isEnabled, updatedBy);
  }

  @Post()
  @RequireFeatureFlag(FeatureFlag.DIRECT_CHAT)
  @UseGuards(FeatureFlagGuard)
  @ApiOperation({ summary: 'Create a new direct chat request' })
  @ApiResponse({ status: 201, description: 'Chat request created successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 403, description: 'Forbidden - blocked by user' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @ApiResponse({ status: 503, description: 'Feature is disabled' })
  async createChat(@Request() req: any, @Body() dto: CreateDirectChatDto) {
    const userId = req.user.uid;
    return this.directChatsService.createChat(userId, dto);
  }

  @Get()
  @RequireFeatureFlag(FeatureFlag.DIRECT_CHAT)
  @UseGuards(FeatureFlagGuard)
  @ApiOperation({ summary: 'Get all direct chats for the current user' })
  @ApiResponse({ status: 200, description: 'List of direct chats' })
  @ApiResponse({ status: 503, description: 'Feature is disabled' })
  async getChats(@Request() req: any) {
    const userId = req.user.uid;
    return this.directChatsService.getChatsForUser(userId);
  }

  @Get('pending')
  @RequireFeatureFlag(FeatureFlag.DIRECT_CHAT)
  @UseGuards(FeatureFlagGuard)
  @ApiOperation({ summary: 'Get pending chat requests for the current user' })
  @ApiResponse({ status: 200, description: 'List of pending chat requests' })
  @ApiResponse({ status: 503, description: 'Feature is disabled' })
  async getPendingChats(@Request() req: any) {
    const userId = req.user.uid;
    return this.directChatsService.getPendingChatsForUser(userId);
  }

  @Get(':id')
  @RequireFeatureFlag(FeatureFlag.DIRECT_CHAT)
  @UseGuards(FeatureFlagGuard)
  @ApiOperation({ summary: 'Get a specific direct chat' })
  @ApiParam({ name: 'id', description: 'Chat ID' })
  @ApiResponse({ status: 200, description: 'Chat details' })
  @ApiResponse({ status: 403, description: 'Not a participant' })
  @ApiResponse({ status: 404, description: 'Chat not found' })
  @ApiResponse({ status: 503, description: 'Feature is disabled' })
  async getChatById(@Request() req: any, @Param('id') chatId: string) {
    const userId = req.user.uid;
    return this.directChatsService.getChatById(userId, chatId);
  }

  @Patch(':id/confirm')
  @RequireFeatureFlag(FeatureFlag.DIRECT_CHAT)
  @UseGuards(FeatureFlagGuard)
  @ApiOperation({ summary: 'Confirm/accept a chat request' })
  @ApiParam({ name: 'id', description: 'Chat ID' })
  @ApiResponse({ status: 200, description: 'Chat confirmed successfully' })
  @ApiResponse({ status: 400, description: 'Chat already confirmed' })
  @ApiResponse({ status: 403, description: 'Only invited user can confirm' })
  @ApiResponse({ status: 404, description: 'Chat not found' })
  @ApiResponse({ status: 503, description: 'Feature is disabled' })
  async confirmChat(@Request() req: any, @Param('id') chatId: string) {
    const userId = req.user.uid;
    return this.directChatsService.confirmChat(userId, chatId);
  }

  @Delete(':id')
  @RequireFeatureFlag(FeatureFlag.DIRECT_CHAT)
  @UseGuards(FeatureFlagGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete/decline a chat' })
  @ApiParam({ name: 'id', description: 'Chat ID' })
  @ApiResponse({ status: 204, description: 'Chat deleted successfully' })
  @ApiResponse({ status: 403, description: 'Not a participant' })
  @ApiResponse({ status: 404, description: 'Chat not found' })
  @ApiResponse({ status: 503, description: 'Feature is disabled' })
  async deleteChat(@Request() req: any, @Param('id') chatId: string) {
    const userId = req.user.uid;
    return this.directChatsService.deleteChat(userId, chatId);
  }
}
