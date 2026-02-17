/*
  Warnings:

  - The `currency` column on the `payment_plans` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `frequency` column on the `payment_plans` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `currency` column on the `payments` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- CreateEnum
CREATE TYPE "PaymentFrequency" AS ENUM ('WEEKLY', 'MONTHLY', 'QUARTERLY');

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('GHS', 'USD');

-- AlterTable
ALTER TABLE "payment_plans" DROP COLUMN "currency",
ADD COLUMN     "currency" "Currency" NOT NULL DEFAULT 'GHS',
DROP COLUMN "frequency",
ADD COLUMN     "frequency" "PaymentFrequency" NOT NULL DEFAULT 'MONTHLY';

-- AlterTable
ALTER TABLE "payments" DROP COLUMN "currency",
ADD COLUMN     "currency" "Currency" NOT NULL DEFAULT 'GHS';
