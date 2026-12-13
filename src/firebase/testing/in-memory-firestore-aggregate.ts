import { AggregateField } from 'firebase-admin/firestore';
import { InMemoryFirestoreStore } from './in-memory-firestore-store';
import { FirestoreRecord, resolveFieldValue } from './in-memory-firestore-value.util';

export type InMemoryAggregateSpec = Record<string, AggregateField<unknown>>;

export type InMemoryAggregateData<T extends InMemoryAggregateSpec> = {
  [K in keyof T]: T[K] extends AggregateField<infer R> ? R : unknown;
};

export interface InMemoryAggregateQuerySnapshot<T extends InMemoryAggregateSpec> {
  readonly query: InMemoryAggregateQuery<T>;
  data(): InMemoryAggregateData<T>;
}

interface QueryDocumentEntry {
  readonly id: string;
  readonly data: FirestoreRecord;
}

interface InternalAggregateField {
  readonly aggregateType: string;
  readonly _field?: string | { readonly segments?: readonly string[] };
}

const resolveAggregateFieldPath = (field: InternalAggregateField): string => {
  const rawField = field._field;
  if (typeof rawField === 'string') {
    return rawField;
  }
  if (rawField && Array.isArray(rawField.segments)) {
    return rawField.segments.join('.');
  }
  throw new Error(`AggregateField "${field.aggregateType}" is missing a target field path.`);
};

const extractFiniteNumbers = (
  entries: readonly QueryDocumentEntry[],
  fieldPath: string,
): number[] => {
  const numbers: number[] = [];
  for (const entry of entries) {
    const value = resolveFieldValue(entry.data, entry.id, fieldPath);
    if (typeof value === 'number' && Number.isFinite(value)) {
      numbers.push(value);
    }
  }
  return numbers;
};

const evaluateAggregateField = (
  entries: readonly QueryDocumentEntry[],
  aggregateField: AggregateField<unknown>,
): number | null => {
  const field = aggregateField as unknown as InternalAggregateField;
  if (field.aggregateType === 'count') {
    return entries.length;
  }
  const fieldPath = resolveAggregateFieldPath(field);
  const numbers = extractFiniteNumbers(entries, fieldPath);
  if (field.aggregateType === 'sum') {
    return numbers.reduce((total, value) => total + value, 0);
  }
  if (field.aggregateType === 'avg') {
    return numbers.length === 0
      ? null
      : numbers.reduce((total, value) => total + value, 0) / numbers.length;
  }
  throw new Error(`Unsupported Firestore aggregate type "${field.aggregateType}".`);
};

/**
 * In-memory implementation of a Firestore AggregateQuery supporting count, sum, and average.
 */
export class InMemoryAggregateQuery<T extends InMemoryAggregateSpec> {
  constructor(
    private readonly store: InMemoryFirestoreStore,
    private readonly evaluateEntries: () => QueryDocumentEntry[],
    private readonly spec: T,
  ) {}

  /**
   * Executes the aggregation against the in-memory store.
   */
  public async get(): Promise<InMemoryAggregateQuerySnapshot<T>> {
    this.store.throwIfQueuedFailure();
    const entries = this.evaluateEntries();
    const computed: Record<string, number | null> = {};
    for (const [alias, aggregateField] of Object.entries(this.spec)) {
      computed[alias] = evaluateAggregateField(entries, aggregateField);
    }
    return {
      query: this,
      data: (): InMemoryAggregateData<T> => ({ ...computed }) as InMemoryAggregateData<T>,
    };
  }
}
