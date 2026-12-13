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
  @OnEvent(DomainEvent.EVENT_CATEGORY_CHANGED, { suppressErrors: false })
  @OnEvent(DomainEvent.BUSINESS_CATEGORY_CHANGED, { suppressErrors: false })
  @OnEvent(DomainEvent.KEYWORD_CHANGED, { suppressErrors: false })
  @OnEvent(DomainEvent.DOWNTIME_CHANGED, { suppressErrors: false })
  @OnEvent(DomainEvent.APP_VERSION_CHANGED, { suppressErrors: false })
  @OnEvent(DomainEvent.FEATURE_FLAG_CHANGED, { suppressErrors: false })
  public async handleReferenceDataChanged(): Promise<void> {
    await this.bootstrapService.invalidatePublicCache();
  }
}
