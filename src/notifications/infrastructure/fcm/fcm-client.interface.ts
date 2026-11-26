import { Message } from 'firebase-admin/messaging';

export const FCM_CLIENT = Symbol('FCM_CLIENT');

export interface FcmClient {
  send(message: Message): Promise<string>;
}
