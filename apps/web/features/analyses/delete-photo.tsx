import { DeleteButton } from "../../lib/delete-button";

export function DeletePhoto({ imageId, onDeleted }: { imageId: string; onDeleted: () => void }) {
  return (
    <DeleteButton thing="photo" path={`/api/v1/images/${imageId}`} onDeleted={onDeleted}>
      VIE deletes the photo and its own copies. You cannot undo this. The list of objects stays.
      Other results of the same photo also lose their picture.
    </DeleteButton>
  );
}
