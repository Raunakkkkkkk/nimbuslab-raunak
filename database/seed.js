const db = require("../config/db");
const config = require("../config/cloud");

async function initializeHosts() {
    try {
        for (let i = 1; i <= config.hostCount; i++) {
            await db.query(
                `INSERT INTO hosts
                (name, physical_cores, ram_gb)
                VALUES ($1, $2, $3)
                ON CONFLICT (name) DO NOTHING`,
                [
                    `Host-0${i}`,
                    config.physicalCores,
                    config.ramPerHost
                ]
            );
        }

        const result = await db.query(
            "SELECT * FROM hosts ORDER BY id"
        );

        console.table(result.rows);
        console.log("Physical hosts initialized successfully");

    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    } finally {
        await db.end();
    }
}

initializeHosts();