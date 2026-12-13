import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DomainEvent } from '../core/events/domain-event.enum';
import { PassScannedEvent } from '../core/events/domain-events.interface';
import { PassStatsService } from './pass-stats.service';

/**
 * Listens for `pass.scanned` domain events and delegates scan recording to `PassStatsService`.
 */
@Injectable()
export class PassScanEventsListener {
  constructor(private readonly passStatsService: PassStatsService) {}

  /**
   * Handles a City Pass scan event by persisting the idempotent user pass scan record.
   */
  @OnEvent(DomainEvent.PASS_SCANNED, { suppressErrors: false })
  public async handlePassScanned(event: PassScannedEvent): Promise<void> {
    await this.passStatsService.recordScanFromEvent(event);
  }
}
