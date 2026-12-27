require('dotenv').config({ quiet: true })
const { Pool } = require('pg')
if (!process.env.DATABASE_URL || !process.env.JWT_SECRET)
  throw Error('Missing configuration. Run npm run setup in the project folder.')
const connectionString = process.env.DATABASE_URL.replace(
  /sslmode=require(?=&|$)/,
  'sslmode=verify-full',
)
const pool = new Pool({
  connectionString,
  max: 5,
  connectionTimeoutMillis: 15000,
  idleTimeoutMillis: 10000,
})
pool.on('error', (err) => console.error('Database pool error', err.code))
module.exports = pool
