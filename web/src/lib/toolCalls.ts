import { authenticatedRequest } from './auth';
import { pb } from './pb';
import { withTimeLimit } from './timeLimit';

/** The server calls of Matrix and Timeline. Each one is a transaction and can be sent again. */
export function postTool<T>(path: string, body: Record<string, unknown>): Promise<T> {
  return withTimeLimit((signal) =>
    authenticatedRequest(() => pb.send('/api/taskroom/' + path, { method: 'POST', body, signal })),
  );
}
