import mongoose from 'mongoose';
import { config } from './config.js';
import { Movie } from './models/index.js';
import { buildMovies } from './data/movies.js';

export async function connectDb() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 });
  console.log('[db] connected');
}

// Upserts the movie catalogue. Safe to run on every boot: keeps titles unique and
// refreshes poster URLs / metadata from the source file.
export async function seedMovies() {
  const movies = buildMovies();
  const ops = movies.map((m) => ({
    updateOne: { filter: { movieId: m.movieId }, update: { $set: m }, upsert: true },
  }));
  await Movie.bulkWrite(ops, { ordered: false });
  const count = await Movie.countDocuments();
  console.log(`[db] movie catalogue ready (${count} movies)`);
  return count;
}
