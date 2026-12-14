import bcrypt from 'bcryptjs'
import { connect, event, makeCohort } from './db.js'

const { client, users, cohorts, requests } = await connect()
try {
  const password = process.env.SEED_PASSWORD
  if (!password || password.length < 10 || Buffer.byteLength(password) > 72) throw Error('Set SEED_PASSWORD before seeding.')
  const hash = await bcrypt.hash(password, 12)
  const rows = [
    ['Aarav Shah', 'buyer', 'Buyer'], ['Diya Mehta', 'diya', 'Buyer'], ['Ishaan Rao', 'ishaan', 'Buyer'],
    ['Sana Khan', 'sana', 'Buyer'], ['Kabir Joshi', 'kabir', 'Buyer'], ['Maya Singh', 'maya', 'Buyer'],
    ['Neel Patel', 'neel', 'Buyer'], ['Anaya Iyer', 'anaya', 'Buyer'], ['Riya Desai', 'riya', 'Buyer'],
    ['Silver Star Motors', 'dealer', 'Dealership'], ['Autobahn Collective', 'autobahn', 'Dealership'],
    ['Quattro Autohaus', 'quattro', 'Dealership'], ['DealForge Admin', 'admin', 'Admin']
  ]
  const accounts = []
  for (const [name, alias, role] of rows) {
    const email = alias + '@dealforge.test'
    accounts.push(await users.findOneAndUpdate({ email }, { $setOnInsert: { email, name, role, password: hash } }, { upsert: true, returnDocument: 'after' }))
  }
  await cohorts.createIndex({ seedKey: 1 }, { unique: true, sparse: true })
  const specs = [
    { brand: 'Audi', model: 'A4', variant: 'Technology', count: 4, target: 10, days: 6, price: 4_590_000 },
    { brand: 'BMW', model: '3 Series', variant: '330Li M Sport', count: 6, target: 10, days: 4, price: 5_780_000 },
    { brand: 'Mercedes-Benz', model: 'C-Class', variant: 'C 220d AMG Line', count: 8, target: 10, days: 2, price: 5_620_000 }
  ]
  for (const [index, spec] of specs.entries()) {
    const deadline = new Date(Date.now() + (spec.days * 24 + 6) * 3_600_000)
    const cohort = makeCohort({ ...spec, deadline })
    cohort.seedKey = spec.brand
    cohort.members = accounts.slice(1, spec.count + 1).map(({ _id, name }) => ({
      userId: String(_id), name, model: spec.model, variant: spec.variant, budget: spec.price + 250_000
    }))
    if (index) {
      const dealers = accounts.slice(9, index + 10)
      cohort.history = dealers.map(({ _id, name }, rank) => ({
        id: crypto.randomUUID(), dealerId: String(_id), dealer: name,
        price: spec.price + rank * 95_000, discount: 8 - rank, deliveryDays: 21 + rank * 7,
        freebies: rank ? 'Complimentary detailing' : 'First service included',
        at: new Date(Date.now() - rank * 3_600_000)
      })).reverse()
      cohort.status = 'Bidding'
      event(cohort, `${cohort.history.at(-1).dealer} placed a new bid`)
    }
    await cohorts.updateOne({ seedKey: cohort.seedKey }, { $setOnInsert: cohort }, { upsert: true })
  }
  const key = JSON.stringify(['volvo', 'xc60'])
  await requests.updateOne({ key }, { $setOnInsert: {
    key, brand: 'Volvo', model: 'XC60', notes: 'Looking for the B5 mild hybrid in a dark exterior.',
    voters: accounts.slice(1, 4).map(account => String(account._id))
  } }, { upsert: true })
  console.log('Seeded sample cohorts and accounts. See README for demo logins.')
} finally {
  await client.close()
}
