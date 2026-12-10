/**
 * Persistent storage (main thread). Without it the browser may clear Life OS data when space runs low.
 * The localStorage key records only that the request was made and its answer: no member data.
 */
export const PERSIST_ASKED_KEY = 'lifeos.storage-persist-asked'

/** Asks the browser once per device to keep Life OS data; later calls do nothing. Never throws. */
export async function requestPersistentStorageOnce(): Promise<void> {
  try {
    if (localStorage.getItem(PERSIST_ASKED_KEY)) return
    const storage = globalThis.navigator?.storage
    if (typeof storage?.persist !== 'function') return
    // Recorded before asking, so two quick unlocks cannot ask twice.
    localStorage.setItem(PERSIST_ASKED_KEY, 'asked')
    localStorage.setItem(PERSIST_ASKED_KEY, (await storage.persist()) ? 'granted' : 'denied')
  } catch {
    // Storage blocked or the request refused: the Backup page still shows the warning.
  }
}

/** After erase: the answer belonged to the erased data, so the next setup asks again. Never throws. */
export function forgetPersistentStorageRequest(): void {
  try {
    localStorage.removeItem(PERSIST_ASKED_KEY)
  } catch {
    // Storage blocked: nothing was recorded either.
  }
}

/** Whether the browser keeps Life OS data when space runs low. false when the browser cannot say. */
export async function storagePersisted(): Promise<boolean> {
  try {
    const storage = globalThis.navigator?.storage
    return typeof storage?.persisted === 'function' ? await storage.persisted() : false
  } catch {
    return false
  }
}
