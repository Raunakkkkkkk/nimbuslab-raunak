const router = require('express').Router()
const db = require('../config/db')
const { authenticate, adminOnly } = require('../middleware/auth')
const { capacity, check } = require('../config/placement')
router.get('/hosts', authenticate, adminOnly, async (req, res) =>
  res.json(await capacity(db)),
)
router.get('/images', authenticate, async (req, res) => {
  res.json((await db.query('SELECT id,name FROM os_images ORDER BY id')).rows)
})
router.get('/tenants', authenticate, adminOnly, async (req, res) => {
  res.json(
    (
      await db.query(
        "SELECT id,name,email FROM users WHERE role='tenant' ORDER BY id",
      )
    ).rows,
  )
})
router.get('/settings', authenticate, adminOnly, async (req, res) => {
  res.json(
    (await db.query('SELECT placement_policy FROM settings WHERE id=1'))
      .rows[0],
  )
})
router.patch('/settings', authenticate, adminOnly, async (req, res) => {
  const policy = req.body?.placement_policy
  check(['best-fit', 'first-fit'].includes(policy), 'Invalid policy', 400)
  await db.query('UPDATE settings SET placement_policy=$1 WHERE id=1', [policy])
  res.json({ placement_policy: policy })
})
router.get('/events', authenticate, async (req, res) => {
  const owner = req.user.role === 'admin' ? null : req.user.id
  const { rows } = await db.query(
    `SELECT e.*,v.name vm_name,h.name source_host,d.name destination_host
    FROM vm_events e JOIN vms v ON e.vm_id=v.id
    LEFT JOIN hosts h ON e.from_host=h.id LEFT JOIN hosts d ON e.to_host=d.id
    WHERE ($1::int IS NULL OR v.tenant_id=$1) ORDER BY e.event_time DESC,e.id DESC LIMIT 100`,
    [owner],
  )
  res.json(rows)
})
module.exports = router
