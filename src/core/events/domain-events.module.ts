import { Global, Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { DomainEventBus } from './domain-event-bus.service';

/**
 * Global, dependency-free module exposing the typed in-process `DomainEventBus`.
 * Kept separate from `CoreModule` so feature modules never pull `UsersModule` transitively.
 */
@Global()
@Module({
  imports: [
    EventEmitterModule.forRoot({
      wildcard: false,
    }),
  ],
  providers: [DomainEventBus],
  exports: [DomainEventBus],
})
export class DomainEventsModule {}
