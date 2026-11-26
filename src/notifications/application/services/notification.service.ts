import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { NotificationPayload } from '../../domain/interfaces/notification-payload.interface';
import { UsersService } from '../../../users/users.service';
import {
  FcmToken,
  NotificationPreferences,
  UserProfile,
} from '../../../users/interfaces/user-profile.interface';
import { BusinessUser } from '../../../users/interfaces/business-user.interface';
import { BusinessUserNotificationPreferences } from '../../../users/interfaces/business-user-notification-preferences.interface';
import { mapWithConcurrency } from '../../../core/utils/concurrency.util';
import { FCM_CLIENT, FcmClient } from '../../infrastructure/fcm/fcm-client.interface';

export const DEFAULT_USER_NOTIFICATION_PREFERENCES: Record<
  keyof NotificationPreferences,
  boolean
> = {
  directMessages: false,
  newBusinesses: false,
  directChatRequests: false,
  contactRequestResponses: true,
  newEvents: true,
  eventUpdates: true,
  newJobOffers: false,
  newNews: false,
  newSurveys: false,
  newKidsSpots: false,
  easterEggHuntWinner: false,
};

export const DEFAULT_BUSINESS_NOTIFICATION_PREFERENCES: Record<
  keyof BusinessUserNotificationPreferences,
  boolean
> = {
  businessActivated: false,
  businessContactRequestResponses: false,
  businessStatusChanged: false,
  eventInteractions: false,
  businessReviews: false,
  businessPerformanceSummary: false,
};

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);
  private readonly FCM_SEND_CONCURRENCY = 25;
  private readonly USER_SEND_CONCURRENCY = 15;

  constructor(
    @Inject(forwardRef(() => UsersService))
    private readonly usersService: UsersService,
    @Inject(FCM_CLIENT)
    private readonly fcmClient: FcmClient,
  ) {}

  async notifyUser(
    userId: string,
    preference: keyof NotificationPreferences,
    payload: NotificationPayload,
  ): Promise<void> {
    try {
      const userProfile = await this.usersService.getUserProfile(userId);
      if (!userProfile) {
        this.logger.warn(`[NOTIFICATION] User profile not found for user ${userId}`);
        return;
      }
      if (!this.isUserPreferenceEnabled(userProfile.notificationPreferences, preference)) {
        this.logger.debug(`[NOTIFICATION] User ${userId} has ${preference} disabled`);
        return;
      }
      await this.deliverToTokens(userId, userProfile.fcmTokens || [], payload);
    } catch (error: any) {
      this.logger.error(
        `[NOTIFICATION] Error notifying user ${userId} (${preference}): ${error.message}`,
        error.stack,
      );
    }
  }

  async notifyBusinessUser(
    userId: string,
    preference: keyof BusinessUserNotificationPreferences,
    payload: NotificationPayload,
  ): Promise<void> {
    try {
      const businessUser = await this.usersService.getBusinessUser(userId);
      if (!businessUser) {
        this.logger.warn(`[NOTIFICATION] Business user not found for user ${userId}`);
        return;
      }
      if (!this.isBusinessPreferenceEnabled(businessUser.notificationPreferences, preference)) {
        this.logger.debug(`[NOTIFICATION] Business user ${userId} has ${preference} disabled`);
        return;
      }
      await this.deliverToTokens(userId, businessUser.fcmTokens || [], payload);
    } catch (error: any) {
      this.logger.error(
        `[NOTIFICATION] Error notifying business user ${userId} (${preference}): ${error.message}`,
        error.stack,
      );
    }
  }

  async broadcastToUsers(
    preference: keyof NotificationPreferences,
    payload: NotificationPayload,
    filter?: (entry: { id: string; profile: UserProfile }) => boolean,
  ): Promise<void> {
    try {
      this.logger.log(`[NOTIFICATION] Starting user broadcast for ${preference}`);
      const allUsers = await this.usersService.getAllUserProfilesWithIds();
      if (!Array.isArray(allUsers)) {
        this.logger.warn(
          `[NOTIFICATION] getAllUserProfilesWithIds returned invalid data for ${preference}`,
        );
        return;
      }
      const recipients = allUsers.filter(entry => {
        if (filter && !filter(entry)) {
          return false;
        }
        return this.isUserPreferenceEnabled(entry.profile.notificationPreferences, preference);
      });
      if (recipients.length === 0) {
        this.logger.warn(`[NOTIFICATION] No users to notify for ${preference}`);
        return;
      }
      await mapWithConcurrency(recipients, this.USER_SEND_CONCURRENCY, ({ id, profile }) =>
        this.deliverToTokens(id, profile.fcmTokens || [], payload),
      );
      this.logger.log(
        `[NOTIFICATION] Completed user broadcast for ${preference}. Targeted ${recipients.length} users.`,
      );
    } catch (error: any) {
      this.logger.error(
        `[NOTIFICATION] Error broadcasting to users (${preference}): ${error.message}`,
        error.stack,
      );
    }
  }

  async broadcastToBusinessUsers(
    preference: keyof BusinessUserNotificationPreferences,
    payload: NotificationPayload,
    filter?: (user: BusinessUser) => boolean,
  ): Promise<void> {
    try {
      this.logger.log(`[NOTIFICATION] Starting business user broadcast for ${preference}`);
      const allBusinessUsers = await this.usersService.getAllBusinessUsers();
      if (!Array.isArray(allBusinessUsers)) {
        this.logger.warn(
          `[NOTIFICATION] getAllBusinessUsers returned invalid data for ${preference}`,
        );
        return;
      }
      const recipients = allBusinessUsers.filter(user => {
        if (filter && !filter(user)) {
          return false;
        }
        return this.isBusinessPreferenceEnabled(user.notificationPreferences, preference);
      });
      if (recipients.length === 0) {
        this.logger.warn(`[NOTIFICATION] No business users to notify for ${preference}`);
        return;
      }
      await mapWithConcurrency(recipients, this.USER_SEND_CONCURRENCY, user =>
        this.deliverToTokens(user.id, user.fcmTokens || [], payload),
      );
      this.logger.log(
        `[NOTIFICATION] Completed business user broadcast for ${preference}. Targeted ${recipients.length} business users.`,
      );
    } catch (error: any) {
      this.logger.error(
        `[NOTIFICATION] Error broadcasting to business users (${preference}): ${error.message}`,
        error.stack,
      );
    }
  }

  private isUserPreferenceEnabled(
    preferences: NotificationPreferences | undefined,
    key: keyof NotificationPreferences,
  ): boolean {
    const value = preferences?.[key];
    return value !== undefined ? value : DEFAULT_USER_NOTIFICATION_PREFERENCES[key];
  }

  private isBusinessPreferenceEnabled(
    preferences: BusinessUserNotificationPreferences | undefined,
    key: keyof BusinessUserNotificationPreferences,
  ): boolean {
    const value = preferences?.[key];
    return value !== undefined ? value : DEFAULT_BUSINESS_NOTIFICATION_PREFERENCES[key];
  }

  private async deliverToTokens(
    userId: string,
    fcmTokens: FcmToken[],
    payload: NotificationPayload,
  ): Promise<void> {
    try {
      if (!fcmTokens || fcmTokens.length === 0) {
        this.logger.warn(`[FCM] No FCM tokens found for user ${userId}`);
        return;
      }
      this.logger.log(`[FCM] Sending notification to user ${userId}`);
      this.logger.debug(`[FCM] Payload: ${JSON.stringify(payload)}`);
      this.logger.debug(`[FCM] Found ${fcmTokens.length} FCM tokens for user ${userId}`);
      const invalidTokens: string[] = [];
      let successCount = 0;
      await mapWithConcurrency(fcmTokens, this.FCM_SEND_CONCURRENCY, async token => {
        try {
          this.logger.debug(
            `[FCM] Sending to device ${token.deviceId} (token: ${token.token.substring(0, 20)}...)`,
          );
          await this.fcmClient.send({
            token: token.token,
            notification: {
              title: payload.title,
              body: payload.body,
            },
            data: payload.data || {},
            apns: {
              payload: {
                aps: {
                  sound: 'default',
                  badge: 1,
                },
              },
            },
            android: {
              priority: 'high',
              notification: {
                sound: 'default',
                channelId: 'direct_messages',
              },
            },
          });
          successCount++;
          this.logger.debug(`[FCM] Notification sent successfully to device ${token.deviceId}`);
        } catch (error: any) {
          this.logger.error(
            `[FCM] Error sending notification to device ${token.deviceId}: ${error.message}`,
            error.stack,
          );
          if (
            error.code === 'messaging/invalid-registration-token' ||
            error.code === 'messaging/registration-token-not-registered'
          ) {
            invalidTokens.push(token.deviceId);
          }
        }
      });
      this.logger.log(
        `[FCM] Completed sending to user ${userId}: ${successCount} successful, ${invalidTokens.length} invalid tokens`,
      );
      if (invalidTokens.length > 0) {
        this.logger.debug(
          `[FCM] Removing ${invalidTokens.length} invalid tokens for user ${userId}`,
        );
        await Promise.all(
          invalidTokens.map(async deviceId => {
            try {
              await this.usersService.removeFcmToken(userId, deviceId);
              this.logger.debug(`[FCM] Removed invalid token ${deviceId} for user ${userId}`);
            } catch (error: any) {
              this.logger.error(
                `[FCM] Error removing invalid token ${deviceId}: ${error.message}`,
              );
            }
          }),
        );
      }
    } catch (error: any) {
      this.logger.error(
        `[FCM] Error sending notification to user ${userId}: ${error.message}`,
        error.stack,
      );
    }
  }
}
