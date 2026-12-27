const jwt = require("jsonwebtoken");
const db = require("../config/db");

async function authenticate(req, res, next) {
    const header = req.headers.authorization;

    if (!header || !header.startsWith("Bearer ")) {
        return res.status(401).json({
            message: "Login required"
        });
    }

    const token = header.slice(7);

    let decoded;

    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET, {
            algorithms: ["HS256"]
        });
    } catch (error) {
        return res.status(401).json({
            message: "Invalid or expired token"
        });
    }

    try {
        const result = await db.query(
            "SELECT id, name, email, role FROM users WHERE id = $1",
            [decoded.id]
        );

        if (!result.rows.length) {
            return res.status(401).json({
                message: "User not found"
            });
        }

        req.user = result.rows[0];
        next();

    } catch (error) {
        return res.status(500).json({
            message: "Authentication failed"
        });
    }
}

function adminOnly(req, res, next) {
    if (req.user?.role !== "admin") {
        return res.status(403).json({
            message: "Administrator access required"
        });
    }

    next();
}

module.exports = { authenticate, adminOnly };