-- CreateTable
CREATE TABLE "stored_files" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "storage_key" TEXT,
    "size_bytes" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stored_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stored_file_pieces" (
    "file_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "content" BYTEA NOT NULL,

    CONSTRAINT "stored_file_pieces_pkey" PRIMARY KEY ("file_id","number")
);

-- CreateIndex
CREATE UNIQUE INDEX "stored_files_storage_key_key" ON "stored_files"("storage_key");

-- AddForeignKey
ALTER TABLE "stored_file_pieces" ADD CONSTRAINT "stored_file_pieces_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- No Row-Level Security here. Like a folder on disk, these tables know only keys, and a policy could
-- take the organization only from the key itself, which checks nothing. Who gets a key is decided
-- before: by the row of the photo, which has Row-Level Security, or by a signed link.

-- Photos are already compressed, so trying it again only costs time.
ALTER TABLE "stored_file_pieces" ALTER COLUMN "content" SET STORAGE EXTERNAL;

-- PostgreSQL normally waits until a fifth of a table is deleted before it uses the space again. That
-- is too much for photos in a small database.
ALTER TABLE "stored_file_pieces" SET (toast.autovacuum_vacuum_scale_factor = 0.02);
