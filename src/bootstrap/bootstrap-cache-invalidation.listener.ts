import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DomainEvent } from '../core/events/domain-event.enum';
import { BootstrapService } from './bootstrap.service';

/**
 * Invalidates cached `BootstrapService` public bundles whenever reference data changes.
 */
@Injectable()
export class BootstrapCacheInvalidationListener {
  constructor(private readonly bootstrapService: BootstrapService) {}

  /**
   * Handles reference-data mutation events by clearing all cached bootstrap public payloads.
   */
  @OnEvent(DomainEvent.EVENT_CATEGORY_CHANGED)
  @OnEvent(DomainEvent.BUSINESS_CATEGORY_CHANGED)
  @OnEvent(DomainEvent.KEYWORD_CHANGED)
  @OnEvent(DomainEvent.DOWNTIME_CHANGED)
  @OnEvent(DomainEvent.APP_VERSION_CHANGED)
  @OnEvent(DomainEvent.FEATURE_FLAG_CHANGED)
  public async handleReferenceDataChanged(): Promise<void> {
    await this.bootstrapService.invalidatePublicCache();
  }
}
