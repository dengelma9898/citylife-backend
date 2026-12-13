import { Timestamp } from 'firebase-admin/firestore';

export type FirestoreRecord = Record<string, unknown>;

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

const serializePlainObject = (
  record: Record<string, unknown>,
  parentPath: string,
): FirestoreRecord => {
  const result: FirestoreRecord = {};
  for (const [key, entryValue] of Object.entries(record)) {
    const nextPath = parentPath ? `${parentPath}.${key}` : key;
    result[key] = serializeFirestoreValue(entryValue, nextPath);
  }
  return result;
};

const serializeObjectValue = (value: object, fieldPath: string): unknown => {
  if (value instanceof Date) {
    return Timestamp.fromDate(value);
  }
  if (value instanceof Timestamp) {
    return new Timestamp(value.seconds, value.nanoseconds);
  }
  if (Array.isArray(value)) {
    return value.map((item, index) => serializeFirestoreValue(item, `${fieldPath}[${index}]`));
  }
  return isPlainObject(value) ? serializePlainObject(value, fieldPath) : value;
};

/**
 * Validates that a write payload contains no `undefined` values, converts `Date`
 * instances to Firestore `Timestamp`s, and returns a deep clone.
 */
export const serializeFirestoreValue = (value: unknown, fieldPath = ''): unknown => {
  if (value === undefined) {
    throw new Error(`Firestore value cannot be undefined${fieldPath ? ` at "${fieldPath}"` : ''}.`);
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  return serializeObjectValue(value, fieldPath);
};

/**
 * Deep-clones a stored Firestore record so caller mutations never leak into storage.
 */
export const cloneFirestoreRecord = (record: FirestoreRecord): FirestoreRecord =>
  serializePlainObject(record, '');

/**
 * Recursively merges plain-object fields from `incoming` onto `existing` (matching Firestore `{ merge: true }`).
 */
export const mergeFirestoreRecords = (
  existing: FirestoreRecord,
  incoming: FirestoreRecord,
): FirestoreRecord => {
  const result: FirestoreRecord = { ...existing };
  for (const [key, incomingValue] of Object.entries(incoming)) {
    const existingValue = result[key];
    result[key] =
      isPlainObject(existingValue) && isPlainObject(incomingValue)
        ? mergeFirestoreRecords(existingValue, incomingValue)
        : incomingValue;
  }
  return result;
};

const toComparableValue = (value: unknown): unknown => {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  return value;
};

/**
 * Compares two Firestore field values for ordering and range queries.
 */
export const compareFirestoreValues = (left: unknown, right: unknown): number => {
  const normalizedLeft = toComparableValue(left);
  const normalizedRight = toComparableValue(right);
  if (normalizedLeft === normalizedRight) {
    return 0;
  }
  if (normalizedLeft === undefined || normalizedLeft === null) {
    return -1;
  }
  if (normalizedRight === undefined || normalizedRight === null) {
    return 1;
  }
  return normalizedLeft < normalizedRight ? -1 : 1;
};

/**
 * Resolves a field value (supporting `__name__` and dot-notation paths) from a stored record.
 */
export const resolveFieldValue = (
  record: FirestoreRecord,
  documentId: string,
  field: string,
): unknown => {
  if (field === '__name__') {
    return documentId;
  }
  return field.split('.').reduce<unknown>((current, segment) => {
    if (typeof current === 'object' && current !== null) {
      return (current as FirestoreRecord)[segment];
    }
    return undefined;
  }, record);
};

type WhereEvaluator = (actual: unknown, expected: unknown) => boolean;

const isRangeComparable = (value: unknown): boolean => value !== undefined && value !== null;

const WHERE_EVALUATORS: Record<string, WhereEvaluator> = {
  '==': (actual, expected) => compareFirestoreValues(actual, expected) === 0,
  '!=': (actual, expected) =>
    actual !== undefined && compareFirestoreValues(actual, expected) !== 0,
  '>=': (actual, expected) =>
    isRangeComparable(actual) && compareFirestoreValues(actual, expected) >= 0,
  '<=': (actual, expected) =>
    isRangeComparable(actual) && compareFirestoreValues(actual, expected) <= 0,
  'array-contains': (actual, expected) =>
    Array.isArray(actual) && actual.some(item => compareFirestoreValues(item, expected) === 0),
  in: (actual, expected) =>
    Array.isArray(expected) && expected.some(item => compareFirestoreValues(actual, item) === 0),
};

const getWhereEvaluator = (operator: string): WhereEvaluator => {
  const evaluator = WHERE_EVALUATORS[operator];
  if (!evaluator) {
    throw new Error(`Unsupported Firestore where operator "${operator}".`);
  }
  return evaluator;
};

/**
 * Validates that a Firestore `where` operator is supported by the in-memory adapter.
 */
export const assertSupportedOperator = (operator: string): void => {
  getWhereEvaluator(operator);
};

/**
 * Evaluates a single `where` clause against a stored document.
 */
export const matchesWhereClause = (
  record: FirestoreRecord,
  documentId: string,
  field: string,
  operator: string,
  expected: unknown,
): boolean => getWhereEvaluator(operator)(resolveFieldValue(record, documentId, field), expected);
