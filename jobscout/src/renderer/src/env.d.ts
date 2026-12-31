import type { JobScoutApi } from '@shared/api';

declare global {
  interface Window {
    jobscout: JobScoutApi;
  }
}
