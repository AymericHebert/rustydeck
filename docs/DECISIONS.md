# Decisions and test results

## Phase 0

### Results

The iPad column comes only from the owner's tests: iPad Pro (1366x1024), iPadOS 27, Safari 27.3.1, rustydeck 0.1.1, over Wi-Fi.

| Question | Automated | On the iPad |
|---|---|---|
| Page opens through the PC's name | Yes | Yes |
| Page opens through the PC's number | Yes | Yes |
| Full screen from the Home Screen | Not possible there | Opens as its own app, 1366x992. The other 32 px are probably the iPad's status bar. The icon is right. Owner to confirm that no Safari bars show |
| Key after `#` survives Add to Home Screen | Not possible there | Yes |
| Storage survives | Reload: yes | In Safari: yes. Not shared with the Home Screen. Closing and reopening the Home Screen app: not tested |
| Reconnects after the PC program restarts | Yes | Yes |
| Reconnects after Wi-Fi off and on, and after PC sleep | Simulated only | Yes, both |
| Round trip | Under 1 ms on the same machine, which says nothing about Wi-Fi | Median 10 to 17 ms, slowest 22 ms |
| WebRTC video over plain `http` | Chromium: yes, 720p at 30 per second | **Yes**, 720p at 30 per second, none dropped, in Safari and from the Home Screen |
| WebCodecs over plain `http` | Not tested | Reported as available, which the plan didn't expect. Not used yet |
| `https` with our own certificate | Works, certificate checks out | Not tested |
| Wake Lock over `https` | Not tested | Not tested |
| USB-C Ethernet adapter | Not possible there | Waiting for the adapter |

### Found on the owner's PC

- **At first the iPad couldn't connect**, by name or by number. The network was marked public, and the owner changed it to private. It
  worked after they restarted rustydeck and accepted a pop-up from Windows, probably the firewall's question. The owner hasn't
  confirmed what the pop-up said, or which of the two addresses they used. They don't want an automatic fix for this now. Phase 7
  already covers clear messages for firewall problems.
- **The video test failed with "no address for the video"** from the Home Screen, though it had worked in the first try, through the
  number. Fixed in 0.1.1. Likely cause: through the PC's name, the iPad can connect over IPv6. Windows then looked up a network
  without an IPv4 address, and the program gave up. It now uses the network the iPad came in on, and otherwise the home address.
  The owner confirmed that video works through the name, the number and the Home Screen.

### Decisions

- **Svelte** for the pages: small, and has dragging and animation built in.
- **Ports 47800 (`http`) and 47801 (`https`)**, fixed, because the Home Screen icon remembers the address.
- **The PC's `.local` name comes first.** Windows answers for it by itself on private networks. The number is the backup.
- **USB-C means a USB-C to Ethernet adapter.** A Wi-Fi only iPad gives Safari no network over a plain cable
  ([Apple forum](https://developer.apple.com/forums/thread/821159)). Plug the adapter into the router, and the address stays the same.
  A cable straight to a second PC port should work through self-assigned addresses, but Windows treats such a network as public,
  so the firewall needs attention. Prefer the router.
- **No web app manifest for now.** A manifest's fixed start address could drop the key after `#`, which Phase 2 needs for pairing.
  iPadOS uses `apple-touch-icon` without one. `web-192.png` and `web-512.png` are kept for later.
- **The certificate authority's key is thrown away** right after it signs this PC's certificate, and the authority is limited to this
  PC's name. A stolen settings folder can't be used to fake other websites. Cost: after about two years, or when the PC is renamed, the
  iPad needs a new one. `https` works only through the name, not the number.
- **Guard on every request:** home network only, our own `Host` only, our own `Origin` for anything that changes something or stays
  connected. The PC page opens only on the PC itself.
- **The test page controls nothing**, because pairing comes in Phase 2. An unpaired device can only send a small report, kept in memory,
  and start at most two 90-second video tests.
- **str0m** for WebRTC: it leaves timing and sockets to us, which Phase 6 needs for low delay. The browser's hidden `.local` candidates
  are ignored, because the browser contacts the PC first.
- **The test video is a ready-made clip**, so that it answers only the Safari question. Encoding comes in Phase 6.
- **A warning appears when Windows treats the network as public**, because its firewall then blocks the iPad.
