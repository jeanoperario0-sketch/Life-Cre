-- Local only: separate database for the automated test suite.
CREATE DATABASE lifeos_test OWNER lifeos;
\connect lifeos
CREATE EXTENSION IF NOT EXISTS btree_gist;
\connect lifeos_test
CREATE EXTENSION IF NOT EXISTS btree_gist;
