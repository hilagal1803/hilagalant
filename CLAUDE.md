# Hila Galant — portfolio site

Static portfolio site for Hila Galant (creative direction, videography, editing).
Live at **https://hila-galant.com**, hosted on **GitHub Pages** from the `main` branch of this repo.
No build tools, no framework, no server: plain HTML/CSS/JS plus a few Python scripts that GitHub Actions run.

## How a change reaches the live site

Push to `main` → GitHub Pages redeploys in about a minute. If the push touched the site's data or media, the **Update site** workflow first rebuilds the pages and commits that back.
Pages caches files for about 10 minutes, so check changes in a private window or with a hard refresh.

## Two ways content gets edited

1. **Visual editor** at https://hila-galant.com/edit (`edit/`). Hila edits text, reorders, adds and removes videos and photos, picks video covers, and changes fonts, sizes and colors. It saves straight to GitHub through the API, using a GitHub access key stored in her browser.
2. **Directly in this repo** (with Claude). Edit the **data files** below. Never hand-edit the generated parts of the pages.

## Data files are the source of truth

| File | What it controls |
|---|---|
| `order/videos.txt` | Video order, one slug per line. An optional `,full-row` after the slug makes a video span the whole row, centered. |
| `order/stills.txt` | Photo order, one filename per line. |
| `content/site.json` | `roles`, `tagline`, `about` (lines of the About text, Hebrew or English), `titles` (slug → displayed title), `covers` (slug → seconds into the video to use as its cover), `styles` (per-text font, size, color), `stillCategories` (photo filename → category key), `stillCategoryOrder` (category key → photo filenames: that category's own order; a category that is missing here follows `order/stills.txt`), `stillFocus` (photo filename → CSS `object-position` for its square thumbnail, only where the centered crop cuts something important). |
| `edit/categories.json` | The photo categories (key → label), in display order. A category button shows on the Stills page only once it has photos. |
| `edit/styles.json` | The allowed fonts, and which texts can be styled (with their CSS selectors). |

Everything in `index.html`, `videos/index.html` and `stills/index.html` between `<!-- NAME:START -->` and `<!-- NAME:END -->` (VIDEOS, STILLS, FILTERS, HERO, ABOUT, STYLES) is **generated** from those files by `scripts/gallery_lib.py`. Edits made directly inside those markers get overwritten.
After changing data files, rebuild locally with:
```
python -c "import sys; sys.path.insert(0, 'scripts'); import gallery_lib; gallery_lib.rebuild_index_html()"
```
(or just push; the workflow rebuilds). Rebuilding needs `ffmpeg`/`ffprobe` installed, because it checks video orientation and cuts chosen covers.

## Media pipeline (GitHub Actions)

- `.github/workflows/site.yml` (**Update site**): runs on pushes to `main` that touch `assets/incoming/**`, `assets/gallery/**`, `assets/stills/**`, `order/**` or `content/**`. It compresses new uploads, cleans up deleted media, rebuilds the pages and commits as `hila-galant-bot`.
- `.github/workflows/ingest-videos.yml` (**Process uploaded videos**): the editor uploads big videos in ~40MB pieces to a temporary `upload-*` branch. This workflow joins the pieces, compresses them, adds the result to `main` and deletes the branch. Raw videos never enter `main`'s history.
- Uploading through the repo also works: drop a raw video into `assets/incoming/gallery/` or a photo into `assets/incoming/stills/` and push. The filename becomes the slug and the title.
- Video encoding (`scripts/process_incoming.py`): 720px wide, 30fps, H.264 **baseline** profile (needed for iPhone Safari playback), CRF 24, AAC 128k, faststart. Covers are 480px wide and picked automatically from inside the clip (skipping dark frames) unless `covers` in `site.json` sets a time.
- Deleting `assets/gallery/<slug>.mp4` (or its `.jpg`) removes the pair and its entry automatically.

## Other files

- `index.html`: home page (hero video, Videos and Stills buttons, About). `videos/index.html` and `stills/index.html`: the two portfolios. The nav is repeated by hand in each page. `contact/index.html`: contact page (Instagram, email, phone; not generated, edit directly).
- `style.css`: all site styling. Palette: cream `#F7F2E9`, sky `#B7D6DC`, caramel `#A9683C`, ink `#2B2721`. Fonts: Jost (English), Heebo (Hebrew).
- `script.js`: fade-ins, the click-to-play video facade, nav highlighting, shorts pausing when scrolled past, photo category filter, photo lightbox (arrows, keys, swipe).
- `assets/hero.mp4`: background video on the hero. `assets/gallery/`: compressed videos and covers. `assets/stills/`: photos.
- `CNAME`: custom domain. Don't delete it, or the site falls back to the github.io address.

## Rules

- Keep it simple: no frameworks, no build step, no new paid services. Everything must stay free on GitHub Pages and Actions.
- Never commit raw/original video files to `main` (GitHub rejects files over 100MB, and they bloat the repo permanently). Always go through `assets/incoming/` or the editor.
- The editor talks to the repo named in `edit/editor.js` (`OWNER` / `REPO` at the top). If the repo is ever renamed or moved to another account, update those two values.
- The site must work on phones: desktop shows videos 2 per row and photos 3 per row, mobile shows 1 and 2.
- Hebrew text is right-to-left and uses Heebo. The About text uses `dir="auto"`, so it follows whichever language it is written in.

## Working locally

```
git clone https://github.com/<owner>/hilagalant.git
cd hilagalant
python -m http.server 8000      # then open http://localhost:8000
```
The editor also opens locally at `http://localhost:8000/edit/`, but it saves to the real repo on GitHub.
