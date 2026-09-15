-- DropForeignKey
ALTER TABLE "SaasFeedback" DROP CONSTRAINT IF EXISTS "SaasFeedback_userId_fkey";

-- DropTable
DROP TABLE IF EXISTS "SaasFeedback";
