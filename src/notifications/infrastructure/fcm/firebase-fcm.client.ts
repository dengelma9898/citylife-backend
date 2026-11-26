import { Injectable } from '@nestjs/common';
import { getMessaging, Message } from 'firebase-admin/messaging';
import { FcmClient } from './fcm-client.interface';

@Injectable()
export class FirebaseFcmClient implements FcmClient {
  async send(message: Message): Promise<string> {
    return getMessaging().send(message);
  }
}
