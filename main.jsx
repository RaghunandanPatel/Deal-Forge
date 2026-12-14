import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, ArrowLeft, Bell, CarFront, Check, ChevronRight, Clock3, Gavel, Menu, Plus, ShieldCheck, Trophy, Users, X } from 'lucide-react'
import './style.css'

const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value)
const dateTime = value => new Date(value).toLocaleString()
const active = row => ['Open', 'Bidding'].includes(row.status)
const roles = ['Buyer', 'Dealership', 'Admin']
const go = (path = '') => { location.hash = path }
const cars = { 'Mercedes-Benz': 0, BMW: 1, Audi: 2 }
const roleLabel = { Buyer: 'Buyer', Dealership: 'Dealership', Admin: 'Admin' }

async function api(path, token, options = {}) {
  const response = await fetch('/api' + path, {
    ...options,
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(options.body ? { 'Content-Type': 'application/json' } : {}) }
  })
  const data = await response.json()
  if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed.'), { status: response.status })
  return data
}

function useResource(path, token, revision) {
  const [state, setState] = useState({})
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    api(path, token, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setState({ path, token, data })
    }).catch(error => {
      if (!controller.signal.aborted) setState(old => ({ path, token, error: error.message, data: old.path === path && old.token === token ? old.data : undefined }))
    })
    return () => controller.abort()
  }, [path, token, revision])
  return path && state.path === path && state.token === token ? state : {}
}

function Logo() {
  return <a className="logo" href="#" aria-label="DealForge home"><span><CarFront size={20} /></span>Deal<span className="forge">Forge</span></a>
}
function Status({ value }) {
  return <span className={'status ' + value.toLowerCase()}><i />{value === 'Bidding' ? 'Bidding live' : value}</span>
}
function Button({ children, kind = 'primary', className = '', ...props }) {
  return <button className={`btn ${kind} ${className}`} {...props}>{children}</button>
}
function Countdown({ deadline }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const total = Math.max(0, Math.floor((Date.parse(deadline) - now) / 1000))
  const days = Math.floor(total / 86400)
  const hours = Math.floor(total / 3600) % 24
  const minutes = Math.floor(total / 60) % 60
  return <span title={dateTime(deadline)}>{days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m ${total % 60}s`}</span>
}
function CarImage({ row }) {
  return Object.hasOwn(cars, row.brand) ? <img src={`/car-${cars[row.brand]}.webp`} alt={`${row.brand} sedan`} /> : <CarFront size={62} strokeWidth={1} />
}
function Progress({ row }) {
  return <div className="progress" role="progressbar" aria-label="Cohort filled" aria-valuenow={Math.min(row.count, row.target)} aria-valuemin={0} aria-valuemax={row.target}><div style={{ width: Math.min(100, row.count / row.target * 100) + '%' }} /></div>
}
function CohortCard({ row }) {
  return <article className="cohort-card">
    <a href={`#cohort/${row.id}`} className="car-image" aria-label={`View ${row.brand} ${row.model}`}><CarImage row={row} /><Status value={row.status} /></a>
    <div className="card-body">
      <p className="brand">{row.brand}</p><h3>{row.model}</h3><p className="muted variant">{row.variant || 'Multiple variants'}</p>
      <div className="meter-caption"><span><Users size={15} /> {row.count} of {row.target} buyers</span><strong>{Math.round(row.count / row.target * 100)}% filled</strong></div>
      <Progress row={row} />
      <div className="card-bottom"><span><Clock3 size={16} /> {active(row) ? <Countdown deadline={row.deadline} /> : row.status === 'Won' ? 'Winner declared' : 'Bidding closed'}</span><a href={`#cohort/${row.id}`}>View cohort <ChevronRight size={15} /></a></div>
    </div>
  </article>
}
const steps = [
  [Users, 'Join a cohort', 'Find the car you want and pool your buying power with people who want it too.'],
  [Gavel, 'Watch dealers compete', 'Dealerships bid against each other. Follow every offer on the live leaderboard.'],
  [Trophy, 'Get the best deal', 'When bidding closes, the lowest final price wins for everyone in the cohort.']
]
function Landing({ rows, error }) {
  return <>
    <section className="hero">
      <div className="hero-art" />
      <div className="wrap hero-content">
        <span className="hero-tag"><i /> THE CAR BUYING COLLECTIVE</span>
        <h1>Buy together.<br /><em>Drive better.</em></h1>
        <p>Join buyers who want the same car and let dealerships compete for your business. See every bid. Get the group’s best price.</p>
        <div className="actions"><Button onClick={() => go('cohorts')}>Explore cohorts <ArrowRight size={19} /></Button><a className="btn secondary" href="#how">How it works <ChevronRight size={18} /></a></div>
      </div>
      
    </section>
    <section className="wrap section live-section">
      <div className="section-head"><div><p className="eyebrow"><span /> THE MARKETPLACE</p><h2>Live cohorts</h2><p className="muted">Find your next car and see who’s buying alongside you.</p></div><a className="inline-link" href="#cohorts">View all cohorts <ArrowRight size={17} /></a></div>
      <CohortGrid rows={rows?.filter(active).slice(0, 3)} error={error} />
    </section>
    <section id="how" className="how"><div className="wrap section"><p className="eyebrow"><span /> HOW IT WORKS</p><h2>One group. A better price.</h2><div className="steps">{steps.map(([Icon, title, body]) => <article className="panel" key={title}><div className="icon-tile"><Icon size={22} /></div><h3>{title}</h3><p className="muted">{body}</p></article>)}</div></div></section>
  </>
}
function CohortGrid({ rows, error }) {
  if (error && !rows) return <p className="notice" role="alert">{error}</p>
  if (!rows) return <p className="notice">Loading cohorts…</p>
  if (!rows.length) return <p className="notice">No cohorts match your selection.</p>
  return <div className="cohort-grid">{rows.map(row => <CohortCard key={row.id} row={row} />)}</div>
}
function Cohorts({ rows, error, admin, open }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')
  const matches = rows?.filter(row => (filter === 'All' || row.status === filter) && `${row.brand} ${row.model} ${row.variant}`.toLowerCase().includes(search.toLowerCase().trim()))
  return <main className="wrap page"><div className="section-head"><div><p className="eyebrow"><span /> THE MARKETPLACE</p><h1>Explore cohorts</h1><p className="muted">Find the model you want and follow the bidding.</p></div>{admin && <Button onClick={() => open('create')}><Plus size={18} /> Create cohort</Button>}</div>
    <div className="toolbar"><div className="filters">{['All', 'Open', 'Bidding', 'Closed', 'Won'].map(status => <button key={status} type="button" className={filter === status ? 'selected' : ''} onClick={() => setFilter(status)}>{status}</button>)}</div><input aria-label="Search cohorts" placeholder="Search brand or model" value={search} onChange={e => setSearch(e.target.value)} /></div>
    <CohortGrid rows={matches} error={error} />
  </main>
}
function BidRows({ bids, history, winner }) {
  if (!bids.length) return <p className="notice">No bids yet.</p>
  return <div className="bid-list">{bids.map((bid, index) => <div className="bid" key={bid.id}>
    <div className={'rank ' + (!history && index === 0 ? 'first' : '')}>{history ? <Gavel size={16} /> : index + 1}</div>
    <div className="bid-info"><strong>{bid.dealer}</strong><p className="muted">{bid.discount}% discount · {bid.deliveryDays} days delivery</p>{bid.freebies && <p className="muted">Extras · {bid.freebies}</p>}{history && <p className="muted">{dateTime(bid.at)}</p>}</div>
    <div className="bid-price"><strong>{money(bid.price)}</strong><p className="muted">{winner?.id === bid.id ? 'Winning bid' : 'per car'}</p></div>
  </div>)}</div>
}
function Detail({ row, error, user, open }) {
  const [history, setHistory] = useState(false)
  if (!row) return <main className="wrap page"><a className="inline-link" href="#cohorts"><ArrowLeft size={16} /> Cohorts</a><p className="notice">{error || 'Loading cohort…'}</p></main>
  const admin = user?.role === 'Admin'
  return <main className="wrap page">
    <a className="inline-link back" href="#cohorts"><ArrowLeft size={16} /> All cohorts</a>
    {error && <p className="notice" role="alert">{error}</p>}
    <div className="detail-intro panel">
      <div><Status value={row.status} /><p className="brand">{row.brand}</p><h1>{row.model}</h1><p className="muted">{row.variant || 'Multiple variants'}</p>
      <div className="actions">
        {active(row) && !user && <a className="btn primary" href="#login">Sign in to participate <ArrowRight size={17} /></a>}
        {active(row) && user?.role === 'Buyer' && (row.joined ? <Button kind="secondary" onClick={() => open('leave')}>Leave cohort</Button> : <Button disabled={row.count >= row.target} onClick={() => open('join')}>{row.count >= row.target ? 'Cohort full' : 'Join cohort'}</Button>)}
        {active(row) && user?.role === 'Dealership' && <Button onClick={() => open('bid')}><Gavel size={17} /> {row.bids.some(bid => bid.dealerId === user.id) ? 'Improve bid' : 'Place a bid'}</Button>}
        {admin && <><Button onClick={() => open('join')}><Plus size={17} /> Add buyer</Button>{active(row) && <Button kind="secondary" onClick={() => open('close')}>Close bidding</Button>}</>}
      </div></div>
      <div className="detail-image"><CarImage row={row} /></div>
    </div>
    <div className="detail-stats">
      <div className="panel"><p className="muted"><Users size={17} /> Cohort filled</p><strong>{row.count} / {row.target} buyers</strong><Progress row={row} /></div>
      <div className="panel"><p className="muted"><Clock3 size={17} /> {active(row) ? 'Bidding closes in' : 'Bidding status'}</p><strong>{active(row) ? <Countdown deadline={row.deadline} /> : 'Closed'}</strong>{active(row) && <small className="muted">{dateTime(row.deadline)}</small>}</div>
      <div className="panel"><p className="muted"><Trophy size={17} /> {row.winner ? 'Winning offer' : 'Best offer'}</p><strong>{row.best ? money(row.best.price) : '—'}</strong>{row.best && <small className="muted">{row.best.dealer}</small>}</div>
    </div>
    <div className="detail-grid">
      <section className="panel"><div className="section-head"><h2>{history ? 'Bid history' : 'Leaderboard'}</h2><Button kind="secondary" onClick={() => setHistory(!history)}>{history ? 'Leaderboard' : 'Bid history'}</Button></div>
      <p className="muted detail-copy">{history ? 'Every submitted offer, newest first.' : 'Offers ranked by final price per car.'}</p>
      <BidRows bids={history ? row.history : row.bids} history={history} winner={row.winner} /></section>
      <section className="panel"><h2>Members</h2>{!user ? <p className="notice">Sign in to view members and their desired variants.</p> : !row.members.length ? <p className="notice">No buyers have joined yet.</p> : row.members.map(member => <div className="member" key={member.userId}>
        <div className="avatar">{member.name.slice(0, 1).toUpperCase()}</div><div><strong>{member.name}</strong><p className="muted">{member.model} · {member.variant}</p>{member.budget && <p className="muted">Budget {money(member.budget)}</p>}</div>
        {admin && <button className="icon-button" title={`Remove ${member.name}`} aria-label={`Remove ${member.name}`} onClick={() => open('remove', member)}><X size={17} /></button>}</div>)}</section>
    </div>
  </main>
}
function Requests({ rows, error, user, open, mutate }) {
  return <main className="wrap page"><div className="section-head"><div><p className="eyebrow"><span /> COMMUNITY REQUESTS</p><h1>Request a cohort</h1><p className="muted">Show demand for a model you’d like to buy together.</p></div>{user?.role === 'Buyer' && <Button onClick={() => open('request')}><Plus size={18} /> New request</Button>}</div>
  {!user && <p className="notice"><a className="inline-link" href="#login">Sign in</a> to submit and vote on requests.</p>}
  {error && <p className="notice" role="alert">{error}</p>}
  {!rows ? <p className="notice">Loading requests…</p> : !rows.length ? <p className="notice">No requests yet.</p> : <div className="request-list">{rows.map(row => <article className="panel request-card" key={row.id}><div><p className="brand">{row.brand}</p><h3>{row.model}</h3>{row.notes && <p className="muted">{row.notes}</p>}<p className="vote-count">{row.votes} / {row.threshold} votes</p></div>
    {row.approved ? <a className="btn secondary" href={`#cohort/${row.id}`}>View cohort <ArrowRight size={16} /></a> : user?.role === 'Buyer' ? <Button kind="secondary" disabled={row.voted} onClick={() => mutate(`/requests/${row.id}/vote`, {}, 'Vote recorded')}>{row.voted ? <><Check size={17} /> Voted</> : <><Plus size={17} /> Upvote</>}</Button> : user?.role === 'Admin' && <Button disabled={row.votes < row.threshold} onClick={() => open('approve', row)}>Approve cohort</Button>}
  </article>)}</div>}
  </main>
}

function Field({ label, ...props }) {
  return <label className="field"><span>{label}</span><input required {...props} /></label>
}
function Auth({ signup, authenticate }) {
  const [role, setRole] = useState('Buyer')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const values = Object.fromEntries(new FormData(e.currentTarget))
    try { await authenticate(signup, { ...values, role }) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return <main className="wrap page auth-page"><section className="panel auth-panel"><div className="icon-tile"><ShieldCheck size={24} /></div><h1>{signup ? 'Create an account' : 'Welcome back'}</h1><p className="muted">{signup ? 'Choose how you’ll use DealForge.' : 'Sign in to your DealForge account.'}</p>
    <form onSubmit={submit}><fieldset><legend>Account role</legend><div className="filters">{roles.map(value => <button type="button" key={value} aria-pressed={role === value} className={role === value ? 'selected' : ''} onClick={() => setRole(value)}>{value}</button>)}</div></fieldset>
    {signup && <Field label={role === 'Dealership' ? 'Dealership name' : 'Full name'} name="name" autoComplete="name" maxLength={80} />}
    <Field label="Email" name="email" type="email" autoComplete="email" />
    <Field label="Password" name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 10 : undefined} />
    {signup && role === 'Admin' && <Field label="Admin invitation code" name="adminCode" type="password" autoComplete="off" />}
    {error && <p className="form-error" role="alert">{error}</p>}
    <Button disabled={busy} type="submit">{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'} <ArrowRight size={17} /></Button></form>
    <p className="muted auth-switch">{signup ? 'Already have an account?' : 'New to DealForge?'} <a className="inline-link" href={signup ? '#login' : '#signup'}>{signup ? 'Sign in' : 'Create an account'}</a></p>
  </section></main>
}
const modalTitles = {
  create: 'Create cohort', approve: 'Approve cohort', join: 'Join cohort', leave: 'Leave cohort',
  remove: 'Remove member', bid: 'Submit a bid', close: 'Close bidding', request: 'Request a cohort'
}
function Modal({ modal, row, user, token, revision, dismiss, submit }) {
  const { name, item } = modal
  const admin = user?.role === 'Admin'
  const buyers = useResource(name === 'join' && admin ? '/buyers' : null, token, revision)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dialog = React.useRef(null)
  useEffect(() => { dialog.current.showModal() }, [])
  const prior = row?.bids.find(bid => bid.dealerId === user?.id)
  async function handle(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.currentTarget))
    if (data.deadline) data.deadline = new Date(data.deadline).toISOString()
    setError('')
    setBusy(true)
    try { await submit(data) } catch (err) { setError(err.message); setBusy(false) }
  }
  const title = admin && name === 'join' ? 'Add buyer' : name === 'bid' && prior ? 'Improve your bid' : modalTitles[name]
  return <dialog ref={dialog} onCancel={e => { e.preventDefault(); if (!busy) dismiss() }} aria-labelledby="modal-title"><div className="modal-top"><h2 id="modal-title">{title}</h2><button className="icon-button" disabled={busy} aria-label="Close dialog" onClick={dismiss}><X size={20} /></button></div>
    <form onSubmit={handle}>
    {['create', 'request'].includes(name) && <><Field label="Brand" name="brand" maxLength={60} /><Field label="Model" name="model" maxLength={80} /></>}
    {name === 'request' && <Field label="Notes (optional)" name="notes" maxLength={300} required={false} />}
    {name === 'approve' && <p className="muted">{item.brand} {item.model} · {item.votes} votes</p>}
    {['create', 'approve'].includes(name) && <><Field label="Featured variant (optional)" name="variant" maxLength={100} required={false} /><Field label="Target buyers" name="target" type="number" min="1" max="500" defaultValue="10" /><Field label="Bidding deadline (local time)" name="deadline" type="datetime-local" /></>}
    {name === 'join' && <>
      {admin && <label className="field"><span>Buyer</span><select name="userId" required defaultValue=""><option value="" disabled>{buyers.error || (buyers.data ? 'Select a buyer' : 'Loading buyers…')}</option>{buyers.data?.filter(buyer => !row.members.some(m => m.userId === buyer.id)).map(buyer => <option value={buyer.id} key={buyer.id}>{buyer.name} ({buyer.email})</option>)}</select></label>}
      <Field label="Desired model" name="model" value={row.model} readOnly /><Field label="Desired variant" name="variant" defaultValue={row.variant} maxLength={100} /><Field label="Budget (₹)" name="budget" type="number" min="1" max="1000000000" />
    </>}
    {name === 'bid' && <><p className="muted">{prior ? `Enter a final price below ${money(prior.price)}.` : 'Offer a final price per car after discounts. Extras appear separately.'}</p>
      <Field label="Final price per car (₹)" name="price" type="number" min="1" max={prior ? prior.price - 1 : 1000000000} />
      <Field label="Discount (%)" name="discount" type="number" min="0" max="100" step="0.01" defaultValue={prior?.discount} />
      <Field label="Delivery (days)" name="deliveryDays" type="number" min="1" max="730" defaultValue={prior?.deliveryDays} />
      <Field label="Extras (optional)" name="freebies" maxLength={300} required={false} defaultValue={prior?.freebies} />
    </>}
    {name === 'close' && <p className="muted">Close bidding now and declare the lowest final price the winner. If there are no bids, the cohort closes without a winner.</p>}
    {name === 'leave' && <p className="muted">Leave the {row.brand} {row.model} cohort?</p>}
    {name === 'remove' && <p className="muted">Remove {item.name} from the {row.brand} {row.model} cohort?</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="actions"><Button type="submit" disabled={busy}>{busy ? 'Saving…' : title}</Button><Button type="button" kind="secondary" disabled={busy} onClick={dismiss}>Cancel</Button></div>
    </form></dialog>
}
function readSession() {
  try { return JSON.parse(localStorage.getItem('dealforge-session')) || null } catch { return null }
}
function App() {
  const [session, setSession] = useState(readSession)
  const [route, setRoute] = useState(() => location.hash.slice(1))
  const [revision, refresh] = React.useReducer(value => value + 1, 0)
  const [modal, setModal] = useState(null)
  const [menu, setMenu] = useState(false)
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [seen, setSeen] = useState(() => {
    try { return JSON.parse(localStorage.getItem('dealforge-seen')) || {} } catch { return {} }
  })
  const token = session?.token
  const user = session?.user
  const detailId = route.startsWith('cohort/') ? route.split('/')[1] : null
  const landing = !route || route === 'how'
  const listing = useResource(landing || route === 'cohorts' ? '/cohorts' : null, token, revision)
  const detail = useResource(detailId ? '/cohorts/' + encodeURIComponent(detailId) : null, token, revision)
  const requestRows = useResource(route === 'requests' ? '/requests' : null, token, revision)
  const notices = useResource(user ? '/notifications' : null, token, revision)
  const unread = notices.data?.filter(n => new Date(n.at).getTime() > (seen[user?.id] || 0)).length || 0

  useEffect(() => {
    const listener = () => {
      const next = location.hash.slice(1)
      setRoute(next)
      setMenu(false)
      setNoticeOpen(false)
      setModal(null)
      if (next === 'how') requestAnimationFrame(() => document.getElementById('how')?.scrollIntoView())
      else window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', listener)
    if (location.hash === '#how') listener()
    return () => window.removeEventListener('hashchange', listener)
  }, [])
  useEffect(() => {
    const stream = new EventSource('/api/updates')
    stream.onmessage = refresh
    const timer = setInterval(refresh, 15_000)
    return () => { stream.close(); clearInterval(timer) }
  }, [])
  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    api('/me', token, { signal: controller.signal }).catch(error => {
      if (error.status === 401) {
        localStorage.removeItem('dealforge-session')
        setSession(null)
      }
    })
    return () => controller.abort()
  }, [token])
  useEffect(() => {
    if (!feedback) return
    const timer = setTimeout(() => setFeedback(null), 5000)
    return () => clearTimeout(timer)
  }, [feedback])

  function open(name, item) { setModal({ name, item }) }
  async function authenticate(signup, data) {
    const signed = await api('/auth/' + (signup ? 'signup' : 'login'), null, { method: 'POST', body: JSON.stringify(data) })
    localStorage.setItem('dealforge-session', JSON.stringify(signed))
    setSession(signed)
    go('cohorts')
  }
  function signOut() {
    localStorage.removeItem('dealforge-session')
    setSession(null)
    setNoticeOpen(false)
    go('')
  }
  async function mutate(path, data, message, method = 'POST', bubble = false) {
    try {
      const result = await api(path, token, { method, ...(method === 'DELETE' ? {} : { body: JSON.stringify(data) }) })
      setFeedback({ message })
      refresh()
      return result
    } catch (error) {
      if (error.status === 401) signOut()
      if (bubble && error.status !== 401) throw error
      setFeedback({ message: error.message, error: true })
    }
  }
  async function submit(data) {
    const base = '/cohorts/' + detailId
    const map = {
      create: ['/cohorts', 'Cohort created'], approve: [`/requests/${modal.item?.id}/approve`, 'Cohort approved'],
      request: ['/requests', 'Request submitted'], join: [base + '/members', user.role === 'Admin' ? 'Buyer added' : 'You joined the cohort'],
      leave: [base + '/members/' + user.id, 'You left the cohort', 'DELETE'],
      remove: [base + '/members/' + modal.item?.userId, 'Member removed', 'DELETE'],
      bid: [base + '/bids', 'Bid submitted'], close: [base + '/close', 'Bidding closed']
    }
    const [path, message, method] = map[modal.name]
    const result = await mutate(path, data, message, method, true)
    if (result?.id && ['create', 'approve'].includes(modal.name)) go('cohort/' + result.id)
    setModal(null)
  }
  function toggleNotices() {
    setNoticeOpen(!noticeOpen)
  }
  function markRead() {
    const next = { ...seen, [user.id]: Date.now() }
    setSeen(next)
    localStorage.setItem('dealforge-seen', JSON.stringify(next))
  }

  return <>
    <header className="header"><div className="wrap nav"><Logo /><button className="icon-button mobile-menu" aria-label="Toggle menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Menu size={22} /></button>
      <nav className={menu ? 'nav-links show' : 'nav-links'} aria-label="Main navigation"><a className={route === 'cohorts' || detailId ? 'current' : ''} href="#cohorts">Cohorts</a><a className={route === 'requests' ? 'current' : ''} href="#requests">Requests</a><a className={route === 'how' ? 'current' : ''} href="#how" onClick={() => { setMenu(false); if (route === 'how') document.getElementById('how')?.scrollIntoView() }}>How it works</a></nav>
      <div className="nav-actions">{user ? <><span className="role-label">{roleLabel[user.role]}</span><button className="icon-button bell" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} aria-expanded={noticeOpen} onClick={toggleNotices}><Bell size={20} />{unread > 0 && <i />}</button><Button kind="secondary" onClick={signOut}>Sign out</Button></> : <><a className="sign-in" href="#login">Sign in</a><a className="btn primary nav-cta" href="#signup">Get started <ArrowRight size={16} /></a></>}</div>
    </div>
    {noticeOpen && user && <aside className="notification panel" aria-label="Notifications"><div className="section-head"><h3>Notifications</h3>{unread > 0 && <button className="inline-link" onClick={markRead}>Mark all read</button>}</div>
      {notices.error ? <p className="muted">{notices.error}</p> : notices.data?.length ? notices.data.map(n => <a className="notification-row" href={`#cohort/${n.cohortId}`} key={n.id} onClick={() => setNoticeOpen(false)}><strong>{n.title}</strong><span>{n.message}</span><small>{dateTime(n.at)}</small></a>) : <p className="muted">{notices.data ? 'No notifications yet.' : 'Loading notifications…'}</p>}</aside>}
    </header>
    {landing ? <main><Landing rows={listing.data} error={listing.error} /></main> : route === 'cohorts' ? <Cohorts rows={listing.data} error={listing.error} admin={user?.role === 'Admin'} open={open} /> :
      route === 'requests' ? <Requests rows={requestRows.data} error={requestRows.error} user={user} open={open} mutate={mutate} /> :
      detailId ? <Detail key={detailId} row={detail.data} error={detail.error} user={user} open={open} /> :
      ['login', 'signup'].includes(route) ? <Auth key={route} signup={route === 'signup'} authenticate={authenticate} /> :
      <main className="wrap page"><h1>Page not found</h1><a className="inline-link" href="#cohorts">Explore cohorts</a></main>}
    <footer><div className="wrap footer"><Logo /><div><a href="#cohorts">Cohorts</a><a href="#requests">Requests</a></div><small>© {new Date().getFullYear()} DealForge</small></div></footer>
    {modal && user && <Modal key={modal.name} modal={modal} row={detail.data} user={user} token={token} revision={revision} dismiss={() => setModal(null)} submit={submit} />}
    {feedback && <div className={`toast ${feedback.error ? 'error' : ''}`} role={feedback.error ? 'alert' : 'status'}>{feedback.error ? null : <Check size={18} />}{feedback.message}</div>}
  </>
}

createRoot(document.getElementById('root')).render(<App />)
