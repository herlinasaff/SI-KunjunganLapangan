-- CreateEnum
CREATE TYPE "TingkatUrgensi" AS ENUM ('rendah', 'sedang', 'tinggi');

-- AlterTable
ALTER TABLE "kunjungan" ADD COLUMN     "catatan" TEXT,
ADD COLUMN     "tingkat_urgensi" "TingkatUrgensi" NOT NULL DEFAULT 'sedang';
