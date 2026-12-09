# Superslice for n8n

Slice 3D files and get print prices and times in n8n workflows with [Superslice](https://superslice.co).

## Install

In n8n, open **Settings → Community nodes → Install** and enter `@superslice-co/n8n-nodes-superslice`.

## Credentials

Create an API key in the [Superslice console](https://app.superslice.co) and add it as a **Superslice API** credential.

## Nodes

**Superslice**

- **Slice a File.** Takes an STL or 3MF file from an earlier node (an email attachment, a form upload, a download) or a public link. Pick the slicer, printer, process, filament and, for printers with several, the build plate. With **Wait for Result** on, the output has the finished slice: `price_total`, `print_time`, filament grams and plates.
- **Get a Slice.** Gets a slice by its ID.

**Superslice Trigger**

Starts a workflow when a slice succeeds or fails, whether it came from the API, the console or a store plugin. It checks for new results on the workflow's polling schedule.

## Example

Email attachment → **Superslice: Slice a File** → reply with `{{ $json.price_total }}` and `{{ $json.print_time }}`.

## Development

```sh
npm install
npm test        # build, then unit tests
npm run lint
SUPERSLICE_API_KEY=sk_live_… SUPERSLICE_API_URL=http://host.docker.internal:8097 test/e2e/run.sh   # real n8n in Docker
```

Releases publish to npm from GitHub Actions with provenance when a `v*` tag matching `package.json` is pushed.

## Links

- [Superslice docs](https://docs.superslice.co)
- [n8n community nodes](https://docs.n8n.io/integrations/community-nodes/)

## License

MIT
