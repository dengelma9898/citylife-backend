import { FirestoreRecord, serializeFirestoreValue } from './in-memory-firestore-value.util';
import { InMemoryFirestoreStore } from './in-memory-firestore-store';
import { InMemoryFirestoreDocumentReference } from './in-memory-firestore-doc';

type QueuedWrite =
  | { type: 'set'; path: string; data: FirestoreRecord; merge: boolean }
  | { type: 'update'; path: string; data: FirestoreRecord }
  | { type: 'delete'; path: string };

/**
 * In-memory implementation of a Firestore WriteBatch with atomic commit and rollback.
 */
export class InMemoryFirestoreWriteBatch {
  private readonly operations: QueuedWrite[] = [];

  constructor(private readonly store: InMemoryFirestoreStore) {}

  /**
   * Queues a document set operation.
   */
  public set(
    documentReference: InMemoryFirestoreDocumentReference,
    data: FirestoreRecord,
    options?: { merge?: boolean },
  ): this {
    const clonedData = serializeFirestoreValue(data) as FirestoreRecord;
    this.operations.push({
      type: 'set',
      path: documentReference.path,
      data: clonedData,
      merge: Boolean(options?.merge),
    });
    return this;
  }

  /**
   * Queues a document update operation.
   */
  public update(
    documentReference: InMemoryFirestoreDocumentReference,
    data: FirestoreRecord,
  ): this {
    const clonedData = serializeFirestoreValue(data) as FirestoreRecord;
    this.operations.push({ type: 'update', path: documentReference.path, data: clonedData });
    return this;
  }

  /**
   * Queues a document delete operation.
   */
  public delete(documentReference: InMemoryFirestoreDocumentReference): this {
    this.operations.push({ type: 'delete', path: documentReference.path });
    return this;
  }

  /**
   * Applies all queued writes atomically, rolling back on any error.
   */
  public async commit(): Promise<void> {
    this.store.throwIfQueuedFailure();
    this.store.runAtomic(() => {
      for (const operation of this.operations) {
        this.applyOperation(operation);
      }
    });
  }

  private applyOperation(operation: QueuedWrite): void {
    if (operation.type === 'set') {
      this.store.setDocument(operation.path, operation.data, operation.merge);
      return;
    }
    if (operation.type === 'update') {
      this.store.updateDocument(operation.path, operation.data);
      return;
    }
    this.store.deleteDocument(operation.path);
  }
}
