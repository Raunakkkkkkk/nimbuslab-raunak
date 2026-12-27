const jwt = require('jsonwebtoken')
const db = require('../config/db')
async function authenticate(req, res, next) {
  let id
  try {
    const match = /^Bearer (\S+)$/.exec(req.get('Authorization') || '')
    if (!match) return res.status(401).json({ message: 'Login required' })
    id = jwt.verify(match[1], process.env.JWT_SECRET, {
      algorithms: ['HS256'],
    }).id
    if (!Number.isSafeInteger(id)) throw Error()
  } catch {
    return res.status(401).json({ message: 'Sign in again' })
  }
  req.user = (
    await db.query('SELECT id,name,email,role FROM users WHERE id=$1', [id])
  ).rows[0]
  if (!req.user) return res.status(401).json({ message: 'Account unavailable' })
  next()
}
function adminOnly(req, res, next) {
  if (req.user.role !== 'admin')
    return res.status(403).json({ message: 'Administrator access required' })
  next()
}
module.exports = { authenticate, adminOnly }
