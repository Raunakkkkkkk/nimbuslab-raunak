const express = require("express");
const db = require("../config/db");
const selectHost = require("../config/placement");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

router.use(authenticate);

// Create a virtual machine
router.post("/", async (req, res) => {
    const { name, vcpu, ram, image_id, tenant_id } =
        req.body || {};

    if (
        typeof name !== "string" ||
        !name.trim() ||
        name.trim().length > 100 ||
        !Number.isSafeInteger(vcpu) || vcpu < 1 ||
        !Number.isSafeInteger(ram) || ram < 1 ||
        !Number.isSafeInteger(image_id) || image_id < 1
    ) {
        return res.status(400).json({
            message: "Invalid virtual machine details"
        });
    }

    const tenantId = req.user.role === "admin"
        ? tenant_id
        : req.user.id;

    if (!Number.isSafeInteger(tenantId) || tenantId < 1) {
        return res.status(400).json({
            message: "Select a valid tenant"
        });
    }

    let client;

    try {
        client = await db.connect();

        await client.query("BEGIN");

        // Prevent simultaneous resource allocation conflicts
        await client.query(
            "SELECT id FROM hosts ORDER BY id FOR UPDATE"
        );

        const tenant = await client.query(
            "SELECT id FROM users WHERE id = $1 AND role = 'tenant'",
            [tenantId]
        );

        if (!tenant.rows.length) {
            await client.query("ROLLBACK");

            return res.status(400).json({
                message: "Tenant not found"
            });
        }

        const image = await client.query(
            "SELECT id FROM os_images WHERE id = $1",
            [image_id]
        );

        if (!image.rows.length) {
            await client.query("ROLLBACK");

            return res.status(400).json({
                message: "Invalid operating system"
            });
        }

        const host = await selectHost(client, vcpu, ram);

        const result = await client.query(
            `INSERT INTO vms
            (name, tenant_id, host_id, image_id,
             vcpu, ram_gb, status)
            VALUES ($1, $2, $3, $4, $5, $6, 'running')
            RETURNING *`,
            [
                name.trim(),
                tenantId,
                host.id,
                image_id,
                vcpu,
                ram
            ]
        );

        const vm = result.rows[0];

        // Record creation and billing start
        await client.query(
            `INSERT INTO vm_events
            (vm_id, event_type, to_host, details)
            VALUES
            ($1, 'create', $2, 'VM created'),
            ($1, 'start', $2, 'VM started')`,
            [vm.id, host.id]
        );

        await client.query("COMMIT");

        res.status(201).json({
            message: "Virtual machine created successfully",
            vm,
            host: host.name
        });

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        if (error.message.startsWith("No ")) {
            return res.status(409).json({
                message: error.message
            });
        }

        console.error(error.code);

        res.status(500).json({
            message: "Unable to create virtual machine"
        });

    } finally {
        if (client) client.release();
    }
});

// Display virtual machines
router.get("/", async (req, res) => {
    try {
        let query = `
            SELECT v.*, h.name AS host_name,
            u.name AS tenant_name,
            o.name AS os_name
            FROM vms v
            JOIN hosts h ON v.host_id = h.id
            JOIN users u ON v.tenant_id = u.id
            JOIN os_images o ON v.image_id = o.id
        `;

        const values = [];

        if (req.user.role !== "admin") {
            query += " WHERE v.tenant_id = $1";
            values.push(req.user.id);
        }

        query += " ORDER BY v.id DESC";

        const result = await db.query(query, values);

        res.json(result.rows);

    } catch (error) {
        res.status(500).json({
            message: "Unable to fetch virtual machines"
        });
    }
});
// VM lifecycle management
router.patch("/:id", async (req, res) => {
    const id = Number(req.params.id);
    const { action, target_host } = req.body || {};

    if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({
            message: "Invalid VM ID"
        });
    }

    if (!["start", "stop", "terminate", "migrate"].includes(action)) {
        return res.status(400).json({
            message: "Invalid action"
        });
    }

    const config = require("../config/cloud");
    let client;

    try {
        client = await db.connect();
        await client.query("BEGIN");

        await client.query(
            "SELECT id FROM hosts ORDER BY id FOR UPDATE"
        );

        const result = await client.query(
            "SELECT * FROM vms WHERE id = $1 FOR UPDATE",
            [id]
        );

        const vm = result.rows[0];

        async function reject(status, message) {
            await client.query("ROLLBACK");
            return res.status(status).json({ message });
        }

        if (!vm) {
            return await reject(404, "VM not found");
        }

        if (
            req.user.role !== "admin" &&
            vm.tenant_id !== req.user.id
        ) {
            return await reject(403, "Access denied");
        }

        if (vm.status === "terminated") {
            return await reject(409, "VM already terminated");
        }

        let newStatus = vm.status;
        let newHost = vm.host_id;
        let details = "";

        // Stop virtual machine
        if (action === "stop") {
            if (vm.status !== "running") {
                return await reject(409, "VM is not running");
            }

            newStatus = "stopped";
            details = "VM stopped and resources released";
        }

        // Terminate virtual machine
        if (action === "terminate") {
            newStatus = "terminated";
            details = "VM permanently terminated";
        }

        // Start virtual machine
        if (action === "start") {
            if (vm.status !== "stopped") {
                return await reject(409, "VM is already running");
            }

            newStatus = "running";
            details = "VM restarted";
        }

        // Live migration
        if (action === "migrate") {
            if (req.user.role !== "admin") {
                return await reject(403, "Admin access required");
            }

            if (vm.status !== "running") {
                return await reject(
                    409, "Only running VMs can migrate"
                );
            }

            if (!Number.isInteger(target_host) || target_host < 1) {
                return await reject(400, "Invalid target host");
            }

            if (target_host === vm.host_id) {
                return await reject(
                    400, "Select a different host"
                );
            }

            newHost = target_host;
            details = "Live migration completed";
        }

        // Check host capacity before starting or migrating
        if (action === "start" || action === "migrate") {
            const hostResult = await client.query(
                `SELECT h.id, h.physical_cores, h.ram_gb,
                COALESCE(SUM(v.vcpu), 0) AS used_cpu,
                COALESCE(SUM(v.ram_gb), 0) AS used_ram
                FROM hosts h
                LEFT JOIN vms v
                ON h.id = v.host_id AND v.status = 'running'
                WHERE h.id = $1 AND h.powered_on = TRUE
                GROUP BY h.id`,
                [newHost]
            );

            const host = hostResult.rows[0];

            if (!host) {
                return await reject(
                    409, "Host unavailable or powered off"
                );
            }

            const freeCPU = Math.floor(
                host.physical_cores * config.cpuOvercommit
            ) - Number(host.used_cpu);

            const freeRAM =
                host.ram_gb - Number(host.used_ram);

            if (freeCPU < vm.vcpu) {
                return await reject(
                    409,
                    `Host has only ${freeCPU} free vCPUs`
                );
            }

            if (freeRAM < vm.ram_gb) {
                return await reject(
                    409,
                    `Host has only ${freeRAM} GB free RAM`
                );
            }
        }

        // Update VM state
        const updated = await client.query(
            `UPDATE vms
             SET status = $1, host_id = $2
             WHERE id = $3
             RETURNING *`,
            [newStatus, newHost, id]
        );

        // Record event for history and billing
        await client.query(
            `INSERT INTO vm_events
            (vm_id, event_type, from_host, to_host,
             details, event_time)
            VALUES ($1, $2, $3, $4, $5, clock_timestamp())`,
            [id, action, vm.host_id, newHost, details]
        );

        await client.query("COMMIT");

        res.json({
            message: details,
            vm: updated.rows[0]
        });

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        console.error(error.code);

        res.status(500).json({
            message: "Unable to perform VM operation"
        });

    } finally {
        if (client) client.release();
    }
});
module.exports = router;