import {
  Injectable,
  Inject,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { AggregateField } from 'firebase-admin/firestore';
import { getDefaultCacheTtlMs } from '../core/cache/cache.config';
import { Event, DailyTimeSlot } from './interfaces/event.interface';
import { EventStats } from './interfaces/event-stats.interface';
import { CreateEventDto } from './dto/create-event.dto';
import { EventsCountQueryDto, EventsListQueryDto } from './dto/events-list-query.dto';
import { EventsCountResponse, EventsListResponse } from './dto/events-list-response.dto';
import { FirebaseService } from '../firebase/firebase.service';
import { DateTimeUtils } from '../utils/date-time.utils';
import { NotificationService } from '../notifications/application/services/notification.service';
import { EventStatus } from './enums/event-status.enum';
import { EventCategoriesService } from '../event-categories/services/event-categories.service';
import {
  BulkUpdateEventCategoryItemResult,
  BulkUpdateEventCategoryResult,
} from './dto/bulk-update-event-category-result.dto';
import { removeUndefined } from '../firebase/firebase-mapper.util';
import { buildMonthOptions } from './utils/event-list-date.util';
import {
  EventListFilterParams,
  filterEvents,
  filterEventsByApproval,
  isPubliclyVisibleStatus,
  requiresModerationAccess,
} from './utils/event-list-filter.util';
import { paginateEvents, sortEvents } from './utils/event-list-sort.util';
import { eventsToCsv } from './utils/events-export.util';

const EVENT_STATS_AGGREGATE_SPEC = {
  total: AggregateField.count(),
  totalFavorites: AggregateField.sum('favoriteCount'),
  averageFavorites: AggregateField.average('favoriteCount'),
};

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);
  private readonly collection = 'events';
  private readonly listCacheKey = 'events:list:all';
  private readonly cacheTtl = getDefaultCacheTtlMs();

  constructor(
    private readonly firebaseService: FirebaseService,
    private readonly notificationService: NotificationService,
    private readonly eventCategoriesService: EventCategoriesService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  private convertDateRangeToDailyTimeSlots(
    startDate: string | undefined,
    endDate: string | undefined,
    dailyTimeSlots: DailyTimeSlot[],
  ): DailyTimeSlot[] {
    if (dailyTimeSlots?.length > 0) return dailyTimeSlots;

    // Wenn startDate oder endDate fehlen, gib leeres Array zurück
    if (!startDate || !endDate) {
      this.logger.warn('startDate or endDate is missing, returning empty dailyTimeSlots');
      return [];
    }

    const start = new Date(startDate);
    const end = new Date(endDate);
    const timeSlots: DailyTimeSlot[] = [];

    const startTime = startDate.split('T')[1]?.substring(0, 5) || '00:00';
    const endTime = endDate.split('T')[1]?.substring(0, 5) || '23:59';

    for (
      let currentDate = new Date(start);
      currentDate <= end;
      currentDate.setDate(currentDate.getDate() + 1)
    ) {
      const dateString = currentDate.toISOString().split('T')[0];

      timeSlots.push({
        date: dateString,
        from: startTime,
        to: endTime,
      });
    }

    return timeSlots;
  }

  private mapEventData(id: string, data: Record<string, unknown>): Event {
    const { startDate, endDate, dailyTimeSlots: rawDailyTimeSlots, ...rest } = data;
    const dailyTimeSlots = this.convertDateRangeToDailyTimeSlots(
      startDate as string | undefined,
      endDate as string | undefined,
      rawDailyTimeSlots as DailyTimeSlot[],
    );
    return {
      id,
      ...rest,
      dailyTimeSlots,
    } as Event;
  }

  private async invalidateListCache(): Promise<void> {
    await this.cacheManager.del(this.listCacheKey);
    this.logger.debug('Events list cache invalidated');
  }

  private async loadAllEvents(): Promise<Event[]> {
    const cached = await this.cacheManager.get<Event[]>(this.listCacheKey);
    if (cached) {
      this.logger.debug('Cache hit for events list');
      return cached;
    }
    this.logger.debug('Cache miss for events list, fetching from DB');
    const db = this.firebaseService.getFirestore();
    const snapshot = await db.collection(this.collection).get();
    const events = snapshot.docs.map(doc => this.mapEventData(doc.id, doc.data()));
    await this.cacheManager.set(this.listCacheKey, events, this.cacheTtl);
    return events;
  }

  private assertModerationAccess(approval: string | undefined, isAdmin: boolean): void {
    if (!isAdmin && requiresModerationAccess(approval)) {
      throw new ForbiddenException();
    }
  }

  private toFilterParams(
    query: EventsCountQueryDto | EventsListQueryDto,
    isAdmin: boolean,
  ): EventListFilterParams {
    return {
      q: query.q,
      status: query.status ?? 'all',
      approval: query.approval ?? (isAdmin ? 'all' : 'active'),
      category: query.category ?? 'all',
      date: query.date ?? 'all',
      time: query.time ?? 'all',
      week: query.week,
      month: query.month,
    };
  }

  private async loadScopedEvents(
    query: EventsCountQueryDto | EventsListQueryDto,
    isAdmin: boolean,
  ): Promise<{ allEvents: Event[]; filteredEvents: Event[] }> {
    this.assertModerationAccess(query.approval, isAdmin);
    const allEvents = await this.loadAllEvents();
    const scopedEvents = filterEventsByApproval(allEvents, query.approval, isAdmin);
    const filteredEvents = filterEvents(scopedEvents, this.toFilterParams(query, isAdmin));
    return { allEvents, filteredEvents };
  }

  private buildFacets(events: Event[], isAdmin: boolean): EventsListResponse['facets'] {
    const facets: EventsListResponse['facets'] = {
      monthOptions: buildMonthOptions(events),
    };
    if (isAdmin) {
      facets.pendingCount = events.filter(event => event.status === EventStatus.PENDING).length;
    }
    return facets;
  }

  /**
   * Liefert eine paginierte, gefilterte und sortierte Event-Liste inklusive optionaler Facets.
   */
  public async queryEvents(
    query: EventsListQueryDto,
    isAdmin: boolean,
  ): Promise<EventsListResponse> {
    const { allEvents, filteredEvents } = await this.loadScopedEvents(query, isAdmin);
    const sorted = sortEvents(filteredEvents, query.sort ?? 'startDate', query.order ?? 'desc');
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const { data, ...paginationMeta } = paginateEvents(sorted, page, limit);
    return {
      data,
      meta: { page, limit, ...paginationMeta },
      ...(query.facets ? { facets: this.buildFacets(allEvents, isAdmin) } : {}),
    };
  }

  /**
   * Zählt Events anhand derselben Filter wie `queryEvents`.
   */
  public async countEvents(
    query: EventsCountQueryDto,
    isAdmin: boolean,
  ): Promise<EventsCountResponse> {
    const { filteredEvents } = await this.loadScopedEvents(query, isAdmin);
    return { count: filteredEvents.length };
  }

  /**
   * Liefert aggregierte Event-Kennzahlen (Gesamt, aktiv inkl. Altbestand, ausstehend, Favoriten).
   */
  public async getStats(): Promise<EventStats> {
    this.logger.debug('Getting event statistics');
    const collection = this.firebaseService.getFirestore().collection(this.collection);
    const [aggregateSnapshot, pendingSnapshot] = await Promise.all([
      collection.aggregate(EVENT_STATS_AGGREGATE_SPEC).get(),
      collection.where('status', '==', EventStatus.PENDING).count().get(),
    ]);
    const { total, totalFavorites, averageFavorites } = aggregateSnapshot.data();
    const pending = pendingSnapshot.data().count;
    return {
      total,
      active: Math.max(0, total - pending),
      pending,
      totalFavorites,
      averageFavorites,
    };
  }

  /**
   * Exportiert gefilterte Events (Admin-Scope) absteigend nach Startdatum als CSV.
   */
  public async exportEventsCsv(query: EventsCountQueryDto): Promise<string> {
    const { filteredEvents } = await this.loadScopedEvents(query, true);
    const sortedEvents = sortEvents(filteredEvents, 'startDate', 'desc');
    return eventsToCsv(sortedEvents);
  }

  /**
   * Liefert alle öffentlich sichtbaren Events.
   */
  public async getAll(): Promise<Event[]> {
    try {
      this.logger.debug('Getting all events');
      const events = await this.loadAllEvents();
      return events.filter(event => isPubliclyVisibleStatus(event.status));
    } catch (error) {
      this.logger.error(`Error getting all events: ${error.message}`);
      throw error;
    }
  }

  /**
   * @param includePendingInResult When false, events with status PENDING are hidden (returns null).
   */
  public async getById(
    id: string,
    options: { includePendingInResult?: boolean } = {},
  ): Promise<Event | null> {
    const { includePendingInResult = false } = options;
    try {
      this.logger.debug(`Getting event ${id}`);
      const db = this.firebaseService.getFirestore();
      const doc = await db.collection(this.collection).doc(id).get();
      if (!doc.exists) {
        return null;
      }
      const event = this.mapEventData(doc.id, doc.data());
      if (!includePendingInResult && !isPubliclyVisibleStatus(event.status)) {
        return null;
      }
      return event;
    } catch (error) {
      this.logger.error(`Error getting event ${id}: ${error.message}`);
      throw error;
    }
  }

  /**
   * Liefert alle ausstehenden Events (Status PENDING).
   */
  public async getPendingEvents(): Promise<Event[]> {
    try {
      this.logger.debug('Getting pending events');
      const events = await this.loadAllEvents();
      return events.filter(event => event.status === EventStatus.PENDING);
    } catch (error) {
      this.logger.error(`Error getting pending events: ${error.message}`);
      throw error;
    }
  }

  /**
   * Freigabe: PENDING → ACTIVE und einmalige NEW_EVENT-Benachrichtigung.
   */
  public async approveEvent(id: string): Promise<Event> {
    const event = await this.getById(id, { includePendingInResult: true });
    if (!event) {
      throw new NotFoundException('Event not found');
    }
    if (event.status !== EventStatus.PENDING) {
      throw new BadRequestException('Event is not pending approval');
    }
    await this.update(id, { status: EventStatus.ACTIVE });
    const active = await this.getById(id, { includePendingInResult: true });
    if (!active) {
      throw new NotFoundException('Event not found');
    }
    await this.sendNewEventNotification(active).catch(error => {
      this.logger.error(`Error sending new event notification: ${error.message}`, error.stack);
    });
    return active;
  }

  public async create(data: CreateEventDto, initialStatus: EventStatus): Promise<Event> {
    try {
      this.logger.debug('Creating event');
      const db = this.firebaseService.getFirestore();

      const eventData: Omit<Event, 'id'> = {
        status: initialStatus,
        title: data.title,
        description: data.description,
        location: {
          address: data.address,
          latitude: data.latitude,
          longitude: data.longitude,
        },
        imageUrls: [],
        titleImageUrl: '',
        ticketsNeeded: data.ticketsNeeded || false,
        price: data.price || 0,
        priceString: data.priceString,
        categoryId: data.categoryId,
        contactEmail: data.contactEmail || '',
        contactPhone: data.contactPhone || '',
        website: data.website || '',
        socialMedia: {
          instagram: data.instagram || '',
          facebook: data.facebook || '',
          tiktok: data.tiktok || '',
        },
        isPromoted: data.isPromoted,
        dailyTimeSlots: data.dailyTimeSlots,
        monthYear: data.monthYear,
        createdAt: DateTimeUtils.getBerlinTime(),
        updatedAt: DateTimeUtils.getBerlinTime(),
      };

      const docRef = await db.collection(this.collection).add(removeUndefined(eventData));

      const createdEvent = {
        id: docRef.id,
        ...eventData,
      };

      await this.invalidateListCache();

      if (initialStatus === EventStatus.ACTIVE) {
        await this.sendNewEventNotification(createdEvent).catch(error => {
          this.logger.error(`Error sending new event notification: ${error.message}`, error.stack);
        });
      }

      return createdEvent;
    } catch (error) {
      this.logger.error(`Error creating event: ${error.message}`);
      throw error;
    }
  }

  public async update(id: string, data: Partial<Event>): Promise<Event> {
    try {
      this.logger.debug(`Updating event ${id}`);
      const db = this.firebaseService.getFirestore();
      const doc = await db.collection(this.collection).doc(id).get();

      if (!doc.exists) {
        throw new NotFoundException('Event not found');
      }

      const oldEventData = doc.data();
      const oldEvent = this.mapEventData(doc.id, oldEventData);
      const updateData = {
        ...data,
        updatedAt: DateTimeUtils.getBerlinTime(),
      };
      const cleanUpdateData = removeUndefined(updateData);
      await db.collection(this.collection).doc(id).update(cleanUpdateData);
      // Kein erneutes Lesen nötig: Firestore wendet keine Server-Transformationen an,
      // das verschmolzene Objekt entspricht exakt dem persistierten Zustand.
      const mergedData = { ...oldEventData, ...cleanUpdateData };
      const updatedEvent = this.mapEventData(doc.id, mergedData);
      const shouldNotifyFavorites =
        isPubliclyVisibleStatus(oldEvent.status) && isPubliclyVisibleStatus(updatedEvent.status);
      if (shouldNotifyFavorites) {
        await this.sendEventUpdateNotification(updatedEvent, oldEvent).catch(error => {
          this.logger.error(
            `Error sending event update notification: ${error.message}`,
            error.stack,
          );
        });
      }

      await this.invalidateListCache();

      return updatedEvent;
    } catch (error) {
      this.logger.error(`Error updating event ${id}: ${error.message}`);
      throw error;
    }
  }

  public async delete(id: string): Promise<void> {
    try {
      this.logger.debug(`Deleting event ${id}`);
      const db = this.firebaseService.getFirestore();
      const doc = await db.collection(this.collection).doc(id).get();

      if (!doc.exists) {
        throw new NotFoundException('Event not found');
      }

      await db.collection(this.collection).doc(id).delete();
      await this.invalidateListCache();
    } catch (error) {
      this.logger.error(`Error deleting event ${id}: ${error.message}`);
      throw error;
    }
  }

  public async updateFavoriteCount(eventId: string, increment: boolean): Promise<void> {
    try {
      this.logger.debug(
        `${increment ? 'Incrementing' : 'Decrementing'} favorite count for event ${eventId}`,
      );
      const db = this.firebaseService.getFirestore();
      const eventRef = db.collection(this.collection).doc(eventId);

      await db.runTransaction(async transaction => {
        const eventDoc = await transaction.get(eventRef);

        if (!eventDoc.exists) {
          throw new NotFoundException(`Event with ID ${eventId} not found`);
        }

        const eventData = eventDoc.data();
        const currentCount = eventData.favoriteCount || 0;
        const newCount = increment ? currentCount + 1 : Math.max(0, currentCount - 1);

        transaction.update(eventRef, {
          favoriteCount: newCount,
          updatedAt: DateTimeUtils.getBerlinTime(),
        });
      });
      await this.invalidateListCache();
      this.logger.debug(`Successfully updated favorite count for event ${eventId}`);
    } catch (error) {
      this.logger.error(`Error updating favorite count for event ${eventId}: ${error.message}`);
      throw error;
    }
  }

  /**
   * Sucht nach einem existierenden Event mit gleichem Titel und mindestens einem übereinstimmenden Datum
   * Wird für die Duplikatsprüfung beim CSV-Import verwendet
   *
   * @param title - Titel des Events (wird case-insensitive verglichen)
   * @param dates - Array von Datum-Strings im Format YYYY-MM-DD
   * @returns Gefundenes Event oder null wenn kein Duplikat
   */
  public async findByTitleAndDate(title: string, dates: string[]): Promise<Event | null> {
    try {
      this.logger.debug(`Checking for duplicate: title="${title}", dates=${dates.join(', ')}`);
      const normalizedTitle = title.toLowerCase().trim();
      const allEvents = await this.getAll();
      const duplicate = allEvents.find(event => {
        const eventTitleNormalized = event.title.toLowerCase().trim();
        if (eventTitleNormalized !== normalizedTitle) {
          return false;
        }
        const eventDates = (event.dailyTimeSlots || []).map(slot => slot.date);
        return dates.some(date => eventDates.includes(date));
      });
      if (duplicate) {
        this.logger.debug(`Duplicate found: ${duplicate.id} - ${duplicate.title}`);
      }
      return duplicate || null;
    } catch (error) {
      this.logger.error(`Error checking for duplicate event: ${error.message}`);
      throw error;
    }
  }

  public async getByIds(
    ids: string[],
    options: { includeAllStatuses?: boolean } = {},
  ): Promise<Event[]> {
    const { includeAllStatuses = false } = options;
    try {
      this.logger.debug(`Getting events by IDs: ${ids.join(', ')}`);

      if (!ids || ids.length === 0) {
        return [];
      }

      const eventPromises = ids.map(id =>
        this.getById(id, { includePendingInResult: includeAllStatuses }),
      );
      const events = await Promise.all(eventPromises);

      return events.filter((event): event is Event => event !== null);
    } catch (error) {
      this.logger.error(`Error getting events by IDs: ${error.message}`);
      throw error;
    }
  }

  private async sendNewEventNotification(event: Event): Promise<void> {
    await this.notificationService.broadcastToUsers('newEvents', {
      title: 'Neues Event verfügbar',
      body: `${event.title} - ${event.categoryId}`,
      data: {
        type: 'NEW_EVENT',
        eventId: event.id,
        eventTitle: event.title,
        categoryId: event.categoryId,
      },
    });
  }

  private determineUpdateType(
    oldEvent: Event,
    newEvent: Event,
  ): 'TIME' | 'LOCATION' | 'DESCRIPTION' | 'OTHER' {
    const oldTimeSlots = JSON.stringify(oldEvent.dailyTimeSlots || []);
    const newTimeSlots = JSON.stringify(newEvent.dailyTimeSlots || []);
    if (oldTimeSlots !== newTimeSlots) {
      return 'TIME';
    }
    const oldLocation = JSON.stringify(oldEvent.location);
    const newLocation = JSON.stringify(newEvent.location);
    if (oldLocation !== newLocation) {
      return 'LOCATION';
    }
    if (oldEvent.title !== newEvent.title || oldEvent.description !== newEvent.description) {
      return 'DESCRIPTION';
    }
    return 'OTHER';
  }

  private async sendEventUpdateNotification(event: Event, oldEvent: Event): Promise<void> {
    const updateType = this.determineUpdateType(oldEvent, event);
    await this.notificationService.broadcastToUsers(
      'eventUpdates',
      {
        title: 'Event wurde aktualisiert',
        body: `${event.title} wurde aktualisiert`,
        data: {
          type: 'FAV_EVENT_UPDATE',
          eventId: event.id,
          eventTitle: event.title,
          updateType,
        },
      },
      ({ profile }) => (profile.favoriteEventIds || []).includes(event.id),
    );
  }

  /**
   * Weist mehreren Events dieselbe Kategorie zu (Admin-Bulk-Update).
   */
  public async bulkUpdateCategory(
    eventIds: string[],
    categoryId: string,
  ): Promise<BulkUpdateEventCategoryResult> {
    const category = await this.eventCategoriesService.findOne(categoryId);
    if (!category) {
      throw new BadRequestException('categoryId muss eine gültige Event-Kategorie sein');
    }
    const uniqueEventIds = [...new Set(eventIds)];
    const results: BulkUpdateEventCategoryItemResult[] = [];
    for (const eventId of uniqueEventIds) {
      try {
        const existing = await this.getById(eventId, { includePendingInResult: true });
        if (!existing) {
          results.push({
            eventId,
            success: false,
            message: 'Event not found',
          });
          continue;
        }
        if (existing.categoryId === categoryId) {
          results.push({
            eventId,
            success: true,
            event: existing,
          });
          continue;
        }
        const updated = await this.update(eventId, { categoryId });
        results.push({
          eventId,
          success: true,
          event: updated,
        });
      } catch (error: any) {
        this.logger.error(`Error bulk-updating category for event ${eventId}: ${error.message}`);
        results.push({
          eventId,
          success: false,
          message: error.message ?? 'Unknown error',
        });
      }
    }
    const successful = results.filter(r => r.success).length;
    const failed = results.length - successful;
    this.logger.log(`Bulk category update completed: ${successful} successful, ${failed} failed`);
    return {
      total: results.length,
      successful,
      failed,
      results,
    };
  }
}
