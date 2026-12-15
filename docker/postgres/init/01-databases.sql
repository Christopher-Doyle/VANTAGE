-- Separate databases: owner data, the synthetic public demo, and disposable tests.
-- The demo database never receives owner data (VA-N02).
CREATE DATABASE vantage_demo;
CREATE DATABASE vantage_test;
