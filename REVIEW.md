# Review Teknis — bansos-router v0.6.4

Review menyeluruh terhadap 123 file / 24.135 LOC TypeScript. Dijalankan read-only:
`npx tsc --noEmit` bersih, `npm test` 356/356 lulus. Semua temuan di bawah
diverifikasi dengan membaca kode; beberapa dibuktikan dengan probe runtime.

**Verdict singkat:** fondasi rekayasa di atas rata-rata (nol dependensi runtime,
TS strict, test perilaku yang nyata), tetapi lapisan penerjemah protokol dan
permukaan admin masih punya beberapa bug yang akan menggigit di pemakaian nyata
dengan Claude Code / Codex.

---

## 1. Yang benar-benar kuat (jangan diutak-atik)

- **Nol dependensi runtime.** `package.json` tidak punya key `dependencies`
  sama sekali; 10 devDeps semuanya build-time. `dist/cli/index.js` benar-benar
  hanya stdlib, sesuai klaim `THIRD-PARTY-NOTICES`.
- **Test adalah test perilaku, bukan snapshot.** 0 `toMatchSnapshot`, 0 `describe`,
  356 assertion nyata, 8.515 LOC test. `test/failover.test.ts` dan
  `test/relay-end-to-end.test.ts` benar-benar menjalankan `createServer()` di
  port 0 dan mem-`fetch` `/v1/chat/completions`, `/v1/messages`, `/v1/responses`.
- **Isolasi test bersih.** `test/isolate.ts` memuat `mkdtemp` `BANSOS_DIR`
  sebelum modul `src/` mana pun di-import, jadi test tidak pernah menyentuh
  `~/.bansos`.
- **`writeJsonAtomic`** (`src/daemon/state.ts:129-134`) — temp file, mode `0o600`,
  rename. Benar.
- **`peekStreamError`** (`src/daemon/server.ts:1162-1239`) — anggaran 5 s/64 KB,
  replay stream yang mempertahankan byte, `reader.cancel()` saat error. Ini
  pekerjaan yang teliti.
- **`RuntimeCatalog.refresh`** single-flight-nya benar (`catalog.ts:97-105`), dan
  `replaceBySource` membuang cooldown model yang hilang sehingga model yang
  kembali tidak langsung ter-park (`catalog.ts:144-153`).
- **`triage.ts`** (49 baris) — classifier 5-jenis berbasis tabel dengan alasan
  terdokumentasi per lane.
- **`clientDisconnectSignal` + penjaga `signal.aborted` + akuntansi usage
  `booked`-sekali** membuat teardown stream lebih hati-hati daripada mayoritas
  proxy sejenis.
- **Tidak ada XSS.** Nol `dangerouslySetInnerHTML` / `innerHTML` / `insertAdjacentHTML`
  / `document.write` / `eval` di `src/ui` maupun `src/cli`. `theme-boot.js` ada
  justru karena inline script dilarang CSP.
- **Dockerfile disiplin.** Multi-stage, `npm ci --ignore-scripts`, user `node`
  non-root, `tini`, healthcheck `/healthz`, `files` mencakup `dist/cli` dan `dist/ui`.
- **`dist/` tidak di-commit**, `.gitignore` benar, versi benar-benar
  single-source lewat `scripts/sync-version.mjs` (4 file).

---

## 2. Kritis

### C1. Guard DNS-rebinding mematikan dirinya sendiri saat bind non-loopback
`src/daemon/server.ts:346-358`

```ts
const peer = req.socket.remoteAddress ?? "";
if (isLoopbackBind(peer)) return isOwnAddress(hostname);
return true;                      // ← peer non-loopback: semua Host dipercaya
```

`isOriginTrusted` (`server.ts:362-373`) lalu menerima origin hasil rebinding
karena `url.host === req.headers.host` trivial benar di bawah rebinding.

Mode default (`normal`) **mengizinkan** `bind: "0.0.0.0"` — `assertBindAllowed`
langsung `return` kalau bukan strict (`src/security/policy.ts:97`), dan
`validatePatch` menerima IP apa pun untuk `bind` (`admin.ts:170-174`).
`Dockerfile:42` justru bind `0.0.0.0` tanpa flag.

**Dampak:** user yang bind ke `0.0.0.0` (didokumentasikan aman di luar strict)
membuka `/bansos/config`, `/bansos/restore`, `/bansos/autostart` ke situs web mana
pun yang dikunjungi user, tanpa autentikasi.
**Fix:** kembalikan `isOwnAddress(hostname)` untuk semua peer, bukan `true`.

### C2. Semua origin loopback dipercaya — termasuk port mana pun
`src/daemon/server.ts:275-289` dan `:371`

`corsHeadersForOrigin` meng-echo `access-control-allow-origin: <origin>` untuk
origin apa pun yang hostname-nya lolos `isLoopbackBind` — termasuk
`http://localhost:3000`, `http://127.0.0.1:8080`, dan setiap port lain.
`isOriginTrusted` juga `return true` untuk mereka.

**Dampak:** dev server, Jupyter, atau XSS di aplikasi lokal port lain bisa
`POST /bansos/warp {action:"setup"}` — yang mengunduh lalu mengeksekusi
`wgcf`/`wireproxy` (`server.ts:2631` → `src/relay/warp-hop.ts:466-558`) — atau
`/bansos/adapters/apply` untuk menulis ulang `~/.claude/settings.json`.
**Fix:** syaratkan **port** origin sama dengan port daemon, bukan hanya
loopback-ness.

### C3. Parallel tool call kehilangan argumen di stream Anthropic
`src/protocols/anthropic.ts:307-322` (+ `close()` di `:329-346`)

```ts
if (this.open?.kind === "tool" && this.open.toolIndex === ti) {
  out.push(this.delta({ type: "input_json_delta", partial_json: args }));
}
```

`input_json_delta` hanya dipancarkan kalau blok tool itu sedang terbuka, dan
`closeOpen()` dipanggil saat tool saudara mulai (`:307`). Untuk delta yang
berselang-seling — persis pola Claude Code untuk `Read` paralel:

```
chunk1: [{index:0,name:"Read",args:'{"file_path":"/x",'}, {index:1,name:"Read",args:'{"file_path":"/y",'}]
chunk2: [{index:0,args:'"offset":10}'}]
```

blok 0 tersusun jadi `{"file_path":"/x",` → `JSON.parse` gagal di klien, tool call
dibuang, turn menggantung. `tool.args` juga hanya diakumulasi bila `tool.translate`
ada, jadi `close()` tidak bisa menyelamatkannya.

**Catatan:** urutan sekuensial (index 0 selesai lalu index 1) aman — itulah
sebabnya test tidak menangkapnya.
**Fix:** simpan `blockIndex` di tiap tool dan buffer args untuk semua tool,
pancarkan satu `input_json_delta` di `close()` (tiru `ResponsesStreamEncoder`,
`src/protocols/responses.ts:425-435`).

### C4. Bypass secret-guard pada retry tool-shape
`src/daemon/server.ts:1456-1459` vs `:1558-1566`

`outboundBody` diredaksi di `:1458`, tapi retry 429 merekonstruksi dari
`transformedBody` (body pra-DLP):

```ts
const shaped = currentUpstream.retryShape(transformedBody, current);
... send(JSON.stringify(responsesWire ? chatToResponsesBody(shaped, current.id) : shaped))
```

**Dampak:** di strict + `dlp:"redact"`, prompt berisi `sk-proj-…` yang memicu gate
429 OpenCode terkirim **dalam bentuk asli** ke upstream pada retry.
**Fix:** jalankan `redactRequestBody` atas string hasil rekonstruksi sebelum
`send`, atau turunkan `shaped` dari body yang sudah diredaksi.

### C5. `/bansos/restore` melewati semua validator URL relay
`src/daemon/admin.ts:356-364`

```ts
saveRelayState({
  enabled: Boolean(r.enabled),
  url: typeof r.url === "string" ? r.url : "",
  relays: Array.isArray(r.relays) ? r.relays : [],
  ...(warp ? { warp } : {}),
});
```

`applyRelayMutation` menjaga `url`/`relays` dengan `isValidRelayUrl`
(`server.ts:144,159`); restore tidak. `warp.proxyUrl` dari
`normalizeWarpConfig` juga tanpa validasi (`src/relay/egress.ts:36`).
**Dampak:** `POST /bansos/restore {"data":{"relay":{"url":"http://127.0.0.1:22"}}}`
menyimpan target internal yang nanti di-POST oleh `relayFetch` (`egress.ts:92`).
**Fix:** alirkan relay dari restore lewat `applyRelayMutation`.

### C6. Bundle terkirim kehilangan `node:sqlite` (dibuktikan dengan probe)
`src/upstreams/zen.ts:86` dan `:100`

`require("bun:sqlite")` / `require("node:sqlite")` di modul ESM. esbuild
mengubahnya jadi `__require(...)` terhadap shim di `dist/cli/index.js:4-9` yang
melempar. Probe terhadap shim asli:

```
$ node probe_require.mjs
THROWS: Dynamic require of "node:sqlite" is not supported
```

Keduanya ditelan `catch {}`, jadi CLI yang dipublikasikan **selalu** jatuh ke
`spawnSync("sqlite3", …, {timeout:1500})` (`zen.ts:114-136`) — hingga 3 detik
memblokir jalur request terhadap cache identitas 30 detik (`zen.ts:67`), sementara
`npm run dev` (tsx menyuntik `require`) memakai jalur cepat. Sumber dan artefak
berperilaku berbeda.

**Fix:** pakai `process.getBuiltinModule("node:sqlite")` seperti tiga call site
lain (`src/cli/doctor.ts:155`, `src/cli/setup.ts:129,152`), atau tambahkan
`createRequire` ke banner esbuild.

---

## 3. Tinggi

### Routing & ketahanan
| Lokasi | Masalah | Fix minimal |
|---|---|---|
| `server.ts:1484-1493` | Tidak ada timeout wall-clock pada fetch upstream mana pun. Upstream yang menerima koneksi lalu diam memaku request + socket + entri `inFlight` selamanya. Diperberat 8 sleep overload (~25 s) × 3 attempt ≈ 75 s+ tanpa deadline. | `signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)])` |
| `server.ts:1378-1381`, `:1392-1395` | Keduanya memanggil `selectFailover(..., true, ...)` — hardcode `failoverAllowed = true`, melewati header `x-bansos-no-failover: 1` **dan** `isCrossProviderFailoverAllowed` (strict fail-closed di `policy.ts:113`). Klien yang minta "jangan lintas provider" tetap dirutekan diam-diam. | Teruskan `failoverAllowed` di kedua site |
| `server.ts:1557-1569` | `await upstreamRes.clone().text()` mem-buffer seluruh body 429 di tiap iterasi (hingga 8×). | Baca maksimal beberapa KB ala `peekStreamError` |
| `index.ts:191-202` | `retryBootRefresh` tak pernah berhenti bila ada entri `localUpstreams`: `local.ts:24-27` `fetchCatalog()` stub `return null`, `catalog.ts:127-131` selalu melaporkannya unreachable, loop hanya keluar bila `unreachable.length === 0`. Refresh tiap 5 menit seumur proses. | Batasi attempt (mis. 6), perlakukan "not implemented" sebagai tidak-retryable |
| `index.ts:374-379` | `shutdown()` memanggil `server.close(cb)` tanpa `closeAllConnections()` dan tanpa timeout — satu SSE stream hidup membuat SIGTERM menggantung. `stop()` (`:334-340`) justru memanggil `closeAllConnections()`; dua jalur tidak konsisten. | `setTimeout(() => process.exit(0), 3000).unref()` + `closeAllConnections()` |
| `server.ts:609-622` | `readBody` melempar saat cap terlampaui tanpa menguras request; byte sisa tertinggal di socket sehingga 413 bisa muncul sebagai `ECONNRESET`. | `req.destroy()` setelah merespons |

### Upstream & WARP
| Lokasi | Masalah | Fix minimal |
|---|---|---|
| `server.ts:1600-1609` + `triage.ts:25-33` | `errorMsg` dibangun dari `json?.error?.message ?? json?.message`, membuang `error.type`. Gate asli berbentuk `{"error":{"type":"FreeTierError","message":…}}`, jadi `/FreeTierError/i` tidak pernah cocok → `classifyUpstreamError` mengembalikan `"other"` → `catalog.markRefused()` → cooldown 30 menit. Ini bertentangan dengan kontrak di `triage.ts:13-14` dan `docs/warp.md:60` ("no cooldown"). Lebih buruk: di strict mode `errorMsg` bahkan tidak pernah diisi. | Sertakan `json?.error?.type` ke teks klasifikasi |
| `index.ts:374-383` | `shutdown()` tidak memanggil `warp.stop()`; `defaultSpawnDaemon` (`warp-hop.ts:631`) pakai `stdio:"ignore"` + `unref()`, jadi wireproxy jadi yatim. Port 42901 tetap terikat. Hanya `defaultKillStale` yang membersihkan, dan itu hanya sebelum spawn berikutnya. | `await getWarpController().stop()` di shutdown |
| `server.ts:1501-1512` | Kegagalan tunnel WARP jatuh diam-diam ke egress langsung — membelanjakan kuota IP asli, persis yang dicegah `warp-hop.ts:1001-1004`. | Kembalikan 502 bila hop memang disengaja, atau minimal log level error |
| `warp-hop.ts:456-457` | `verifySha256` diawali `if (!expectedHex) return;` — bila release tidak menyertakan `checksums.txt`, binary yang diunduh langsung `chmod 0o755` dan dieksekusi tanpa verifikasi. Checksum berasal dari release GitHub yang sama, tidak dipin. | Fail closed saat checksum tidak ada; pin hash yang diketahui baik |
| `zen.ts:747-788` | Probe katalog menembak POST inference sungguhan (timeout 15 s) untuk setiap seed `ZEN_MODELS` yang absen dari models.dev, **sekuensial**, tiap refresh 30 menit. Sepuluh seed = 10 request berbayar/refresh di tier gratis. `:787` `if (probe.ok) kept.push(m)` membuang model permanen saat dijawab 429. | Batasi probe per pass; perlakukan 429 sebagai "tidak diketahui, pertahankan" |
| `llm7.ts:96-98` | `null` hanya dikembalikan untuk `data` non-array/kosong, tapi `filter(isFreeLlm7Model)` bisa menghasilkan `[]` dari respons valid (semua `tier:"pro"`). `catalog.ts:131` hanya menjaga `live === null`, jadi `[]` sampai ke `replaceBySource("llm7", [])` dan menghapus seluruh model llm7. `zen.ts:790` dan `kilo.ts:146` sudah menjaga ini. | `return null` bila hasil map kosong |

### Protokol
| Lokasi | Masalah | Fix minimal |
|---|---|---|
| `tool-bridge.ts:46-48` | `pick()` melakukan `k in props` pada `schema.properties` tanpa cek tipe. Input `{"tools":[{"name":"read","input_schema":{"properties":"nope"}}]}` → `TypeError: Cannot use 'in' operator to search for 'path' in nope`, dilempar di `callerToolsFromBody` (`server.ts:2199`) sebelum forwarding. Pemanggil tanpa autentikasi bisa mengubah request apa pun jadi 502 + log line. | `const props = schema?.properties; if (!props \|\| typeof props !== "object") return undefined;` |
| `anthropic.ts:215-220`, `responses.ts:216` | Renderer non-stream mensyaratkan `typeof message.content === "string"`. Upstream yang mengembalikan `content: [{type:"text",text:"hello"}]` menghasilkan `content: []` + `stop_reason:"end_turn"` (turn asisten kosong). | Tambah `blocksToText()` |
| `anthropic.ts:325, 355-358` | `close()` menghitung `stopReason ?? "end_turn"` dan hanya memaksa `tool_use` untuk call yang di-bridge. Stream dengan blok `tool_use` tapi tanpa `finish_reason` memancarkan `stop_reason:"end_turn"` bersama `content_block_start{type:"tool_use"}`. Claude Code menggantungkan eksekusi tool pada `stop_reason === "tool_use"`, jadi tool tak pernah jalan. | `if (visibleTools) stopReason = "tool_use";` |
| `responses.ts:63` | `SKIPPED_INPUT_ITEMS` tidak memuat `local_shell_call`, `shell_call`, `local_shell_call_output`, `mcp_call`, `compaction`. Item apa pun dari itu jatuh ke `const role = it.role` → `Error("responses input item missing role")` → HTTP 400 untuk seluruh request. Mode local-shell Codex mengirim ini. | Tambahkan ke set |
| `anthropic.ts:146-148, 172-178` | `toolResultContent` hanya menyimpan `b.type === "text"`. Hasil tool berupa screenshot (Claude Code membaca PNG, Playwright) jadi `{"role":"tool","content":""}` — model diberi tahu tool mengembalikan kosong. | Emit pesan tool teks + pesan `role:"user"` berisi `image_url` |
| `responses.ts:183-196` | `extractReasoningText` hanya membaca `message.reasoning` dan `message.reasoning_details`. Bentuk gaya DeepSeek `message.reasoning_content` + content kosong → `content: []`. | Tambah `reasoning_content` |
| `responses.ts:29-40` | `parseResponsesTurn` tidak mengekspos `tool_choice`/`parallel_tool_calls`, jadi `server.ts:1958-1985` tidak meneruskan `tool_choice` sama sekali; `tool_choice:"required"` atau forced function diabaikan diam-diam. `renderResponse`/`close()` justru hardcode `parallel_tool_calls: true` (`:250, :444`). | Teruskan dan echo nilai pemanggil |

### CLI — berpotensi merusak data user
| Lokasi | Masalah | Fix minimal |
|---|---|---|
| `setup.ts:310-336` | **`--undo` tidak aman.** `candidatePaths` menggabungkan `configPaths` dengan `adapter.undo()`, jadi ia membuka config yang tidak pernah ditulis bansos (`~/.codex/config.toml`, `.aider.conf.yml`, `~/.openclaw/openclaw.json`, `openclaw.json`). Lebih serius: `:333 fs.rmSync(full)` menghapus **seluruh file** ketika objek jadi kosong setelah key dihapus — dan `undoKeys` mendukung wildcard prefix `*` (`write.ts:365-367`). | Hapus hanya key eksak yang ditulis bansos; jangan `rmSync` file non-kosong; wajibkan `--undo --yes` |
| `setup.ts:378` | `--undo` berjalan setelah `getSetupModels`, jadi gagal "daemon not reachable" saat daemon mati — padahal undo justru sering dilakukan saat daemon sudah dimatikan. | Lewati fetch model untuk undo |
| `write.ts:379-383` | `writeConfig` non-atomik, tanpa backup, tanpa preservasi mode. Crash di tengah menulis memotong config harness user, dan `--undo` tidak punya backup untuk dipulihkan. | Tulis `.tmp` + `renameSync`; salin `.bak` lebih dulu |
| `index.ts:25-35` | Re-exec Bun membangun `PATH` dengan `:` hardcode → rusak di Windows. | `path.delimiter` |
| `index.ts:670-682` | `isDaemonCmdline` mencocokkan proses apa pun yang argumennya memuat string `"daemon"` → `bansos stop` bisa meng-SIGTERM proses tak terkait. | Syaratkan basename `bansos`/`bansosd` |
| `index.ts:977` | `argv.find(a => !a.startsWith("-"))` membuat `bansos backup -` tak pernah cocok, sehingga cabang stdout di `:994` **tak terjangkau**. | `argv.find(a => a === "-" \|\| !a.startsWith("-"))` |

### UI
| Lokasi | Masalah | Fix minimal |
|---|---|---|
| `useDaemonStatus.ts:11-25, 62-63` | `loadStatus()` sudah mengambil models (`:18-21`), tapi `:63` memanggil `loadModels()` juga → 2× `/bansos/status` + 2× `/v1/models?all=1` tiap mount. Lalu `setInterval(loadStatus, 5000)` tanpa gerbang `document.hidden` → 12 req/menit selamanya, termasuk saat tab tersembunyi. | Hapus `:63`; bungkus interval dengan `if (!document.hidden)` |
| `useDaemonStatus.ts:29` | `setTimeout(() => setLoadingStatus(false), 500)` tak terlacak, tanpa cleanup unmount → setState setelah unmount; `loadStatus(true)` bisa meninggalkan spinner menyala. | Simpan timer di ref, bersihkan di cleanup |
| `App.tsx:239-241` | Semua tab tetap ter-mount (`className="hidden"`). `ActivityView` terus polling tiap 4 s (`ActivityView.tsx:143-167`) walau user di Models/Settings. `LogsView`/`SettingsView` sudah punya prop `active`; `ActivityView` tidak. | `<ActivityView active={activeTab === "activity"} />` + early-return di `tick` |
| `usePlaygroundChat.ts:273` | Blok catch membaca `liveContent`/`liveReasoning` dari closure saat request dimulai (selalu `""`) → kegagalan mid-stream selalu menampilkan "Failed to generate response." dan membuang jawaban parsial. | Cerminkan ke ref yang diperbarui di `setLiveContent` |
| `services/api.ts:24-260` | Tidak ada request yang punya timeout atau `AbortSignal`. Daemon yang menggantung saat `saveConfig`/`restartDaemon` membuat `saving`/`loading`/`refreshing` macet selamanya. | Satu `fetchJson()` dengan `AbortSignal.timeout(10_000)` |
| `SettingsView.tsx:150, 490` | `bodyCapValid` dihitung tapi Save hanya memeriksa `!portValid`. Mengosongkan field mengirim `maxBodyBytes: NaN`. | Tambah `\|\| !bodyCapValid` |

---

## 4. Sedang

**Keamanan**
- `server.ts:2723` — probe `fetch(targetUrl, {method:"GET", signal})` tanpa `redirect: "manual"`; `isSensitiveNetworkHost` secara eksplisit `return false` untuk hostname non-IP (`policy.ts:160`). `POST /bansos/relay/probe {"url":"https://attacker.tld/r"}` di mana `/r` 302 ke `http://169.254.169.254/` — guard tidak pernah melihat alamat akhir. `probeTargetAllowed` juga short-circuit untuk URL relay **tersimpan** (`:551`), jadi C5 + ini = probe internal tanpa batas.
- `server.ts:376-389` — `isValidRelayUrl` tidak memanggil `isSensitiveNetworkHost`, tidak seperti `probeTargetAllowed` (`:554`). `POST /bansos/relay {"url":"http://10.0.0.5:8080"}` diterima dan disimpan.
- `admin.ts:287-302` — `createBackup` mengembalikan `loadConfig()`, yang memuat `localUpstreams[].apiKey` (`state.ts:124`). `GET /bansos/backup` mengembalikan kunci API plaintext; dikombinasikan C2, halaman di port loopback mana pun bisa membacanya.
- `server.ts:2615, 2691` — `/bansos/warp`, `/bansos/relay`, `/bansos/relay/probe` memanggil `readBody(req)` dengan cap default = `maxBodyBytes` (hingga 256 MB), lalu `JSON.parse` seluruhnya. Rute admin lain sudah dibatasi 1 MB (`:2752`).
- `rate-limit.ts:8-24` — `hits` tumbuh satu array per `${bucket}:${ip}` selamanya, tanpa sapuan. Dengan bind non-loopback ini DoS memori tanpa batas.

**Core daemon**
- `server.ts:61, 108, 2378-2379` — `activity` dan `bodyCapBytes` adalah `let` level-modul yang di-assign di `createServer`; dua server dalam satu proses berbagi milik yang terakhir dibuat. 59 call site di `test/` melakukan ini, jadi body dan event bocor antar instance test. Bukan bug produksi (satu server per proses), tapi jebakan laten. **Fix:** taruh di objek konteks per-server.
- `server.ts:570-582` — `runRequest` menelan error asli (`catch(() => …)`), hanya mencatat `"${label}: request failed"`. Kegagalan nyata jadi tak bisa dibedakan.
- `state.ts:119-125` — hanya `security`, `maxBodyBytes`, `localUpstreams` yang dinormalisasi; `...raw` menang untuk sisanya. `refreshIntervalMs: 0` atau negatif mematikan refresh katalog diam-diam (`index.ts:174`); `port` bertipe string sampai ke `server.listen()` sebagai path Unix socket.
- `server.ts:2669, 2677` — `as TimeWindow` pada query string mentah; `?window=bogus` diam-diam mengembalikan statistik 60 hari (`activity.ts:212`).
- `server.ts:1060-1062` — failover mensyaratkan `reasoning` **identik** plus `supportsDeveloperRole`/`supportsReasoningEffort` yang sama. Karena 21 dari 30 model seed `reasoning: true` sementara 5 model llm7 semuanya `false`, pool failover efektif jauh lebih sempit daripada yang terlihat dari config. Terlihat disengaja, tapi tak terdokumentasi.
- `activity.ts:418-419` — `readFromDisk` mengembalikan terbaru-dulu (`reverseLines`), lalu `[...rest, ...local.slice(-capped).reverse()]` menaruh event **lebih lama** di depan yang lebih baru. Feed melompat mundur. Test (`test/activity-store.test.ts:49-51`) hanya menguji cabang `recent.length < RECENT_CAP` sehingga tidak menangkapnya. **Fix:** `return [...local.slice(-capped).reverse(), ...rest].slice(0, capped);`
- `activity.ts:440-446` — entri in-flight hanya dipangkas saat dibaca (`getInFlight()`); request yang responsnya tak pernah tutup meninggalkan entri.
- `index.ts:164-168` — `http.Server` yang gagal listen tidak pernah di-`close()` sebelum rekursi.

**Protokol**
- `anthropic.ts:233-243, 356-359` — usage hanya memetakan `prompt_tokens`/`completion_tokens`; `cache_read_input_tokens`/`cache_creation_input_tokens` tidak pernah muncul di `message_start.usage` maupun `message_delta.usage`, padahal `extractUsage` (`server.ts:644-647`) sudah membaca `prompt_tokens_details.cached_tokens` untuk dashboard. Claude Code merender status prompt-cache dari field ini.
- `anthropic.ts:44-56` — `b.thinking` (`{type:"enabled",budget_tokens}`) dan `b.top_k` tidak pernah dipetakan, meski `InternalTurn.thinking` ada (`internal.ts:36`). Extended thinking Claude Code jadi turn biasa.
- `responses.ts:436-451` — `response.completed` selalu `status:"completed"` tanpa `incomplete_details`; dengan `finish_reason:"length"` Codex mengira jawaban selesai.
- `responses-upstream.ts:121-146` — hanya `model,input,instructions,max_output_tokens,temperature,top_p,stream,tools,tool_choice` yang selamat; `stop`, `n`, `seed`, `presence_penalty`, `frequency_penalty`, `response_format`, `logit_bias` dibuang. `stop_sequences` dari Claude Code sampai ke body chat (`anthropic.ts:46-48`) lalu hilang bila target wire responses. `reasoning.effort` sengaja tidak pernah diset (`:130`) — itu juga mematikan reasoning untuk upstream kelas gpt-5.
- `responses.ts:24` — `instructions:[{type:"text",text:null}]` → `system === "null"`. Cast `as any` di sini satu-satunya yang tidak dijaga; `:45`, `:54`, `:166` dan `responses-upstream.ts:24` aman.
- `server.ts:2100, 2111, 2288, 2303` — nilai balik `res.write(ev)` diabaikan di semua stream hasil terjemahan; upstream cepat + klien lambat mem-buffer tanpa batas.

**Upstream**
- `zen.ts:484-497` — `restrictGatedTools` memfilter `body.tools` ke `OPENCODE_TOOL_NAMES`; bila pemanggil hanya mendeklarasikan tool asing, `body.tools = fingerprintTools(shape)` — pasangan read+shell **palsu** naik ke upstream sementara tool asli pemanggil hilang. `test/zen-upstream.test.ts:180-190` justru mengunci perilaku ini. Hack-nya terisolasi (satu fungsi, sadar-shape, terdokumentasi di `:461-463`) tapi tidak sehat: ia mengiklankan kapabilitas yang tidak dimiliki pemanggil dan bergantung pada `tool-bridge.ts` tetap sinkron.
- `server.ts:330` — `GATE_TOOLSET_RE = /free usage limit/i` menjadi satu-satunya pemicu `retryShape` (`zen.ts:805-811`). Bila teks 429 Zen berubah, retry tak pernah jalan dan turn mati. `OPENCODE_UA_FALLBACK = "latest/2.1.3/cli"` (`zen.ts:16`) adalah snapshot MITM hardcode.
- `zen.ts:296-301` — header `x-opencode-session`/`x-opencode-project` dari pemanggil ditulis ke `~/.bansos/zen-identity.json` secara sinkron tiap request. Klien bisa meracuni identitas tersimpan.
- `warp.ts:317` + `warp-hop.ts:1041` — `lastIp` hanya di memori (`:722`), jadi daemon baru punya `null` dan `/64` yang sudah terbakar tak pernah ditandai; blok tersebut didaftarkan ulang pada hop berikutnya.
- `warp.ts:193` — `await this.hopTracked({force: burnt})` tanpa timeout (hanya wait in-flight di `:173` yang dibatasi `PROACTIVE_HOP_WAIT_MS = 20_000`). `hopInternal` retry 3× (`:1044`) masing-masing `waitReady` 25 s → satu turn bisa tertahan ~75 s.
- `proactive-hop.ts:26` — `MIN_PROACTIVE_HOP_INTERVAL_MS = 45_000` menduplikasi `HOP_COOLDOWN_MS = 45_000` (`warp-hop.ts:22`); komentarnya sendiri mengakui ini mirror. `DEFAULT_MAX_HOPS = 2` (`warp-hop.ts:24`) juga menduplikasi `DEFAULT_WARP_CONFIG.maxHops` (`egress.ts:30`), dan `WARP_PROXY_PORT` di-parse dua kali (`warp-hop.ts:18-21`, `warp.ts:397`).
- `egress.ts:5-9` — `ALLOWED_TARGETS` hanya memuat opencode/kilo/llm7; origin OVH (`https://oai.endpoints.kepler.ai.cloud.ovh.net`) tidak ada di sana, jadi traffic OVH **diam-diam melewati relay** (`egress.ts:87`). `WARP_TARGET_ORIGINS` (`warp.ts:54`) bahkan lebih sempit lagi — hanya opencode.ai.
- `local.ts:19` + `catalog.ts:130` — id lokal berformat `local:<name>` tapi setiap `kind === "local-openai"` dipetakan ke satu source key `"local"`, jadi dua entri lokal saling menimpa.

**UI**
- `usePing.ts:11-60, 111-116` — `cancelPing()`/`clearPingResults()` membersihkan state, tapi promise `pingSingle` yang masih jalan menyelesaikan setelahnya dan mengisi ulang `pingResults` → hasil yang sudah dibersihkan muncul lagi. **Fix:** `runIdRef` yang di-bump saat cancel/clear.
- `ActivityView.tsx:156-159` — handler `visibilitychange` memanggil `load()` langsung tanpa mereset timer tertunda → polling tumpang tindih setelah refocus.
- `ActivityView.tsx:117` — `pageRef.current = page` ditulis saat render (side-effect di render).
- `LiveRouting.tsx:458` — `127.0.0.1:17070` hardcode di node router, padahal `daemonAddress` sudah tersedia di `App.tsx:134` — salah setelah `--port`/`--bind`.
- `LiveRouting.tsx:530` — `reducedMotion.current` dibaca saat render; ref-nya berubah di listener media (`:141-146`) tanpa state, jadi chip "motion off" tak pernah muncul sampai ada re-render tak terkait.
- `LiveRouting.tsx:207-227` — request in-flight dimasukkan sebagai event `ok` sintetis dengan `durationMs: 0`, dilacak di `seenInFlightRef` yang terpisah dari `seenRef` → request yang sama bisa beranimasi dua kali.

**CLI**
- `index.ts:946-971` — `runStatusOrModels` tidak pernah memeriksa `res.ok`; 500 membuat `res.json()` melempar dan catch melaporkan "daemon not reachable" — menyesatkan.
- `index.ts:1008-1052` — `restore` selalu memulihkan semuanya; tidak ada `--dry-run` maupun flag selektif, padahal `restoreBackup` di UI menerima `options` (`api.ts:249`).
- `setup.ts:33-46` — token tak dikenal jadi nama harness, jadi `--modle x` error sebagai "unknown harness"; `--model` tanpa nilai diam-diam jadi `undefined`.

---

## 5. CI, packaging, dokumentasi

**CI (`.github/workflows/ci.yml`)**
- Job `windows` tidak menjalankan typecheck maupun test — hanya smoke autostart/stop, dan bekerja dari `dist/` hasil `prepare` saat `npm ci`, jadi yang diuji sebenarnya build, bukan kode.
- **Tidak ada runner macOS** padahal `README.md:95` mengiklankan launchd start-at-login. Ketiga jalur platform memang di-fake di `test/autostart.test.ts` (bagus), tapi itu bukan pengganti.
- Tidak ada langkah lint (tidak ada eslint/biome/prettier/editorconfig di mana pun), tidak ada `npm audit`/dependency-review.

**Packaging**
- `prepare` + devDeps: install registry/tarball biasa **tidak** menjalankan `prepare`, jadi `npm i -g bansos-router` aman. Tapi `npm ci --omit=dev`, `npm i -g --omit=dev`, dan pnpm strict install gagal keras (`require('esbuild')`), dan install via git URL harus build dari source dengan devDeps.
- Tidak ada `prepublishOnly`/`prepack`: `files:["dist"]` akan dengan senang hati mempublikasikan tarball **tanpa `dist`** sama sekali bila tree bersih. **Fix:** `"prepublishOnly": "npm run typecheck && npm test && npm run build"`, dan pindahkan `build` dari `prepare` ke `prepack`.
- `package.json:64-67` `allowScripts` bukan field npm (npm memperingatkan `Unknown user config "allow-scripts"`) dan mem-pin `esbuild@0.25.12` yang muncul **0 kali** di `package-lock.json`. Hapus.
- Tidak ada guard Node runtime: `engines: ">=22.5"` tanpa pemeriksaan `process.versions.node` di mana pun; di Node 20 CLI mati dengan error sintaks mentah. `node:sqlite` juga masih di balik `--experimental-sqlite` pada 22.x awal yang diiklankan, dan tidak disebut di kode maupun docs.
- `test/server-ui.test.ts:54-66` menguji magic bytes PNG/ICO pada `/favicon.png`; file itu hanya ada di `dist/ui`. Test lulus di CI semata karena `npm ci` menjalankan `prepare`→build. `npm ci --ignore-scripts && npm test` gagal. **Fix:** taruh fixture ikon di `test/fixtures/` atau skip bila `dist/ui` absen.

**Lisensi**
- `src/relay/warp-hop.ts:2` menyatakan *"adapted from openhop & 9router #5727"*, tapi `THIRD-PARTY-NOTICES:7-10` hanya mengkreditkan pi-bansos dan tidak pernah menyebut openhop (grep = 0 hit). Atribusi tidak cocok dengan provenance untuk file 1.134 baris yang ikut terkirim di `dist/cli`.
- `THIRD-PARTY-NOTICES:4-5` mem-pin versi basi: `preact 11.0.0` (lockfile 11.2.0), `lucide-preact 1.51.0` (lockfile 1.77.0). Teks lisensinya sendiri akurat.
- `extensions/pi/package.json:18` mendeklarasikan `GPL-3.0-only` tapi `files` (`:22-26`) hanya `["dist","README.md","package.json"]` dan tidak ada `LICENSE` di `extensions/pi/`. Ekstensi pi yang dipublikasikan membawa deklarasi GPL tanpa teks lisensi — GPL-3.0 §4 mewajibkan memberi salinan ke penerima.
- `LICENSE:634,635,655` masih berisi placeholder FSF `<program>`/`<year>`/`<name of author>`; baris copyright hanya ada dalam prosa di `README.md:191`.

**Dokumentasi yang melenceng** (semua sudah dicek terhadap kode)
| Klaim | Docs | Kode |
|---|---|---|
| Baris env WARP terduplikasi verbatim | `README.md:112-116` dan lagi `:117-121` | — (copy-paste) |
| "Bind non-loopback butuh `--unsafe-allow-non-loopback`" | `README.md:142` | `policy.ts:97`: hanya di mode **strict**; `Dockerfile:42` bind `0.0.0.0` tanpa flag |
| Node ≥20 | `docs/architecture.md:242,274,278`; `CONTRIBUTING.md:7` | `package.json:16` `>=22.5` |
| Peta endpoint | `docs/protocols.md:7-31` | tidak memuat `/bansos/warp`, `/bansos/backup`, `/bansos/restore`, `/bansos/activity/clear` (semua nyata: `admin.ts:42-52`) |
| Daftar admin | `README.md:169` | tidak memuat `/bansos/logs`, `/doctor`, `/restart`, `/backup`, `/restore`, `/adapters/apply` |
| Contoh rotasi 30/45 | `docs/warp.md:91-92` | default 20/20 (`proactive-hop.ts:31-32`), benar di `warp.md:78-79` |

---

## 6. Rendah / nit

- `server.ts:253-261` — `isAllowedInboundPath` **dead code**, nol referensi di seluruh repo. Tabel `STATIC_ROOT_FILES`/`API_EXACT_PATHS` (`:202-251`) ada hanya untuk memberinya makan (~60 baris). Allowlist yang tersirat tidak pernah ditegakkan.
- `src/relay/vercel.ts:5-13` — stub murni yang melempar `"TODO(M4): deployVercelRelay not implemented"`; `src/cli/relay.ts:125` tidak pernah memanggilnya dan mencetak "deploy lands in M4". Tetap diiklankan di `relay.ts:22`, `cli/index.ts:283`, `docs/architecture.md:118`. Sampai M4, hapus subcommand-nya dari help.
- `src/ui/components/common/NotFound.tsx` — 39 baris, tidak di-import siapa pun. Hapus.
- DLP **mati secara default**: `server.ts:1454` bergantung pada `isStrictSecurity`, dan `DEFAULT_SECURITY_CONFIG.mode = "normal"` (`policy.ts:15`). Di luar kotak, tidak ada yang dipindai.
- `server.ts:444` — `filePath.startsWith(uiDir)` akan cocok dengan sibling `/dist/ui-evil`, tapi `validatePath` (`:523`) menolak `..` lebih dulu, jadi belum terjangkau.
- `warp-hop.ts:665` — interpolasi PowerShell menjaga `/['";`$]/` tapi tidak `&`, `|`, `(`, `)`. Hanya terjangkau lewat `BANSOS_WARP_DIR`, jadi melukai diri sendiri.
- `autostart.ts:183` menulis unit/plist dengan mode default (tanpa `0o644` eksplisit); `:135` membangun `.cmd` Windows dengan quoting yang tidak meng-escape `"`/`&`.
- `Math.random` untuk ID di `server.ts:1290,1308`, `responses.ts:226,235,236,534`, `responses-upstream.ts:6` — semuanya identifier respons/tool-call, bukan token keamanan. Material sesi Zen sudah benar memakai `randomBytes` (`zen.ts:194,218,304-306`).
- `sendJson` tidak menyertakan `securityHeaders()` (`server.ts:600-605`) — hanya `serveStaticUi` yang menyetel nosniff/CSP.
- Penolakan body-cap mengembalikan **502, bukan 413**, di jalur `runRequest` (`server.ts:571`).
- `getUiDistDir()` (`server.ts:411-420`) hanya bekerja karena bundle kebetulan dua level di bawah root paket; fallback `process.cwd()` di `:418-420` akan menyajikan direktori salah bila itu berubah.
- `zen.ts:112` — `whichCmd` dihitung lalu tidak dipakai.
- `responses.ts:396`, `anthropic.ts:372-376` — nama model bocor sebagai `"unknown"`/`""` bila stream tidak menghasilkan frame.
- `anthropic.ts:349-352` — reasoning dipancarkan dua kali (sebagai `thinking_delta` lalu `text_delta`). Disengaja untuk model reasoning-only, tapi turn asisten jadi berisi konten duplikat saat diputar ulang.
- Aksesibilitas: `AgentSetup.tsx:369-381` `<div role="button" tabIndex={0}>` membungkus `<button>` asli (interaktif bersarang); `CatalogToolbar.tsx:48-53` input pencarian hanya punya placeholder; `SettingsView.tsx:79-87` `Field` merender `<span>` sehingga input Port/Bind tak punya label programatik; `MobileBottomNav.tsx:274-279` `role="dialog" aria-modal="true"` tanpa focus trap, dan `:74-83` mengunci `document.body` padahal app menggulir `#main-content-scroll` (`:92-97`).

---

## 7. Struktur: `server.ts` 2.869 baris

Handler koneksi (`server.ts:2413-2868`) adalah rantai `if` 455 baris dengan **44
statement `if`** — routing, CORS, rate limiting, 12 endpoint admin/UI, 3 wire LLM,
static serving, dan HTML 404 semuanya inline.

Tiga handler hampir kembar — `handleChat` (`:1722`), `handleResponses` (`:1922`),
`handleAnthropic` (`:2151`), masing-masing ~120 baris: kerangka
`readBody → JSON.parse → validate → startRequest → res.on("close") → runChatForward
→ error-record → sendError` identik, hanya beda codec dan bentuk error.

**Saran (bertahap, jangan sekaligus):**
1. Satu `withForward(req, res, codec, opts)` yang menerima objek codec
   `{ parse, sanitize, render, streamEncoder, sendError }` → menghapus ~250 baris duplikasi.
2. Tabel `Route[] = { method, path, handler }` + ekstrak preamble (CORS, rate limit,
   guard method/host/origin) ke satu fungsi.
3. Pindahkan fungsi transform ke `daemon/transforms.ts`, handler ke `daemon/routes/`.

`LiveRouting.tsx` (551 baris) secara prinsip wajar — geometri SVG sudah di
`utils/routing.ts` (138 baris) dan `CourierMotor` terisolasi — tapi bagian atasnya
berat: satu closure `runTrip` ~300 baris + `pump` dengan 12 ref, dua jalur motion
(reduced-motion `wait(1800)` di `:321-327` vs WAAPI). Ekstrak state machine trip ke
`hooks/useCourierTrip.ts` → kira-kira memotong separuh file tanpa mengubah perilaku.

---

## 8. Urutan perbaikan yang saya sarankan

**Minggu ini (keamanan + crash)**
1. C1 + C2 — satu perubahan kecil di `isHostTrusted`/`isOriginTrusted`/`corsHeadersForOrigin`,
   dampaknya paling besar. Ini juga yang membuat semua temuan admin lain jauh lebih ringan.
2. C6 — satu baris per call site (`process.getBuiltinModule`), memperbaiki artefak
   yang benar-benar dikirim ke user.
3. C4 + C5 — redaksi ulang sebelum retry; alirkan restore lewat `applyRelayMutation`.
4. `isValidRelayUrl` + `probeTargetAllowed` — tambah `isSensitiveNetworkHost`,
   `redirect: "manual"`.

**Minggu berikutnya (harness benar-benar rusak)**
5. C3 — parallel tool calls. Ini bug yang akan membuat Claude Code menggantung
   pada tugas multi-file.
6. `anthropic.ts` stop_reason, image di tool_result, `SKIPPED_INPUT_ITEMS`,
   `reasoning_content`, cache-token usage.
7. `tool-bridge.ts` crash guard (satu baris).
8. Timeout upstream + `failoverAllowed` yang di-hardcode + shutdown/`closeAllConnections`.
9. `setup.ts --undo` — jangan hapus file user.

**Sebelum rilis berikutnya**
10. `prepublishOnly`, `prepack`, hapus `allowScripts`, runner macOS, typecheck+test di job Windows.
11. THIRD-PARTY-NOTICES (openhop, versi preact/lucide), `LICENSE` placeholder, `LICENSE` di ekstensi pi.
12. Drift docs (tabel di §5), `README.md:112-121` duplikat, `README.md:142` klaim bind.
13. `retryBootRefresh` + probe storm Zen + guard `[]` di llm7.
14. Refactor `server.ts` bertahap mulai dari `withForward`.
