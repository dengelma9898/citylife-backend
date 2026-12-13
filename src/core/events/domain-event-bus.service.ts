import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DomainEvent } from './domain-event.enum';
import { DomainEventMap } from './domain-events.interface';

type ListenerCallback<Payload> = (payload: Payload) => unknown;

/**
 * Typed publish seam for in-process domain events.
 * Awaits all listeners registered for an event while isolating every listener
 * against synchronous throws and rejected promises so primary HTTP writes never fail.
 */
@Injectable()
export class DomainEventBus {
  private readonly logger = new Logger(DomainEventBus.name);

  constructor(private readonly eventEmitter: EventEmitter2) {}

  /**
   * Publishes a domain event and awaits all registered listeners with per-listener error isolation.
   */
  public async publish<K extends DomainEvent>(event: K, payload: DomainEventMap[K]): Promise<void> {
    const listeners = this.eventEmitter.listeners(event) as ListenerCallback<DomainEventMap[K]>[];
    if (listeners.length === 0) {
      this.logger.debug(`No listeners registered for domain event "${event}"`);
      return;
    }
    this.logger.debug(`Publishing domain event "${event}" to ${listeners.length} listener(s)`);
    await Promise.allSettled(
      listeners.map((listener, index) =>
        this.invokeListenerSafely(event, listener, index, payload),
      ),
    );
  }

  private async invokeListenerSafely<K extends DomainEvent>(
    event: K,
    listener: ListenerCallback<DomainEventMap[K]>,
    index: number,
    payload: DomainEventMap[K],
  ): Promise<void> {
    const listenerName = listener.name || `listener#${index}`;
    try {
      await listener(payload);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const stack = error instanceof Error ? error.stack : undefined;
      this.logger.error(
        `Domain event listener "${listenerName}" failed for "${event}": ${message}`,
        stack,
      );
    }
  }
}
