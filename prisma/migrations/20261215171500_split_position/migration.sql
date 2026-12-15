-- Keep splits in the order the owner entered them. Rows created in one statement share a
-- timestamp, so creation time alone cannot order them.
ALTER TABLE "transaction_split" ADD COLUMN "position" SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE "transaction_split"
  ADD CONSTRAINT "transaction_split_position_range" CHECK ("position" >= 0 AND "position" < 20);

DROP INDEX "transaction_split_transaction_id_idx";
CREATE INDEX "transaction_split_transaction_id_position_idx" ON "transaction_split"("transaction_id", "position");
