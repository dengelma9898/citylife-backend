import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Logger,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  UploadedFile,
  BadRequestException,
  Header,
} from '@nestjs/common';
import { FilesInterceptor, FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CuratedSpotsService } from '../services/curated-spots.service';
import { FeatureFlagsService } from '../../../feature-flags/application/services/feature-flags.service';
import { FeatureFlag } from '../../../feature-flags/domain/enums/feature-flag.enum';
import { FeatureFlagGuard } from '../../../feature-flags/application/guards/feature-flag.guard';
import { RequireFeatureFlag } from '../../../feature-flags/decorators/require-feature-flag.decorator';
import { CuratedSpot } from '../../interfaces/curated-spot.interface';
import { CuratedSpotStats } from '../../interfaces/curated-spot-stats.interface';
import { CuratedSpotUserRatingView } from '../../interfaces/curated-spot-user-rating-view.interface';
import { CreateCuratedSpotDto } from '../../dto/create-curated-spot.dto';
import { UpdateCuratedSpotDto } from '../../dto/update-curated-spot.dto';
import { KidsSpotsQueryDto } from '../../dto/kids-spots-query.dto';
import { UpdateCuratedSpotsUserRatingsSettingsDto } from '../../dto/update-curated-spots-user-ratings-settings.dto';
import { SubmitCuratedSpotUserRatingDto } from '../../dto/submit-curated-spot-user-rating.dto';
import { RolesGuard } from '../../../core/guards/roles.guard';
import { Roles } from '../../../core/decorators/roles.decorator';
import { CurrentUser } from '../../../core/decorators/current-user.decorator';
import { HttpCache } from '../../../core/decorators/http-cache.decorator';
import { FirebaseStorageService } from '../../../firebase/firebase-storage.service';
import { FileValidationPipe } from '../../../core/pipes/file-validation.pipe';
import { VideoFileValidationPipe } from '../../../core/pipes/video-file-validation.pipe';

@ApiTags('curated-spots')
@ApiBearerAuth()
@Controller('curated-spots')
@UseGuards(RolesGuard)
export class CuratedSpotsController {
  private readonly logger = new Logger(CuratedSpotsController.name);

  constructor(
    private readonly curatedSpotsService: CuratedSpotsService,
    private readonly firebaseStorageService: FirebaseStorageService,
    private readonly featureFlagsService: FeatureFlagsService,
  ) {}

  /**
   * Returns aggregate counts and rating metrics for curated spots (super_admin only).
   */
  @Get('stats')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Aggregierte Curated-Spots-Statistiken (nur SUPER_ADMIN)' })
  public async getStats(): Promise<CuratedSpotStats> {
    this.logger.log('GET /curated-spots/stats');
    return this.curatedSpotsService.getStats();
  }

  @Get('admin')
  @Roles('admin', 'super_admin')
  @ApiOperation({ summary: 'List all non-deleted curated spots (admin)' })
  public async listAdmin(): Promise<CuratedSpot[]> {
    this.logger.log('GET /curated-spots/admin');
    return this.curatedSpotsService.listAllForAdmin();
  }

  @Get('admin/:id')
  @Roles('admin', 'super_admin')
  @ApiOperation({ summary: 'Get curated spot by id including non-active (admin)' })
  public async getByIdAdmin(@Param('id') id: string): Promise<CuratedSpot> {
    this.logger.log(`GET /curated-spots/admin/${id}`);
    return this.curatedSpotsService.getByIdForAdmin(id);
  }

  @Get('search')
  @HttpCache()
  @ApiOperation({
    summary: 'Search active curated spots by optional name prefix and keyword IDs (AND)',
  })
  public async search(
    @Query('namePrefix') namePrefix?: string,
    @Query('keywordIds') keywordIds?: string | string[],
  ): Promise<CuratedSpot[]> {
    this.logger.log('GET /curated-spots/search');
    const ids = CuratedSpotsService.parseKeywordIdsFromQuery(keywordIds);
    return this.curatedSpotsService.searchActive(namePrefix, ids);
  }

  @Get('kids')
  @HttpCache()
  @ApiOperation({
    summary:
      'List kids spots (active, kids profile set, at least one photo) filtered with AND, sorted by name',
  })
  public async listKids(@Query() query: KidsSpotsQueryDto): Promise<CuratedSpot[]> {
    this.logger.log('GET /curated-spots/kids');
    return this.curatedSpotsService.searchKids(
      CuratedSpotsService.parseKidsFiltersFromQuery(query),
    );
  }

  /** @deprecated Use `GET /feature-flags/curated-spots-user-ratings` instead. */
  @Get('settings/user-ratings')
  @Header('Deprecation', 'true')
  @ApiOperation({
    summary: 'Get curated spots user ratings feature settings',
    deprecated: true,
  })
  public async getUserRatingsSettings() {
    this.logger.log('GET /curated-spots/settings/user-ratings');
    return this.featureFlagsService.getFlag(FeatureFlag.CURATED_SPOTS_USER_RATINGS);
  }

  /** @deprecated Use `PATCH /feature-flags/curated-spots-user-ratings` instead. */
  @Patch('settings/user-ratings')
  @Header('Deprecation', 'true')
  @Roles('admin', 'super_admin')
  @ApiOperation({
    summary: 'Update curated spots user ratings feature toggle (admin)',
    deprecated: true,
  })
  public async patchUserRatingsSettings(
    @Body() dto: UpdateCuratedSpotsUserRatingsSettingsDto,
    @CurrentUser() userId: string,
  ) {
    this.logger.log('PATCH /curated-spots/settings/user-ratings');
    return this.featureFlagsService.updateFlag(
      FeatureFlag.CURATED_SPOTS_USER_RATINGS,
      dto.isEnabled,
      userId,
    );
  }

  @Get()
  @HttpCache()
  @ApiOperation({ summary: 'List all active curated spots' })
  public async listActive(): Promise<CuratedSpot[]> {
    this.logger.log('GET /curated-spots');
    return this.curatedSpotsService.listActiveForApp();
  }

  @Post()
  @Roles('admin', 'super_admin')
  @ApiOperation({ summary: 'Create curated spot (admin)' })
  public async create(
    @Body() dto: CreateCuratedSpotDto,
    @CurrentUser() userId: string,
  ): Promise<CuratedSpot> {
    this.logger.log('POST /curated-spots');
    return this.curatedSpotsService.create(dto, userId);
  }

  @Patch(':id')
  @Roles('admin', 'super_admin')
  @ApiOperation({ summary: 'Update curated spot (admin)' })
  public async update(
    @Param('id') id: string,
    @Body() dto: UpdateCuratedSpotDto,
  ): Promise<CuratedSpot> {
    this.logger.log(`PATCH /curated-spots/${id}`);
    return this.curatedSpotsService.update(id, dto);
  }

  @Delete(':id')
  @Roles('admin', 'super_admin')
  @ApiOperation({ summary: 'Soft-delete curated spot (admin)' })
  public async softDelete(@Param('id') id: string): Promise<CuratedSpot> {
    this.logger.log(`DELETE /curated-spots/${id}`);
    return this.curatedSpotsService.softDelete(id);
  }

  @Post(':id/images')
  @Roles('admin', 'super_admin')
  @UseInterceptors(FilesInterceptor('images', 20))
  @ApiOperation({ summary: 'Upload images for curated spot (admin)' })
  public async uploadImages(
    @Param('id') spotId: string,
    @UploadedFiles(new FileValidationPipe({ optional: true })) files?: Express.Multer.File[],
  ): Promise<CuratedSpot> {
    this.logger.log(`POST /curated-spots/${spotId}/images`);
    if (!files || files.length === 0) {
      throw new BadRequestException('No files uploaded');
    }
    await this.curatedSpotsService.getByIdForAdmin(spotId);
    const uploadPromises = files.map(file => {
      const path = `curated-spots/${spotId}/images/${Date.now()}-${file.originalname}`;
      return this.firebaseStorageService.uploadFile(file, path);
    });
    const urls = await Promise.all(uploadPromises);
    return this.curatedSpotsService.appendImageUrls(spotId, urls);
  }

  @Post(':id/video')
  @Roles('admin', 'super_admin')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({
    summary: 'Upload a single video file for curated spot (admin); stores resulting URL',
  })
  public async uploadVideo(
    @Param('id') spotId: string,
    @UploadedFile(new VideoFileValidationPipe({ optional: false })) file: Express.Multer.File,
  ): Promise<CuratedSpot> {
    this.logger.log(`POST /curated-spots/${spotId}/video`);
    await this.curatedSpotsService.getByIdForAdmin(spotId);
    const path = `curated-spots/${spotId}/video/${Date.now()}-${file.originalname}`;
    const videoUrl = await this.firebaseStorageService.uploadFile(file, path);
    return this.curatedSpotsService.update(spotId, { videoUrl });
  }

  @Get(':id/my-user-rating')
  @RequireFeatureFlag(FeatureFlag.CURATED_SPOTS_USER_RATINGS)
  @UseGuards(FeatureFlagGuard)
  @ApiOperation({ summary: 'Get current user rating for this spot (feature toggle)' })
  public async getMyUserRating(
    @Param('id') spotId: string,
    @CurrentUser() userId: string,
  ): Promise<CuratedSpotUserRatingView | null> {
    this.logger.log(`GET /curated-spots/${spotId}/my-user-rating`);
    return this.curatedSpotsService.getMyUserRating(spotId, userId);
  }

  @Post(':id/my-user-rating')
  @RequireFeatureFlag(FeatureFlag.CURATED_SPOTS_USER_RATINGS)
  @UseGuards(FeatureFlagGuard)
  @ApiOperation({ summary: 'Submit one-time user rating for this spot (feature toggle)' })
  public async postMyUserRating(
    @Param('id') spotId: string,
    @Body() dto: SubmitCuratedSpotUserRatingDto,
    @CurrentUser() userId: string,
  ): Promise<CuratedSpotUserRatingView> {
    this.logger.log(`POST /curated-spots/${spotId}/my-user-rating`);
    return this.curatedSpotsService.submitUserRating(spotId, userId, dto.score);
  }

  @Get(':id')
  @HttpCache()
  @ApiOperation({ summary: 'Get active curated spot by id (app)' })
  public async getById(@Param('id') id: string): Promise<CuratedSpot> {
    this.logger.log(`GET /curated-spots/${id}`);
    return this.curatedSpotsService.getByIdForApp(id);
  }
}
