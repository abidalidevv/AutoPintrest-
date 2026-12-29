# PinPilot storage drive • 29 December 2026

## How to change drives

1. Open PinPilot as the owner. Go to **Settings → Pin Storage** on the Windows host.
2. Choose a drive with enough free space, for example **D**. Use **Refresh drives** to check available space. The list refers to the PC running PinPilot.
3. Click **Save storage location**. The separate button checks write access and free space. Confirm the new path under **Current folder**.
4. Generate a small test batch and open its previews in Creatives. New jobs and regenerations use the saved drive. A job that was already running keeps its original location.
5. To switch back, select **Default folder** and save again. Keep every drive containing older images connected. Files are never automatically moved or deleted.

Only Pin media changes location. PostgreSQL, Redis, logs and the application stay in their existing locations. Choosing D creates an isolated folder under `D:\PinPilot-Pins\`. The supported choice is a drive letter. Arbitrary directories are never exposed as web folders.

## Handover and backup

- Use the updated source or the separate **PinPilot_Standalone_Storage.zip** build. The earlier ZIP lacks this control. Extract to a fresh directory for testing. Preserve any existing installation and data. A new installation will not inherit database records, images or settings on its own.
- The API and worker must share one PinPilot root and the same mounted volumes. The owner-only endpoint is `GET/PATCH /api/v1/settings/pin-storage`. A PATCH accepts a drive letter such as `D` or `default`.
- Keep `data/pin-storage.json` with the installation. Back up this file, the default uploads folder and **every** referenced media folder including its hidden marker file. The existing recovery script takes one uploads directory at a time. A backup of default uploads alone omits external media.
- If the active drive disconnects, generation fails until the drive is restored or the owner selects another location. Check failed jobs before retrying. Restore the original folder and drive letter to make earlier assets available.
- Media URLs stay under `/uploads/creatives/`. The API, publication checks, RSS/CSV verification and asset sync look up individual generated PNGs across the saved locations. There is no automatic storage cleanup or live posting change.

## Verification

The Windows host reported C, D, E and F. No real drive was selected during development. The config, API and worker compiled and the production web build completed. Four storage tests use isolated temporary directories to check persistence, switching, existing images, regeneration paths, invalid drives, low space, marker mismatch and disconnection. The actual D drive write test runs when the owner saves a location.
