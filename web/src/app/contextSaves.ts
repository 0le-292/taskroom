/**
 * Mutation keys for everything that saves inside the Context sheet by itself. While one of them runs, the
 * sheet cannot be swiped away.
 */
export const contextSaveKey = (taskId: string, ...part: string[]) =>
  ['context-save', taskId, ...part] as const;
