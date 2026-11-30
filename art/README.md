# Art drop folder

Every picture slot in FamJam has a key. Save a file named by its key anywhere in this
folder (subfolders are fine), then rebuild (`npm run build`, or restart `npm run dev`).
The slot shows your art; slots without a file show a labelled placeholder.

    art/owl/owl.wave.png        → the owl's wave pose
    art/avatars/avatar.01.png   → avatar slot 1 (also its PartyKart driver)
    art/menus/game.mystery-box.webp

- Full list with sizes, formats, where each is used and an empty prompt column: `MANIFEST.csv`
  (regenerate with `npm run art:manifest`, which also lists which slots are still empty).
- PNG with transparency for characters, stickers and badges; WebP for backgrounds and scenes.
- Keys with `{braces}` in the manifest are families: one file per value.
