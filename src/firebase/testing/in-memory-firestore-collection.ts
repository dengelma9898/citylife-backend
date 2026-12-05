import { FirestoreRecord } from './in-memory-firestore-value.util';
import { InMemoryFirestoreStore } from './in-memory-firestore-store';
import { InMemoryFirestoreDocumentReference } from './in-memory-firestore-doc';
import { InMemoryFirestoreQuery } from './in-memory-firestore-query';

/**
 * In-memory implementation of a Firestore CollectionReference.
 */
export class InMemoryFirestoreCollectionReference extends InMemoryFirestoreQuery {
  public readonly id: string;

  constructor(store: InMemoryFirestoreStore, path: string) {
    super(store, path);
    const segments = path.split('/');
    this.id = segments[segments.length - 1];
  }

  /**
   * Returns a document reference for the given ID or a new auto-generated ID.
   */
  public doc(documentId?: string): InMemoryFirestoreDocumentReference {
    const resolvedId = documentId ?? this.store.nextId();
    return new InMemoryFirestoreDocumentReference(this.store, this.path, resolvedId);
  }

  /**
   * Adds a new document with a deterministic auto-generated ID.
   */
  public async add(data: FirestoreRecord): Promise<InMemoryFirestoreDocumentReference> {
    const documentReference = this.doc();
    await documentReference.set(data);
    return documentReference;
  }
}
