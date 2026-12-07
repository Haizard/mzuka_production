# Third-party notices

_This file records licensing facts for the maintainers of this project. It is not legal
advice; review distribution obligations with counsel before shipping a binary build._

## ffmpeg-static (GPL-3.0-or-later)

- Package: `ffmpeg-static` (`package.json`, production dependency)
- Used by: `src/lib/video-edit-worker.ts` (the FFmpeg renderer for the AI video editor) via
  `import ffmpegPath from "ffmpeg-static"`, and `FFMPEG_PATH` can override it
- License: **GPL-3.0-or-later**. The package ships a prebuilt FFmpeg binary; FFmpeg itself is
  licensed under the GPL (or LGPL depending on build flags), and this build is GPL.

What that means for distribution:

- Shipping the bundled `ffmpeg` binary inside a container image, installer or downloadable
  artifact makes that distribution subject to the GPL for the binary and requires the
  corresponding source (or a written offer) plus the license text and notices.
- The GPL applies to the FFmpeg binary as a separate program in its own process. It does
  **not** automatically relicense this application, because the app invokes FFmpeg through
  `child_process.spawn` rather than linking against it. Do not copy FFmpeg source into the
  application or link `libav*` libraries, which would change that analysis.
- An alternative is to install FFmpeg on the host/container from the distribution's package
  manager and point `FFMPEG_PATH` at it, keeping the GPL binary out of the application
  artifact. The worker already honours `FFMPEG_PATH`.
- If GPL terms are unacceptable, replace the renderer with an LGPL FFmpeg build (requires
  dynamic linking and no GPL-only filters) or a commercially licensed encoder, and re-check
  that every filter in `buildFfmpegArgs` is available in that build.

Action for release engineering: decide which of the two paths above applies, then either
publish the FFmpeg source offer alongside the artifact or set `FFMPEG_PATH` and drop
`ffmpeg-static` from the shipped image.

## Other notable third-party components

| Component | License | Notes |
| --- | --- | --- |
| `next`, `react`, `react-dom` | MIT | |
| `@prisma/client`, `prisma` | Apache-2.0 | |
| `stripe` | MIT | |
| `sharp` | Apache-2.0 | Uses libvips (LGPL-2.1) binaries via prebuilt packages |
| `@aws-sdk/*` | Apache-2.0 | |
| `openai`, `resend`, `twilio`, `pusher`, `@auth/prisma-adapter` | MIT / Apache-2.0 | per package |
| `filmcraft-main/` | see its own license | Reference project only; not imported by the app and not part of a build |

Regenerate the authoritative list with your package manager, e.g.
`npx license-checker --production --summary` or `pnpm licenses list --prod`.
