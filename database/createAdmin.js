require("dotenv").config();

const db = require("../config/db");
const bcrypt = require("bcryptjs");

async function createAdmin() {
    try {
        const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
        const password = process.env.ADMIN_PASSWORD;

        if (!email || !password || password.length < 12 ||
            Buffer.byteLength(password) > 72) {
            throw new Error("Check admin credentials in .env");
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const result = await db.query(
            `INSERT INTO users
            (name, email, password_hash, role)
            VALUES ($1, $2, $3, 'admin')
            ON CONFLICT (email) DO NOTHING
            RETURNING id, name, role`,
            ["Raunak Mishra", email, hashedPassword]
        );

        if (result.rows.length) {
            console.log("Admin account created successfully");
        } else {
            console.log("Email already exists. No changes made.");
        }

    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    } finally {
        await db.end();
    }
}

createAdmin();