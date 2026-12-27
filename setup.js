const fs = require('node:fs')
const crypto = require('node:crypto')
const dotenv = require('dotenv')
async function setup() {
  const env = fs.existsSync('.env') ? dotenv.parse(fs.readFileSync('.env')) : {}
  const url = env.DATABASE_URL || process.env.NIMBUS_URL
  if (!url || !/^postgres(ql)?:\/\/[^\s]+$/i.test(url))
    throw Error(
      'Use the complete pooled URL from Neon Connect. Do not include DATABASE_URL= in the prompt.',
    )
  const additions = []
  if (!env.DATABASE_URL) additions.push('DATABASE_URL="' + url + '"')
  if (!env.JWT_SECRET)
    additions.push('JWT_SECRET=' + crypto.randomBytes(64).toString('hex'))
  if (additions.length)
    fs.appendFileSync('.env', '\n' + additions.join('\n') + '\n', {
      mode: 0o600,
    })
  dotenv.config({ quiet: true })
  const pool = require('./config/db')
  try {
    const c = await pool.connect()
    try {
      await c.query('BEGIN')
      await require('./database/seed')(c)
      const created = await require('./database/createAdmin')(c)
      await c.query('COMMIT')
      console.log(
        created
          ? 'Admin created.'
          : 'Existing admin retained. No passwords changed.',
      )
      console.log('Database ready. Existing VMs and billing history retained.')
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {})
      throw e
    } finally {
      c.release()
    }
  } finally {
    await pool.end()
  }
}
setup().catch((e) => {
  console.error(
    e.message.startsWith('Fresh database') ||
      e.message.startsWith('Use the complete')
      ? e.message
      : 'Setup failed. Check the URL in .env and your connection. Code: ' +
          (e.code || 'configuration'),
  )
  process.exitCode = 1
})
