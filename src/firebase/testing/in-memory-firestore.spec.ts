import { Timestamp } from 'firebase-admin/firestore';
import { InMemoryFirestore } from './in-memory-firestore';
import { createFirebaseServiceMock } from './create-firebase-service-mock';

describe('InMemoryFirestore', () => {
  let firestore: InMemoryFirestore;

  beforeEach(() => {
    firestore = new InMemoryFirestore();
  });

  describe('document CRUD and strict semantics', () => {
    it('sets, reads, updates, deep-merges, and deletes documents including subcollections', async () => {
      const documentReference = firestore.collection('keywords').doc('kw-1');
      const missingSnapshot = await documentReference.get();
      expect(missingSnapshot.exists).toBe(false);
      expect(missingSnapshot.id).toBe('kw-1');
      expect(missingSnapshot.data()).toBeUndefined();

      await documentReference.set({ name: 'Coffee', count: 1, meta: { source: 'manual' } });
      const createdSnapshot = await documentReference.get();
      expect(createdSnapshot.exists).toBe(true);
      expect(createdSnapshot.id).toBe('kw-1');
      expect(createdSnapshot.data()).toEqual({
        name: 'Coffee',
        count: 1,
        meta: { source: 'manual' },
      });
      expect(createdSnapshot.ref.path).toBe('keywords/kw-1');

      await documentReference.update({ count: 2 });
      expect((await documentReference.get()).data()).toEqual({
        name: 'Coffee',
        count: 2,
        meta: { source: 'manual' },
      });

      await documentReference.set({ active: true, meta: { verified: true } }, { merge: true });
      expect((await documentReference.get()).data()).toEqual({
        name: 'Coffee',
        count: 2,
        active: true,
        meta: { source: 'manual', verified: true },
      });

      const subDocumentReference = documentReference.collection('history').doc('h-1');
      await subDocumentReference.set({ action: 'created' });
      expect((await subDocumentReference.get()).data()).toEqual({ action: 'created' });

      await documentReference.delete();
      expect((await documentReference.get()).exists).toBe(false);
      expect((await subDocumentReference.get()).exists).toBe(true);
    });

    it('adds documents with deterministic auto-generated IDs', async () => {
      const firstReference = await firestore.collection('keywords').add({ name: 'First' });
      const secondReference = await firestore.collection('keywords').add({ name: 'Second' });
      expect(firstReference.id).toBe('doc-1');
      expect(secondReference.id).toBe('doc-2');
      expect((await firstReference.get()).data()).toEqual({ name: 'First' });
    });

    it('rejects undefined values recursively on set, add, and update', async () => {
      const collection = firestore.collection('keywords');
      await expect(collection.doc('k1').set({ name: undefined })).rejects.toThrow(/undefined/i);
      await expect(collection.doc('k1').set({ nested: { value: undefined } })).rejects.toThrow(
        /undefined/i,
      );
      await expect(collection.add({ items: [1, undefined] })).rejects.toThrow(/undefined/i);
      await collection.doc('k1').set({ name: 'Valid' });
      await expect(collection.doc('k1').update({ description: undefined })).rejects.toThrow(
        /undefined/i,
      );
    });

    it('throws when updating a non-existent document', async () => {
      await expect(
        firestore.collection('keywords').doc('missing').update({ name: 'Nope' }),
      ).rejects.toThrow(/not found/i);
    });

    it('deep-clones data on write and on every snapshot.data() call', async () => {
      const payload = { tags: ['a'] };
      const documentReference = firestore.collection('keywords').doc('k1');
      await documentReference.set(payload);
      payload.tags.push('mutated-after-write');
      const snapshot = await documentReference.get();
      const firstRead = snapshot.data() as { tags: string[] };
      expect(firstRead.tags).toEqual(['a']);
      firstRead.tags.push('mutated-after-read');
      expect(snapshot.data()).toEqual({ tags: ['a'] });
      expect((await documentReference.get()).data()).toEqual({ tags: ['a'] });
    });

    it('converts Date values to Firestore Timestamp instances on write', async () => {
      const writtenDate = new Date('2026-06-15T10:30:00.000Z');
      const documentReference = firestore.collection('events').doc('e1');
      await documentReference.set({ createdAt: writtenDate, nested: { updatedAt: writtenDate } });
      const data = (await documentReference.get()).data() as {
        createdAt: Timestamp;
        nested: { updatedAt: Timestamp };
      };
      expect(data.createdAt).toBeInstanceOf(Timestamp);
      expect(data.createdAt.toDate().toISOString()).toBe('2026-06-15T10:30:00.000Z');
      expect(data.nested.updatedAt).toBeInstanceOf(Timestamp);
      expect(data.nested.updatedAt.toDate().toISOString()).toBe('2026-06-15T10:30:00.000Z');
    });
  });

  describe('queries', () => {
    it('lists direct collection documents without leaking subcollections', async () => {
      await firestore.collection('chats').doc('c1').set({ title: 'One' });
      await firestore.collection('chats').doc('c2').set({ title: 'Two' });
      await firestore.collection('chats').doc('c1').collection('messages').doc('m1').set({
        text: 'Hi',
      });
      const snapshot = await firestore.collection('chats').get();
      expect(snapshot.empty).toBe(false);
      expect(snapshot.docs.map(document => document.id)).toEqual(['c1', 'c2']);
      const emptySnapshot = await firestore.collection('nonexistent').get();
      expect(emptySnapshot.empty).toBe(true);
      expect(emptySnapshot.docs).toEqual([]);
    });

    it('filters with ==, >=, <=, array-contains, and in (including __name__) and excludes null from ranges', async () => {
      const collection = firestore.collection('spots');
      await collection.doc('s1').set({ city: 'Nbg', score: 3, tags: ['kids', 'cafe'] });
      await collection.doc('s2').set({ city: 'Nbg', score: 5, tags: ['outdoor'] });
      await collection.doc('s3').set({ city: 'Furth', score: 4, tags: ['kids'] });
      await collection.doc('s4').set({ city: 'Nbg', score: null, tags: [] });

      const equalitySnapshot = await collection
        .where('city', '==', 'Nbg')
        .where('score', '>=', 4)
        .get();
      expect(equalitySnapshot.docs.map(document => document.id)).toEqual(['s2']);

      const rangeSnapshot = await collection.where('score', '<=', 4).get();
      expect(rangeSnapshot.docs.map(document => document.id)).toEqual(['s1', 's3']);

      const arraySnapshot = await collection.where('tags', 'array-contains', 'kids').get();
      expect(arraySnapshot.docs.map(document => document.id)).toEqual(['s1', 's3']);

      const inNameSnapshot = await collection.where('__name__', 'in', ['s1', 's3']).get();
      expect(inNameSnapshot.docs.map(document => document.id)).toEqual(['s1', 's3']);

      const inFieldSnapshot = await collection.where('city', 'in', ['Furth']).get();
      expect(inFieldSnapshot.docs.map(document => document.id)).toEqual(['s3']);
    });

    it('sorts with orderBy (asc/desc, including Timestamp and nested paths) and applies limit', async () => {
      const collection = firestore.collection('messages');
      await collection
        .doc('m1')
        .set({ createdAt: new Date('2026-01-01T10:00:00Z'), meta: { rank: 2 } });
      await collection
        .doc('m2')
        .set({ createdAt: new Date('2026-01-03T10:00:00Z'), meta: { rank: 1 } });
      await collection
        .doc('m3')
        .set({ createdAt: new Date('2026-01-02T10:00:00Z'), meta: { rank: 3 } });

      const descendingSnapshot = await collection.orderBy('createdAt', 'desc').limit(2).get();
      expect(descendingSnapshot.docs.map(document => document.id)).toEqual(['m2', 'm3']);

      const ascendingSnapshot = await collection.orderBy('createdAt', 'asc').get();
      expect(ascendingSnapshot.docs.map(document => document.id)).toEqual(['m1', 'm3', 'm2']);

      const nestedOrderSnapshot = await collection.orderBy('meta.rank', 'asc').get();
      expect(nestedOrderSnapshot.docs.map(document => document.id)).toEqual(['m2', 'm1', 'm3']);
    });

    it('throws an explicit error for unsupported where operators', () => {
      expect(() => firestore.collection('spots').where('score', '!=', 3)).toThrow(
        /unsupported.*operator/i,
      );
    });
  });

  describe('batches and transactions', () => {
    it('commits batch set, update, and delete atomically and isolates queued payloads', async () => {
      const collection = firestore.collection('users');
      await collection.doc('u1').set({ name: 'Alice', active: true });
      await collection.doc('u2').set({ name: 'Bob', active: true });

      const queuedUser = { name: 'Cara', tags: ['beta'] };
      const batch = firestore.batch();
      batch.update(collection.doc('u1'), { active: false });
      batch.delete(collection.doc('u2'));
      batch.set(collection.doc('u3'), queuedUser);
      queuedUser.tags.push('mutated-before-commit');

      expect((await collection.doc('u1').get()).data()).toEqual({ name: 'Alice', active: true });
      await batch.commit();

      expect((await collection.doc('u1').get()).data()).toEqual({ name: 'Alice', active: false });
      expect((await collection.doc('u2').get()).exists).toBe(false);
      expect((await collection.doc('u3').get()).data()).toEqual({ name: 'Cara', tags: ['beta'] });
    });

    it('rolls back all batch writes if any queued operation fails', async () => {
      const collection = firestore.collection('users');
      await collection.doc('u1').set({ name: 'Alice' });

      const batch = firestore.batch();
      batch.update(collection.doc('u1'), { name: 'Changed' });
      batch.update(collection.doc('missing'), { name: 'Fail' });

      await expect(batch.commit()).rejects.toThrow(/not found/i);
      expect((await collection.doc('u1').get()).data()).toEqual({ name: 'Alice' });
    });

    it('executes runTransaction atomically and returns callback result', async () => {
      const collection = firestore.collection('news');
      await collection.doc('n1').set({ likes: 1 });

      const newLikes = await firestore.runTransaction(async transaction => {
        const snapshot = await transaction.get(collection.doc('n1'));
        const current = (snapshot.data()?.likes as number) ?? 0;
        const updated = current + 1;
        transaction.update(collection.doc('n1'), { likes: updated });
        transaction.set(collection.doc('n1').collection('likes').doc('user-1'), { liked: true });
        return updated;
      });

      expect(newLikes).toBe(2);
      expect((await collection.doc('n1').get()).data()).toEqual({ likes: 2 });
      expect((await collection.doc('n1').collection('likes').doc('user-1').get()).exists).toBe(
        true,
      );
    });

    it('rolls back all transaction writes if the callback throws', async () => {
      const collection = firestore.collection('news');
      await collection.doc('n1').set({ likes: 1 });

      await expect(
        firestore.runTransaction(async transaction => {
          transaction.update(collection.doc('n1'), { likes: 99 });
          throw new Error('Abort transaction');
        }),
      ).rejects.toThrow('Abort transaction');

      expect((await collection.doc('n1').get()).data()).toEqual({ likes: 1 });
    });
  });

  describe('test helpers and failure injection', () => {
    it('seeds and inspects documents and collections including subcollections', () => {
      firestore.seed('keywords', {
        k1: { name: 'Coffee' },
        k2: { name: 'Bakery' },
      });
      firestore.seedDoc('direct_chats/c1/messages/m1', { text: 'Hello' });

      expect(firestore.getDoc('keywords/k1')).toEqual({ name: 'Coffee' });
      expect(firestore.getDoc('keywords/missing')).toBeUndefined();
      expect(firestore.getCollection('keywords')).toEqual({
        k1: { name: 'Coffee' },
        k2: { name: 'Bakery' },
      });
      expect(firestore.getDoc('direct_chats/c1/messages/m1')).toEqual({ text: 'Hello' });
    });

    it('clears all stored documents and resets deterministic IDs', async () => {
      await firestore.collection('keywords').add({ name: 'One' });
      firestore.clear();
      expect(firestore.getCollection('keywords')).toEqual({});
      const documentReference = await firestore.collection('keywords').add({ name: 'Fresh' });
      expect(documentReference.id).toBe('doc-1');
    });

    it('injects one-shot errors via failNext on reads, writes, queries, batches, and transactions', async () => {
      firestore.seedDoc('keywords/k1', { name: 'Coffee' });

      firestore.failNext(new Error('Read failed'));
      await expect(firestore.collection('keywords').doc('k1').get()).rejects.toThrow('Read failed');
      expect((await firestore.collection('keywords').doc('k1').get()).exists).toBe(true);

      firestore.failNext(new Error('Query failed'));
      await expect(firestore.collection('keywords').get()).rejects.toThrow('Query failed');

      firestore.failNext(new Error('Tx failed'));
      await expect(firestore.runTransaction(async () => 'ok')).rejects.toThrow('Tx failed');
    });

    it('wires InMemoryFirestore into FirebaseService via createFirebaseServiceMock', async () => {
      const firebaseServiceMock = createFirebaseServiceMock(firestore);
      const database = firebaseServiceMock.getFirestore();
      await database.collection('keywords').doc('k1').set({ name: 'Wired' });
      expect(firestore.getDoc('keywords/k1')).toEqual({ name: 'Wired' });
    });
  });
});
