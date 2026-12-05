import { cloneFirestoreRecord, FirestoreRecord } from './in-memory-firestore-value.util';
import { InMemoryFirestoreStore } from './in-memory-firestore-store';
import { InMemoryFirestoreCollectionReference } from './in-memory-firestore-collection';

export interface InMemoryDocumentSnapshot {
  readonly id: string;
  readonly exists: boolean;
  readonly ref: InMemoryFirestoreDocumentReference;
  data(): FirestoreRecord | undefined;
}

/**
 * In-memory implementation of a Firestore DocumentReference.
 */
export class InMemoryFirestoreDocumentReference {
  public readonly id: string;
  public readonly path: string;

  constructor(
    private readonly store: InMemoryFirestoreStore,
    collectionPath: string,
    documentId: string,
  ) {
    this.id = documentId;
    this.path = `${collectionPath}/${documentId}`;
  }

  /**
   * Returns a subcollection reference nested under this document.
   */
  public collection(subcollectionName: string): InMemoryFirestoreCollectionReference {
    return new InMemoryFirestoreCollectionReference(
      this.store,
      `${this.path}/${subcollectionName}`,
    );
  }

  /**
   * Reads the current document snapshot from the in-memory store.
   */
  public async get(): Promise<InMemoryDocumentSnapshot> {
    this.store.throwIfQueuedFailure();
    const record = this.store.getDocument(this.path);
    return {
      id: this.id,
      exists: record !== undefined,
      ref: this,
      data: (): FirestoreRecord | undefined => (record ? cloneFirestoreRecord(record) : undefined),
    };
  }

  /**
   * Writes or merges document data at this reference.
   */
  public async set(data: FirestoreRecord, options?: { merge?: boolean }): Promise<void> {
    this.store.throwIfQueuedFailure();
    this.store.setDocument(this.path, data, Boolean(options?.merge));
  }

  /**
   * Updates fields on an existing document at this reference.
   */
  public async update(data: FirestoreRecord): Promise<void> {
    this.store.throwIfQueuedFailure();
    this.store.updateDocument(this.path, data);
  }

  /**
   * Deletes the document at this reference.
   */
  public async delete(): Promise<void> {
    this.store.throwIfQueuedFailure();
    this.store.deleteDocument(this.path);
  }
}
