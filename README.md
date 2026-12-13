# QRShare

> [!IMPORTANT]
> **QRShare has moved.** The app now lives at **https://qrsharix.github.io/** and its
> source at **https://github.com/QRSharix/qrsharix.github.io**.
>
> Old links to `https://s-celles.github.io/QRShare/` redirect there, keeping the screen
> they point to (`#/send?…` handoffs and `#/docs?page=…` links included). Copies of the
> app installed from the old address show a notice: install QRShare again from the new
> address, then uninstall the old copy. Issues, releases and the collaboration package
> continue in the new repository.

QRShare is an air-gapped peer-to-peer file transfer app using animated QR codes with
fountain codes. It runs entirely in the browser and installs as a Progressive Web App.

## About this repository

This repository no longer contains the app. Its `main` branch only deploys the redirect
from the former address (`https://s-celles.github.io/QRShare/`) to the new one; see
[docs/legacy-redirect.md](docs/legacy-redirect.md) for how it works, what happens to
installed copies and their data, and how it was verified.

- The full history of the app is kept here: every commit up to the move, and every tag
  (`v*`, `collab-v*`, `collab-dist-v*`). The tags and the `collab-dist` branch keep
  resolving, so a dependency on `github:s-celles/QRShare#collab-dist-vX.Y.Z` still
  installs. New versions are published from
  [QRSharix/qrsharix.github.io](https://github.com/QRSharix/qrsharix.github.io).
- No further version is released from this repository; the [changelog](CHANGELOG.md)
  continues in the new one.

```bash
bun install
bun test
bun run typecheck
bun run build                 # the redirect site, in dist/
bun run serve --root dist     # http://localhost:8080/QRShare/
```

## Author

[Sébastien Celles](https://github.com/s-celles)

## License

[BSD-3-Clause](LICENSE)
