// Seeds / refreshes the Telugu movie catalogue in MongoDB.
import mongoose from 'mongoose';
import { connectDb, seedMovies } from '../db.js';

await connectDb();
await seedMovies();
await mongoose.disconnect();
