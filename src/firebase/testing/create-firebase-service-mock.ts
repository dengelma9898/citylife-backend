import { Firestore } from 'firebase-admin/firestore';
import { FirebaseService } from '../firebase.service';
import { InMemoryFirestore } from './in-memory-firestore';

/**
 * Creates a lightweight `FirebaseService` test double backed by {@link InMemoryFirestore}.
 */
export const createFirebaseServiceMock = (
  firestore: InMemoryFirestore,
): Pick<FirebaseService, 'getFirestore'> => ({
  getFirestore: (): Firestore => firestore.asFirestore(),
});
