const cfg = require('../config/cloud')
const fs = require('node:fs')
const path = require('node:path')
async function initialize(client) {
  await client.query(
    fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'),
  )
  await client.query(
    'INSERT INTO settings(id,placement_policy) VALUES(1,$1) ON CONFLICT DO NOTHING',
    [cfg.defaultPlacement],
  )
  for (const name of [
    'Ubuntu 24.04 LTS',
    'Debian 12',
    'Rocky Linux 9',
    'Windows Server 2022',
  ])
    await client.query(
      'INSERT INTO os_images(name) VALUES($1) ON CONFLICT DO NOTHING',
      [name],
    )
  for (let n = 1; n <= cfg.hostCount; n++)
    await client.query(
      'INSERT INTO hosts(name,physical_cores,ram_gb) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
      ['Host-' + String(n).padStart(2, '0'), cfg.physicalCores, cfg.ramPerHost],
    )
}
module.exports = initialize
