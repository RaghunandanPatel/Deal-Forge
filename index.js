import express from 'express'
import rateLimit from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { ObjectId } from 'mongodb'
import { timingSafeEqual } from 'node:crypto'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { active, connect, event, finalize, leaderboard, makeCohort } from './db.js'

const secret = process.env.JWT_SECRET
if (!secret || secret.length < 32 || secret.startsWith('replace-with')) throw Error('Set JWT_SECRET to a random secret of at least 32 characters.')
const threshold = Number(process.env.COHORT_UPVOTE_THRESHOLD || 3)
if (!Number.isSafeInteger(threshold) || threshold < 1) throw Error('Invalid COHORT_UPVOTE_THRESHOLD.')
const { users, cohorts, requests } = await connect()
const app = express()
app.disable('x-powered-by')
app.use(express.json({ limit: '32kb' }))
const api = express.Router()
app.use('/api', api)
api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next() })

function fail(status, message) { throw Object.assign(Error(message), { status }) }
function id(value) {
  if (!ObjectId.isValid(value)) fail(404, 'Record not found.')
  return new ObjectId(value)
}
function clean(value, length, label, optional = false) {
  if (optional && (value == null || value === '')) return ''
  if (typeof value !== 'string' || !value.trim() || value.trim().length > length) fail(400, `Enter a valid ${label} (up to ${length} characters).`)
  return value.trim()
}
function number(value, min, max, label, integer = true) {
  if (!['number', 'string'].includes(typeof value) || String(value).trim() === '') fail(400, `Enter a valid ${label}.`)
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isSafeInteger(n))) fail(400, `Enter a valid ${label}.`)
  return n
}
const publicUser = ({ _id, name, email, role }) => ({ id: String(_id), name, email, role })
function session(user) {
  return { user: publicUser(user), token: jwt.sign({ sub: String(user._id) }, secret, { algorithm: 'HS256', expiresIn: '12h' }) }
}
async function identify(req, res, next) {
  const header = req.get('Authorization')
  if (header) {
    try {
      if (!header.startsWith('Bearer ')) throw Error()
      const payload = jwt.verify(header.slice(7), secret, { algorithms: ['HS256'] })
      req.user = await users.findOne({ _id: id(payload.sub) })
    } catch { fail(401, 'Your session expired. Sign in again.') }
    if (!req.user) fail(401, 'Your session expired. Sign in again.')
    req.userId = String(req.user._id)
  }
  next()
}
const roles = (...allowed) => (req, res, next) => {
  if (!req.user) fail(401, 'Sign in to continue.')
  if (allowed.length && !allowed.includes(req.user.role)) fail(403, 'This action is unavailable for your role.')
  next()
}
const authLimit = rateLimit({ windowMs: 60_000, limit: 25, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again in a minute.' } })
const accountRoles = ['Buyer', 'Dealership', 'Admin']
api.post('/auth/signup', authLimit, async (req, res) => {
  const { role, password, adminCode } = req.body
  if (!accountRoles.includes(role)) fail(400, 'Select an account role.')
  if (role === 'Admin') {
    const expected = Buffer.from(process.env.ADMIN_SIGNUP_CODE || '')
    const supplied = Buffer.from(typeof adminCode === 'string' ? adminCode : '')
    if (!expected.length || expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) fail(403, 'A valid admin invitation code is required.')
  }
  const email = clean(req.body.email, 254, 'email').toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email.')
  if (typeof password !== 'string' || password.length < 10 || Buffer.byteLength(password) > 72) fail(400, 'Use at least 10 characters and at most 72 bytes for your password.')
  const user = { name: clean(req.body.name, 80, 'name'), email, role, password: await bcrypt.hash(password, 12) }
  try { user._id = (await users.insertOne(user)).insertedId } catch (err) {
    if (err.code === 11000) fail(409, 'An account already uses this email.')
    throw err
  }
  res.status(201).json(session(user))
})
api.post('/auth/login', authLimit, async (req, res) => {
  const email = clean(req.body.email, 254, 'email').toLowerCase()
  const user = await users.findOne({ email, role: req.body.role })
  const password = req.body.password
  if (!user || typeof password !== 'string' || Buffer.byteLength(password) > 72 || !await bcrypt.compare(password, user.password)) fail(401, 'Email, password, or role is incorrect.')
  res.json(session(user))
})
api.use(identify)
api.get('/me', roles(), (req, res) => res.json(publicUser(req.user)))
api.get('/buyers', roles('Admin'), async (req, res) => res.json(await users.find({ role: 'Buyer' }).sort({ name: 1 }).map(publicUser).toArray()))

const streams = new Set()
function broadcast() { for (const res of streams) res.write('data: refresh\n\n') }
api.get('/updates', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
  res.flushHeaders()
  res.write('data: refresh\n\n')
  streams.add(res)
  const timer = setInterval(() => res.write(': ping\n\n'), 20_000)
  res.on('close', () => { streams.delete(res); clearInterval(timer) })
})

async function save(cohort, previousVersion, requireFuture = false) {
  const filter = { _id: cohort._id, version: previousVersion }
  if (requireFuture) filter.$expr = { $gt: ['$deadline', '$$NOW'] }
  cohort.version += 1
  const result = await cohorts.replaceOne(filter, cohort)
  if (result.modifiedCount) broadcast()
  return result.modifiedCount
}
async function settle(cohort) {
  if (!active(cohort) || cohort.deadline > new Date()) return cohort
  const version = cohort.version
  finalize(cohort)
  if (await save(cohort, version)) return cohort
  const current = await cohorts.findOne({ _id: cohort._id })
  return current ? settle(current) : null
}
async function settleExpired() {
  const due = cohorts.find({ status: { $in: ['Open', 'Bidding'] }, deadline: { $lte: new Date() } })
  for await (const cohort of due) await settle(cohort)
}
let settling = false
setInterval(async () => {
  if (settling) return
  settling = true
  try { await settleExpired() } catch (error) { console.error(error) } finally { settling = false }
}, 1000).unref()

async function change(cohortId, edit, allowClosed = false) {
  const _id = id(cohortId)
  for (let attempt = 0; attempt < 12; attempt++) {
    const existing = await cohorts.findOne({ _id })
    if (!existing) fail(404, 'Cohort not found.')
    const cohort = await settle(existing)
    if (!cohort || (!allowClosed && !active(cohort))) fail(409, 'This cohort has closed.')
    const requireFuture = active(cohort)
    const version = cohort.version
    await edit(cohort)
    if (await save(cohort, version, requireFuture)) return cohort
  }
  fail(409, 'The cohort changed. Try again.')
}
function summary({ _id, brand, model, variant, target, deadline, status, members, history, winner }) {
  return { id: String(_id), brand, model, variant, target, deadline, status, count: members.length, bidCount: history.length, best: leaderboard(history)[0] || null, winner }
}
api.get('/cohorts', async (req, res) => {
  await settleExpired()
  res.json(await cohorts.find().sort({ _id: -1 }).map(summary).toArray())
})
api.get('/cohorts/:id', async (req, res) => {
  const existing = await cohorts.findOne({ _id: id(req.params.id) })
  if (!existing) fail(404, 'Cohort not found.')
  const cohort = await settle(existing)
  const joined = cohort.members.some(member => member.userId === req.userId)
  const members = req.user ? cohort.members.map(({ budget, ...member }) => ({
    ...member, ...(req.user.role === 'Admin' || member.userId === req.userId ? { budget } : {})
  })) : []
  res.json({ ...summary(cohort), joined, members, bids: leaderboard(cohort.history), history: [...cohort.history].reverse() })
})
function settings(body) {
  const deadline = new Date(body.deadline)
  if (!Number.isFinite(+deadline) || deadline <= new Date()) fail(400, 'Choose a future bidding deadline.')
  return { target: number(body.target, 1, 500, 'target size'), deadline, variant: clean(body.variant, 100, 'featured variant', true) }
}
api.post('/cohorts', roles('Admin'), async (req, res) => {
  const cohort = makeCohort({ ...settings(req.body), brand: clean(req.body.brand, 60, 'brand'), model: clean(req.body.model, 80, 'model') })
  const result = await cohorts.insertOne(cohort)
  broadcast()
  res.status(201).json({ id: String(result.insertedId) })
})
api.post('/cohorts/:id/members', roles('Buyer', 'Admin'), async (req, res) => {
  const buyer = req.user.role === 'Buyer' ? req.user : await users.findOne({ _id: id(req.body.userId), role: 'Buyer' })
  if (!buyer) fail(404, 'Buyer not found.')
  const member = {
    userId: String(buyer._id), name: buyer.name,
    model: clean(req.body.model, 80, 'desired model'),
    variant: clean(req.body.variant, 100, 'desired variant'),
    budget: number(req.body.budget, 1, 1_000_000_000, 'budget')
  }
  await change(req.params.id, cohort => {
    if (member.model.toLowerCase() !== cohort.model.toLowerCase()) fail(400, 'Choose this cohort’s model.')
    if (cohort.members.some(m => m.userId === member.userId)) fail(409, 'Buyer is already a member.')
    if (cohort.members.length >= cohort.target && req.user.role !== 'Admin') fail(409, 'This cohort is full.')
    cohort.members.push(member)
    if (active(cohort) && cohort.members.length === cohort.target) event(cohort, 'Your cohort reached its target size')
  }, req.user.role === 'Admin')
  res.status(201).json({ ok: true })
})
api.delete('/cohorts/:id/members/:buyerId', roles('Buyer', 'Admin'), async (req, res) => {
  if (req.user.role !== 'Admin' && req.userId !== req.params.buyerId) fail(403, 'You can only remove your own membership.')
  await change(req.params.id, cohort => {
    const members = cohort.members.filter(m => m.userId !== req.params.buyerId)
    if (members.length === cohort.members.length) fail(404, 'Member not found.')
    cohort.members = members
  }, req.user.role === 'Admin')
  res.json({ ok: true })
})
api.post('/cohorts/:id/bids', roles('Dealership'), async (req, res) => {
  const offer = {
    id: crypto.randomUUID(), dealerId: req.userId, dealer: req.user.name,
    price: number(req.body.price, 1, 1_000_000_000, 'final price per car'),
    discount: number(req.body.discount, 0, 100, 'discount', false),
    deliveryDays: number(req.body.deliveryDays, 1, 730, 'delivery timeline'),
    freebies: clean(req.body.freebies, 300, 'extras', true)
  }
  await change(req.params.id, cohort => {
    const previous = cohort.history.findLast(bid => bid.dealerId === req.userId)
    if (previous && offer.price >= previous.price) fail(409, 'An improved bid must lower your previous final price.')
    cohort.history.push({ ...offer, at: new Date() })
    cohort.status = 'Bidding'
    event(cohort, `${offer.dealer} placed a new bid`)
  })
  res.status(201).json({ ok: true })
})
api.post('/cohorts/:id/close', roles('Admin'), async (req, res) => {
  const cohort = await change(req.params.id, finalize)
  res.json(summary(cohort))
})
api.get('/notifications', roles(), async (req, res) => {
  const rows = await cohorts.find({ 'events.audience': req.userId }, { projection: { brand: 1, model: 1, events: 1 } }).toArray()
  const notifications = rows.flatMap(row => row.events.filter(e => e.audience.includes(req.userId)).map(({ audience, ...e }) => ({
    ...e, cohortId: String(row._id), title: `${row.brand} ${row.model}`
  }))).sort((a, b) => b.at - a.at)
  res.json(notifications.slice(0, 100))
})
api.get('/requests', async (req, res) => {
  const rows = await requests.find().sort({ _id: -1 }).toArray()
  const approved = await cohorts.find({ _id: { $in: rows.map(r => r._id) } }, { projection: { _id: 1 } }).toArray()
  const existing = new Set(approved.map(c => String(c._id)))
  res.json(rows.map(r => ({
    id: String(r._id), brand: r.brand, model: r.model, notes: r.notes, votes: r.voters.length,
    voted: r.voters.includes(req.userId), threshold, approved: existing.has(String(r._id))
  })))
})
api.post('/requests', roles('Buyer'), async (req, res) => {
  const brand = clean(req.body.brand, 60, 'brand')
  const model = clean(req.body.model, 80, 'model')
  const notes = clean(req.body.notes, 300, 'notes', true)
  try {
    const result = await requests.insertOne({ brand, model, notes, key: JSON.stringify([brand, model].map(s => s.toLowerCase().replace(/\s+/g, ' '))), voters: [req.userId] })
    broadcast()
    res.status(201).json({ id: String(result.insertedId) })
  } catch (error) {
    if (error.code === 11000) fail(409, 'This model already has a request. Upvote it instead.')
    throw error
  }
})
api.post('/requests/:id/vote', roles('Buyer'), async (req, res) => {
  const _id = id(req.params.id)
  if (await cohorts.findOne({ _id })) fail(409, 'This request is already a live cohort.')
  const result = await requests.updateOne({ _id }, { $addToSet: { voters: req.userId } })
  if (!result.matchedCount) fail(404, 'Request not found.')
  if (result.modifiedCount) broadcast()
  res.json({ ok: true })
})
api.post('/requests/:id/approve', roles('Admin'), async (req, res) => {
  const _id = id(req.params.id)
  const request = await requests.findOne({ _id })
  if (!request) fail(404, 'Request not found.')
  if (request.voters.length < threshold) fail(409, `This request needs at least ${threshold} votes.`)
  const cohort = makeCohort({ ...settings(req.body), brand: request.brand, model: request.model })
  const result = await cohorts.updateOne({ _id }, { $setOnInsert: cohort }, { upsert: true })
  if (result.upsertedCount) broadcast()
  res.json({ id: String(_id) })
})

api.use((req, res) => res.status(404).json({ error: 'API route not found.' }))
const dist = fileURLToPath(new URL('../client/dist', import.meta.url))
if (existsSync(dist)) {
  app.use(express.static(dist))
  app.get('/{*path}', (req, res) => res.sendFile('index.html', { root: dist }))
}
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error)
  const status = error.status || 500
  if (status >= 500) console.error(error)
  res.status(status).json({ error: status >= 500 ? 'Something went wrong. Please try again.' : error.message })
})
app.listen(Number(process.env.PORT || 4000), () => console.log('DealForge API ready'))
