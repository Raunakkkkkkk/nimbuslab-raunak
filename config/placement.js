const config = require('./cloud')
function check(ok, message, status = 409) {
  if (!ok) throw Object.assign(new Error(message), { publicStatus: status })
}
async function capacity(db) {
  const { rows } = await db.query(`
    SELECT h.*, COALESCE(SUM(v.vcpu),0)::int used_vcpu,
      COALESCE(SUM(v.ram_gb),0)::int used_ram, COUNT(v.id)::int running_vms
    FROM hosts h LEFT JOIN vms v ON h.id=v.host_id AND v.status='running'
    GROUP BY h.id ORDER BY h.id`)
  return rows.map((h) => {
    const total = Math.floor(h.physical_cores * config.cpuOvercommit)
    return {
      ...h,
      total_vcpu: total,
      total_ram: h.ram_gb,
      free_vcpu: total - h.used_vcpu,
      free_ram: h.ram_gb - h.used_ram,
      cpu_usage: +((100 * h.used_vcpu) / total).toFixed(1),
      ram_usage: +((100 * h.used_ram) / h.ram_gb).toFixed(1),
    }
  })
}
function selectHost(hosts, cpu, ram, policy) {
  const online = hosts.filter((h) => h.powered_on)
  check(online.length, 'No powered-on hosts available')
  check(
    online.some((h) => h.free_vcpu >= cpu),
    'No host has ' + cpu + ' free vCPUs',
  )
  check(
    online.some((h) => h.free_ram >= ram),
    'No host has ' + ram + ' GB free RAM',
  )
  const eligible = online.filter((h) => h.free_vcpu >= cpu && h.free_ram >= ram)
  check(eligible.length, 'No single host has enough CPU and RAM together')
  const score = (h) =>
    (h.free_vcpu - cpu) / h.total_vcpu + (h.free_ram - ram) / h.total_ram
  if (policy === 'best-fit')
    eligible.sort((a, b) => score(a) - score(b) || a.id - b.id)
  return eligible[0]
}
module.exports = { capacity, selectHost, check }
