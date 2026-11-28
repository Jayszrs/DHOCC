# Radio Operations — DHOCC

New authenticated route: `/radio` in the existing Node/Express app. Uses existing account roles, TT Firs Neue font, DH symbol, and server-side XLSX/CSV tooling. Responsive desktop/mobile workspace based on the Radio Operations V3 Figma design.

## Run
From `node-app`: `npm install`, configure existing .env/database, then `npm run dev`. Open Radio Operations from DHOCC navigation. For focused logic tests: `node --test tests/radio-data.test.js`.

## Implemented
- Local sample records; import actual XLSX/CSV (first worksheet, up to 1,000 records), header mapping, deduplication, validation, search, filter, actual XLSX/CSV downloads (valid records only).
- Audio file selection, real browser playback, manual transcript entry, simple pattern extraction, review queue. Optional STT adapter: set RADIO_STT_URL (HTTPS) and RADIO_STT_TOKEN on the server only. The adapter accepts multipart file + language and returns JSON {text:string}. Obtain approval for transmitting internal radio recordings to the configured provider. Do not commit tokens.
- Import/file history, source configuration and audit events are local session data, lost on reload. There is no persistent radio database, live hardware connection, scheduled auto-export, production monitoring or authentication change. Existing application authentication is reused. No invented radio events. Sample records are marked as examples and excluded from exports. Import actual records to create production files.
- Figma reference: https://www.figma.com/design/0c7Fdmx3yfZHEqQgZWo60w
