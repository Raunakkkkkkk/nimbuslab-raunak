const express = require("express");
const db = require("../config/db");
const config = require("../config/cloud");
const { authenticate, adminOnly } = require("../middleware/auth");

const router = express.Router();

// Host resource monitoring
router.get("/hosts", authenticate, adminOnly, async (req, res) => {
    try {
        const result = await db.query(`
            SELECT h.id, h.name, h.physical_cores,
            h.ram_gb, h.powered_on,
            COALESCE(SUM(v.vcpu), 0) AS used_cpu,
            COALESCE(SUM(v.ram_gb), 0) AS used_ram,
            COUNT(v.id) AS running_vms
            FROM hosts h
            LEFT JOIN vms v
            ON h.id = v.host_id AND v.status = 'running'
            GROUP BY h.id
            ORDER BY h.id
        `);

        const hosts = result.rows.map(host => {
            const totalCPU = Math.floor(
                host.physical_cores * config.cpuOvercommit
            );

            const usedCPU = Number(host.used_cpu);
            const usedRAM = Number(host.used_ram);

            return {
                id: host.id,
                name: host.name,
                powered_on: host.powered_on,
                physical_cores: host.physical_cores,
                total_vcpu: totalCPU,
                used_vcpu: usedCPU,
                free_vcpu: totalCPU - usedCPU,
                total_ram: host.ram_gb,
                used_ram: usedRAM,
                free_ram: host.ram_gb - usedRAM,
                running_vms: Number(host.running_vms),
                cpu_usage: Number(
                    ((usedCPU / totalCPU) * 100).toFixed(1)
                ),
                ram_usage: Number(
                    ((usedRAM / host.ram_gb) * 100).toFixed(1)
                )
            };
        });

        res.json(hosts);

    } catch (error) {
        res.status(500).json({
            message: "Unable to load host resources"
        });
    }
});

// Operating system catalogue
router.get("/images", authenticate, async (req, res) => {
    try {
        const result = await db.query(
            "SELECT id, name FROM os_images ORDER BY id"
        );

        res.json(result.rows);

    } catch (error) {
        res.status(500).json({
            message: "Unable to load OS images"
        });
    }
});

// Tenant list
router.get("/tenants", authenticate, adminOnly,
    async (req, res) => {
        try {
            const result = await db.query(
                `SELECT id, name, email
                 FROM users
                 WHERE role = 'tenant'
                 ORDER BY id`
            );

            res.json(result.rows);

        } catch (error) {
            res.status(500).json({
                message: "Unable to load tenants"
            });
        }
    }
);

// Get placement policy
router.get("/settings", authenticate, adminOnly,
    async (req, res) => {
        try {
            const result = await db.query(
                "SELECT placement_policy FROM settings WHERE id = 1"
            );

            res.json(result.rows[0]);

        } catch (error) {
            res.status(500).json({
                message: "Unable to load settings"
            });
        }
    }
);

// Update placement policy
router.patch("/settings", authenticate, adminOnly,
    async (req, res) => {
        try {
            const { placement_policy } = req.body || {};

            if (!["best-fit", "first-fit"].includes(placement_policy)) {
                return res.status(400).json({
                    message: "Invalid placement policy"
                });
            }

            await db.query(
                `UPDATE settings
                 SET placement_policy = $1
                 WHERE id = 1`,
                [placement_policy]
            );

            res.json({
                message: "Placement policy updated",
                placement_policy
            });

        } catch (error) {
            res.status(500).json({
                message: "Unable to update policy"
            });
        }
    }
);

// VM event history
router.get("/events", authenticate, async (req, res) => {
    try {
        let query = `
            SELECT e.*, v.name AS vm_name,
            h1.name AS source_host,
            h2.name AS destination_host
            FROM vm_events e
            JOIN vms v ON v.id = e.vm_id
            LEFT JOIN hosts h1 ON e.from_host = h1.id
            LEFT JOIN hosts h2 ON e.to_host = h2.id
        `;

        const values = [];

        if (req.user.role !== "admin") {
            query += " WHERE v.tenant_id = $1";
            values.push(req.user.id);
        }

        query += " ORDER BY e.event_time DESC, e.id DESC LIMIT 100";

        const result = await db.query(query, values);

        res.json(result.rows);

    } catch (error) {
        res.status(500).json({
            message: "Unable to load event history"
        });
    }
});

module.exports = router;