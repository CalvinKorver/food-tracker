-- CreateIndex
CREATE UNIQUE INDEX "foods_user_id_barcode_key" ON "foods"("user_id", "barcode");
