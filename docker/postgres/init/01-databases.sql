-- Separate databases: owner data, the synthetic public demo, and disposable tests.
-- The demo database never receives owner data (VA-N02).
CREATE DATABASE vantage_demo;
CREATE DATABASE vantage_test;
-- Integration tests also get their own synthetic demo database.
CREATE DATABASE vantage_test_demo;
