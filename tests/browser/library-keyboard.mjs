import assert from "node:assert/strict";

export async function verifyLibraryKeyboard({ tab, until, score }) {
  const page = await tab();
  const { evaluate, protocol, waitText } = page;
  await protocol("Page.bringToFront", {});
  const active = () => evaluate(() => document.activeElement.textContent.trim());
  const key = async key => {
    for (const type of ["rawKeyDown", "keyUp"]) await protocol("Input.dispatchKeyEvent", {
      type, key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: key === " " ? 32 : 27,
    });
  };
  const activate = async label => {
    await until(() => evaluate(label => {
      const scope = document.querySelector("dialog:modal") ?? document;
      const control = [...scope.querySelectorAll("button,summary")].find(el => !el.disabled && el.checkVisibility() &&
        (el.getAttribute("aria-label") === label || el.textContent.trim() === label));
      control?.focus();
      return !!control && document.activeElement === control;
    }, label), "keyboard focus on " + label);
    await key(" ");
  };
  await page.atOrigin();
  const pieces = [1280, 320].map((width, i) => ({ ...score, id: "keys-" + width, title: "Keyboard study " + width, tempoBpm: 72 + i }));
  await evaluate(pieces => {
    localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 }));
    localStorage.setItem("prelude-staff-builder-introduction-dismissed", "true");
    localStorage.setItem("prelude-staff-builder-library-v1", JSON.stringify({ schemaVersion: 4, pieces, practiceMetadataByPieceId: {} }));
  }, pieces);
  await page.navigate();
  for (const [i, width] of [1280, 320].entries()) {
    await protocol("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await page.click("Piece Library");
    await activate("Save passage from " + pieces[i].title);
    await waitText("I confirm the source instrument");
    await evaluate(() => [...document.querySelectorAll("label")].find(el => el.textContent.includes("I confirm the source instrument")).control.click());
    await activate("Save Passage");
    await waitText("Passage saved locally.");
    await page.click("Free Play");
    await page.click("Piano Rolodex");
    await activate("Manage passage " + pieces[i].title);
    if (width === 1280) {
      // A second connection changes the same passage after the UI has loaded its predecessor.
      await evaluate(async sourceId => {
        const db = await new Promise((resolve, reject) => {
          const request = indexedDB.open("prelude-practice-rolodex-v1"); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
        });
        try {
          await new Promise((resolve, reject) => {
            const tx = db.transaction("passages", "readwrite"), store = tx.objectStore("passages"), read = store.getAll();
            read.onsuccess = () => {
              const row = read.result.find(entry => entry.sourceId === sourceId);
              store.put({ ...row, revision: row.revision + 1, nickname: "Concurrent edit", updatedAt: new Date().toISOString() });
            };
            tx.oncomplete = resolve; tx.onabort = () => reject(tx.error);
          });
        } finally { db.close(); }
      }, pieces[i].id);
      await activate("Pause"); await waitText("This passage changed in another tab");
      assert.equal(await active(), "Pause");
      await activate("Reload passages"); await waitText("Concurrent edit");
      await until(() => evaluate(() => document.activeElement.getAttribute("aria-label") === "Manage passage Concurrent edit"), "reloaded competing edit");
    }
    await activate("Pause");
    await waitText("Passage paused. Find it under Paused.");
    assert.equal(await active(), "Piano Rolodex");
    await waitText("No passages in this view.");
    assert.ok(await evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

    await page.click("Practice Sessions");
    await activate("Import Weekly Program");
    const title = "Keyboard program " + width;
    const text = JSON.stringify({ format: "prelude-weekly-practice", schemaVersion: 2, programId: "keys-" + width, revision: 1, title,
      instructions: "Read two notes.", week: { startsOn: "sunday", datePolicy: "local-at-attempt-start" },
      exercises: [{ id: "notes", type: "note-recognition", label: "Read notes", staff: "treble", noteCategories: ["naturals"], showTargetName: true, target: { correctAnswers: 2 } }],
      suggestedRotation: [{ day: "monday", exerciseIds: ["notes"] }] });
    const pasteDefinition = text => evaluate(text => {
      const field = document.querySelector("dialog textarea");
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(field, text);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }, text);
    await pasteDefinition(text);
    await activate("Validate and preview"); await waitText(title);
    // Keep a native competing transaction open until the dialog has closed and reopened.
    await evaluate(async abortSave => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open("prelude-practice-programs"); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
      });
      window.releaseProgram = false;
      const tx = db.transaction("programs", "readwrite");
      const hold = () => { if (!window.releaseProgram) tx.objectStore("programs").count().onsuccess = hold; };
      hold(); tx.oncomplete = () => db.close();
      if (abortSave) {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function(...args) {
          const request = put.apply(this, args);
          if (this.transaction.db.name === "prelude-practice-programs" && this.name === "programs") {
            IDBObjectStore.prototype.put = put;
            this.transaction.abort();
          }
          return request;
        };
      }
    }, width === 320);
    await activate("Save program"); await waitText("save will continue"); assert.equal(await active(), "Close");
    assert.ok(await evaluate(() => {
      const d = document.querySelector("dialog:modal"), r = d.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth + 1 && d.scrollWidth <= d.clientWidth + 1;
    }));
    await key("Escape"); assert.equal(await active(), "Import Weekly Program");
    await activate("Import Weekly Program");
    assert.equal(await evaluate(() => document.querySelector("dialog textarea:disabled")?.value), text);
    await activate("Close"); assert.equal(await active(), "Import Weekly Program");
    await evaluate(() => { window.releaseProgram = true; });
    if (width === 320) {
      await waitText("retained definition"); await activate("Import Weekly Program");
      assert.equal(await evaluate(() => document.querySelector("dialog textarea").value), text);
      await activate("Validate and preview"); await activate("Save program");
    }
    await activate(title + " · Revision 1"); await waitText("Saved revision");
    await until(() => evaluate(title => document.querySelector('[aria-label="Weekly program definition"] h3')?.textContent === title, title), "selected program history");
    assert.equal(await evaluate(() => [...document.querySelectorAll("select")].find(el => el.parentElement.textContent.includes("Saved revision")).options.length), 1);
    for (const revision of [2, 3]) {
      await activate("Import Weekly Program");
      await pasteDefinition(JSON.stringify({ ...JSON.parse(text), revision, instructions: "Exercise instructions " + revision }));
      await activate("Validate and preview");
      await waitText("Make revision " + revision + " current");
      await evaluate(() => document.querySelector("dialog input[type=checkbox]").click());
      await activate("Save program");
      await waitText(title + " · Revision " + revision);
      if (revision === 2) {
        await evaluate(() => {
          const select = [...document.querySelectorAll("label")].find(el => el.textContent.startsWith("Saved revision")).control;
          select.value = "2";
          select.dispatchEvent(new Event("change", { bubbles: true }));
        });
      }
    }
    assert.deepEqual(await evaluate(() => {
      const select = [...document.querySelectorAll("label")].find(el => el.textContent.startsWith("Saved revision")).control;
      return [select.value, ...[...select.options].map(option => option.value)];
    }), ["2", "1", "2", "3"]);
    await waitText("Exercise instructions 2");
    await activate("Practice current revision");
    await waitText("Manual V2 practice");
    assert.ok(await evaluate(title => [...document.querySelectorAll("h2,h3")].find(el => el.textContent === "Manual V2 practice").parentElement.textContent.includes(title + " · Revision 3"), title));
    await activate("Back to definitions");
    console.log(width, "px: retained revision 2 preview and launched revision 3");
    console.log(width, "px: focused empty Rolodex, native modal Close/Escape and opener return, retained save", width === 320 ? "abort and retry" : "acknowledgment");
  }
}
