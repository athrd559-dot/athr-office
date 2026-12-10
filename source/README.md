# Source for the Athr office site

This folder is the readable source of the app published at
https://athrd559-dot.github.io/athr-office/ — kept here so the source survives
the build machine. The site itself is the files in the parent folder
(main.js, main.css, index.html, products/).

- `App.tsx` — data model, the eleven offices and their people and tasks,
  the board, team, settings and leads views, the composer, the room cards,
  the products section and the page viewer, and the local save layer.
- `Office3D.tsx` — the 3D map: rooms, furniture, people, walking animation,
  camera fit and the labels over the map.
- `style.css` — the app's own styles, including the dark warm theme block,
  the dark-theme contrast fixes, and the product cards and page viewer.
- `main.tsx` — the hosted File entry. The static build replaces this file
  with its own entry that mounts `App` directly, because the hosted entry
  needs the File runtime.
- `three.module.js` — the 3D library, vendored so the page loads it locally.
- `photos/office-plan.png` — also used as the site favicon.
- `products.generated.ts` — written by `build-static.mjs` from
  `public/products/`. Do not edit it by hand; it is regenerated on every build.
- `build-static.mjs` and `deploy.sh` — copies of the build and deploy scripts
  used to produce and publish the site. Read `build-static.mjs` before
  changing the output; it rewrites `main.tsx`, generates the product list,
  adds the kit fonts, writes `index.html` and `.nojekyll`.

## Products on a desk

A desk can show the products it is building: a cover card per product, and a
full-screen viewer with the pages, a thumbnail strip and swipe.

- The pictures live in the File project's `public/products/<product id>/`:
  `cover.png` for the cover, then the pages in order (`p01.png`, `p02.png`,
  ...). The build reads that folder and writes `products.generated.ts`, so the
  page count and the order come from the files themselves.
- **To swap in the real cover and pages**: put the files in that folder with
  the same names (`cover.png`, then `p01.png`, `p02.png`, ... in page order),
  run the build, deploy. Nothing in `App.tsx` changes.
- Which desk a product sits on, its title, its subtitle and its spec line are
  in `SEED_PRODUCTS` in `App.tsx`, keyed by the same id as the folder. A new
  product is a new folder plus one `SEED_PRODUCTS` entry.

## Work orders

إعدادات ← «أوامر الشغل» takes a JSON file (or pasted text) of orders and turns each row into a real task on its office. Nothing is uploaded: the file is read in the browser, the result is saved in this browser's local storage, and it never reaches this repository.

```json
{
  "kind": "athr.work-orders",
  "batch": "ATH-2026-12-10-A",
  "orders": [
    { "id": "ATH-0001", "title": "...", "officeId": "kdp", "memberId": "m-kdp",
      "status": "planned", "priority": 2, "spec": "تسليم 4/12", "output": "...",
      "blocked": false, "blockedWhy": "" }
  ]
}
```

- `id` is the order number and the identity of the task: importing the same `id` again updates that task instead of adding a second one.
- `status` must be `planned` / `inbox` / `doing` / `review` / `done` (or the Arabic words). Anything else is refused, so a file can never invent progress.
- `officeId` must be an office in the app; `memberId` is optional and falls back to the office owner.
- `batch` names the file. It is what «امسح الدفعة» removes, and it is what the preview reports against.

What an import does, and does not do:

- Rows whose `id` is already there and untouched are updated in place; the same file imported twice changes nothing and the import button says so.
- A task the user has moved on the board is never overwritten by an import.
- A task deleted in the app is not brought back by a re-import.
- A row that disappears from a batch file is kept, not deleted.
- The data is snapshotted before every import, and «رجّع النسخة دي» restores it.
- Data lives in the browser it was imported in: a second device needs the same file imported again.

Handover notes, gotchas and the real-versus-demo map are in
`/downloads/athr-office-handover.md` on the build machine.
