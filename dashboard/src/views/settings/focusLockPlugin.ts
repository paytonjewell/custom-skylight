// The phone app's side of the focus lock (android/.../GatePlugin.java)
import { registerPlugin } from '@capacitor/core';

export interface LockStatus {
  person: string;
  apps: number;
  /** Turned on in Android's accessibility settings */
  allowed: boolean;
}

export interface PhoneApp {
  id: string;
  name: string;
  /** A data: URL */
  icon: string;
}

// Never resolve a promise with the plugin itself: it answers to `then` too (see src/data/push.ts)
export const lock = registerPlugin<{
  status(): Promise<LockStatus>;
  setPerson(o: { person: string }): Promise<LockStatus>;
  listApps(): Promise<{ apps: PhoneApp[]; blocked: string[] }>;
  setApps(o: { apps: string[] }): Promise<LockStatus>;
  openSettings(): Promise<void>;
  emergency(): Promise<{ opensAt: number }>;
}>('FocusLock');
