-- Admin access and the PIN retry window belong to a registered device.
ALTER TABLE devices ADD COLUMN admin_until INTEGER NOT NULL DEFAULT 0;
ALTER TABLE devices ADD COLUMN pin_window INTEGER NOT NULL DEFAULT 0;
ALTER TABLE devices ADD COLUMN pin_attempts INTEGER NOT NULL DEFAULT 0;

-- Household profiles retain their configured IDs and attributes, with editable display settings.
CREATE TABLE profile_settings (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tone INTEGER NOT NULL CHECK (tone BETWEEN 0 AND 4),
  tasks INTEGER NOT NULL CHECK (tasks IN (0, 1)),
  calendar INTEGER NOT NULL CHECK (calendar IN (0, 1))
);

CREATE INDEX push_subs_device ON push_subs (device_id);
