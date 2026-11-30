# Library migration in 2.9.34

## Before updating

Finish pending saves and close older Prelude tabs and installed PWA windows on this browser profile. If two older tabs contain different edits, download the versions you want to keep from each before closing them. Update and reopen Prelude on the same origin and profile.

## What moves

IndexedDB database `prelude-libraries`, version 1, contains one object store named `documents`. The following entries retain their existing serialized formats.

| Entry | Contents |
| --- | --- |
| `prelude-staff-builder-library-v1` | Ordered scores, stable IDs, annotations, ties, lyric cues and per-piece practice metadata |
| `prelude-staff-builder-draft-v1` | Primary editor draft and editor position |
| `prelude-staff-builder-draft-copies-v1` | Independent recovery copies, including saved predecessors |
| `prelude-practice-session-library-v1` | Legacy presets, curricula and last-used selection |

On first open, a read/write transaction checks `migration-v1` and all four destination entries. If all four destination entries and the receipt are absent, it copies the four localStorage strings exactly, represents an absent key as `null`, and adds the receipt in that same transaction. The receipt contains the original strings. Parsing and historical normalization happen in the existing readers. Unreadable or unsupported documents remain available as original bytes, even if the user later authorizes a replacement.

A second tab waits for the first transaction. A committed receipt causes subsequent opens to load the IndexedDB documents. An interrupted transaction leaves neither imported rows nor a completion receipt, so the next open can try again. Unexpected existing document data without a receipt, an unreadable legacy source or an unsupported destination stops migration. The editor reports the storage problem and allows local authoring and export.

Practice engines, reports, Weekly Program V2, Rolodex, audio and the separate local preferences keep their existing storage owners.

## Updates, rollback and recovery

The original localStorage entries remain in place. Updated clients write library and draft changes exclusively to IndexedDB. Older clients continue to read and write their own localStorage copies. The updated client compares the legacy bytes to the receipt on open, on storage events and when the window regains focus. A divergence warning means an older version or another tool changed the legacy data. Close or update old clients after exporting any edits from them. Review and import the desired score files deliberately. Legacy changes do not automatically replace the current library.

Before using an older build, finish pending writes and download important pieces and recovery drafts from the updated app. For a complete support backup, open Chromium DevTools **Application → IndexedDB → prelude-libraries → documents** on the Prelude origin. Preserve all four current values and the migration receipt. The following read-only Console expression copies the entries as one JSON document using Chromium DevTools’ `copy` helper. Save the clipboard contents in a private file.

```js
const databases = await indexedDB.databases()
if (!databases.some(db => db.name === "prelude-libraries")) throw Error("No migrated library in this profile")
const entries = await new Promise((resolve, reject) => {
  const open = indexedDB.open("prelude-libraries")
  open.onerror = () => reject(open.error)
  open.onsuccess = () => {
    const db = open.result
    const tx = db.transaction("documents", "readonly")
    const store = tx.objectStore("documents")
    const keys = store.getAllKeys()
    const values = store.getAll()
    tx.oncomplete = () => {
      db.close()
      resolve(Object.fromEntries(keys.result.map((key, i) => [key, values.result[i]])))
    }
    tx.onabort = () => { db.close(); reject(tx.error) }
  }
})
copy(JSON.stringify(entries, null, 2))
```

An older build opens the retained legacy library. Edits committed in 2.9.34 remain in IndexedDB across a code rollback in the same browser profile. Reopening the updated build returns to those documents. If both versions were edited, keep backups from both and choose the versions to recover. The complete support backup contains separate serialized library documents and cannot be imported through the single-piece import control.

For an interrupted migration, reopen the updated app once storage is available. For a corrupt record, preserve its bytes and use the owning feature’s recovery or explicit Start Fresh controls. Clearing browser data or manually deleting the database can erase post-migration work. Browser eviction and physical-device failure remain outside the transaction guarantee.
