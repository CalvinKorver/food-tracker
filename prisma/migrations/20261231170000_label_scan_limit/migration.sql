-- AlterTable
ALTER TABLE "users" ADD COLUMN "is_superuser" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "label_scan_counts" (
    "key" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "label_scan_counts_pkey" PRIMARY KEY ("key","day")
);

-- The owner's account has no scan limit.
UPDATE "users" SET "is_superuser" = true WHERE lower("email") = 'calvin@foodtracker.local';
