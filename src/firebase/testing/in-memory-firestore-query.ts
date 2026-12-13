import { AggregateField } from 'firebase-admin/firestore';
import {
  assertSupportedOperator,
  cloneFirestoreRecord,
  compareFirestoreValues,
  FirestoreRecord,
  matchesWhereClause,
  resolveFieldValue,
} from './in-memory-firestore-value.util';
import { InMemoryFirestoreStore } from './in-memory-firestore-store';
import {
  InMemoryDocumentSnapshot,
  InMemoryFirestoreDocumentReference,
} from './in-memory-firestore-doc';
import { InMemoryAggregateQuery, InMemoryAggregateSpec } from './in-memory-firestore-aggregate';

interface WhereClause {
  readonly field: string;
  readonly operator: string;
  readonly value: unknown;
}

interface OrderByClause {
  readonly field: string;
  readonly direction: 'asc' | 'desc';
}

export interface InMemoryQuerySnapshot {
  readonly docs: InMemoryDocumentSnapshot[];
  readonly empty: boolean;
}

/**
 * In-memory implementation of a Firestore Query supporting where, orderBy, and limit.
 */
export class InMemoryFirestoreQuery {
  constructor(
    protected readonly store: InMemoryFirestoreStore,
    public readonly path: string,
    private readonly whereClauses: readonly WhereClause[] = [],
    private readonly orderByClauses: readonly OrderByClause[] = [],
    private readonly limitCount?: number,
  ) {}

  /**
   * Returns a new query filtered by the given field, operator, and value.
   */
  public where(field: string, operator: string, value: unknown): InMemoryFirestoreQuery {
    assertSupportedOperator(operator);
    return new InMemoryFirestoreQuery(
      this.store,
      this.path,
      [...this.whereClauses, { field, operator, value }],
      this.orderByClauses,
      this.limitCount,
    );
  }

  /**
   * Returns a new query ordered by the given field and direction.
   */
  public orderBy(field: string, direction: 'asc' | 'desc' = 'asc'): InMemoryFirestoreQuery {
    return new InMemoryFirestoreQuery(
      this.store,
      this.path,
      this.whereClauses,
      [...this.orderByClauses, { field, direction }],
      this.limitCount,
    );
  }

  /**
   * Returns a new query capped to at most `count` results.
   */
  public limit(count: number): InMemoryFirestoreQuery {
    return new InMemoryFirestoreQuery(
      this.store,
      this.path,
      this.whereClauses,
      this.orderByClauses,
      count,
    );
  }

  /**
   * Returns an aggregate query counting matching documents.
   */
  public count(): InMemoryAggregateQuery<{ count: AggregateField<number> }> {
    return this.aggregate({ count: AggregateField.count() });
  }

  /**
   * Returns an aggregate query evaluating the specified count, sum, and average fields.
   */
  public aggregate<T extends InMemoryAggregateSpec>(spec: T): InMemoryAggregateQuery<T> {
    return new InMemoryAggregateQuery(this.store, () => this.executeMatchingEntries(), spec);
  }

  /**
   * Executes the query against the in-memory store.
   */
  public async get(): Promise<InMemoryQuerySnapshot> {
    this.store.throwIfQueuedFailure();
    const matched = this.executeMatchingEntries();
    const docs = matched.map(entry => this.toSnapshot(entry.id, entry.data));
    return { docs, empty: docs.length === 0 };
  }

  private executeMatchingEntries(): Array<{ id: string; data: FirestoreRecord }> {
    const filtered = this.store
      .listCollectionDocuments(this.path)
      .filter(entry => this.matchesAllClauses(entry.data, entry.id));
    const sorted = this.sortEntries(filtered);
    return this.limitCount !== undefined ? sorted.slice(0, this.limitCount) : sorted;
  }

  private matchesAllClauses(data: FirestoreRecord, documentId: string): boolean {
    return this.whereClauses.every(clause =>
      matchesWhereClause(data, documentId, clause.field, clause.operator, clause.value),
    );
  }

  private sortEntries(
    entries: Array<{ id: string; data: FirestoreRecord }>,
  ): Array<{ id: string; data: FirestoreRecord }> {
    if (this.orderByClauses.length === 0) {
      return entries;
    }
    return [...entries].sort((left, right) => {
      for (const clause of this.orderByClauses) {
        const leftValue = resolveFieldValue(left.data, left.id, clause.field);
        const rightValue = resolveFieldValue(right.data, right.id, clause.field);
        const comparison = compareFirestoreValues(leftValue, rightValue);
        if (comparison !== 0) {
          return clause.direction === 'desc' ? -comparison : comparison;
        }
      }
      return 0;
    });
  }

  private toSnapshot(id: string, data: FirestoreRecord): InMemoryDocumentSnapshot {
    const documentReference = new InMemoryFirestoreDocumentReference(this.store, this.path, id);
    return {
      id,
      exists: true,
      ref: documentReference,
      data: (): FirestoreRecord => cloneFirestoreRecord(data),
    };
  }
}
