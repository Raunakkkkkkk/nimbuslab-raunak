const router = require('express').Router()
const db = require('../config/db')
const { authenticate } = require('../middleware/auth')
const { check, capacity, selectHost } = require('../config/placement')
router.use(authenticate)
const positive = (n) => Number.isInteger(n) && n > 0 && n <= 2147483647
// All allocation changes acquire the same four locks in host ID order.
async function locked(work) {
  const c = await db.connect()
  try {
    await c.query('BEGIN')
    await c.query('SELECT id FROM hosts ORDER BY id FOR UPDATE')
    const value = await work(c)
    await c.query('COMMIT')
    return value
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}
async function log(c, id, type, from, to) {
  await c.query(
    `INSERT INTO vm_events(vm_id,event_type,from_host,to_host,event_time)
    VALUES($1,$2,$3,$4,clock_timestamp())`,
    [id, type, from, to],
  )
}
router.get('/', async (req, res) => {
  const tenant = req.user.role === 'admin' ? null : req.user.id
  const { rows } = await db.query(
    `SELECT v.*,h.name host_name,u.name tenant_name,i.name os_name
    FROM vms v JOIN hosts h ON v.host_id=h.id JOIN users u ON v.tenant_id=u.id
    JOIN os_images i ON v.image_id=i.id WHERE ($1::int IS NULL OR v.tenant_id=$1)
    ORDER BY v.id DESC`,
    [tenant],
  )
  res.json(rows)
})
router.post('/', async (req, res) => {
  const { name, vcpu, ram, image_id, tenant_id } = req.body || {}
  const owner = req.user.role === 'admin' ? tenant_id : req.user.id
  check(
    typeof name === 'string' &&
      name.trim() &&
      name.trim().length <= 100 &&
      [vcpu, ram, image_id, owner].every(positive),
    'Check machine name, size, image and tenant',
    400,
  )
  const result = await locked(async (c) => {
    check(
      (
        await c.query("SELECT id FROM users WHERE id=$1 AND role='tenant'", [
          owner,
        ])
      ).rows.length,
      'Unknown tenant',
      400,
    )
    check(
      (await c.query('SELECT id FROM os_images WHERE id=$1', [image_id])).rows
        .length,
      'Unknown image',
      400,
    )
    const policy = (
      await c.query('SELECT placement_policy FROM settings WHERE id=1')
    ).rows[0].placement_policy
    const host = selectHost(await capacity(c), vcpu, ram, policy)
    const vm = (
      await c.query(
        `INSERT INTO vms(name,tenant_id,host_id,image_id,vcpu,ram_gb)
      VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
        [name.trim(), owner, host.id, image_id, vcpu, ram],
      )
    ).rows[0]
    await log(c, vm.id, 'create', null, host.id)
    await log(c, vm.id, 'start', null, host.id)
    return { vm, host: host.name, message: 'VM created' }
  })
  res.status(201).json(result)
})
router.patch('/:id', async (req, res) => {
  const id = Number(req.params.id)
  const { action, target_host } = req.body || {}
  check(
    positive(id) && ['start', 'stop', 'terminate', 'migrate'].includes(action),
    'Invalid VM or action',
    400,
  )
  if (action === 'migrate')
    check(req.user.role === 'admin', 'Only admins can migrate VMs', 403)
  const vm = await locked(async (c) => {
    const current = (
      await c.query('SELECT * FROM vms WHERE id=$1 FOR UPDATE', [id])
    ).rows[0]
    check(
      current &&
        (req.user.role === 'admin' || current.tenant_id === req.user.id),
      'VM not found',
      404,
    )
    check(current.status !== 'terminated', 'This VM has been terminated')
    if (action === 'start')
      check(current.status === 'stopped', 'VM already running')
    if (action === 'stop' || action === 'migrate')
      check(current.status === 'running', 'VM must be running')
    const destination = action === 'migrate' ? target_host : current.host_id
    if (action === 'migrate')
      check(
        positive(destination) && destination !== current.host_id,
        'Choose another host',
        400,
      )
    if (action === 'start' || action === 'migrate') {
      const host = (await capacity(c)).find((h) => h.id === destination)
      check(host?.powered_on, 'Host unavailable or powered off')
      check(
        host.free_vcpu >= current.vcpu,
        'Host has only ' + host.free_vcpu + ' free vCPUs',
      )
      check(
        host.free_ram >= current.ram_gb,
        'Host has only ' + host.free_ram + ' GB free RAM',
      )
    }
    const state = {
      start: 'running',
      migrate: 'running',
      stop: 'stopped',
      terminate: 'terminated',
    }[action]
    const updated = await c.query(
      'UPDATE vms SET status=$1,host_id=$2 WHERE id=$3 RETURNING *',
      [state, destination, id],
    )
    await log(c, id, action, current.host_id, destination)
    return updated.rows[0]
  })
  res.json({
    vm,
    message: action === 'migrate' ? 'Migration complete' : 'VM ' + vm.status,
  })
})
module.exports = router
