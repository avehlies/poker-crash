/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Where finished Daily Tide runs are posted; unset or empty leaves the feature out. */
  readonly VITE_SCORES_URL?: string;
}
