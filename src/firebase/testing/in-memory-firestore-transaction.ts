import { FirestoreRecord } from './in-memory-firestore-value.util';
import { InMemoryFirestoreStore } from './in-memory-firestore-store';
import {
  InMemoryDocumentSnapshot,
  InMemoryFirestoreDocumentReference,
} from './in-memory-firestore-doc';
import { InMemoryFirestoreWriteBatch } from './in-memory-firestore-batch';

/**
 * In-memory implementation of a Firestore Transaction.
 */
export class InMemoryFirestoreTransaction {
  private readonly batch: InMemoryFirestoreWriteBatch;

  constructor(store: InMemoryFirestoreStore) {
    this.batch = new InMemoryFirestoreWriteBatch(store);
  }

  /**
   * Reads a document snapshot within the transaction.
   */
  public async get(
    documentReference: InMemoryFirestoreDocumentReference,
  ): Promise<InMemoryDocumentSnapshot> {
    return documentReference.get();
  }

  /**
   * Buffers a document set operation until the transaction commits.
   */
  public set(
    documentReference: InMemoryFirestoreDocumentReference,
    data: FirestoreRecord,
    options?: { merge?: boolean },
  ): this {
    this.batch.set(documentReference, data, options);
    return this;
  }

  /**
   * Buffers a document update operation until the transaction commits.
   */
  public update(
    documentReference: InMemoryFirestoreDocumentReference,
    data: FirestoreRecord,
  ): this {
    this.batch.update(documentReference, data);
    return this;
  }

  /**
   * Buffers a document delete operation until the transaction commits.
   */
  public delete(documentReference: InMemoryFirestoreDocumentReference): this {
    this.batch.delete(documentReference);
    return this;
  }

  /**
   * Commits all buffered transaction writes atomically.
   */
  public async commit(): Promise<void> {
    await this.batch.commit();
  }
}
