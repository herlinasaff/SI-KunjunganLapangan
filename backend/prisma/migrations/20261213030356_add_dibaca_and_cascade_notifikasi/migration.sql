-- DropForeignKey
ALTER TABLE "notifikasi" DROP CONSTRAINT "notifikasi_kunjungan_id_fkey";

-- AlterTable
ALTER TABLE "notifikasi" ADD COLUMN     "dibaca" BOOLEAN NOT NULL DEFAULT false;

-- AddForeignKey
ALTER TABLE "notifikasi" ADD CONSTRAINT "notifikasi_kunjungan_id_fkey" FOREIGN KEY ("kunjungan_id") REFERENCES "kunjungan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
