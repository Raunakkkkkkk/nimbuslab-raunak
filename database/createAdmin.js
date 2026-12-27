const bcrypt = require('bcryptjs')
module.exports = async function ensureAdmin(client) {
  if (
    (await client.query("SELECT id FROM users WHERE role='admin' LIMIT 1")).rows
      .length
  )
    return false
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase()
  const password = process.env.ADMIN_PASSWORD
  if (
    !email ||
    !password ||
    password.length < 12 ||
    Buffer.byteLength(password) > 72
  )
    throw Error(
      'Fresh database: set ADMIN_EMAIL and ADMIN_PASSWORD (12-72 ASCII characters) in .env and retry.',
    )
  await client.query(
    "INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,'admin')",
    ['Raunak Mishra', email, await bcrypt.hash(password, 12)],
  )
  return true
}
