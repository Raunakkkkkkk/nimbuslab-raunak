const express = require("express");
const db = require("../config/db");
const config = require("../config/cloud");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

router.get("/tenants/:id/bill", authenticate, async (req, res) => {
    try {
        const tenantId = Number(req.params.id);

        if (!Number.isSafeInteger(tenantId) || tenantId < 1) {
            return res.status(400).json({
                message: "Invalid tenant ID"
            });
        }

        // Prevent tenants from viewing another tenant's bill
        if (
            req.user.role !== "admin" &&
            req.user.id !== tenantId
        ) {
            return res.status(403).json({
                message: "Access denied"
            });
        }

        const tenant = await db.query(
            `SELECT id, name, email FROM users
             WHERE id = $1 AND role = 'tenant'`,
            [tenantId]
        );

        if (!tenant.rows.length) {
            return res.status(404).json({
                message: "Tenant not found"
            });
        }

        // Calculate actual running periods from event history
        const result = await db.query(`
            WITH lifecycle AS (
                SELECT
                    e.vm_id,
                    e.event_type,
                    e.event_time,
                    LEAD(e.event_time) OVER (
                        PARTITION BY e.vm_id
                        ORDER BY e.id
                    ) AS next_event
                FROM vm_events e
                JOIN vms v ON v.id = e.vm_id
                WHERE v.tenant_id = $1
                AND e.event_type IN (
                    'start', 'stop', 'terminate'
                )
            ),
            runtime AS (
                SELECT
                    vm_id,
                    SUM(
                        GREATEST(
                            EXTRACT(EPOCH FROM (
                                COALESCE(next_event, NOW())
                                - event_time
                            )),
                            0
                        )
                    ) AS running_seconds
                FROM lifecycle
                WHERE event_type = 'start'
                GROUP BY vm_id
            )
            SELECT
                v.id,
                v.name,
                v.vcpu,
                v.ram_gb,
                v.status,
                COALESCE(r.running_seconds, 0)
                AS running_seconds
            FROM vms v
            LEFT JOIN runtime r ON v.id = r.vm_id
            WHERE v.tenant_id = $1
            ORDER BY v.id
        `, [tenantId]);

        let totalCPUCost = 0;
        let totalRAMCost = 0;

        const machines = result.rows.map(vm => {
            const seconds = Number(vm.running_seconds);
            const hours = seconds / 3600;

            const cpuCost =
                hours * vm.vcpu * config.billing.vcpuPerHour;

            const ramCost =
                hours * vm.ram_gb * config.billing.ramPerGBHour;

            totalCPUCost += cpuCost;
            totalRAMCost += ramCost;

            return {
                id: vm.id,
                name: vm.name,
                status: vm.status,
                vcpu: vm.vcpu,
                ram_gb: vm.ram_gb,
                running_seconds: Math.floor(seconds),
                running_hours: Number(hours.toFixed(4)),
                cpu_cost: Number(cpuCost.toFixed(2)),
                ram_cost: Number(ramCost.toFixed(2)),
                total_cost: Number(
                    (cpuCost + ramCost).toFixed(2)
                )
            };
        });

        res.json({
            tenant: tenant.rows[0],
            currency: config.billing.currency,
            rates: config.billing,
            machines,
            total_cpu_cost: Number(totalCPUCost.toFixed(2)),
            total_ram_cost: Number(totalRAMCost.toFixed(2)),
            total_bill: Number(
                (totalCPUCost + totalRAMCost).toFixed(2)
            ),
            generated_at: new Date().toISOString()
        });

    } catch (error) {
        console.error(error.code);

        res.status(500).json({
            message: "Unable to calculate bill"
        });
    }
});

module.exports = router;