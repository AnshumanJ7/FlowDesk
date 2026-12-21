ALTER TABLE "ClassificationResult" ADD CONSTRAINT "ClassificationResult_suggestedCategoryId_fkey" FOREIGN KEY ("suggestedCategoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
