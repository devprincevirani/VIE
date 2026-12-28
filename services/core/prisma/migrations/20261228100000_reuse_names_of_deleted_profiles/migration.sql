-- DropIndex
DROP INDEX "recognition_profiles_organization_id_name_key";

-- A name can be used again after its profile is deleted. "Cars" and "cars" are the same name.
-- schema.prisma cannot describe an index on lower(), so it is only here.
CREATE UNIQUE INDEX "recognition_profiles_one_name" ON "recognition_profiles"("organization_id", lower("name")) WHERE (archived_at IS NULL);
