import { MongoClient, Db, ObjectId } from 'mongodb';
import { config } from '../config';

export const mongo = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
let db: Db;

export async function connectDB() {
  await mongo.connect();
  db = mongo.db();
  await Promise.all([
    db.collection('users').createIndexes([{ key: { email: 1 }, unique: true }, { key: { name: 1 }, unique: true }]),
    db.collection('songs').createIndex({ user_id: 1, created_at: -1 }),
    db.collection('jobs').createIndex({ user_id: 1, created_at: -1 }),
    db.collection('study_cards').createIndex({ user_id: 1, song_id: 1, hanzi: 1 }, { unique: true }),
    db.collection('study_cards').createIndex({ user_id: 1, next_review_at: 1 }),
  ]);
}

export const getDB = () => db;

export const oid = (s: unknown): ObjectId | null =>
  typeof s === 'string' && ObjectId.isValid(s) && s.length === 24 ? new ObjectId(s) : null;
