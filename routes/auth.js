const router = require('express').Router()
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const db = require('../config/db')
const { authenticate } = require('../middleware/auth')
router.post('/register', async (req, res) => {
  const { name, email, password } = req.body || {}
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim().length > 100 ||
    typeof email !== 'string' ||
    email.length > 255 ||
    !/^\S+@[^@\s]+\.\S+$/.test(email.trim()) ||
    typeof password !== 'string' ||
    password.length < 8 ||
    Buffer.byteLength(password) > 72
  )
    return res
      .status(400)
      .json({
        message:
          'Check name, email and password (8 characters minimum, 72 bytes maximum).',
      })
  const result = await db.query(
    "INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,'tenant') ON CONFLICT(email) DO NOTHING RETURNING id,name,email,role",
    [name.trim(), email.trim().toLowerCase(), await bcrypt.hash(password, 12)],
  )
  if (!result.rows.length)
    return res.status(409).json({ message: 'Email already registered' })
  res
    .status(201)
    .json({ user: result.rows[0], message: 'Registration successful' })
})
router.post('/login', async (req, res) => {
  const { email, password } = req.body || {}
  if (
    typeof email !== 'string' ||
    typeof password !== 'string' ||
    Buffer.byteLength(password) > 72
  )
    return res.status(400).json({ message: 'Check your credentials' })
  const row = (
    await db.query(
      'SELECT id,name,email,role,password_hash FROM users WHERE email=$1',
      [email.trim().toLowerCase()],
    )
  ).rows[0]
  if (!row || !(await bcrypt.compare(password, row.password_hash)))
    return res.status(401).json({ message: 'Invalid email or password' })
  const { password_hash, ...user } = row
  const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET, {
    expiresIn: '8h',
    algorithm: 'HS256',
  })
  res.json({ token, user })
})
router.get('/me', authenticate, (req, res) => res.json(req.user))
module.exports = router
