CREATE TABLE IF NOT EXISTS users (
 id SERIAL PRIMARY KEY, name VARCHAR(100) NOT NULL, email VARCHAR(255) UNIQUE NOT NULL,
 password_hash TEXT NOT NULL, role VARCHAR(20) NOT NULL DEFAULT 'tenant' CHECK(role IN ('tenant','admin')),
 created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS hosts (
 id SERIAL PRIMARY KEY, name VARCHAR(50) UNIQUE NOT NULL,
 physical_cores INTEGER NOT NULL CHECK(physical_cores>0), ram_gb INTEGER NOT NULL CHECK(ram_gb>0),
 powered_on BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS os_images(id SERIAL PRIMARY KEY, name VARCHAR(100) UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS vms (
 id SERIAL PRIMARY KEY, name VARCHAR(100) NOT NULL,
 tenant_id INTEGER NOT NULL REFERENCES users(id), host_id INTEGER NOT NULL REFERENCES hosts(id),
 image_id INTEGER NOT NULL REFERENCES os_images(id), vcpu INTEGER NOT NULL CHECK(vcpu>0),
 ram_gb INTEGER NOT NULL CHECK(ram_gb>0),
 status VARCHAR(20) NOT NULL DEFAULT 'running' CHECK(status IN ('running','stopped','terminated')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS vm_events (
 id SERIAL PRIMARY KEY, vm_id INTEGER NOT NULL REFERENCES vms(id),
 event_type VARCHAR(30) NOT NULL CHECK(event_type IN ('create','start','stop','migrate','terminate')),
 from_host INTEGER REFERENCES hosts(id), to_host INTEGER REFERENCES hosts(id),
 event_time TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), details TEXT
);
CREATE TABLE IF NOT EXISTS settings (
 id INTEGER PRIMARY KEY CHECK(id=1),
 placement_policy VARCHAR(20) NOT NULL CHECK(placement_policy IN ('best-fit','first-fit'))
);
CREATE INDEX IF NOT EXISTS idx_vm_tenant ON vms(tenant_id);
CREATE INDEX IF NOT EXISTS idx_vm_host ON vms(host_id,status);
CREATE INDEX IF NOT EXISTS idx_vm_events ON vm_events(vm_id,event_time,id);
