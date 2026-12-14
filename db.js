import 'dotenv/config'
import { MongoClient } from 'mongodb'

export async function connect() {
  const client = new MongoClient(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017')
  await client.connect()
  const db = client.db(process.env.MONGODB_DB || 'dealforge')
  const users = db.collection('users')
  const cohorts = db.collection('cohorts')
  const requests = db.collection('requests')
  await Promise.all([
    users.createIndex({ email: 1 }, { unique: true }),
    cohorts.createIndex({ status: 1, deadline: 1 }),
    requests.createIndex({ key: 1 }, { unique: true })
  ])
  return { client, users, cohorts, requests }
}

export const active = cohort => ['Open', 'Bidding'].includes(cohort.status)
export const priceOrder = (a, b) => a.price - b.price || a.at - b.at || a.dealerId.localeCompare(b.dealerId)
export function leaderboard(history) {
  const latest = new Map(history.map(bid => [bid.dealerId, bid]))
  return [...latest.values()].sort(priceOrder)
}

export function event(cohort, message) {
  cohort.events.push({ id: crypto.randomUUID(), message, at: new Date(), audience: [...new Set([...cohort.members.map(m => m.userId), ...cohort.history.map(bid => bid.dealerId)])] })
}

export function finalize(cohort) {
  cohort.winner = leaderboard(cohort.history)[0] || null
  cohort.status = cohort.winner ? 'Won' : 'Closed'
  cohort.closedAt = new Date()
  event(cohort, cohort.winner ? `Bidding closed · ${cohort.winner.dealer} won` : 'Bidding closed · no bids received')
}

export function makeCohort({ brand, model, variant, target, deadline }) {
  return { brand, model, variant, target, deadline, status: 'Open', members: [], history: [], events: [], winner: null, version: 0 }
}
