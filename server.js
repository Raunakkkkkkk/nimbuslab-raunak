require("dotenv").config();

const express = require("express");
const path = require("path");
const db = require("./config/db");

const app = express();

app.use(express.json());

// Authentication routes
app.use("/api/auth", require("./routes/auth"));

// Virtual machine management
app.use("/api/vms", require("./routes/vms"));

// Dashboard and host management
app.use("/api", require("./routes/dashboard"));

// Billing system
app.use("/api", require("./routes/billing"));

// Health endpoint
app.get("/health", async (req, res) => {
    try {
        await db.query("SELECT 1");

        res.status(200).json({
            status: "ok",
            service: "NimbusLab",
            database: "connected",
            timestamp: new Date().toISOString()
        });

    } catch (error) {
        res.status(503).json({
            status: "error",
            database: "disconnected"
        });
    }
});

// Handle unknown API endpoints
app.use("/api", (req, res) => {
    res.status(404).json({
        message: "API endpoint not found"
    });
});

// Serve frontend
app.use(express.static(path.join(__dirname, "public")));

const PORT = process.env.PORT || 3000;

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
    });
}

module.exports = app;