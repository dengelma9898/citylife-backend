import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  NotFoundException,
  Logger,
  UseInterceptors,
  UploadedFile,
  Patch,
  BadRequestException,
  UnauthorizedException,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { UserProfile } from './interfaces/user-profile.interface';
import { UserProfileDto } from './dto/user-profile.dto';
import { BusinessUser } from './interfaces/business-user.interface';
import { CreateUserProfileDto } from './dto/create-user-profile.dto';
import { CreateBusinessUserDto } from './dto/create-business-user.dto';
import { UpdateBusinessUserDto } from './dto/update-business-user.dto';
import { BlockUserDto } from './dto/block-user.dto';
import { BlockChatUserDto } from './dto/block-chat-user.dto';
import { RegisterFcmTokenDto } from './dto/register-fcm-token.dto';
import { UserType } from './enums/user-type.enum';
import { FileInterceptor } from '@nestjs/platform-express';
import { FirebaseStorageService } from '../firebase/firebase-storage.service';
import { FileValidationPipe } from '../core/pipes/file-validation.pipe';
import { ApiOperation, ApiResponse, ApiParam, ApiBody, ApiBearerAuth } from '@nestjs/swagger';
import { Roles } from '../core/decorators/roles.decorator';
import { RolesGuard } from '../core/guards/roles.guard';
import { AuthGuard } from '../core/guards/auth.guard';

@Controller('users')
export class UsersController {
  private readonly logger = new Logger(UsersController.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly firebaseStorageService: FirebaseStorageService,
  ) {}

  private async verifyUserOwnershipOrSuperAdmin(
    reqUserUid: string,
    targetUserId: string,
  ): Promise<void> {
    if (reqUserUid === targetUserId) {
      return;
    }
    const requestingUser = await this.usersService.getUserProfile(reqUserUid);
    if (requestingUser?.userType === UserType.SUPER_ADMIN) {
      return;
    }
    throw new UnauthorizedException('User ID does not match authenticated user');
  }

  @Get()
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  @ApiOperation({ summary: 'Gibt alle User zurück (nur für SUPER_ADMIN)' })
  @ApiResponse({
    status: 200,
    description: 'Liste aller User',
    isArray: true,
  })
  @ApiResponse({
    status: 401,
    description: 'Nicht autorisiert - Nur SUPER_ADMINs können diese Resource aufrufen',
  })
  public async getAll(): Promise<UserProfile[]> {
    this.logger.log('GET /users');
    return this.usersService.getAll();
  }

  /**
   * Returns the total count of registered users for super admins.
   */
  @Get('count')
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Anzahl registrierter User (nur SUPER_ADMIN)' })
  @ApiResponse({ status: 200, description: 'Anzahl registrierter User' })
  @ApiResponse({
    status: 401,
    description: 'Nicht autorisiert - Nur SUPER_ADMINs können diese Resource aufrufen',
  })
  public async getUsersCount(): Promise<{ count: number }> {
    this.logger.log('GET /users/count');
    const count = await this.usersService.getUsersCount();
    return { count };
  }

  @Get('business-users/needs-review')
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Gibt Business-User zurück, die Review benötigen (nur SUPER_ADMIN)' })
  @ApiResponse({
    status: 401,
    description: 'Nicht autorisiert - Nur SUPER_ADMINs können diese Resource aufrufen',
  })
  public async getBusinessUsersNeedsReview(): Promise<BusinessUser[]> {
    this.logger.log('GET /users/business-users/needs-review');
    return this.usersService.getBusinessUsersNeedsReview();
  }

  @Get('business-users/needs-review/count')
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Anzahl Business-User mit Review-Bedarf (nur SUPER_ADMIN)' })
  @ApiResponse({
    status: 401,
    description: 'Nicht autorisiert - Nur SUPER_ADMINs können diese Resource aufrufen',
  })
  public async getPendingBusinessUserReviewsCount(): Promise<{ count: number }> {
    this.logger.log('GET /users/business-users/needs-review/count');

    const count = await this.usersService.getBusinessUsersNeedsReviewCount();

    return { count };
  }

  @Get(':id/profile')
  public async getProfile(@Param('id') id: string): Promise<UserProfile | BusinessUser> {
    this.logger.log(`GET /users/${id}/profile`);
    const user = await this.usersService.getById(id);
    this.logger.debug(`User data for ${id}:`, user);
    if (!user) {
      throw new NotFoundException('User profile not found');
    }
    return user;
  }

  @Post(':id/profile')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  public async createUserProfile(
    @Request() req: { user: { uid: string } },
    @Param('id') id: string,
    @Body() userProfileDto: CreateUserProfileDto,
  ): Promise<UserProfile> {
    this.logger.log(`POST /users/${id}/profile`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, id);
    return this.usersService.createUserProfile(id, userProfileDto);
  }

  @Patch(':id/profile')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  public async updateProfile(
    @Request() req: { user: { uid: string } },
    @Param('id') id: string,
    @Body() userProfileDto: Partial<UserProfileDto>,
  ): Promise<UserProfile> {
    this.logger.log(`PATCH /users/${id}/profile`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, id);
    return this.usersService.update(id, userProfileDto);
  }

  @Delete(':id/profile')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  public async deleteProfile(
    @Request() req: { user: { uid: string } },
    @Param('id') id: string,
  ): Promise<void> {
    this.logger.log(`DELETE /users/${id}/profile`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, id);
    return this.usersService.delete(id);
  }

  @Post(':id/business-profile')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  public async createBusinessUser(
    @Request() req: { user: { uid: string } },
    @Param('id') id: string,
    @Body() createUserDto: CreateBusinessUserDto,
  ): Promise<BusinessUser> {
    this.logger.log(`POST /users/${id}/business-profile`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, id);
    return this.usersService.createBusinessUser(createUserDto);
  }

  @Put(':id/business-profile')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  public async updateBusinessUser(
    @Request() req: { user: { uid: string } },
    @Param('id') id: string,
    @Body() updateUserDto: Partial<BusinessUser>,
  ): Promise<BusinessUser> {
    this.logger.log(`PUT /users/${id}/business-profile`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, id);
    return this.usersService.updateBusinessUser(id, updateUserDto);
  }

  @Patch(':id/business-profile')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  public async patchBusinessUser(
    @Request() req: { user: { uid: string } },
    @Param('id') id: string,
    @Body() updateUserDto: UpdateBusinessUserDto,
  ): Promise<BusinessUser> {
    this.logger.log(`PATCH /users/${id}/business-profile`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, id);
    return this.usersService.updateBusinessUser(id, updateUserDto);
  }

  @Patch(':id/business-profile/needs-review')
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Setzt needsReview für einen Business-User (nur SUPER_ADMIN)' })
  @ApiResponse({
    status: 401,
    description: 'Nicht autorisiert - Nur SUPER_ADMINs können diese Resource aufrufen',
  })
  public async updateNeedsReview(
    @Param('id') id: string,
    @Body('needsReview') needsReview: boolean,
  ): Promise<BusinessUser> {
    this.logger.log(`PATCH /users/${id}/business-profile/needs-review`);

    if (needsReview === undefined) {
      throw new BadRequestException('needsReview field is required');
    }

    const businessUser = await this.usersService.getBusinessUser(id);
    if (!businessUser) {
      throw new NotFoundException('Business user not found');
    }

    return this.usersService.updateBusinessUser(id, { needsReview });
  }

  @Delete(':id/business-profile')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  public async deleteBusinessUser(
    @Request() req: { user: { uid: string } },
    @Param('id') id: string,
  ): Promise<void> {
    this.logger.log(`DELETE /users/${id}/business-profile`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, id);
    return this.usersService.deleteBusinessUser(id);
  }

  @Patch(':id/favorites/events/:eventId')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  public async toggleFavoriteEvent(
    @Request() req: { user: { uid: string } },
    @Param('id') userId: string,
    @Param('eventId') eventId: string,
  ): Promise<{ added: boolean }> {
    this.logger.log(`PATCH /users/${userId}/favorites/events/${eventId}`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, userId);
    const userProfile = await this.usersService.getUserProfile(userId);
    if (!userProfile) {
      throw new NotFoundException('User profile not found');
    }
    const added = await this.usersService.toggleFavoriteEvent(userId, eventId);
    return { added };
  }

  @Patch(':id/favorites/businesses/:businessId')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  public async toggleFavoriteBusiness(
    @Request() req: { user: { uid: string } },
    @Param('id') userId: string,
    @Param('businessId') businessId: string,
  ): Promise<{ added: boolean }> {
    this.logger.log(`PATCH /users/${userId}/favorites/businesses/${businessId}`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, userId);
    const userProfile = await this.usersService.getUserProfile(userId);
    if (!userProfile) {
      throw new NotFoundException('User profile not found');
    }
    const added = await this.usersService.toggleFavoriteBusiness(userId, businessId);
    return { added };
  }

  @Get(':id/favorites/events')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  public async getFavoriteEvents(
    @Request() req: { user: { uid: string } },
    @Param('id') userId: string,
  ): Promise<string[]> {
    this.logger.log(`GET /users/${userId}/favorites/events`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, userId);
    const userProfile = await this.usersService.getUserProfile(userId);
    if (!userProfile) {
      throw new NotFoundException('User profile not found');
    }
    return userProfile.favoriteEventIds || [];
  }

  @Get(':id/favorites/businesses')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  public async getFavoriteBusinesses(
    @Request() req: { user: { uid: string } },
    @Param('id') userId: string,
  ): Promise<string[]> {
    this.logger.log(`GET /users/${userId}/favorites/businesses`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, userId);
    const userProfile = await this.usersService.getUserProfile(userId);
    if (!userProfile) {
      throw new NotFoundException('User profile not found');
    }
    return userProfile.favoriteBusinessIds || [];
  }

  @Get(':id/type')
  public async getUserType(@Param('id') id: string): Promise<{ userType: UserType }> {
    this.logger.log(`GET /users/${id}/type`);
    const userProfile = await this.usersService.getUserProfile(id);
    if (userProfile) {
      return { userType: userProfile.userType };
    }

    const businessUser = await this.usersService.getBusinessUser(id);
    if (businessUser) {
      return { userType: UserType.BUSINESS };
    }

    throw new NotFoundException('User not found');
  }

  @Get(':id/type-of-user')
  public async getTypeOfUser(@Param('id') id: string): Promise<string> {
    this.logger.log(`GET /users/${id}/type-of-user`);
    try {
      const userProfile = await this.usersService.getUserProfile(id);
      if (userProfile) {
        return userProfile.userType;
      }

      const businessUser = await this.usersService.getBusinessUser(id);
      if (businessUser) {
        return UserType.BUSINESS;
      }

      throw new NotFoundException('Benutzer nicht gefunden');
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      this.logger.error(`Fehler beim Abrufen des Benutzertyps: ${error.message}`);
      throw new BadRequestException('Fehler beim Abrufen des Benutzertyps');
    }
  }

  @Post(':id/profile/picture')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @UseInterceptors(FileInterceptor('file'))
  public async uploadProfilePicture(
    @Request() req: { user: { uid: string } },
    @Param('id') userId: string,
    @UploadedFile(new FileValidationPipe({ optional: false })) file: Express.Multer.File,
  ): Promise<UserProfile> {
    this.logger.log(`POST /users/${userId}/profile/picture`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, userId);
    const currentProfile = await this.usersService.getUserProfile(userId);
    if (currentProfile?.profilePictureUrl) {
      this.logger.debug('Deleting old profile picture');
      await this.firebaseStorageService.deleteFile(currentProfile.profilePictureUrl);
    }
    const path = `profile-pictures/${userId}/${Date.now()}-${file.originalname}`;
    const imageUrl = await this.firebaseStorageService.uploadFile(file, path);
    return this.usersService.update(userId, { profilePictureUrl: imageUrl });
  }

  @Get(':userId/business-users')
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Gibt alle Business-User zurück (nur für SUPER_ADMIN)' })
  @ApiResponse({
    status: 200,
    description: 'Liste aller Business-User',
    isArray: true,
  })
  @ApiResponse({
    status: 401,
    description: 'Nicht autorisiert - Nur SUPER_ADMINs können diese Resource aufrufen',
  })
  @ApiParam({
    name: 'userId',
    description: 'Legacy route parameter (authorization uses JWT, not this value)',
  })
  public async getAllBusinessUsers(@Param('userId') userId: string): Promise<BusinessUser[]> {
    this.logger.log(`GET /users/${userId}/business-users`);
    return this.usersService.getAllBusinessUsers();
  }

  @Post(':userId/business-user/businesses/:businessId')
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Fügt ein Business zu einem Business-User hinzu' })
  @ApiResponse({
    status: 200,
    description: 'Das Business wurde erfolgreich dem User zugeordnet',
  })
  @ApiResponse({
    status: 404,
    description: 'Business-User oder Business wurde nicht gefunden',
  })
  @ApiResponse({
    status: 400,
    description: 'Business ist bereits dem User zugeordnet',
  })
  @ApiParam({
    name: 'userId',
    description: 'ID des Business-Users',
  })
  @ApiParam({
    name: 'businessId',
    description: 'ID des Businesses, das hinzugefügt werden soll',
  })
  public async addBusinessToUser(
    @Param('userId') userId: string,
    @Param('businessId') businessId: string,
  ): Promise<BusinessUser> {
    this.logger.log(`POST /users/${userId}/business-user/businesses/${businessId}`);
    return this.usersService.addBusinessIdToUser(userId, businessId);
  }

  @Patch('block')
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  @ApiOperation({ summary: 'Sperrt oder entsperrt einen User (nur für SUPER_ADMIN)' })
  @ApiResponse({
    status: 200,
    description: 'User wurde erfolgreich gesperrt/entsperrt',
  })
  @ApiResponse({
    status: 401,
    description: 'Nicht autorisiert - Nur SUPER_ADMINs können diese Resource aufrufen',
  })
  @ApiResponse({
    status: 404,
    description: 'User wurde nicht gefunden',
  })
  @ApiBody({
    type: BlockUserDto,
    description: 'Daten zum Sperren/Entsperren eines Users',
  })
  public async blockUser(@Body() blockUserDto: BlockUserDto): Promise<UserProfile> {
    this.logger.log(
      `PATCH /users/block - Blocking user with customerId ${blockUserDto.customerId}, isBlocked: ${blockUserDto.isBlocked}`,
    );
    return this.usersService.blockUser(
      blockUserDto.customerId,
      blockUserDto.isBlocked,
      blockUserDto.blockReason,
    );
  }

  @Post(':id/blocked-users')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Blockiert einen User für Direct Chats' })
  @ApiResponse({
    status: 201,
    description: 'User wurde erfolgreich blockiert',
  })
  @ApiResponse({
    status: 400,
    description: 'User ist bereits blockiert oder ungültige Anfrage',
  })
  @ApiResponse({
    status: 404,
    description: 'User wurde nicht gefunden',
  })
  @ApiParam({
    name: 'id',
    description: 'ID des blockierenden Users',
  })
  @ApiBody({
    type: BlockChatUserDto,
    description: 'ID des zu blockierenden Users',
  })
  public async blockUserForChat(
    @Request() req: { user: { uid: string } },
    @Param('id') userId: string,
    @Body() dto: BlockChatUserDto,
  ): Promise<UserProfile> {
    this.logger.log(`POST /users/${userId}/blocked-users - Blocking user ${dto.userIdToBlock}`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, userId);
    return this.usersService.blockUserForChat(userId, dto.userIdToBlock);
  }

  @Delete(':id/blocked-users/:blockedUserId')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Entblockiert einen User für Direct Chats' })
  @ApiResponse({
    status: 200,
    description: 'User wurde erfolgreich entblockiert',
  })
  @ApiResponse({
    status: 400,
    description: 'User ist nicht blockiert',
  })
  @ApiResponse({
    status: 404,
    description: 'User wurde nicht gefunden',
  })
  @ApiParam({
    name: 'id',
    description: 'ID des entblockierenden Users',
  })
  @ApiParam({
    name: 'blockedUserId',
    description: 'ID des zu entblockierenden Users',
  })
  public async unblockUserForChat(
    @Request() req: { user: { uid: string } },
    @Param('id') userId: string,
    @Param('blockedUserId') blockedUserId: string,
  ): Promise<UserProfile> {
    this.logger.log(`DELETE /users/${userId}/blocked-users/${blockedUserId}`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, userId);
    return this.usersService.unblockUserForChat(userId, blockedUserId);
  }

  @Get(':id/blocked-users')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Gibt alle blockierten Users zurück' })
  @ApiResponse({
    status: 200,
    description: 'Liste der blockierten User-IDs',
    isArray: true,
  })
  @ApiResponse({
    status: 404,
    description: 'User wurde nicht gefunden',
  })
  @ApiParam({
    name: 'id',
    description: 'ID des Users',
  })
  public async getBlockedUsers(
    @Request() req: { user: { uid: string } },
    @Param('id') userId: string,
  ): Promise<string[]> {
    this.logger.log(`GET /users/${userId}/blocked-users`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, userId);
    return this.usersService.getBlockedUsers(userId);
  }

  @Post(':id/fcm-token')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Register or update FCM token for push notifications' })
  @ApiParam({
    name: 'id',
    description: 'ID des Users',
  })
  @ApiResponse({
    status: 201,
    description: 'FCM token successfully registered',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request data',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - User ID does not match authenticated user',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found',
  })
  public async registerFcmToken(
    @Request() req: any,
    @Param('id') userId: string,
    @Body() dto: RegisterFcmTokenDto,
  ): Promise<void> {
    this.logger.log(`POST /users/${userId}/fcm-token`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, userId);
    return this.usersService.registerFcmToken(userId, dto);
  }

  @Delete(':id/fcm-token/:deviceId')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove FCM token for a specific device' })
  @ApiParam({
    name: 'id',
    description: 'ID des Users',
  })
  @ApiParam({
    name: 'deviceId',
    description: 'ID des Geräts',
  })
  @ApiResponse({
    status: 204,
    description: 'FCM token successfully removed',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - User ID does not match authenticated user',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found',
  })
  public async removeFcmToken(
    @Request() req: any,
    @Param('id') userId: string,
    @Param('deviceId') deviceId: string,
  ): Promise<void> {
    this.logger.log(`DELETE /users/${userId}/fcm-token/${deviceId}`);
    await this.verifyUserOwnershipOrSuperAdmin(req.user.uid, userId);
    return this.usersService.removeFcmToken(userId, deviceId);
  }
}
