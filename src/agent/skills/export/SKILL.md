---
name: export
description: Use when a OpenChatCut video editing or creation workflow needs export, render, download, share, final delivery, subtitle-file export, render choice, local-only asset handling, or export fallback explanation.
---

# Export

Use OpenChatCut's export tools for delivery. There are two different routes and they are not interchangeable:

- `submit_export` is synchronous: it renders in-call and returns the finished result directly. It never returns a `renderId`, so never call `track_export` after it. What else it returns depends on the format (see "Synchronous Export" below).
- `submit_render_job` is the async route for video/audio only: it returns a `renderId` immediately, and you poll `track_export` for status and, once completed, the `downloadUrl`.

Default policy:

- Use `submit_export` for subtitles, XML, and short/quick video or audio exports. Prefer `submit_render_job` over `submit_export` for long video/audio timelines.
- Keep originals local by default during editing. Upload originals only when a cloud export/proof needs remote assets and the user has not forbidden upload.
- Do not wrap sandbox `ffmpeg` work as a OpenChatCut tool. Use sandbox `ffmpeg` for full video processing only when the user explicitly asks for a standalone local-file operation outside a OpenChatCut editing workflow. For OpenChatCut editing tasks, do not produce a pre-edited or flattened local render as the primary review/final deliverable; use OpenChatCut export.

## Synchronous Export

Use `submit_export` for the synchronous execution path:

```json
{
  "format": "video",
  "codec": "h264",
  "resolution": "1080p",
  "fps": 30,
  "name": "final-cut"
}
```

Video codec options are `h264` (MP4, default) and `vp8` (WebM). Audio codec options are `mp3` (default) and `wav`; pass `"format":"audio"` and omit `codec` to get MP3. Video frame-rate options match the editor UI: `24`, `25`, `30`, `50`, or `60`; omit `fps` to match the timeline. Omit `timelineId` for the active timeline, or pass a timeline id/prefix to export a non-active timeline without switching.

`submit_export` triggers the browser download itself in-call and returns the finished result inline. Exactly what it returns depends on `format`:

- Video/audio: `{ ok, status:"completed", format, codec, name, sizeBytes, fps, resolution, width, height }` (plus any frame/second range passed). No `renderId` and no `downloadUrl` — the file is already downloading, so do not poll anything and do not download it again.
- XML: `{ ok, format:"xml", nleFormat, name, sizeBytes, motionGraphicRenderKeys }`. No `renderId` and no `downloadUrl`; the `.fcpxml` file is already downloading.
- Subtitles: the server result is returned as-is, including a `downloadUrl` (plus `name`/`cueCount` when the server provides them), and the file is already downloading. This `downloadUrl` is not a render job: there is still no `renderId`, and `track_export` must not be called for it.

Video/audio render in-call and can take a while on long timelines — warn the user instead of polling, or use `submit_render_job` for long timelines.

For video/XML, if the timeline references fonts the renderer cannot load, the first `submit_export` call returns `{ ok:false, error:"unsupported_fonts", unsupportedFonts, referencedFonts }` instead of exporting. Relay the unsupported fonts to the user and retry with `confirmFontFallback:true` only after they accept the fallback.

## Async Export

For `submit_render_job`, report the returned `renderId`. The job renders the active timeline only (it accepts no `timelineId`) and is also visible in the editor's top-right export queue, including progress and cancellation. `saveToMediaPool` exists only on `submit_render_job` (not on `submit_export`): pass `saveToMediaPool:true` there when the user asks to retain the result in My Media or when the active workflow explicitly defaults to automatic materialization, such as `livestream-to-clips`; it requires an open project, and otherwise the default remains a normal downloadable export. For long videos, call `track_export` once with `action:"wait"` and `timeoutSeconds:20`. If it returns `waitExpired:true`, report that the render continues in the background and end the turn. Check it later with `action:"status"`; repeated waits only hold the Agent turn open. Do not start another export for the same timeline while this render is active.

Use `track_export` only for jobs started by `submit_render_job`: when the user asks about export/render status, or when the current turn genuinely needs to wait for a submitted video/audio render. It is never needed after `submit_export` or `export_motion_graphic_prores`. Completed jobs return `downloadUrl`; when `saveToMediaPool` was requested, completed entries also return `mediaPoolStatus` (`pending`/`saved`/`failed`). For every completed entry, download the file to Downloads using the collision-safe rules below and show it inline in chat:

```json
{
  "action": "status",
  "renderIds": "abc123"
}
```

For the latest project export, omit `renderIds` and pass `"latest": true`. `track_progress` is for transcription/upload/visual-analysis jobs, not render jobs.

After getting each `downloadUrl` from `track_export`:

- Resolve the user's Downloads folder: `~/Downloads` on macOS/Linux, or `%USERPROFILE%\Downloads` on Windows.
- Before triggering any agent/browser download, check the Downloads folder for fresh Chrome download artifacts from the last few minutes that match the expected export name, extension, or render/download URL basename. Include both completed files and in-progress `.crdownload` files.
- If a matching fresh `.crdownload` exists, do not trigger another download. Wait until Chrome removes the `.crdownload` suffix and the final file size stops changing, then use that completed file.
- If a matching fresh completed file already exists, use it directly instead of downloading again.
- If only older files exist, treat them as collisions, not as the current export.
- Do not overwrite an existing file; choose a safe numbered filename such as `name (1).mp4` when needed.
- Always download the finished export file into the Downloads folder, not a temp/workspace directory.
- Always show the downloaded video inline in chat. If there are multiple exported videos, download all of them and show every preview, not just the first.

If the project contains local-only assets, upload/register cloud-readable replacements before rendering, or use the Local CLI Export path when the user wants to stay local.

For NLE XML, use `submit_export` with `format:"xml"`:

```json
{
  "format": "xml",
  "nleFormat": "fcp_xml_resolve",
  "timelineId": "abc123"
}
```

`nleFormat` values are `fcp_xml` for Premiere XML (default) and `fcp_xml_resolve` for DaVinci Resolve XML. Omit `timelineId` for the active timeline, or pass a timeline id/prefix for a non-active timeline. Read and report warnings: captions, solids, SVG, unsupported clip attributes, and unrendered motion graphics may be dropped by the XML format. Motion graphics are only represented in XML when a transparent-ProRes MG export flow supplies `motionGraphicRenderKeys`; otherwise the exporter reports them as dropped.

For media-pool source download, use `request_asset_download` on a file-backed source asset. It returns the asset's own `src` (usually `/media/uploads/...`) as the user-facing download URL/path for the original source media. It does not work for motion graphics without a `src`.

For subtitle files, use `submit_export` with `format:"subtitles"`:

```json
{
  "format": "subtitles",
  "subtitleFormat": "srt"
}
```

Formats are `srt` and `txt`. The export uses the captions item's actual timeline word timing, source scope, translation variants, display-text overrides, and pacing fields such as `wordsPerPage`, and returns the subtitle file synchronously (see the subtitles return shape above). For non-active timelines, pass `timelineId` from `manage_timelines` or `read_project`.

For one motion graphic as transparent ProRes 4444, use `export_motion_graphic_prores`:

```json
{
  "itemId": "abc123",
  "filenameMode": "asset"
}
```

Prefer `itemId` when exporting a specific timeline instance, because the item carries live `propertyOverrides` such as edited text. Use `assetId` for a media-pool motion graphic; the backend will use the first timeline instance for that asset when present, matching the editor's media-pool export behavior. For several motion graphics, pass `itemIds` or `assetIds` in one call. This tool is synchronous: each motion graphic renders in-call and downloads in the browser as a separate `.mov`. It returns no `renderId` (look under `renders[]` for `itemId`/`assetId`/`renderKey`/`filename`, plus any `failed[]` entries), so do not call `track_export` for it.

When preparing XML that should reference rendered motion graphics, pass `"filenameMode":"xml"` and the same `timelineId` to `export_motion_graphic_prores`, then collect each returned `renders[].renderKey`; after those in-call renders finish, pass those keys as `submit_export.motionGraphicRenderKeys` with the same `timelineId` and `format:"xml"`.

## Local Render (this build)

All rendering is local: `submit_export` posts video/audio to the local `/export` endpoint and renders in-call, while `submit_render_job` posts to `/export/job` and `track_export` polls that job; a completed async job's `downloadUrl` is the rendered file's path under `/media/uploads/`. There is no S3 requirement, no CLI, and no cloud job to wait on for disk-backed assets.

- `submit_export`: subtitles/XML return synchronously; video/audio also render in-call in this build (long timelines can take a while — warn the user instead of polling).
- `submit_render_job` + `track_export`: the async route — returns a `renderId` immediately, poll with `track_export` (`renderIds` / `latest` / `onlyActive`), then hand the user the returned download path.
- `blob:` sources are re-published to the local server before any export is submitted, because server-side rendering cannot read them; a placeholder whose bytes were never relinked cannot be rendered — wait for `track_progress` target=upload to report the asset reachable before submitting.

## Fallbacks

If a render fails because an asset's bytes are missing (placeholder never relinked, file deleted from disk):

1. Ask the user to re-link the asset in My Assets (offline assets banner) or re-import the file.
2. For URL-sourced media, re-run `download_media` to restore bytes, then resubmit.

Do not tell the user they need to understand HTML-in-Canvas, Remotion, or storage internals unless debugging. Explain at product level:

- "Fast local export"
- "Assets are still uploading, export again in a moment"
- "Local assets need to be re-linked first"

## Result Trace

For `submit_export`, record:

- timeline/range/resolution/codec/fps and the returned result (no `renderId` — the export already finished in-call; subtitles also carry a `downloadUrl`)

For `submit_render_job`, record:

- `renderId`
- timeline/range/resolution/codec/fps
- that the user can download from the editor render-jobs panel

Record uploaded asset IDs and any fallback tried when cloud export was blocked by local-only assets.
