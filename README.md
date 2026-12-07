# OverCam

Camera-first reporting companion app for **[Stock Overseee](https://github.com/NoNi22-Miner/Stock-Overseee)**.

## Features
- **Loading (`MUAT`) & Unloading (`BONGKAR`) Job Engine:**
  - **Camera Panel (3 Sub-Panels):**
    1. **Load / Unload** — snap `Begin Loading` / `Begin Unloading` to enter a truck into the Pending list.
    2. **Item Pic** — strictly 1 single item per photo (Barcode, offline Google ML Kit Label OCR, or Catalog Search) attached to the truck.
    3. **Finish Truck** — mandatory Pending Truck picker before snapping the Finish photo so bays/trucks are never mixed up.
- **Unified Pending & Daily Report Panel:**
  - Live elapsed timer & adjustable reminder notifications (`15m` / `30m` / `45m` / `60m`) for unfinished trucks.
  - Pre-finish **Adjust / Review** panel to fix Customer Name typos, edit Qty, or retake photos.
  - **Permanent Lock (`🔒`) on Finish** — finished jobs cannot be modified and appear in **Finished Today (Daily Report)** with 1-tap Daily Report sharing.
- **Ordered WhatsApp / Telegram Batch Sharing:**
  - Sends stamped photos in strict chronological order (`01_BEGIN` → `02_ITEM1…` → `N_FINISH`) alongside a searchable text timeline caption (also auto-copied to clipboard; large loads > 30 photos automatically chunk cleanly).
- **Automatic Stock Oversee Sync + Minus-Stock Protection:**
  - Works offline via persistent queue and auto-syncs when reconnected (idempotent by UUID).
  - Never drops `stock_levels.qty` below `0` — deficits automatically log to Stock Oversee's independent `stock_shortages` reminder table (**Missing** tab).
- **Adjustable Timemark & Tri-Lingual Support:**
  - Owner-configurable PT / Company Name, optional branch subtitle, toggleable fields, and Top/Bottom position.
  - Separate **App UI Language** (per phone) and **Team Stamp Language** (Owner-set) in **English**, **Bahasa Indonesia**, and **Bahasa Melayu (Malaysia)**.
- **Local Gallery + Owner Google Drive Backup:**
  - Stamped photos save locally and upload automatically into organized job folders in the Stock Oversee Owner's Google Drive via Supabase Edge Functions.

## Setup

1. Apply the companion backend PR on `Stock-Overseee` (`supabase/migrations/20261207000000_overcam_companion.sql` + `gdrive-auth` / `gdrive-upload` Edge Functions).
2. Copy `.env.example` → `.env` and fill in your Stock Oversee `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY`.
3. Install & run:
   ```bash
   npm install
   npx expo start
   ```
4. To build an installable Android APK on GitHub Actions, set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` under **Settings → Secrets and variables → Actions → Variables**, then run the **Android APK** workflow.
