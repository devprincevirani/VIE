-- For the regular cleaning: photos of every organization that never got a file, or whose time to be
-- kept is over. It works like images_to_process and shows only the two IDs.
CREATE VIEW "images_to_delete" WITH (security_barrier) AS
  SELECT "id", "organization_id" FROM "images"
  WHERE ("status" = 'waiting_for_upload' AND "created_at" < now() - interval '1 day')
    OR "delete_after" < now();

REVOKE ALL ON "images_to_delete" FROM vie_image_app;
GRANT SELECT ON "images_to_delete" TO vie_image_app;
