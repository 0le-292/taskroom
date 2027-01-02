import { ClientResponseError } from 'pocketbase';

import { showToast, type Toast } from './toast';

/** Deletes a Matrix or Timeline, not its tasks. The server accepts the same Undo again after a lost response. */
export async function deleteTool(
  { id, name }: { id: string; name: string },
  calls: {
    remove: (id: string) => Promise<{ deleted_at: string }>;
    restore: (id: string, deletedAt: string) => Promise<unknown>;
    refresh: () => Promise<void>;
    deleted: Toast['kind'];
    /** Says that the tool can no longer come back. */
    unavailable: Toast['kind'];
  },
): Promise<void> {
  const { deleted_at } = await calls.remove(id);
  function offerUndo(kind: Toast['kind']) {
    showToast({ kind, title: name, undo: () => void undo() });
  }
  async function undo() {
    try {
      await calls.restore(id, deleted_at);
    } catch (error) {
      if (error instanceof ClientResponseError && [400, 404, 409].includes(error.status))
        showToast({ kind: calls.unavailable });
      else offerUndo('notSaved');
    } finally {
      await calls.refresh();
    }
  }
  offerUndo(calls.deleted);
}
