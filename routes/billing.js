const router = require('express').Router()
const { authenticate } = require('../middleware/auth')
const { check } = require('../config/placement')
const db = require('../config/db')
const rates = require('../config/cloud').billing
const round = (n) => Number(n.toFixed(2))
router.get('/tenants/:id/bill', authenticate, async (req, res) => {
  const id = Number(req.params.id)
  check(Number.isInteger(id) && id > 0 && id <= 2147483647, 'Invalid ID', 400)
  check(req.user.role === 'admin' || id === req.user.id, 'Access denied', 403)
  const tenant = (
    await db.query(
      "SELECT id,name,email FROM users WHERE id=$1 AND role='tenant'",
      [id],
    )
  ).rows[0]
  check(tenant, 'Tenant not found', 404)
  // Exclude migrations before pairing each start with the next lifecycle boundary.
  const { rows } = await db.query(
    `
    WITH periods AS (
      SELECT e.vm_id,e.event_type,e.event_time,
        LEAD(e.event_time) OVER(PARTITION BY e.vm_id ORDER BY e.id) AS finish
      FROM vm_events e JOIN vms v ON e.vm_id=v.id
      WHERE v.tenant_id=$1 AND e.event_type IN ('start','stop','terminate')
    ), runtime AS (
      SELECT vm_id,SUM(GREATEST(0,EXTRACT(EPOCH FROM (COALESCE(finish,NOW())-event_time)))) AS seconds
      FROM periods WHERE event_type='start' GROUP BY vm_id
    )
    SELECT v.*,COALESCE(r.seconds,0) AS seconds FROM vms v LEFT JOIN runtime r ON v.id=r.vm_id
    WHERE v.tenant_id=$1 ORDER BY v.id`,
    [id],
  )
  let cpu = 0,
    ram = 0
  const machines = rows.map(({ seconds, ...vm }) => {
    const hours = Number(seconds) / 3600
    const c = hours * vm.vcpu * rates.vcpuPerHour
    const r = hours * vm.ram_gb * rates.ramPerGBHour
    cpu += c
    ram += r
    return {
      ...vm,
      running_seconds: Math.floor(seconds),
      running_hours: +hours.toFixed(4),
      cpu_cost: round(c),
      ram_cost: round(r),
      total_cost: round(c + r),
    }
  })
  res.json({
    tenant,
    rates,
    machines,
    currency: rates.currency,
    total_cpu_cost: round(cpu),
    total_ram_cost: round(ram),
    total_bill: round(cpu + ram),
    generated_at: new Date().toISOString(),
  })
})
module.exports = router
