require('dotenv').config({ quiet: true })
const express = require('express')
const path = require('node:path')
const db = require('./config/db')
const app = express()
const roll_no = '2500321540148'
let commit = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7)
if (!commit && !process.env.VERCEL && require('node:fs').existsSync('.git')) {
  try {
    commit = require('node:child_process')
      .execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
        encoding: 'utf8',
      })
      .trim()
  } catch {
    commit = 'local'
  }
}
app.disable('x-powered-by')
app.use(express.json({ limit: '32kb' }))
app.get('/health', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const info = {
    roll_no,
    problem: 1,
    commit: commit || (process.env.VERCEL ? 'unavailable' : 'local'),
  }
  try {
    await db.query('SELECT 1')
    res.json({ ...info, status: 'ok', database: 'connected' })
  } catch {
    res.status(503).json({ ...info, status: 'error', database: 'disconnected' })
  }
})
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
app.get('/api/rates', (req, res) => res.json(require('./config/cloud').billing))
app.use('/api/auth', require('./routes/auth'))
app.use('/api/vms', require('./routes/vms'))
app.use('/api', require('./routes/dashboard'))
app.use('/api', require('./routes/billing'))
app.use('/api', (req, res) =>
  res.status(404).json({ message: 'Unknown API route' }),
)
app.use(express.static(path.join(__dirname, 'public')))
app.get('/', (req, res) => res.redirect('/index.html'))
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err)
  if (err.publicStatus)
    return res.status(err.publicStatus).json({ message: err.message })
  if (err.status === 400 || err.status === 413)
    return res.status(err.status).json({ message: 'Invalid request body' })
  console.error('Request failed', err.code || 'server error')
  res
    .status(500)
    .json({ message: 'Request failed. Check database access and schema.' })
})
if (require.main === module && !process.env.VERCEL) {
  app.listen(process.env.PORT || 3000, () =>
    console.log('NimbusLab ready on port', process.env.PORT || 3000),
  )
}
module.exports = app
