const config = require("./cloud");

async function selectHost(client, vcpu, ram) {
    const settings = await client.query(
        "SELECT placement_policy FROM settings WHERE id = 1"
    );

    const policy = settings.rows[0]?.placement_policy
        || config.defaultPlacement;

    const result = await client.query(`
        SELECT h.id, h.name, h.physical_cores, h.ram_gb,
        COALESCE(SUM(v.vcpu), 0) AS used_cpu,
        COALESCE(SUM(v.ram_gb), 0) AS used_ram
        FROM hosts h
        LEFT JOIN vms v
        ON h.id = v.host_id AND v.status = 'running'
        WHERE h.powered_on = TRUE
        GROUP BY h.id
        ORDER BY h.id
    `);

    const hosts = result.rows.map(host => ({
        id: host.id,
        name: host.name,
        freeCPU: Math.floor(
            host.physical_cores * config.cpuOvercommit
        ) - Number(host.used_cpu),
        freeRAM: host.ram_gb - Number(host.used_ram)
    }));

    if (!hosts.length) {
        throw new Error("No powered-on hosts available");
    }

    const eligible = hosts.filter(host =>
        host.freeCPU >= vcpu && host.freeRAM >= ram
    );

    if (!eligible.length) {
        if (!hosts.some(h => h.freeCPU >= vcpu)) {
            throw new Error(
                `No host has ${vcpu} free vCPUs`
            );
        }

        if (!hosts.some(h => h.freeRAM >= ram)) {
            throw new Error(
                `No host has ${ram} GB free RAM`
            );
        }

        throw new Error(
            "No single host has enough CPU and RAM together"
        );
    }

    if (policy === "first-fit") {
        return eligible[0];
    }

    eligible.sort((a, b) => {
        const scoreA =
            (a.freeCPU - vcpu) / config.virtualCores +
            (a.freeRAM - ram) / config.ramPerHost;

        const scoreB =
            (b.freeCPU - vcpu) / config.virtualCores +
            (b.freeRAM - ram) / config.ramPerHost;

        return scoreA - scoreB || a.id - b.id;
    });

    return eligible[0];
}

module.exports = selectHost;