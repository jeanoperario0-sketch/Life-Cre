-- Same one-time provisioning step as a managed database (docs/operations/database.md): an administrator
-- creates the extension the migrations need; the application role does not get superuser.
CREATE EXTENSION IF NOT EXISTS btree_gist;
