import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  NotFoundException,
  Logger,
  Patch,
  BadRequestException,
  UseInterceptors,
  UploadedFiles,
  Delete,
  UseGuards,
} from '@nestjs/common';
import { NewsService } from './news.service';
import {
  NewsItem,
  TextNewsItem,
  ImageNewsItem,
  PollNewsItem,
} from './interfaces/news-item.interface';
import { NewsStats } from './interfaces/news-stats.interface';
import { CreateReactionDto } from './dto/create-reaction.dto';
import { CreateImageNewsDto } from './dto/create-image-news.dto';
import { CreatePollNewsDto } from './dto/create-poll-news.dto';
import { VotePollDto } from './dto/vote-poll.dto';
import { FilesInterceptor } from '@nestjs/platform-express';
import { FirebaseStorageService } from '../firebase/firebase-storage.service';
import { NewsFileValidationPipe } from './pipes/news-file-validation.pipe';
import { CreateTextNewsDto } from './dto/create-text-news.dto';
import { HttpCache } from '../core/decorators/http-cache.decorator';
import { RolesGuard } from '../core/guards/roles.guard';
import { Roles } from '../core/decorators/roles.decorator';

@Controller('news')
export class NewsController {
  private readonly logger = new Logger(NewsController.name);

  constructor(
    private readonly newsService: NewsService,
    private readonly firebaseStorageService: FirebaseStorageService,
  ) {}

  @Get()
  @HttpCache()
  public async getAll(): Promise<NewsItem[]> {
    this.logger.log('GET /news');
    return this.newsService.getAll();
  }

  /**
   * Returns aggregate news count and view metrics (super_admin only).
   */
  @Get('stats')
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  public async getStats(): Promise<NewsStats> {
    this.logger.log('GET /news/stats');
    return this.newsService.getStats();
  }

  @Get(':id')
  @HttpCache()
  public async getById(@Param('id') id: string): Promise<NewsItem> {
    this.logger.log(`GET /news/${id}`);
    const newsItem = await this.newsService.getById(id);

    if (!newsItem) {
      throw new NotFoundException('News item not found');
    }

    // Increment view count asynchronously
    this.newsService.incrementViewCount(id).catch(error => {
      this.logger.error(`Failed to increment view count: ${error.message}`);
    });

    return newsItem;
  }

  @Post('text')
  public async createTextNews(@Body() createTextNewsDto: CreateTextNewsDto): Promise<TextNewsItem> {
    this.logger.log('POST /news/text');
    return this.newsService.createTextNews(createTextNewsDto);
  }

  @Post('image')
  public async createImageNews(
    @Body() createImageNewsDto: CreateImageNewsDto,
  ): Promise<ImageNewsItem> {
    this.logger.log('POST /news/image');

    // Wir erstellen zunächst einen News-Eintrag ohne Bilder
    return this.newsService.createImageNews(createImageNewsDto);
  }

  @Post('poll')
  public async createPollNews(@Body() createPollNewsDto: CreatePollNewsDto): Promise<PollNewsItem> {
    this.logger.log('POST /news/poll');
    return this.newsService.createPollNews(createPollNewsDto);
  }

  @Patch(':id/poll-vote')
  public async votePoll(
    @Param('id') id: string,
    @Body() voteData: VotePollDto,
  ): Promise<PollNewsItem> {
    this.logger.log(`POST /news/${id}/vote`);
    return this.newsService.votePoll(id, voteData);
  }

  @Patch(':id/react')
  public async postReaction(
    @Param('id') id: string,
    @Body() createReactionDto: CreateReactionDto,
  ): Promise<NewsItem> {
    this.logger.log(`POST /news/${id}/react`);
    return this.newsService.postReaction(id, createReactionDto);
  }

  @Delete(':id')
  public async delete(@Param('id') id: string): Promise<void> {
    this.logger.log(`DELETE /news/${id}`);
    return this.newsService.delete(id);
  }

  @Put(':id')
  public async update(
    @Param('id') id: string,
    @Body() updateData: Partial<NewsItem>,
  ): Promise<NewsItem> {
    this.logger.log(`PUT /news/${id}`);

    // Ensure type cannot be changed
    if (updateData.type) {
      delete updateData.type;
    }

    return this.newsService.update(id, updateData);
  }

  @Patch(':id/images')
  @UseInterceptors(FilesInterceptor('images', 5))
  public async updateNewsImages(
    @Param('id') id: string,
    @UploadedFiles(new NewsFileValidationPipe({ optional: true })) files?: Express.Multer.File[],
  ): Promise<ImageNewsItem> {
    this.logger.log(`PATCH /news/${id}/images`);

    if (!files || files.length === 0) {
      throw new BadRequestException('Keine Dateien hochgeladen');
    }

    // Hole das bestehende News-Item
    const newsItem = await this.newsService.getById(id);

    if (!newsItem) {
      throw new NotFoundException('News-Eintrag nicht gefunden');
    }

    // Stelle sicher, dass es sich um ein Image-News-Item handelt
    if (newsItem.type !== 'image') {
      throw new BadRequestException('Der News-Eintrag ist kein Bild-Eintrag');
    }

    // Upload each new image
    const uploadPromises = files.map(file => {
      const path = `news/images/${Date.now()}-${file.originalname}`;
      return this.firebaseStorageService.uploadFile(file, path);
    });

    const newImageUrls = await Promise.all(uploadPromises);

    // Prüfe, ob bereits Bilder vorhanden sind (nachträgliche Bearbeitung) oder nicht (initialer Upload)
    const existingImageUrls = (newsItem as ImageNewsItem).imageUrls || [];
    const isInitialUpload = existingImageUrls.length === 0;

    // Add new image URLs to existing ones
    const imageUrls = [...existingImageUrls, ...newImageUrls];

    // Stelle sicher, dass die Anzahl der Bilder das Limit nicht überschreitet
    if (imageUrls.length > 5) {
      throw new BadRequestException('Es sind maximal 5 Bilder erlaubt');
    }

    // Aktualisiere die Bilder im News-Item
    // Nur bei nachträglicher Bearbeitung (nicht beim initialen Upload) wird bearbeitet gesetzt
    return this.newsService.update(
      id,
      { imageUrls },
      { skipBearbeitetFlag: isInitialUpload },
    ) as Promise<ImageNewsItem>;
  }
}
