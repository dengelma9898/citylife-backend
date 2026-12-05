import { Firestore } from 'firebase-admin/firestore';
import { FirestoreRecord } from './in-memory-firestore-value.util';
import { InMemoryFirestoreStore } from './in-memory-firestore-store';
import { InMemoryFirestoreCollectionReference } from './in-memory-firestore-collection';
import { InMemoryFirestoreWriteBatch } from './in-memory-firestore-batch';
import { InMemoryFirestoreTransaction } from './in-memory-firestore-transaction';

/**
 * Lightweight in-memory Firestore fake for unit tests.
 */
export class InMemoryFirestore {
  private readonly store = new InMemoryFirestoreStore();

  /**
   * Returns a top-level collection reference.
   */
  public collection(collectionPath: string): InMemoryFirestoreCollectionReference {
    return new InMemoryFirestoreCollectionReference(this.store, collectionPath);
  }

  /**
   * Creates an atomic write batch.
   */
  public batch(): InMemoryFirestoreWriteBatch {
    return new InMemoryFirestoreWriteBatch(this.store);
  }

  /**
   * Executes a transaction callback and commits its buffered writes atomically on success.
   */
  public async runTransaction<T>(
    updateFunction: (transaction: InMemoryFirestoreTransaction) => Promise<T>,
  ): Promise<T> {
    this.store.throwIfQueuedFailure();
    const transaction = new InMemoryFirestoreTransaction(this.store);
    const result = await updateFunction(transaction);
    await transaction.commit();
    return result;
  }

  /**
   * Seeds multiple documents into a collection or subcollection path.
   */
  public seed(collectionPath: string, documentsById: Record<string, FirestoreRecord>): void {
    for (const [id, data] of Object.entries(documentsById)) {
      this.store.setDocument(`${collectionPath}/${id}`, data, false);
    }
  }

  /**
   * Seeds a single document at a full document path.
   */
  public seedDoc(documentPath: string, data: FirestoreRecord): void {
    this.store.setDocument(documentPath, data, false);
  }

  /**
   * Returns a cloned copy of the document at `documentPath`, or `undefined` if missing.
   */
  public getDoc(documentPath: string): FirestoreRecord | undefined {
    return this.store.getDocument(documentPath);
  }

  /**
   * Returns all direct documents in `collectionPath` keyed by document ID.
   */
  public getCollection(collectionPath: string): Record<string, FirestoreRecord> {
    const result: Record<string, FirestoreRecord> = {};
    for (const entry of this.store.listCollectionDocuments(collectionPath)) {
      result[entry.id] = entry.data;
    }
    return result;
  }

  /**
   * Clears all stored documents, resets deterministic IDs, and clears queued failures.
   */
  public clear(): void {
    this.store.clear();
  }

  /**
   * Queues a one-shot error to be thrown by the next Firestore operation.
   */
  public failNext(error: Error): void {
    this.store.failNext(error);
  }

  /**
   * Returns this instance typed as a Firebase Admin {@link Firestore}.
   */
  public asFirestore(): Firestore {
    return this as unknown as Firestore;
  }
}
