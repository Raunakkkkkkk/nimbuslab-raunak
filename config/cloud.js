const cloudConfig = {
    hostCount: 4,
    physicalCores: 16,
    ramPerHost: 32,
    cpuOvercommit: 1.5,

    get virtualCores() {
        return Math.floor(
            this.physicalCores * this.cpuOvercommit
        );
    },

    defaultPlacement: "best-fit",

    billing: {
        vcpuPerHour: 3,
        ramPerGBHour: 0.50,
        currency: "INR"
    }
};

module.exports = cloudConfig;