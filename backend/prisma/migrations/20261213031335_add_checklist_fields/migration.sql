-- AlterTable
ALTER TABLE "jenis_layanan" ADD COLUMN     "template_checklist" JSONB;

-- AlterTable
ALTER TABLE "kunjungan" ADD COLUMN     "hasil_checklist" JSONB;
