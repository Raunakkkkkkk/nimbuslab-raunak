module.exports = {
  hostCount: 4,
  physicalCores: 16,
  ramPerHost: 32,
  cpuOvercommit: 1.5,
  defaultPlacement: 'best-fit',
  billing: { vcpuPerHour: 3, ramPerGBHour: 0.5, currency: 'INR' },
}
