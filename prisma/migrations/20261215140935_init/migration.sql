-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('validated', 'committing', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "CategoryType" AS ENUM ('income', 'expense', 'transfer');

-- CreateEnum
CREATE TYPE "CategorisedBy" AS ENUM ('none', 'rule', 'manual');

-- CreateEnum
CREATE TYPE "RolloverMode" AS ENUM ('none', 'carry_unspent');

-- CreateEnum
CREATE TYPE "Cadence" AS ENUM ('weekly', 'monthly');

-- CreateTable
CREATE TABLE "user" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "csrf_token" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "login_throttle" (
    "key" CHAR(64) NOT NULL,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "last_failed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_throttle_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "account" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "currency_code" CHAR(3) NOT NULL DEFAULT 'ZAR',
    "opening_balance_minor" BIGINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_batch" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "filename_hash" CHAR(64) NOT NULL,
    "mapping_json" JSONB NOT NULL,
    "status" "ImportStatus" NOT NULL DEFAULT 'validated',
    "idempotency_key" VARCHAR(64) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "inserted_count" INTEGER NOT NULL DEFAULT 0,
    "duplicate_count" INTEGER NOT NULL DEFAULT 0,
    "error_count" INTEGER NOT NULL DEFAULT 0,
    "failure_code" VARCHAR(64),
    "imported_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "import_batch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaction" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "posted_at" DATE NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "cleaned_description" VARCHAR(500) NOT NULL,
    "source_reference" VARCHAR(120),
    "fingerprint" CHAR(64) NOT NULL,
    "categorised_by" "CategorisedBy" NOT NULL DEFAULT 'none',
    "rule_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaction_split" (
    "id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "category_id" UUID,
    "amount_minor" BIGINT NOT NULL,
    "note" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transaction_split_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "category" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "type" "CategoryType" NOT NULL,
    "parent_id" UUID,
    "color_index" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "year_month" CHAR(7) NOT NULL,
    "currency_code" CHAR(3) NOT NULL DEFAULT 'ZAR',
    "limit_minor" BIGINT NOT NULL,
    "rollover_mode" "RolloverMode" NOT NULL DEFAULT 'none',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "budget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categorisation_rule" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "priority" INTEGER NOT NULL,
    "matcher_json" JSONB NOT NULL,
    "category_id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "categorisation_rule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_item" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "category_id" UUID,
    "label" VARCHAR(80) NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "cadence" "Cadence" NOT NULL DEFAULT 'monthly',
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "recurring_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forecast_run" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "as_of_date" DATE NOT NULL,
    "horizon_days" SMALLINT NOT NULL,
    "assumptions_json" JSONB NOT NULL,
    "results_json" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forecast_run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_event" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "action" VARCHAR(64) NOT NULL,
    "resource_type" VARCHAR(40),
    "resource_id" UUID,
    "correlation_id" VARCHAR(64) NOT NULL,
    "metadata" JSONB,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "session_token_hash_key" ON "session"("token_hash");

-- CreateIndex
CREATE INDEX "session_user_id_idx" ON "session"("user_id");

-- CreateIndex
CREATE INDEX "session_expires_at_idx" ON "session"("expires_at");

-- CreateIndex
CREATE INDEX "login_throttle_last_failed_at_idx" ON "login_throttle"("last_failed_at");

-- CreateIndex
CREATE INDEX "account_user_id_idx" ON "account"("user_id");

-- CreateIndex
CREATE INDEX "import_batch_account_id_created_at_idx" ON "import_batch"("account_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "import_batch_account_id_idempotency_key_key" ON "import_batch"("account_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "transaction_account_id_posted_at_id_idx" ON "transaction"("account_id", "posted_at" DESC, "id");

-- CreateIndex
CREATE INDEX "transaction_batch_id_idx" ON "transaction"("batch_id");

-- CreateIndex
CREATE INDEX "transaction_rule_id_idx" ON "transaction"("rule_id");

-- CreateIndex
CREATE UNIQUE INDEX "transaction_account_id_fingerprint_key" ON "transaction"("account_id", "fingerprint");

-- CreateIndex
CREATE INDEX "transaction_split_transaction_id_idx" ON "transaction_split"("transaction_id");

-- CreateIndex
CREATE INDEX "transaction_split_category_id_idx" ON "transaction_split"("category_id");

-- CreateIndex
CREATE INDEX "category_parent_id_idx" ON "category"("parent_id");

-- CreateIndex
CREATE UNIQUE INDEX "category_user_id_name_key" ON "category"("user_id", "name");

-- CreateIndex
CREATE INDEX "budget_category_id_idx" ON "budget"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "budget_user_id_category_id_year_month_key" ON "budget"("user_id", "category_id", "year_month");

-- CreateIndex
CREATE INDEX "categorisation_rule_category_id_idx" ON "categorisation_rule"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "categorisation_rule_user_id_priority_key" ON "categorisation_rule"("user_id", "priority");

-- CreateIndex
CREATE INDEX "recurring_item_user_id_idx" ON "recurring_item"("user_id");

-- CreateIndex
CREATE INDEX "recurring_item_account_id_idx" ON "recurring_item"("account_id");

-- CreateIndex
CREATE INDEX "recurring_item_category_id_idx" ON "recurring_item"("category_id");

-- CreateIndex
CREATE INDEX "forecast_run_user_id_created_at_idx" ON "forecast_run"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "forecast_run_account_id_idx" ON "forecast_run"("account_id");

-- CreateIndex
CREATE INDEX "audit_event_user_id_occurred_at_idx" ON "audit_event"("user_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_event_occurred_at_idx" ON "audit_event"("occurred_at");

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batch" ADD CONSTRAINT "import_batch_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "import_batch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "categorisation_rule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_split" ADD CONSTRAINT "transaction_split_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_split" ADD CONSTRAINT "transaction_split_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "category" ADD CONSTRAINT "category_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "category" ADD CONSTRAINT "category_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget" ADD CONSTRAINT "budget_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget" ADD CONSTRAINT "budget_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categorisation_rule" ADD CONSTRAINT "categorisation_rule_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categorisation_rule" ADD CONSTRAINT "categorisation_rule_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_item" ADD CONSTRAINT "recurring_item_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_item" ADD CONSTRAINT "recurring_item_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_item" ADD CONSTRAINT "recurring_item_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forecast_run" ADD CONSTRAINT "forecast_run_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forecast_run" ADD CONSTRAINT "forecast_run_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Integrity guards enforced by the database itself (defence in depth).
-- ---------------------------------------------------------------------------

ALTER TABLE "account" ADD CONSTRAINT "account_currency_code_iso" CHECK ("currency_code" ~ '^[A-Z]{3}$');
ALTER TABLE "budget" ADD CONSTRAINT "budget_currency_code_iso" CHECK ("currency_code" ~ '^[A-Z]{3}$');
ALTER TABLE "budget" ADD CONSTRAINT "budget_year_month_format" CHECK ("year_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "budget" ADD CONSTRAINT "budget_limit_non_negative" CHECK ("limit_minor" >= 0);
ALTER TABLE "categorisation_rule" ADD CONSTRAINT "rule_priority_non_negative" CHECK ("priority" >= 0);
ALTER TABLE "forecast_run" ADD CONSTRAINT "forecast_horizon_supported" CHECK ("horizon_days" IN (30, 60, 90));
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_fingerprint_hex" CHECK ("fingerprint" ~ '^[0-9a-f]{64}$');
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_version_positive" CHECK ("version" >= 1);
ALTER TABLE "import_batch" ADD CONSTRAINT "import_batch_counts_non_negative"
  CHECK ("inserted_count" >= 0 AND "duplicate_count" >= 0 AND "error_count" >= 0);

-- A transaction is financially immutable after import: only annotations may change.
CREATE FUNCTION "transaction_financial_immutability"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."account_id" IS DISTINCT FROM OLD."account_id"
     OR NEW."batch_id" IS DISTINCT FROM OLD."batch_id"
     OR NEW."posted_at" IS DISTINCT FROM OLD."posted_at"
     OR NEW."amount_minor" IS DISTINCT FROM OLD."amount_minor"
     OR NEW."description" IS DISTINCT FROM OLD."description"
     OR NEW."fingerprint" IS DISTINCT FROM OLD."fingerprint" THEN
    RAISE EXCEPTION 'transaction % is financially immutable', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "transaction_financial_immutability"
  BEFORE UPDATE ON "transaction"
  FOR EACH ROW EXECUTE FUNCTION "transaction_financial_immutability"();

-- Split invariant: sum(split.amount_minor) = transaction.amount_minor, checked at commit
-- time so a split set can be replaced inside one database transaction.
CREATE FUNCTION "transaction_split_sum_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target uuid;
  expected bigint;
  actual bigint;
  split_count integer;
BEGIN
  IF TG_TABLE_NAME = 'transaction' THEN
    target := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN
    target := OLD."transaction_id";
  ELSE
    target := NEW."transaction_id";
  END IF;

  SELECT t."amount_minor" INTO expected FROM "transaction" t WHERE t."id" = target;
  IF NOT FOUND THEN
    RETURN NULL; -- parent deleted in the same transaction (cascade)
  END IF;

  SELECT COALESCE(SUM(s."amount_minor"), 0), COUNT(*) INTO actual, split_count
    FROM "transaction_split" s WHERE s."transaction_id" = target;

  IF split_count = 0 OR actual <> expected THEN
    RAISE EXCEPTION 'splits for transaction % sum to % but the amount is %', target, actual, expected
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "transaction_split_sum_check"
  AFTER INSERT OR UPDATE OR DELETE ON "transaction_split"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "transaction_split_sum_check"();

CREATE CONSTRAINT TRIGGER "transaction_requires_splits"
  AFTER INSERT ON "transaction"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "transaction_split_sum_check"();
