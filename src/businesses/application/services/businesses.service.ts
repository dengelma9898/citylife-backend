import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  Business,
  BusinessAddress,
  BusinessContact,
  BusinessCustomer,
} from '../../interfaces/business.interface';
import { BusinessStats } from '../../interfaces/business-stats.interface';
import { CreateBusinessDto } from '../../dto/create-business.dto';
import { BusinessCustomerDto } from '../../dto/business-customer.dto';
import { BusinessStatus } from '../../domain/enums/business-status.enum';
import { BusinessCategoriesService } from '../../../business-categories/application/services/business-categories.service';
import { KeywordsService } from '../../../keywords/keywords.service';
import { EventsService } from '../../../events/events.service';
import { DateTimeUtils } from '../../../utils/date-time.utils';
import { NotificationService } from '../../../notifications/application/services/notification.service';
import { DomainEventBus } from '../../../core/events/domain-event-bus.service';
import { DomainEvent } from '../../../core/events/domain-event.enum';
import { FirebaseService } from '../../../firebase/firebase.service';
import { removeUndefined } from '../../../firebase/firebase-mapper.util';

@Injectable()
export class BusinessesService {
  private readonly logger = new Logger(BusinessesService.name);
  private readonly collection = 'businesses';

  constructor(
    private readonly firebaseService: FirebaseService,
    private readonly businessCategoriesService: BusinessCategoriesService,
    private readonly keywordsService: KeywordsService,
    private readonly eventsService: EventsService,
    private readonly notificationService: NotificationService,
    private readonly domainEventBus: DomainEventBus,
  ) {}

  private toPlainObject(business: Business): Omit<Business, 'id'> {
    const plainObject = removeUndefined({ ...business });
    delete (plainObject as { id?: string }).id;
    if (plainObject.logoUrl === null || plainObject.logoUrl === undefined) {
      plainObject.logoUrl = '';
    }
    return plainObject;
  }

  private toBusiness(data: Record<string, unknown>, id: string): Business {
    return {
      id,
      name: data.name as string,
      contact: data.contact as BusinessContact,
      address: data.address as BusinessAddress,
      categoryIds: (data.categoryIds as string[]) || [],
      keywordIds: (data.keywordIds as string[]) || [],
      eventIds: data.eventIds as string[] | undefined,
      description: data.description as string,
      logoUrl: data.logoUrl === null || data.logoUrl === undefined ? '' : (data.logoUrl as string),
      imageUrls: data.imageUrls as string[] | undefined,
      openingHours: data.openingHours as Business['openingHours'],
      detailedOpeningHours: data.detailedOpeningHours as Business['detailedOpeningHours'],
      createdAt: data.createdAt as string,
      updatedAt: data.updatedAt as string,
      isDeleted: (data.isDeleted as boolean) ?? false,
      status: data.status as BusinessStatus,
      benefit: data.benefit as string,
      previousBenefits: data.previousBenefits as string[] | undefined,
      customers: (data.customers as BusinessCustomer[]) || [],
      hasAccount: data.hasAccount as boolean,
      isPromoted: data.isPromoted as boolean | undefined,
      nuernbergspotsReview: data.nuernbergspotsReview as Business['nuernbergspotsReview'],
    };
  }

  private async findAllFromFirestore(): Promise<Business[]> {
    const db = this.firebaseService.getFirestore();
    const snapshot = await db.collection(this.collection).get();
    return snapshot.docs.map(doc => this.toBusiness(doc.data() as Record<string, unknown>, doc.id));
  }

  private async findByIdFromFirestore(id: string): Promise<Business | null> {
    const db = this.firebaseService.getFirestore();
    const doc = await db.collection(this.collection).doc(id).get();
    if (!doc.exists) {
      return null;
    }
    return this.toBusiness(doc.data() as Record<string, unknown>, doc.id);
  }

  private async createInFirestore(business: Business): Promise<Business> {
    const db = this.firebaseService.getFirestore();
    const docRef = await db.collection(this.collection).add(this.toPlainObject(business));
    return { ...business, id: docRef.id };
  }

  private async updateInFirestore(id: string, business: Business): Promise<Business> {
    const db = this.firebaseService.getFirestore();
    const docRef = db.collection(this.collection).doc(id);
    const doc = await docRef.get();
    if (!doc.exists) {
      throw new NotFoundException('Business not found');
    }
    await docRef.update(this.toPlainObject(business));
    return { ...business, id };
  }

  private async deleteFromFirestore(id: string): Promise<void> {
    const db = this.firebaseService.getFirestore();
    const docRef = db.collection(this.collection).doc(id);
    const doc = await docRef.get();
    if (!doc.exists) {
      throw new NotFoundException('Business not found');
    }
    await docRef.delete();
  }

  public async getAll(): Promise<Business[]> {
    this.logger.debug('Getting all businesses');
    return this.findAllFromFirestore();
  }

  public async getById(id: string): Promise<Business | null> {
    this.logger.debug(`Getting business ${id}`);
    return this.findByIdFromFirestore(id);
  }

  public async getByIds(ids: string[]): Promise<Business[]> {
    if (!ids || ids.length === 0) {
      return [];
    }
    const uniqueIds = [...new Set(ids)];
    const db = this.firebaseService.getFirestore();
    const chunks = this.chunkArray(uniqueIds, 30);
    const results = await Promise.all(
      chunks.map(async chunk => {
        const snapshot = await db.collection(this.collection).where('__name__', 'in', chunk).get();
        return snapshot.docs.map(doc =>
          this.toBusiness(doc.data() as Record<string, unknown>, doc.id),
        );
      }),
    );
    return results.flat();
  }

  private chunkArray<T>(array: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += size) {
      chunks.push(array.slice(i, i + size));
    }
    return chunks;
  }

  public async create(data: CreateBusinessDto): Promise<Business> {
    this.logger.debug('Creating new business');
    const initialStatus = data.isAdmin ? BusinessStatus.ACTIVE : BusinessStatus.PENDING;
    this.logger.debug(`Initial status will be: ${initialStatus} (isAdmin: ${data.isAdmin})`);
    const now = new Date().toISOString();
    const business: Business = {
      id: randomUUID(),
      name: data.name,
      contact: data.contact,
      address: data.address,
      categoryIds: data.categoryIds,
      keywordIds: data.keywordIds || [],
      description: data.description,
      openingHours: data.openingHours,
      detailedOpeningHours: data.detailedOpeningHours,
      benefit: data.benefit,
      hasAccount: data.hasAccount,
      isPromoted: data.isPromoted || false,
      status: initialStatus,
      logoUrl: '',
      createdAt: now,
      updatedAt: now,
      isDeleted: false,
      customers: [],
      previousBenefits: [],
    };
    const createdBusiness = await this.createInFirestore(business);
    this.logger.debug(
      `Created business ${createdBusiness.id} with status ${createdBusiness.status}`,
    );
    if (createdBusiness.status === BusinessStatus.ACTIVE) {
      this.logger.log(
        `Business ${createdBusiness.id} created with ACTIVE status. Sending notification.`,
      );
      await this.sendNewBusinessNotification(createdBusiness);
    } else {
      this.logger.debug(
        `Business ${createdBusiness.id} created with status ${createdBusiness.status}. No notification sent.`,
      );
    }
    return createdBusiness;
  }

  public async update(id: string, data: Partial<Business>): Promise<Business> {
    this.logger.debug(`Updating business ${id} with data: ${JSON.stringify(data)}`);
    const existingBusiness = await this.findByIdFromFirestore(id);
    if (!existingBusiness) {
      this.logger.warn(`Business ${id} not found`);
      throw new NotFoundException('Business not found');
    }
    this.logger.debug(
      `Existing business ${id} status: ${existingBusiness.status}, new status: ${data.status}`,
    );
    const previousStatus = existingBusiness.status;
    const newStatus = data.status;
    const isStatusChangeToActive =
      previousStatus === BusinessStatus.PENDING && newStatus === BusinessStatus.ACTIVE;
    if (isStatusChangeToActive) {
      this.logger.log(
        `Status change detected: PENDING -> ACTIVE for business ${id}. Will send notification after update.`,
      );
    }
    if (data.benefit !== undefined && data.benefit !== existingBusiness.benefit) {
      this.logger.debug(`Updating benefit for business ${id}`);
      const updatedPreviousBenefits = [
        ...(existingBusiness.previousBenefits || []),
        existingBusiness.benefit,
      ];
      const limitedPreviousBenefits = updatedPreviousBenefits.slice(-5);
      const updatedBusiness: Business = {
        ...existingBusiness,
        ...data,
        previousBenefits: limitedPreviousBenefits,
        updatedAt: new Date().toISOString(),
      };
      const savedBusiness = await this.updateInFirestore(id, updatedBusiness);
      if (isStatusChangeToActive) {
        this.logger.log(`Sending notification for business ${id} after status change`);
        await this.sendNewBusinessNotification(savedBusiness);
      }
      return savedBusiness;
    }
    const updatedBusiness: Business = {
      ...existingBusiness,
      ...data,
      updatedAt: new Date().toISOString(),
    };
    const savedBusiness = await this.updateInFirestore(id, updatedBusiness);
    if (isStatusChangeToActive) {
      this.logger.log(`Sending notification for business ${id} after status change`);
      await this.sendNewBusinessNotification(savedBusiness);
    }
    return savedBusiness;
  }

  public async delete(id: string): Promise<void> {
    this.logger.debug(`Deleting business ${id}`);
    return this.deleteFromFirestore(id);
  }

  public async updateStatus(id: string, status: BusinessStatus): Promise<Business> {
    this.logger.debug(`Updating business status ${id} to ${status}`);
    const existingBusiness = await this.findByIdFromFirestore(id);
    if (!existingBusiness) {
      this.logger.warn(`Business ${id} not found`);
      throw new NotFoundException('Business not found');
    }
    const previousStatus = existingBusiness.status;
    this.logger.debug(`Previous status: ${previousStatus}, new status: ${status}`);
    const updatedBusiness: Business = {
      ...existingBusiness,
      status,
      updatedAt: new Date().toISOString(),
    };
    const savedBusiness = await this.updateInFirestore(id, updatedBusiness);
    if (previousStatus === BusinessStatus.PENDING && status === BusinessStatus.ACTIVE) {
      this.logger.log(
        `Status change detected: PENDING -> ACTIVE for business ${id}. Sending notifications.`,
      );
      await this.sendNewBusinessNotification(savedBusiness);
      await this.sendBusinessActivatedNotification(savedBusiness);
    } else {
      this.logger.debug(
        `Status change from ${previousStatus} to ${status} does not trigger notification.`,
      );
    }
    return savedBusiness;
  }

  public async addCustomerScan(
    businessId: string,
    scanData: BusinessCustomerDto,
  ): Promise<Business> {
    this.logger.debug(`Adding customer scan to business ${businessId}`);
    const existingBusiness = await this.findByIdFromFirestore(businessId);
    if (!existingBusiness) {
      throw new NotFoundException('Business not found');
    }
    const customer: BusinessCustomer = {
      customerId: scanData.customerId,
      scannedAt: DateTimeUtils.getBerlinTime(),
      price: scanData.price,
      numberOfPeople: scanData.numberOfPeople,
      additionalInfo: scanData.additionalInfo,
      benefit: existingBusiness.benefit,
    };
    const updatedBusiness: Business = {
      ...existingBusiness,
      customers: [...existingBusiness.customers, customer],
      updatedAt: new Date().toISOString(),
    };
    const savedBusiness = await this.updateInFirestore(businessId, updatedBusiness);
    await this.domainEventBus.publish(DomainEvent.PASS_SCANNED, {
      businessId,
      businessName: existingBusiness.name,
      customerId: customer.customerId,
      userId: scanData.userId,
      scannedAt: customer.scannedAt,
      benefit: customer.benefit,
      price: customer.price,
      numberOfPeople: customer.numberOfPeople,
      additionalInfo: customer.additionalInfo,
    });
    return savedBusiness;
  }

  public async updateBenefit(id: string, benefit: string): Promise<Business> {
    this.logger.debug(`Updating business benefit ${id}`);
    const existingBusiness = await this.findByIdFromFirestore(id);
    if (!existingBusiness) {
      throw new NotFoundException('Business not found');
    }
    const updatedPreviousBenefits = [
      ...(existingBusiness.previousBenefits || []),
      existingBusiness.benefit,
    ];
    const limitedPreviousBenefits = updatedPreviousBenefits.slice(-5);
    const updatedBusiness: Business = {
      ...existingBusiness,
      benefit,
      previousBenefits: limitedPreviousBenefits,
      updatedAt: new Date().toISOString(),
    };
    return this.updateInFirestore(id, updatedBusiness);
  }

  /**
   * Counts businesses matching the given status and account flag via Firestore aggregation.
   */
  public async countByStatus(filter: {
    hasAccount: boolean;
    status: BusinessStatus;
  }): Promise<number> {
    this.logger.debug(
      `Counting businesses with status ${filter.status} and hasAccount ${filter.hasAccount}`,
    );
    const db = this.firebaseService.getFirestore();
    const snapshot = await db
      .collection(this.collection)
      .where('status', '==', filter.status)
      .where('hasAccount', '==', filter.hasAccount)
      .count()
      .get();
    return snapshot.data().count;
  }

  /**
   * Returns aggregate business counts by status and account flag.
   */
  public async getStats(): Promise<BusinessStats> {
    this.logger.debug('Getting business statistics');
    const collection = this.firebaseService.getFirestore().collection(this.collection);
    const [total, active, pending, inactive, withAccount] = await Promise.all([
      collection.count().get(),
      collection.where('status', '==', BusinessStatus.ACTIVE).count().get(),
      collection.where('status', '==', BusinessStatus.PENDING).count().get(),
      collection.where('status', '==', BusinessStatus.INACTIVE).count().get(),
      collection.where('hasAccount', '==', true).count().get(),
    ]);
    return {
      total: total.data().count,
      active: active.data().count,
      pending: pending.data().count,
      inactive: inactive.data().count,
      withAccount: withAccount.data().count,
    };
  }

  public async updateHasAccount(id: string, hasAccount: boolean): Promise<Business> {
    this.logger.debug(`Updating business hasAccount status ${id} to ${hasAccount}`);
    const existingBusiness = await this.findByIdFromFirestore(id);
    if (!existingBusiness) {
      throw new NotFoundException('Business not found');
    }
    const updatedBusiness: Business = {
      ...existingBusiness,
      hasAccount,
      updatedAt: new Date().toISOString(),
    };
    return this.updateInFirestore(id, updatedBusiness);
  }

  private async sendNewBusinessNotification(business: Business): Promise<void> {
    await this.notificationService.broadcastToUsers('newBusinesses', {
      title: 'Neuer Partner verfügbar',
      body: `${business.name} ist jetzt verfügbar`,
      data: {
        type: 'NEW_BUSINESS',
        businessId: business.id,
        businessName: business.name,
      },
    });
  }

  private async sendBusinessActivatedNotification(business: Business): Promise<void> {
    await this.notificationService.broadcastToBusinessUsers(
      'businessActivated',
      {
        title: 'Dein Business ist jetzt aktiv',
        body: `${business.name} wurde freigeschaltet und ist jetzt sichtbar`,
        data: {
          type: 'BUSINESS_ACTIVATED',
          businessId: business.id,
          businessName: business.name,
          previousStatus: 'PENDING',
          newStatus: 'ACTIVE',
        },
      },
      user => Boolean(user.businessIds && user.businessIds.includes(business.id)),
    );
  }
}
