# Resurface

Resurface shuffles your X bookmarks and shows them one at a time, so the posts you saved and forgot come back. It remembers where you stopped.

[Open Resurface](https://rbajaj1997.github.io/resurface/). It's free, and there's no account and no server.

<p align="center">
  <img src="docs/images/reader-desktop.png" alt="The Resurface reader showing a NASA post as an X embed, with a 2 of 3 progress count and Previous, Next, and Import bookmarks buttons" width="800">
</p>

X lists bookmarks newest first, so older saves sink out of sight. Resurface puts them in a random order and shows one post per screen. You see every bookmark once before the shuffle starts over.

## Features

- One post per screen, shown with X's official embed, including images and video when X's embed shows them.
- A shuffled order that lasts between visits. Resurface saves your place and counts the posts you've passed.
- Next and Previous buttons, scrolling, and the ← → or K J keys.
- Later, or the L key, for a post you don't have time for. It moves the post to a random later spot in the shuffle without counting it as viewed.
- Read bookmarks from X and review the import in Resurface. There's no file to download or upload.
- Re-import whenever you like. New bookmarks are mixed into the part of the shuffle you haven't seen, and bookmarks you removed on X drop out.
- A preview before every import that counts new, kept, and removed bookmarks. Nothing changes until you confirm.
- Two-way sync between desktop and phone using a self-contained `#sync=` link that carries your bookmarks, shuffle order, and progress in the URL fragment without a server.
- Your collection stays in your browser. Resurface has no account, no server, and no analytics.

<p align="center">
  <img src="docs/images/reader-mobile.png" alt="The Resurface reader in a narrow window, with the post above the controls" width="300">
</p>

## Get started

Use desktop Chrome, Edge, or Brave, logged in to X in the same browser profile.

1. On the [Resurface home page](https://rbajaj1997.github.io/resurface/), drag Send to Resurface to your bookmarks bar. Replace any older copy. ⌘+Shift+B on a Mac, or Ctrl+Shift+B, shows the bar.
2. Click Open X bookmarks and make sure X's Bookmarks tab is selected.
3. Click Send to Resurface in your bookmarks bar. When the export finishes, click Open import preview. Keep the X tab open until the preview appears in a new Resurface tab.
4. Check what the import adds and removes, confirm it's your complete collection, and click Apply import. The reader opens.

<p align="center">
  <img src="docs/images/import-preview.png" alt="The import preview showing 3 new, 0 kept, and 0 removed bookmarks, with a confirmation checkbox and Apply import" width="800">
</p>

To pick up new bookmarks later, repeat steps 2 to 4. Your shuffle continues where you left it. The preview tab becomes the active Resurface tab. To go back to the original tab, close the preview tab and click **Use Resurface here** in the original.

Send to Resurface runs on the main X Bookmarks page at `https://x.com/i/history`. Resurface doesn't need to have opened that tab. If you see `Resurface didn't answer`, delete the old bookmarklet and drag the current Send to Resurface from the home page to your bookmarks bar.

## Sync between desktop and phone

Imports happen on desktop. To read on your phone and bring your progress back:

1. On desktop, click **Sync link** in the reader, or **Copy sync link** on the home page.
2. Open that link in Chrome on your phone (for example through Universal Clipboard or AirDrop) and click **Apply sync**.
3. After reading on your phone, tap **Sync link** in the reader (or **Share link…** on the home page) and open the new link on desktop to bring your updated progress and shuffle back.

The link stores your collection and reading position in the URL fragment (`#sync=...`), so it never reaches GitHub Pages or any server.

## Privacy

- Resurface is a static site with no backend. Your collection is a list of post IDs and your place in the shuffle, stored in your browser's IndexedDB.
- Send to Resurface uses your current login only for requests to X. The import preview opens in a new Resurface tab with the post IDs in the URL fragment. The fragment isn't sent to the host, and Resurface removes it from the address bar before validating the snapshot. Your browser, extensions, or browser history and tab sync may still capture the full URL before cleanup. Don't copy or share an import URL.
- Import and sync links can contain collections made by anyone. Only apply an import you started or a sync link you trust. Applying can remove bookmarks or replace progress in this browser.
- Each post card is an X embed, so loading it contacts X. Resurface asks X not to use the embeds for personalization, but X still sees the requests.
- Resurface loads no analytics and no external fonts.
- Settings has Reset collection. It removes your collection and progress from Resurface, not from X.

## Before you use it

- Send to Resurface uses X's undocumented internal API, the same one x.com uses. X doesn't endorse Resurface and can change, rate-limit, or block that API at any time. Resurface can't promise that using it carries no risk to your X account.
- An import holds the bookmarks X returned. Resurface can't check it against your full bookmark history. If the snapshot exceeds the preview link's size limit, the import stops without sending a partial collection.
- If you already scrolled to the end of your bookmarks, reload the page before you click Send to Resurface.
- Deleted, protected, or restricted posts may not show. Blockers such as Brave Shields can stop the cards from loading.
- The cards need a network connection. The saved IDs aren't an offline archive.
- Browser storage isn't a backup or an automatic sync service. Clearing site data, a private window, or another browser profile starts an empty collection. Use a sync link to move your collection and progress between devices.
- Send to Resurface needs desktop Chrome, Edge, or Brave with a bookmarks bar. Once synced over a link, the reader works on mobile browsers too.

The screenshots show the live site with a three-post demo collection of public posts from [@NASA](https://x.com/NASA) and [@jack](https://x.com/jack). They aren't anyone's real bookmarks, and neither account is affiliated with Resurface.

## Run it locally

Resurface uses Vite, React, and TypeScript with plain CSS.

```sh
npm install
npm run dev
npm run build
npm run preview
npm run lint
```

- `npm run dev` serves http://localhost:5173/resurface/.
- `npm run build` pre-renders the home page and writes the static site to `dist/client`.
- `npm run preview` serves `dist/client`.

Send to Resurface's readable source is `bookmarklet/export.js`. The build minifies it into the bookmarklet link. `src/snapshot.ts` defines and validates the snapshot carried by the preview link. Run the import regressions with `node --test tests/*.test.js` on Node 24.

## Deploy your own copy

`.github/workflows/pages.yml` builds the site and publishes `dist/client` to GitHub Pages on every push to `main`. In your repository, set Settings > Pages > Source to GitHub Actions. The site expects the path `/resurface/`. If your repository has another name or you use another host, change `site` in `vite.config.ts`. It sets the base path and the only address Send to Resurface sends bookmarks to.

## Contributing

Write commit messages as [Conventional Commits](https://www.conventionalcommits.org/), for example `fix: keep the reader position after import` or `docs: clarify export steps`. Product decisions and their reasons are in [plans/PLAN.md](plans/PLAN.md).
