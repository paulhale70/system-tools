import type { SearchQuery } from '@shared/schemas';
import type { Job, SecretName, SourceErrorKind, SourceId } from '@shared/types';

/**
 * A place listings come from. Return listings as plain text with yearly salaries.
 * On failure throw a SourceError; nothing a source throws can stop another source or the app.
 */
export interface JobSource {
  readonly id: SourceId;
  search(query: SearchQuery): Promise<Job[]>;
}

export type GetSecret = (name: SecretName) => string | undefined;

/** `message` is shown to the user as is: say what happened and what to do. Never put a URL in it, as URLs hold keys. */
export class SourceError extends Error {
  constructor(
    readonly kind: SourceErrorKind,
    message: string,
    /** Listings found before the failure, which are still worth keeping. */
    readonly partial: Job[] = [],
  ) {
    super(message);
    this.name = 'SourceError';
  }
}
