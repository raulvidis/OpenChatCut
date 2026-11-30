# macOS render tuning: preliminary M4 Max results

Hardware encoding accelerates the final compression stage. Source decoding,
browser compositing and frame capture can still dominate total export time.
Increasing the number of concurrent render tabs can make those stages slower.

## Observed workload

Measured on an Apple M4 Max (16 CPU cores, 64 GiB RAM), OpenChatCut's
`b3747ca6` checkout, Remotion 4.0.509, with VideoToolbox H.264 at 80 Mbps.
Two short 3840×2160/60 video-only test timelines used different 4K/59.94 HEVC
clips at roughly 100 Mbps, with playback rates of 1.494 and 1.579. They had no
titles, effects or audible audio. Source files were read from an external
volume. The serve bundle was prepared before timing; each measurement includes
browser setup, frame rendering and final encoding.

| Test segment | Render workers | Wall time |
| --- | ---: | ---: |
| A: 120 output frames | 13 (automatic on this machine) | 14.03 s; repeat 11.69 s |
| A | 8 | 9.41 s |
| A | 4 | 8.39 s |
| B: 180 output frames | 13 | 13.02 s |
| B | 4 | 9.62 s; repeat 9.56 s |

Four workers reduced elapsed time by about 26–28% versus the warm 13-worker
measurements. All test exports reported Apple VideoToolbox. Segment A retained
120 frames at each worker count, with identical decoded frame hashes after
scaling to 960×540 for comparison. This is a timing/consistency check, not a
lossless-quality claim or a measured speedup for an entire project.

A later check of the same segments included one and two workers:

| Test segment | 1 worker | 2 workers | 4 workers |
| --- | ---: | ---: | ---: |
| A | 12.62 s | 10.25 s | 9.92 s |
| B | 15.30 s | 11.74 s | 11.38 s |

One worker was slower in both cases. Two and four were close (about 3% apart),
and the four-worker timings varied between rounds. Four is a provisional local
choice, not proof of a universal optimum. A full 3,701-frame, 61.68-second edit
with music and a credit overlay rendered with four workers in 241.30 seconds;
there is no precisely timed full-project baseline here for a speedup claim.

## Test your own project

1. Keep the codec, output resolution, frame rate, bitrate, media and selected
   timeline range constant. Use representative motion and any effects you use.
2. Compare the automatic worker count with 4 and 8. For a source checkout,
   start the server with `OPENCHATCUT_RENDER_CONCURRENCY=4 npm run dev`.
   Stop the existing development server first; an already-running process will
   not pick up a new environment variable. An isolated profile's saved
   `settings.env` overrides a shell value, if that key is already saved there.
3. Measure more than once, alternate the order, and avoid competing renders.
   Keep cold bundle generation separate from render timing.
4. Check frame count, representative frames and audio before keeping the setting.
   Remove the override and restart to restore automatic selection.

## Further testing needed

These are short samples from one machine and a narrow video workload. Longer
timelines, effects, titles, transitions, audio, different storage, memory
pressure and other Apple Silicon models can change the best worker count.
Windows and Linux were not benchmarked. This finding does not justify capping
all Macs at four workers.

## Apple Silicon default (apple-silicon branch)

This fork now targets Apple Silicon only, and the automatic worker count on
darwin-arm64 is sized from performance cores rather than 80% of all logical
cores: half the P cores (`sysctl hw.perflevel0.physicalcpu`), clamped to 2..8,
then capped by the existing memory budget. That gives 6 on an M4 Max (was 13),
4 on an 8P M1/M2 Pro, 2 on a 4P base chip. It is a provisional default between
the measured 4 and 8; `OPENCHATCUT_RENDER_CONCURRENCY` still overrides it.
whisper.cpp CPU threads likewise use the P-core count (2..8) instead of a fixed 8.

FFmpeg-only encode on an Apple M5 (4P+6E, 24 GiB), bundled ffmpeg 6.0, 10 s
synthetic 3840x2160@30 `testsrc2` source (ProRes or HEVC input, same results):

| Encoder | Wall | CPU user time |
| --- | ---: | ---: |
| libx264 medium CRF 18 | 5.8-6.0 s | 47.1 s |
| libx264 veryfast CRF 18 | 3.4 s | - |
| h264_videotoolbox 40 Mbps | 4.4 s | 5.6 s |
| hevc_videotoolbox 30 Mbps | 4.6-4.7 s | - |

VideoToolbox was ~1.3x faster than the default libx264 preset and used ~8x less
CPU, leaving the cores for Chromium frame capture. Synthetic content is easy for
x264, so real footage should favor VideoToolbox more. `-hwaccel videotoolbox`
decode made no measurable difference on this short clip.

Remotion also recommends benchmarking concurrency because both excessive and
insufficient concurrency can reduce performance:
<https://www.remotion.dev/docs/performance#concurrency>.
