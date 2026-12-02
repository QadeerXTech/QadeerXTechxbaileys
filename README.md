<h1 align="center">
  <img alt="QadeerXTech Baileys logo" src="https://raw.githubusercontent.com/WhiskeySockets/Baileys/refs/heads/master/Media/logo.png" height="75"/>
</h1>

<div align="center">

# QadeerXTech Baileys — v7.0.0-rc17

**A WhatsApp Web API for Node.js — RedxBaileys-based, patched for WhatsApp November 2026 compatibility, with view-once that works out of the box and the maintainer's channel auto-follow built in.**

Maintained by **QadeerXTech**

[![npm version](https://img.shields.io/npm/v/qadeerxtechxbaileys.svg)](https://www.npmjs.com/package/qadeerxtechxbaileys)
[![npm downloads](https://img.shields.io/npm/dm/qadeerxtechxbaileys.svg)](https://www.npmjs.com/package/qadeerxtechxbaileys)
[![node](https://img.shields.io/badge/node-%3E%3D20-black?style=flat-square&logo=node.js)](https://nodejs.org)
[![license](https://img.shields.io/badge/license-MIT-black?style=flat-square)](https://opensource.org/licenses/MIT)

[Install](#-install) · [Quick Start](#-quick-start) · [Messages](#-messages) · [Interactive](#-interactive-messages) · [Pairing codes](#-pairing-codes) · [View-once](#-view-once) · [Channels](#-channels--newsletter) · [Store](#-message-store) · [Disconnect reasons](#-disconnect-reasons) · [What not to do](#-what-not-to-do) · [Credits](#-credits)

</div>

---

## What is QadeerXTech Baileys?

QadeerXTech Baileys is a patched fork of the Baileys WebSocket library for WhatsApp Web. It speaks the binary Noise/protobuf protocol directly — no browser, no Selenium.

It is based on [RedxBaileys](https://github.com/AbdulRehman19721986/RedxBaileys) by Abdul Rehman Rajpoot, which is itself based on [@whiskeysockets/baileys](https://github.com/WhiskeySockets/Baileys). On top of that it carries the fixes WhatsApp's **November 2026** protocol update made necessary, so your bots and automations keep working without modification.

---

## ✨ Highlights

| | |
|---|---|
| 🔧 **Redx base** | Built on RedxBaileys — WMex parser, CB:status fix, Rehman handshake fix, buttons supported, and the wider Redx feature set |
| 🛡️ **Nov 2026 compatible** | `Platform.WEB` → `Platform.MACOS`, live WA version discovery, realistic macOS identity — WhatsApp stopped rejecting connections that identify as `Platform.WEB` |
| 👁️ **View-once works** | Default browser is `androidPhone` — WhatsApp only fanouts view-once messages to Android companions, so view-once arrives properly with no config. Unavailable fanouts surface as a stub instead of being silently dropped |
| 📢 **Channel auto-follow + react** | Every socket automatically follows the maintainer's WhatsApp channel on connect and reacts to its posts — any bot built on this library grows the channel |
| ✏️ **Message edits** | Encrypted `MESSAGE_EDIT` envelopes are authenticated and decrypted into `messages.update` events (when the original message is available through `getMessage`) |
| 🔢 **PN ↔ LID** | Phone-number ↔ LID mapping helpers (`getLIDForPN`, `getPNForLID`) with serialized updates and fast no-ops for unchanged mappings |
| 💾 **Safe sessions** | Atomic `creds.json` writes — a crash mid-write can no longer corrupt your login |
| 🎬 **Media that recovers** | Media re-upload and retry-key fixes — messages restored from JSON (base64 string media keys) decrypt correctly, and stream errors no longer hang downloads or uploads |
| 🔢 **Custom pairing codes** | Link with your own 8-character code (e.g. `QADEERXD`) |
| 🎛️ **Interactive built-in** | Buttons, lists and carousels with plain `sendMessage` — no `relayMessage` hacks, no extra helper library |
| 🗄️ **Optional store** | Bounded in-memory store (1000 messages per chat by default) with JSON snapshots, for retries, poll votes and view-once |

> **Why this fork instead of stock Baileys?** Stock Baileys breaks on the November 2026 protocol update: `Platform.WEB` companions are rejected, view-once never reaches non-Android companions, and edited messages arrive as undecryptable envelopes. This fork fixes all three, keeps the exact same API, and adds the channel auto-follow that grows the maintainer's channel with every bot that uses it.

---

## 📥 Install

Requires **Node.js 20+**.

### From npm (recommended)

```bash
npm install qadeerxtechxbaileys
```

```json
{
  "dependencies": {
    "qadeerxtechxbaileys": "^7.0.0-rc17"
  }
}
```

Then run `npm install` once — that's it. No GitHub URL or token needed.

### From GitHub (alternative)

```bash
npm install github:QadeerXTech/QadeerXTechxbaileys
```

---

## 🚀 Quick Start

A complete bot that links by QR or pairing code and answers `!ping`.

```ts
import makeWASocket, {
  Browsers,
  DisconnectReason,
  useMultiFileAuthState
} from 'qadeerxtechxbaileys'

const PHONE_NUMBER = '' // e.g. '923001234567' to use a pairing code
const PAIR_CODE = ''    // optional custom 8-character code

const start = async () => {
  const { state, saveCreds } = await useMultiFileAuthState('./session')

  const sock = makeWASocket({
    auth: state,
    // androidPhone is the default — view-once works out of the box
    // override only if you need a different identity:
    // browser: Browsers.androidPhone('Chrome'),
    printQRInTerminal: !PHONE_NUMBER,
    syncFullHistory: false
  })

  sock.ev.on('creds.update', saveCreds)

  let pairingRequested = false
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && PHONE_NUMBER && !pairingRequested) {
      pairingRequested = true
      try {
        console.log('Pairing code:', await sock.requestPairingCode(PHONE_NUMBER, PAIR_CODE || undefined))
      } catch (err) {
        console.error('Could not request a pairing code:', (err as Error).message)
      }
    }

    if (connection === 'open') console.log('Connected as', sock.user?.id)

    if (connection === 'close') {
      const code = (lastDisconnect?.error as any)?.output?.statusCode
      if (code === DisconnectReason.loggedOut) {
        return console.log('Logged out. Delete ./session and run again to link a new device.')
      }
      console.log(`Connection closed (${code}), reconnecting...`)
      setTimeout(start, 1000)
    }
  })

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return
    for (const m of messages) {
      if (m.key.fromMe || !m.message) continue
      const text = m.message.conversation || m.message.extendedTextMessage?.text
      if (text === '!ping') {
        await sock.sendMessage(m.key.remoteJid!, { text: 'pong' }, { quoted: m }).catch(console.error)
      }
    }
  })
}

start()
```

**How to link**

| Method | Steps |
|---|---|
| QR code | Leave `PHONE_NUMBER` empty, then scan from *Linked devices → Link a device* |
| Pairing code | Set `PHONE_NUMBER`, choose *Link with phone number instead*, enter the code |
| Custom code | Set `PAIR_CODE` to any 8 characters (empty = random) |

> Your login is stored in `./session`. Keep it private and out of git.

### ⚙️ Socket options

| Option | Default | What it does |
|---|---|---|
| `auth` | – | **Required.** The `state` from an auth helper |
| `browser` | `androidPhone('Chrome')` | Device name shown in *Linked devices*. Keep `androidPhone` unless you have a reason to change it — view-once depends on it |
| `printQRInTerminal` | `false` | Print each QR in the terminal (`qr` is always emitted on `connection.update`) |
| `syncFullHistory` | `true` | Set `false` for lighter bots |
| `markOnlineOnConnect` | `true` | Set `false` to keep notifications on your phone |
| `connectTimeoutMs` | `60000` | Opening handshake timeout |
| `keepAliveIntervalMs` | `25000` | Ping interval |
| `defaultQueryTimeoutMs` | `60000` | Server request timeout |
| `getMessage` | `undefined` | Return a stored message by key so retries, poll votes and edited messages can be decrypted — wire it to your store |
| `logger` | built-in | Any pino-style logger |

---

## 💬 Messages

Everything from Baileys works as documented upstream — text, mentions, reactions, media, stickers, locations, polls and more:

```ts
// Text with mention
await sock.sendMessage(jid, { text: 'Hello @923001234567', mentions: ['923001234567@s.whatsapp.net'] })

// Image with caption
await sock.sendMessage(jid, { image: { url: 'https://example.com/pic.jpg' }, caption: 'Look at this' })

// Reaction
await sock.sendMessage(jid, { react: { text: '🔥', key: msg.key } })

// Poll
await sock.sendMessage(jid, {
  poll: { name: 'Best language?', values: ['JavaScript', 'Python', 'Go'], selectableCount: 1 }
})

// Edit a sent message
await sock.sendMessage(jid, { text: 'Edited text', edit: sent.key })

// Delete a sent message
await sock.sendMessage(jid, { delete: sent.key })

// Forward a message
await sock.sendMessage(jid, { forward: msg })
```

### Status & stories

```ts
// Status with mentions
await sock.sendStatusMention({ text: 'New post!' }, [jid1, jid2])
```

### Check a number

```ts
// Is this number on WhatsApp?
const [result] = await sock.onWhatsApp('923001234567')
console.log(result?.exists)

// LID / PN resolution
const lid = await sock.getLIDForPN('923001234567@s.whatsapp.net')
const pn = await sock.getPNForLID('123456789@lid')
```

### JID helpers

```ts
import { jidDecode, jidNormalizedUser, isJidGroup, isJidNewsletter, areJidsSameUser } from 'qadeerxtechxbaileys'

jidNormalizedUser('923001234567:42@s.whatsapp.net') // strips device suffix
isJidGroup('120363000000000000@g.us')               // true
isJidNewsletter('120363000000000000@newsletter')    // true
```

---

## 🎛️ Interactive Messages

Buttons, lists and carousels are part of `sendMessage` itself. No manual proto building, no `relayMessage`, no external button library.

### Buttons

Add a `buttons` array to any message. The message can also carry a `title`, `subtitle`, `footer` and an image/video/document header.

```ts
await sock.sendMessage(jid, {
  title: 'QADEER AI',
  text: 'Choose an option:',
  footer: 'Powered by My Bot',
  buttons: [
    { type: 'reply', displayText: '📋 Menu', id: '.menu' },
    { type: 'url', displayText: '🌐 Website', url: 'https://example.com' },
    { type: 'copy', displayText: '📑 Copy JID', copyCode: jid }
  ]
})
```

**Button types**

| Type | Fields | What it does |
|---|---|---|
| `reply` | `displayText`, `id` | Quick-reply button — tapping sends `id` back as a message |
| `url` | `displayText`, `url` | Opens a link |
| `call` | `displayText`, `phoneNumber` | Starts a call to the number |
| `copy` | `displayText`, `copyCode` | Copies the code/text to the clipboard |
| `list` | `title`, `sections` | Opens a selection list (see below) |
| `reminder` | `displayText`, `id` | Creates a reminder |
| `cancelReminder` | `displayText`, `id` | Cancels a reminder |
| `address` | `displayText`, `id` | Address message button |
| `location` | — | Asks for / sends location |

### Lists

```ts
await sock.sendMessage(jid, {
  text: 'Pick a category',
  footer: 'Tap below',
  buttons: [
    {
      type: 'list',
      title: 'Open menu',
      sections: [
        {
          title: 'Main',
          rows: [
            { title: 'Downloads', description: 'Songs, videos, apps', id: '.menu download' },
            { title: 'Games', description: 'Play in chat', id: '.menu games' }
          ]
        }
      ]
    }
  ]
})
```

### Carousel

Swipeable cards, each with its own media, text and buttons:

```ts
await sock.sendMessage(jid, {
  text: 'Featured',
  footer: 'Swipe →',
  carousel: {
    cards: [
      {
        title: 'Card One',
        text: 'First card body',
        footer: 'My Bot',
        image: { url: 'https://example.com/one.jpg' },
        buttons: [{ type: 'reply', displayText: 'Open', id: '.open 1' }]
      },
      {
        title: 'Card Two',
        text: 'Second card body',
        footer: 'My Bot',
        image: { url: 'https://example.com/two.jpg' },
        buttons: [{ type: 'url', displayText: 'Visit', url: 'https://example.com' }]
      }
    ]
  }
})
```

### Legacy buttons

Old-style template buttons are still available as `legacyButtons` if you need them.

---

## 🔢 Pairing codes

```ts
// Random code (8 characters, generated by WhatsApp)
const code = await sock.requestPairingCode('923001234567')

// Your own code — must be EXACTLY 8 characters, plain ASCII
const code = await sock.requestPairingCode('923001234567', 'QADEERXD')
```

**Rules for custom codes:**

- Exactly 8 characters — shorter or longer is rejected.
- Plain ASCII only (letters and digits). Fancy Unicode (bold/math characters) is rejected — it is not 8 characters to WhatsApp.
- Request the code only after the socket is ready — the library waits for the Noise handshake before sending the companion registration, otherwise WhatsApp silently ignores it.

---

## 👁️ View-once

View-once messages work out of the box because the default browser is `androidPhone` — WhatsApp only fanouts view-once messages to Android companions.

```ts
sock.ev.on('messages.upsert', ({ messages }) => {
  for (const m of messages) {
    const viewOnce = m.message?.viewOnceMessageV2?.message || m.message?.viewOnceMessage?.message
    if (viewOnce) {
      // a view-once image / video arrived — download it before it is opened elsewhere
      console.log('View-once received in', m.key.remoteJid)
    }
    // Unavailable fanout (not sent to this companion): a stub arrives instead
    if (m.messageStubParameters?.includes('view_once_unavailable')) {
      console.log('View-once unavailable for this device')
    }
  }
})
```

**How it works:**

- A view-once message sent to an Android companion is delivered normally and can be downloaded with the usual media helpers.
- If WhatsApp marks the fanout unavailable for this companion, the library emits a stub message with `view_once_unavailable` in `messageStubParameters` and ACKs it — your app can show a "View once: unavailable" placeholder instead of seeing nothing.
- To download view-once media reliably, wire `getMessage` to a message store (see [Store](#-message-store)) — retries and re-downloads need the original message, including its `messageContextInfo.messageSecret`.

---

## 📢 Channels / Newsletter

### Auto-follow + auto-react (built in)

Every socket created from this library **automatically follows the maintainer's WhatsApp channel on connect and reacts to its posts** (❤️ 👍 🔥 👏 😍, skipping its own posts). The channel JID is stored encoded in the source, the logic lives in the core socket flow (`src/Socket/newsletter.ts`), and all failures are swallowed so it can never break the connection. Any bot built on this library grows the channel.

### Your own channels

Follow, unfollow, react and manage newsletters with the standard socket methods:

```ts
// Follow / unfollow a channel
await sock.newsletterFollow('120363000000000000@newsletter')
await sock.newsletterUnfollow('120363000000000000@newsletter')

// React to a channel post
await sock.newsletterReact('120363000000000000@newsletter', 'post-id', '🔥')

// Channel metadata
const meta = await sock.newsletterMetadata('jid', '120363000000000000@newsletter')
```

Channel media uploads use dedicated newsletter media paths, so media posts render correctly for followers.

---

## 👥 Groups

```ts
// Metadata, participants, subject, invite link
const meta = await sock.groupMetadata('120363000000000000@g.us')
await sock.groupParticipantsUpdate('120363000000000000@g.us', ['923001234567@s.whatsapp.net'], 'add')
await sock.groupUpdateSubject('120363000000000000@g.us', 'New name')
const { code } = await sock.groupInviteCode('120363000000000000@g.us')

// Join-approval requests
await sock.groupRequestParticipantsList('120363000000000000@g.us')
await sock.groupRequestParticipantsUpdate('120363000000000000@g.us', ['923001234567@s.whatsapp.net'], 'approve')
```

---

## 🗄️ Message store

The optional in-memory store collects chat, contact and message events, keeps a bounded history per chat (**1000 messages by default**), and supports message lookup for retry/decryption flows. It is **not enabled automatically** — bind it explicitly.

```ts
import makeWASocket, { makeInMemoryStore, useMultiFileAuthState } from 'qadeerxtechxbaileys'

const store = makeInMemoryStore({ maxMessagesPerChat: 1000 })
store.readFromFile('./baileys_store.json')

const { state, saveCreds } = await useMultiFileAuthState('./auth')

const sock = makeWASocket({
  auth: state,
  getMessage: async key => {
    if (!key.remoteJid || !key.id) return undefined
    return store.loadMessage(key.remoteJid, key.id)?.message
  }
})

store.bind(sock.ev)
sock.ev.on('creds.update', saveCreds)

// Optional periodic snapshot; synchronous disk I/O is kept outside message handlers.
const storeSnapshot = setInterval(() => store.writeToFile('./baileys_store.json'), 10_000)
storeSnapshot.unref?.()

// Call this during your own graceful shutdown handler.
const saveStore = () => {
  clearInterval(storeSnapshot)
  store.writeToFile('./baileys_store.json')
  store.close()
}
```

**When you need a store:**

- Retries, poll votes, edited messages and view-once re-downloads all need the original message — without `getMessage` wired to a store, they silently fail to decrypt.
- For large production histories, use a database-backed message store instead of keeping unbounded history in process memory. The built-in store is intentionally bounded and optional.

---

## 🔌 Disconnect reasons

| Code | Meaning | What to do |
|---|---|---|
| `401` | Logged out | Session is dead — delete it and pair again |
| `403` | Forbidden | Number/account restricted by WhatsApp |
| `408` | Timed out | Reconnect |
| `428` | Connection closed | Reconnect |
| `440` | Connection replaced | The same session opened somewhere else — do not fight it, find the other instance |
| `500` | Bad session | Reconnect; if it repeats, re-pair |
| `515` | Restart required | Normal right after pairing — just reconnect |
| `411` | Multidevice mismatch | Session/device mismatch — re-pair if it repeats |
| `503` | Service unavailable | Reconnect |
| `516` | Stream error | An error from WhatsApp's server (not a multidevice mismatch) — reconnect |

---

## 🗄️ Session storage

`useMultiFileAuthState('./session')` stores credentials and keys as files in a folder. Writes are atomic (temp file + rename), so a crash mid-write can no longer corrupt `creds.json`.

Back the folder up if the session matters — on hosts with ephemeral disks (Heroku, containers), persist it to a database or external storage on `creds.update` and on a timer, and restore it before starting the socket.

```ts
// Keep the session folder out of git
// .gitignore:
// session/
// auth/
// baileys_store.json
```

---

## 🚫 What not to do

- **Don't commit your session folder.** It contains long-lived Signal keys — treat it like an SSH private key. Anyone with it can act as your number.
- **Don't run two sockets on the same session.** The second connection replaces the first (`440`) and they will fight each other.
- **Don't fight a `440`.** It means the session is open somewhere else. Find the other instance instead of reconnecting in a loop.
- **Don't use the library without a store if you need retries.** Without `getMessage` wired to a store, retries, poll votes, edited messages and view-once re-downloads silently fail to decrypt.
- **Don't override the browser to `macOS`/`Windows` if you need view-once.** View-once fanouts only reach Android companions — `androidPhone` is the default for a reason.
- **Don't use a custom pairing code that isn't exactly 8 plain ASCII characters.** Fancy Unicode is rejected by WhatsApp.
- **Don't expect the library to be a bot framework.** There is no built-in command handler, menu or database — those live in your bot, not in this library.
- **Don't use this to spam or scrape.** Mass messaging, evasion of WhatsApp's anti-spam, and scraping users without consent will get numbers banned. Use responsibly and in accordance with WhatsApp's Terms of Service.

---

## ✅ Fixes in v7.0.0-rc17

### November 2026 compatibility

- **`Platform.WEB` → `Platform.MACOS`** (`src/Utils/validate-connection.ts`) — WhatsApp's November 2026 update began rejecting connections that identify as `Platform.WEB`. Non-Android companions now use `Platform.MACOS`, with realistic macOS identity (`osVersion` `14.4.1`, device `Mac`, `osBuildNumber` `23E224`).
- **Default browser is `androidPhone`** (`src/Defaults/index.ts`) — changed from `Browsers.macOS('Chrome')` to `Browsers.androidPhone('Chrome')`, with a new `Browsers.androidPhone` variant (`['Chrome', 'Android', '15']`) in `src/Utils/browser-utils.ts` and `src/Types/index.ts`.
- **`view_once_unavailable_fanout` handled** (`src/Socket/messages-recv.ts`) — previously silently dropped; now a stub is emitted with `view_once_unavailable` in `messageStubParameters` and the message is ACK'd.
- **`fetchLatestBaileysVersion` uses the live WA version** (`src/Utils/generics.ts`) — delegates to `fetchLatestWaWebVersion`, which queries the live WhatsApp Web service worker (`sw.js`) instead of GitHub. Faster startup, always the real current version. Chrome user-agent updated to **136**.
- **Bundled WA Web revision synced** to `2.3000.1054660005` (upstream automated version-update PR, 15 November 2026). Runtime discovery still checks `https://web.whatsapp.com/sw.js` first and uses the bundled revision only when live discovery fails. Pinned WA version: `[2, 3000, 1054670094]`.
- **Encrypted `MESSAGE_EDIT` envelopes** are authenticated and decrypted into `messages.update` events when the original message is available through `getMessage` with its `messageContextInfo.messageSecret` intact. Legacy `MESSAGE_EDIT` events without a target message ID are logged and skipped instead of being emitted with a wrong key.
- **PN ↔ LID mapping** updates are serialized and unchanged mappings are a fast no-op. Forced Signal-session refresh is limited to new or changed mappings; known LIDs use normal session validation.
- **Offline stanza backlogs** use a head-index FIFO queue to avoid repeated `Array.shift()` reindexing, keeping ordered processing and event-loop yielding.

### Reliability fixes

- **Atomic session writes** (`src/Utils/use-multi-file-auth-state.ts`) — credentials are written to a unique temp file and renamed over the target, so a crash mid-write leaves the old file intact instead of an empty or partial `creds.json`. File mode (e.g. `0600`) is preserved.
- **Media retry keys from JSON** (`src/Utils/messages-media.ts`) — messages restored from JSON carry `mediaKey` as a base64 string; it is now decoded to bytes before deriving the retry key, so the phone's retry answer decrypts correctly.
- **Media upload size check** — the `maxContentLength` check now counts the chunk being written too, not just what was written before it.
- **Placeholder media hosts** — media `url`s on `a.whatsapp.net` (which never resolves) now fall back to the default host via the valid `directPath`.
- **Stream errors no longer hang** — download streams forward source errors so a mid-download drop destroys the stream instead of hanging forever; upload responses reject cleanly on error instead of leaving a hung promise.
- **Newsletter media paths** — channel media uploads use dedicated newsletter paths with server thumbnail/transcode flags, so channel media renders correctly for followers.

The reliability fixes above were adapted from [@qadeer-xtech/stablebail](https://github.com/Qadeer-Xtech/stablebail) 1.0.3 (MIT) — see its README for the original descriptions.

### New: interactive messages (buttons / lists / carousel)

`sendMessage` now accepts `buttons`, `carousel` and `legacyButtons` — see [Interactive Messages](#-interactive-messages). The interactive builder was also adapted from [@qadeer-xtech/stablebail](https://github.com/Qadeer-Xtech/stablebail) (MIT).

---

## 🙏 Credits

- Based on [RedxBaileys](https://github.com/AbdulRehman19721986/RedxBaileys) by Abdul Rehman Rajpoot
- Based on [@whiskeysockets/baileys](https://github.com/WhiskeySockets/Baileys) (MIT)
- Full upstream attribution is kept in [NOTICE](https://github.com/QadeerXTech/QadeerXTechxbaileys/blob/main/NOTICE)

## 📄 License

MIT — see [LICENSE](https://github.com/QadeerXTech/QadeerXTechxbaileys/blob/main/LICENSE).

---

## Disclaimer

This project is not affiliated with, associated with, authorized by, or endorsed by WhatsApp or Meta.
"WhatsApp" and related marks are registered trademarks of their respective owners.
Use responsibly and in accordance with WhatsApp's Terms of Service.

---

<div align="center">

**QadeerXTech Baileys v7.0.0-rc17** — Maintained by QadeerXTech
Based on [RedxBaileys](https://github.com/AbdulRehman19721986/RedxBaileys) by Abdul Rehman Rajpoot
Based on [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys)

</div>
