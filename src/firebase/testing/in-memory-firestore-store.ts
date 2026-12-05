import {
  cloneFirestoreRecord,
  FirestoreRecord,
  mergeFirestoreRecords,
  serializeFirestoreValue,
} from './in-memory-firestore-value.util';

/**
 * Internal document store backing {@link InMemoryFirestore}.
 */
export class InMemoryFirestoreStore {
  private documents = new Map<string, FirestoreRecord>();
  private idCounter = 0;
  private queuedFailures: Error[] = [];

  /**
   * Generates the next deterministic document identifier.
   */
  public nextId(): string {
    this.idCounter += 1;
    return `doc-${this.idCounter}`;
  }

  /**
   * Queues a one-shot error to be thrown by the next Firestore operation.
   */
  public failNext(error: Error): void {
    this.queuedFailures.push(error);
  }

  /**
   * Throws and consumes the next queued failure if one is present.
   */
  public throwIfQueuedFailure(): void {
    const nextError = this.queuedFailures.shift();
    if (nextError) {
      throw nextError;
    }
  }

  /**
   * Clears all stored documents, resets deterministic IDs, and clears queued failures.
   */
  public clear(): void {
    this.documents.clear();
    this.idCounter = 0;
    this.queuedFailures = [];
  }

  /**
   * Returns a cloned document payload or `undefined` if the path does not exist.
   */
  public getDocument(documentPath: string): FirestoreRecord | undefined {
    const existing = this.documents.get(documentPath);
    return existing ? cloneFirestoreRecord(existing) : undefined;
  }

  /**
   * Writes a document, either overwriting or recursively merging nested objects.
   */
  public setDocument(documentPath: string, data: FirestoreRecord, merge: boolean): void {
    const serialized = serializeFirestoreValue(data) as FirestoreRecord;
    if (merge) {
      const existing = this.documents.get(documentPath);
      this.documents.set(
        documentPath,
        existing ? mergeFirestoreRecords(existing, serialized) : serialized,
      );
      return;
    }
    this.documents.set(documentPath, serialized);
  }

  /**
   * Updates an existing document or throws if it does not exist.
   */
  public updateDocument(documentPath: string, data: FirestoreRecord): void {
    const existing = this.documents.get(documentPath);
    if (!existing) {
      throw new Error(`NOT_FOUND: Document not found at "${documentPath}".`);
    }
    const serialized = serializeFirestoreValue(data) as FirestoreRecord;
    this.documents.set(documentPath, { ...existing, ...serialized });
  }

  /**
   * Deletes a document at the given path without removing subcollection documents.
   */
  public deleteDocument(documentPath: string): void {
    this.documents.delete(documentPath);
  }

  /**
   * Lists direct child documents belonging to a collection path (excluding deeper subcollections).
   */
  public listCollectionDocuments(
    collectionPath: string,
  ): Array<{ id: string; data: FirestoreRecord }> {
    const prefix = `${collectionPath}/`;
    const entries: Array<{ id: string; data: FirestoreRecord }> = [];
    for (const [path, data] of this.documents.entries()) {
      if (!path.startsWith(prefix)) {
        continue;
      }
      const remainder = path.slice(prefix.length);
      if (remainder.includes('/')) {
        continue;
      }
      entries.push({ id: remainder, data: cloneFirestoreRecord(data) });
    }
    return entries;
  }

  /**
   * Runs a synchronous mutation block atomically, restoring the prior snapshot if it throws.
   */
  public runAtomic(action: () => void): void {
    const snapshot = new Map<string, FirestoreRecord>();
    for (const [path, data] of this.documents.entries()) {
      snapshot.set(path, cloneFirestoreRecord(data));
    }
    try {
      action();
    } catch (error) {
      this.documents = snapshot;
      throw error;
    }
  }
}
