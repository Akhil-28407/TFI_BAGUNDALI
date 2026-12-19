import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// A person's identity for a session. One user per device/browser per room join.
const UserSchema = new Schema(
  {
    name: { type: String, required: true, maxlength: 40 },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const MovieSchema = new Schema(
  {
    movieId: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    year: Number,
    leadActors: [String],
    director: String,
    genres: [String],
    language: { type: String, default: 'Telugu' },
    basePrice: Number,
    popularity: Number,
    rating: Number,
    tier: String,
    posterUrl: String,
  },
  { timestamps: true }
);
MovieSchema.index({ title: 1, year: 1 }, { unique: true });

// The authoritative, persisted snapshot of a room. `state` holds the full engine
// state so an auction survives server restarts; top-level fields mirror the key
// values for querying.
const AuctionRoomSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, index: true },
    name: String,
    hostUserId: String,
    hostPlayerId: String,
    // Incremented by every change; a write only succeeds against the revision it read.
    rev: { type: Number, default: 1 },
    status: { type: String, index: true },
    config: Schema.Types.Mixed,
    currentMovieId: String,
    currentBid: Number,
    highestBidderId: String,
    deadline: Number,
    unsoldMovieIds: [String],
    purchasedMovieIds: [String],
    state: Schema.Types.Mixed,
    endedAt: Date,
  },
  { timestamps: true, minimize: false }
);

const PlayerSchema = new Schema(
  {
    playerId: { type: String, required: true },
    roomCode: { type: String, required: true, index: true },
    userId: String,
    name: String,
    isHost: Boolean,
    online: Boolean,
    lastSeenAt: Date,
    rev: Number,
  },
  { timestamps: true }
);
PlayerSchema.index({ roomCode: 1, playerId: 1 }, { unique: true });

const TeamSchema = new Schema(
  {
    roomCode: { type: String, required: true, index: true },
    playerId: { type: String, required: true },
    name: String,
    logo: String,
    initialPurse: Number,
    purse: Number,
    spent: Number,
    movies: [{ movieId: String, price: Number, lotNo: Number }],
    rev: Number,
  },
  { timestamps: true }
);
TeamSchema.index({ roomCode: 1, playerId: 1 }, { unique: true });

// One document per live socket on any server instance; used for online/offline status.
const ConnectionSchema = new Schema({
  _id: String,
  roomCode: { type: String, index: true },
  playerId: String,
  seenAt: { type: Date, expires: 120 },
});

const BidSchema = new Schema(
  {
    roomCode: { type: String, index: true },
    lotNo: Number,
    movieId: String,
    playerId: String,
    teamName: String,
    amount: Number,
    accepted: Boolean,
    reason: String,
  },
  { timestamps: true }
);

const AuctionHistorySchema = new Schema(
  {
    roomCode: { type: String, index: true },
    lotNo: Number,
    round: Number,
    movieId: String,
    title: String,
    basePrice: Number,
    status: { type: String, enum: ['sold', 'unsold'] },
    finalPrice: Number,
    winnerPlayerId: String,
    winnerTeamName: String,
    bidCount: Number,
    bids: [{ playerId: String, teamName: String, amount: Number, at: Number }],
    undone: { type: Boolean, default: false },
  },
  { timestamps: true }
);
AuctionHistorySchema.index({ roomCode: 1, lotNo: 1 });

const AuctionResultSchema = new Schema(
  {
    roomCode: { type: String, unique: true },
    auctionName: String,
    endedAt: Date,
    winner: Schema.Types.Mixed,
    leaderboard: Schema.Types.Mixed,
    weights: Schema.Types.Mixed,
    stats: Schema.Types.Mixed,
    playerCount: Number,
  },
  { timestamps: true }
);

export const User = model('User', UserSchema);
export const Movie = model('Movie', MovieSchema);
export const AuctionRoom = model('AuctionRoom', AuctionRoomSchema);
export const Player = model('Player', PlayerSchema);
export const Team = model('Team', TeamSchema);
export const Connection = model('Connection', ConnectionSchema);
export const Bid = model('Bid', BidSchema);
export const AuctionHistory = model('AuctionHistory', AuctionHistorySchema);
export const AuctionResult = model('AuctionResult', AuctionResultSchema);
