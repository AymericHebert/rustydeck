# Decisions and test results

## Phase 5

rustydeck 0.9.0 and rustymix 0.7.0. **The owner hasn't tried them yet.**

### Decided by the owner before building

- **The mixer shows the names and icons of apps.** Only on paired iPads, only while a mixer is in view, never in the log. Apps hidden in rustymix stay hidden.
- **The mixer is a page to add**, with “Add a page” and then “Mixer”. It can be renamed, sorted, deleted, and linked to a game like any other.
- **While the PC is locked, only volumes, mutes and ChatMix work.** Moving an app and starting rustymix wait.
- **While the headset's wheel sets the ChatMix, the iPad only shows it.**
- **The battery** needs “Use the SteelSeries ChatMix wheel”, and comes in steps of 25%.
- **rustydeck remembers where rustymix.exe is.** So rustymix has to have run once beside rustydeck before the iPad can start it.
- **rustymix's window follows** what the iPad changes.
- **A, “apps below”**, of the mockups: Master, ChatMix and headset in one row, below it five columns with the apps under the faders.

### Decided while building

Nobody asked the owner about these. They can be changed.

- **The link is a Windows named pipe**, `rustymix-` and the number of the Windows session. Only the same Windows user may open it, and rustydeck checks that the other side is theirs too. Each line is one JSON object.
- **The switch in rustymix** is called “Let rustydeck control RustyMix”, in Settings, and is on at first.
- **Too old** can't say which version runs, because those before 0.7.0 have no link. rustydeck sees only that rustymix.exe is open and doesn't answer.
- **Started from the iPad, rustymix stays beside the clock** (`--tray`).
- **Sideways takes an app along, up and down scrolls the list.** An app can't go to the microphone.
- **The window on the PC shows no apps**, only “Apps show on the iPad”. It is a page in a browser, and no iPad.
- **ChatMix stops in the middle** when it is near it.
- **A tile with one volume** is under “Add a tile”, “Mixer volume”. A tap mutes, a movement changes it.
- **`deck.json` and exported files have version 6.** The file from before is kept beside it, as `deck-version-5.json`.

### Found while building

- **The pages could stay shifted sideways** after the button under the finger went away: the browser scrolled to a button on the next page. This was possible on every page, not only the mixer. They can't scroll any more.
- **Once, Safari's engine drew the panes of the mixer without what is in them.** It was the first page after the first start of that browser on Linux. It didn't come back in eight more tries, three of them in a fresh browser. The cause is
  unknown. If the owner ever sees an empty mixer, this is where to begin.

### Results

| Checked automatically | Where |
|---|---|
| Faders both ways, two at once, ChatMix, the wheel, the battery, moving apps, long lists, tiles, a locked PC, closing and opening, the switch, too old, too new, starting | Linux in Chromium with a **pretend rustymix**. The same steps run on real Windows in Edge (GitHub's PC) through a real Windows pipe, except for three: the locked PC, starting rustymix, and one that is too old |
| No app in the log, none to an iPad that isn't paired, none to the window on the PC, nothing while no mixer is in view | The same |
| The real rustydeck with the real rustymix, both ways | By hand, on Linux, where rustymix shows its demo sounds |
| The mixer sideways and upright, light and dark | Pictures, looked at by eye. Also in Safari's engine on Linux |
| rustymix's own tests | Linux, and real Windows (GitHub's PC). There also its sound, on two versions of Windows, and moving apps between outputs |

**Never tried:** both real programs together on Windows, the real headset with its wheel and battery, moving the sound of a real app from the iPad, starting rustymix from the iPad on Windows, a real iPad, and a PC that is really locked.

## Phase 4b

**What went wrong:** this phase was started from `main`, with version 0.6.3. Phase 4, versions 0.7.0 to 0.7.4, was finished by then, but only on its own branch, `claude/kind-brahmagupta-daxfzt`, without a pull request. Nobody looked
there, although the owner's request already named what Phase 4 had written. So the first build with the strip had no music, no stats and no pages that come up by themselves, and was called 0.7.0, like an older one. The owner noticed at
once. That build also didn't know `deck.json` of 0.7.4, put it aside as `unreadable-1-deck.json`, and showed the starter pages. **Version 0.8.0 has both phases**, and rule 7 of the plan now says where to look first.
The owner opened 0.8.0 and said: “My pages are back, everything from 0.7.4 is there.” After testing the strip with the real Discord, they said: “Everything works, Phase 4b is complete.”

### Decided by the owner before building

- **Strip, not List.** The whole call in one row: faces with names, a green ring for who talks, and Mute, Deafen and Leave.
- **Tapping a face opens a slider** for how loud that person is, if the test shows that Discord allows it.

### What Discord's documentation says

Read on 2027-01-02 in Discord's own repository, `discord/discord-api-docs`, at commit `391bea7`, in `developers/topics/rpc.mdx` and `oauth2.mdx`. `docs.discord.com` is blocked by the network here.
What the owner's PC showed is in the table below.

- Access needs Discord's approval, except for people on the application's list of testers, at most 50.
- It has the people in a call, who talks, the own mute and deafen, leaving, and how loud a person is (0 to 200). It also names private calls and groups.
- **Who streams isn't in it.** The test looks for it anyway.
- Only one program at a time can change the voice settings. Others are locked out until it disconnects.
- A key lasts a week, and can be renewed. With “Public Client” turned on at Discord, this should work without the application's secret.

From other people's projects, also not checked: [one](https://github.com/ver-1000000/discord-rpc-mcp/issues/1) got a key without a secret, but only for an accepted tester (otherwise
`invalid_scope`). [Another](https://github.com/DasCarstel/streamdeck-whispaste-discord) could not. Private calls [often come back empty](https://github.com/devcode90/Dynamic-Island-for-Windows/pull/119), and
have no name.

### Results

The owner ran the first test on their PC, with one other person, in a server and in a private call.

| Question | A server | A private call |
|---|---|---|
| Access without Discord's approval, and without a secret | **Yes** | **Yes** |
| Who is in the call, with names | **Yes** | **Yes** |
| A name for the call | Yes, and one for the server | **No** |
| Who talks, the owner too | **Yes** | **Yes** |
| Mute and deafen from the program, and hearing about a change in Discord | **Yes** | **Yes** |
| How loud a person is: reading, changing and hearing it | **Yes** | **Yes** |
| Leaving | **Yes** | **Yes** |
| Joining again | Yes | Not tried, because it could ring the other person |
| Who streams | **Not seen**, when the owner streamed | Not tried |
| Connecting again with the same key, and getting the next one | **Yes** | |

- While deafened, Discord says `deaf=true` and `mute=false`. The strip has to show both as off, as Discord does.
- The report doesn't say whether the owner had to add themself as a tester.
- Not tried: somebody coming or going, groups, more than two people, and restarting Discord itself.

### Decided by the owner after the first test

- **A second test, only about streaming**, before anything is built: in a server and in a private chat, for the owner's stream and the other person's.
- **While in no call: “Not in a call” with a Join button** for the last channel of a server. Never for a private call.
- **The Mute mic and Deafen tiles stay as they are**, with F13 and F14. Mute and Deafen that show whether they are on are part of the strip. This drops step 3 of the phase.

### Found for the second test

[Other people's notes](https://github.com/discord-userdoccers/discord-userdoccers) name a report that isn't in Discord's documentation: `SCREENSHARE_STATE_UPDATE`. It says whether “the user” shares a
screen, without saying who, so it is probably only for the owner's own stream. It may need the permission `rpc.screenshare.read`.

### Results of the second test

Again on the owner's PC, with one other person.

| Question | A server | A private call |
|---|---|---|
| The owner starts and stops streaming | **Yes**, through `SCREENSHARE_STATE_UPDATE` | **Yes** |
| The other person streams | **No.** Nothing that could be used | **No** |

- The report needs the permission `rpc.screenshare.read`. With the others alone, Discord refuses it (4006). It gives neither the program nor anything else about the stream.
- In the server, the start came as true, false, true, and the same call was “chosen” again. rustydeck ignores the second, because it is the same call.
- `VIDEO_STATE_UPDATE`, for cameras, was refused. What Discord says about people never changed when they streamed.

### Decided by the owner after the second test

- **Live only on the owner's own face.** It rests on something that isn't in Discord's documentation, so it may stop one day. Everything else keeps working then.
- **No secret at all.** The plan had one that stays on the PC.
- **Build Strip**, in the wide and the small size.

### Decided while building

Nobody asked the owner about these. They can be changed.

- **Discord is connected in Settings, in the window on the PC**, with the Application ID. The keys are in `discord.json`, locked by Windows for this account (DPAPI). They are renewed when less than 4 of their 7 days are left.
- **People's pictures come from Discord's website** (`cdn.discordapp.com`), fetched by the PC, only for who is in the call. The iPad gets them from the PC. They stay in memory only. Besides that, rustydeck uses the internet only for
  Discord's keys.
- **Who is in the call goes to every paired iPad, also while Windows is locked.** Changing anything is refused then, as for everything but the volume and sleep.
- **Joining remembers the last channel of a server** in `discord.json`, with its name.
- **The time in the call** shows only if rustydeck saw the owner join. Discord doesn't tell it.
- **While deafened, both keys are on.** Mute then turns both off, as in Discord.
- **More than fits:** the last face becomes “+5”, and opens everybody's loudness. In the small size, a tap on the faces does that, because they are too close together.
- **`deck.json` and exported files have version 5.** Nothing else in them changed. The file from before is kept beside it, such as `deck-version-4.json`.
- **A new tile takes the widest place that is free**, from 6 places down to 2.

**To know:** Discord's documentation says that it takes back what a program changed when that program disconnects. So whoever mutes with the strip and then quits rustydeck may be heard again. Settings says so. It also says that only
one program at a time can change the voice settings, so the strip can fail beside another such program.

### Results

| Checked automatically | Where |
|---|---|
| Connecting, with everything that can go wrong; people coming, going and talking; mute, deafen, loudness, leaving and joining; private and full calls; Live | Linux in Chromium, and real Windows in Edge (GitHub's PC) through a real Windows pipe. **Always with a pretend Discord**, which answers as the real one did in the two tests |
| Closing and opening Discord and rustydeck; renewing the keys; Discord taking the access away; disconnecting | The same |
| An iPad that isn't paired hears nothing. No key goes to an iPad. The log has no names and no keys, and `discord.json` no readable key | The same |
| Locking the keys | Real Windows |
| The strip in five sizes, light and dark, sideways and upright | The same pictures, looked at by eye on Linux |

The owner tried 0.8.0 with the real Discord and their iPad, with a list of eight points: people and pictures in a server and a private call, mute and deafen both ways, loudness, Live, Leave and Join, the small size, closing Discord and
rustydeck, and quitting while muted. They said that everything works, without going through the points one by one.

**Still not known:** whether Discord unmutes the owner when rustydeck quits, because they didn't say which of the two happened; groups; calls with many people.

## Phase 4

The owner tried version 0.7.0: “So the music works, the pc stat works and automatic pages also.” Later they confirmed that the CPU temperature shows up too.

Three things came back. Version 0.7.2 has all of them, and the owner tried it: “Ok it works.” They never got 0.7.1, which had only the first two.

- **The picture of a YouTube video was cropped and lay over its title**, on a tile of 2 by 2. Safari let the picture grow out of its row, and Chromium didn't, so no check here saw it.
  Now every picture is shown whole, in its own shape. The fault was first made to happen in WebKit, the engine of Safari, on Linux, and is gone there in seven sizes of tile with three shapes of picture.
- **“More color options”**: eight more, so fifteen.
- **“Could we make the stat widget different? Maybe add more customization, temp and usage on same card and other things, make a few designs for me.”**
  They tried four designs on a page with made-up numbers (https://claude.ai/artifact/J3RcBRSBtTFq38WMNiA8PE), and chose **all four: Duo, Rings, Bars and Lines**, picked for each tile. A warm temperature turns orange and a hot one red, and each tile can switch that off.
  Asked about more numbers (GPU power and fan, speeds, drives), they skipped the question. So nothing new is measured.

For the stats, decided while building:

- **A tile shows one to eight numbers, in the order of the owner.** `gauges` in `deck.json` took the place of `gauge`. Tiles from before become Duo with one number. `deck.json` has version 4.
- **Warm and hot** are 75 and 90 °C for the CPU, and 75 and 85 °C for the GPU, until the owner changes them in Settings. They asked for that after 0.7.2. It came in 0.7.3, and they tried it: “Ok it works.”
- **Settings was made again in version 0.7.4, which the owner hasn't tried yet.** They said of it in 0.7.3 that it looks bland, and that it looks broken when the window is not full screen.
  The row of temperatures was wider than its card, because it was only looked at in a wide window. A window below 860 points also cut off its right side without a way to scroll.
  Now there are three headings, small pictures of the owner's own page to choose by, and a bar for the limits. `web/e2e/stats.ts` opens Settings and iPads in eight widths, from 600 to 2000 points.
- **The limits are one choice for all tiles**, saved as `limits` in `deck.json`. Orange always comes before red: the other number gives way. A temperature counts as it is shown, so what reads 90 is 90. On a tile filled with its colour, only Duo marks the heat, with a light pane.
- **A small tile shows only the first numbers** that fit. Rings has one ring for each part of the PC, with at most two numbers.
- **In Lines, each line uses its whole height**, or a temperature would be flat. The lowest and highest number stand beside it if there is room.
- **The ready-made page PC stats shows all four designs now.** The owner's own page stays as it was.

### Decided by the owner before building

- **After leaving a linked program for one without a page, the deck goes back** to the page from before.
- **The lock stops only automatic changes.** Swiping and the dock still work.
- **The music can be controlled while Windows is locked.** This changed section 4 of the plan.
- **CPU temperature:** “I have argus which as a MCP, use that, and LibreHardwareMonitor as a second option, if nothing is found for the temp we leave it out.”

They were also told, and didn't object: music buttons are fixed commands and not saved actions; games are linked by choosing from the programs that are open; the GPU's load comes
from Windows, as in Task Manager, and only its temperature from NVIDIA.

### Decided while building

- **Argus is asked only while it is open.** rustydeck never starts it by itself. It starts a second `Argus.exe --mcp` without a window, which ends again when no page shows the temperature.
  **Nobody here has seen a real answer of Argus**: its website was blocked by the network, and its repository wasn't allowed to be added. So rustydeck reads the list of tools that Argus gives,
  uses only one that reads and needs nothing, and looks for a number that is clearly the processor's temperature. If that fails, the log names the tools and the fields, without their values.
- **The PC measures only what somebody sees.** The page tells the PC which stats and whether the music is in view. Hidden pages and a dark iPad cost nothing.
- **What is in front is looked at only if an iPad is connected and a page is linked.** An iPad hears which page to show, never the name of the program.
- **A program brings up one page.** Linking it to another page takes it from the first. An imported page doesn't take a program from a page that is there already.
- **Nothing moves under a finger or a question.** The page changes as soon as the finger lets go.
- **Each iPad remembers its own lock**, also after it is closed.
- **The music moves at once on the iPad**, and waits 1.5 seconds for the PC to agree. A song moves only when the finger lets go of the seek bar.
- **Spotify gives Windows a cover with empty sides and its logo below.** rustydeck cuts them off, and only if the sides are really empty.
- **`deck.json` had version 3 then.** Older files are brought along, and the old file is kept beside it. Exported files have the same number.
- **The ready-made page Music shows the song now**, and there is a new one, PC stats. It leaves out what the PC doesn't tell. The Desktop Deck and the Gaming Deck stay as they were.

### Results

| Checked automatically | Where |
|---|---|
| CPU, memory, GPU, download and upload are measured and arrive on the iPad's page | Real Windows (GitHub's PC) |
| A song is read from Windows, and paused, skipped and moved | Real Windows, with a made-up song of the test itself |
| The program in front is noticed, and its page comes up by itself, with Notepad | Real Windows, in Edge |
| Everything on the Card in six shapes, its seek bar, long titles, silence, and music while the PC is locked | Linux in Chromium, with pretend songs |
| The CPU temperature from Argus and from LibreHardwareMonitor | Linux, with **a made-up Argus** and made-up answers |
| The page goes back, a swipe wins, the lock holds, also after opening the deck again | Linux in Chromium |
| A stranger hears nothing of all this, and no program or song is in the log | Linux in Chromium |

**Not tried anywhere, so the owner's test is the first time:** Argus and LibreHardwareMonitor themselves; the temperature and the memory of a real graphics card; Spotify, Zen and their covers; a game in
full screen, or one that protects itself; the stats beside Task Manager; how much CPU rustydeck uses on the owner's PC; all of it on the iPad itself, in Safari.

## Phase 3

### After the owner tried 0.5.0

They said: “Ok it works.” They didn't go through the test list point by point. They asked for three changes, which are in 0.6.0:

- **The PC's part looked like a mobile app.** It is now one window in three columns, which the owner chose from drawings. `docs/DESIGN.md` describes it. The page on the PC
  and its editor are one page now, `/pc`.
- **Only the PC edits.** The Edit button, the permission for 15 minutes and everything for editing on `https` are gone. An iPad never hears what an action does. This changed
  sections 4 and 5 of the plan.
- **A Desktop Deck and a Gaming Deck.** The owner uses Zen, Spotify, Discord, Steam and Battle.net, has two screens, and has no program for clips yet.

Decided for these:

- **Discord is muted with F13 and deafened with F14**, because no keyboard has them and no game uses them. Discord has to be told once; the window shows how after adding the page.
  Discord doesn't tell other programs whether the microphone is off, so the tile can't show it.
- **Clips use the Game Bar of Windows** (Win+Alt+G, Win+Alt+R). “Save last 30 s” works only after turning on “Record what happened” in Windows.
- **The programs are looked up in the Start menu when the page is added**, with their own icons. Those that aren't there are left out, and a message says so.
- **“New tab”, “Close tab” and “Reopen tab” go to Zen first**, so that they never hit another window.
- **“Close game” needs a hold**, because a tap could lose a game.
- **Left out, because they weren't certain:** shortcuts that only Zen has, and restarting the graphics driver.
- **Light or dark is now one choice for the iPad and the window**, in Settings on the PC, because the iPad has no place for it any more.
- **Changes from another window are taken over at once.** Before, an open editor didn't see them.

### After the owner tried 0.6.0

They asked for an animation while holding, which is in 0.6.1. **They didn't see the animation at first, because the iPad still had the page of the older version open.** After closing rustydeck on the iPad completely, it worked. Since 0.6.2, an open page
opens itself again when the program on the PC has another version: `welcome` carries it. Reduce Motion had hidden the line, too. It now shows a still one.

They then asked for a setting for how long a hold takes: 1, 3, 5 or 10 seconds, and 3 if nothing is chosen. It is in 0.6.3, for the whole deck. Before, it was always 0.45 seconds.
The owner tried 0.6.3: “Ok it works great.” They didn't say which lengths they tried.
Decided while building: whoever lets go after 0.45 seconds and before the hold counts has changed their mind, so the tap doesn't run either.

They also asked when widgets for Discord and Spotify would fit best, and wanted to work on concepts first.

They chose from six concepts (`web/src/concepts/`, removed in Phase 5), on a page with made-up data:

- **Music: Card.** Cover, song, progress and buttons, through Windows, without a login. Part of Phase 4. Not chosen: Poster, Library.
- **Discord: Strip**, which the owner said before Phase 4b was built: “for discord I prefered strip not list”. Until then, these files said List. Not chosen: List, Stage.
- They have Spotify Premium, so Library stays possible later.
- They talk in servers and in private calls about equally. Both have to be tested.
- Nobody has checked yet what Discord's local connection really gives, or whether it needs Discord's approval.

### Decided by the owner before building

- **An iPad sees what actions do only while it may edit.** Since 0.6.0: never.
- **The editor in the PC's browser needs no permission**, because it opens only on the PC itself.
- **One wallpaper for the deck, and a page can have its own.** The page on the PC has another one.
- **No accent colour for a page.** Glass uses colour only where it means something.

### Decided while building

- **An action never changes.** Choosing something else makes a new action, and the PC throws away those that no tile uses. So Undo only has to look at the tiles,
  and an iPad with old pages can't run something that its tile doesn't say.
- **The shortcut recorder is a window that has to be in front**, and closes after 30 seconds. It sees only the keys pressed in it. Nothing watches the keyboard.
- **The list of programs is the Start menu**, read from Windows with names and icons. It also has Store apps. A program that isn't there can be chosen as a file.
- **“If it is open already, go to its window”** is offered for programs where Windows tells the file name.
- **Pictures are drawn anew in the browser** before they are sent: at most 640 pixels for a tile and 2732 for a wallpaper. That also removes where a photo was
  taken. The PC takes only PNG, JPEG and WebP up to 6 MB, and names each file after its contents. It removes those that nothing uses when it starts.
- **Importing:** the PC checks the whole file first. Then the window shows every step of every tile in its own words, never in words from the file, and nothing is
  saved until the owner agrees. “Only how they look” adds the pages without any actions. Everything gets new IDs, so an import can't replace something.
- **An exported file also holds the texts that tiles type.** The window for exporting says so.
- **The PC's editor can't run actions.** It only changes them.
- **Old decks are brought along.** `deck.json` has version 2. The file from version 0.4 is kept as `deck-version-1.json`.
- **All 1,512 icons of Phosphor** are in the program. They are loaded only when somebody looks for an icon.

### Results

The owner tried 0.6.0 and said: “Ok it works.” They didn't go through the test list point by point, so what is listed below as not tried is not confirmed one by one.

| Checked automatically | Where |
|---|---|
| Building a page from nothing with the mouse: every kind of tile and action, icons, emoji, an own picture, folders, sizes, wallpapers, Undo and Redo | Linux in Chromium, and real Windows in Edge (GitHub's PC) |
| Exporting, deleting and importing a page; what it shows first; damaged files are refused | The same |
| Right-click menus, keys, copying to another page, sorting pages; windows from 1100 to 2000 points wide. The iPad follows. The window can't run anything | The same |
| An iPad can't change the deck, nothing for editing answers it, and it never hears what actions do. The log holds none of it | The same |
| Dragging a tile, Undo, the right-click menu, sorting pages and adding the Gaming Deck, in Firefox 162 | Linux, by hand with a script that isn't part of the tests |
| The Desktop Deck and the Gaming Deck fit, with and without the programs, and send the right keys | Linux, with pretend programs. GitHub's PC has none of these programs, so there only the rest of the pages was checked |
| The list of programs, and their icons | Real Windows, with its 126 programs |
| Opening a program from that list | Real Windows |
| The window that records a shortcut, and the windows for choosing a file or folder | Real Windows, with real keys. In the browser test, a pretend PC answers |
| A deck from version 0.4 comes along | Linux and Windows, with a test file. Not with the owner's own deck |

**Not tried anywhere, so the owner's test is the first time:** Zen, Spotify, Discord, Steam and Battle.net themselves; F13 and F14 in Discord, also while a game runs; the keys of the
Game Bar in a game; sending a window to the second screen; the window in Zen itself. Some games and anti-cheat systems ignore
simulated keys. rustydeck doesn't try to get around that.

## Phase 2

### Decided by the owner before building

- **The deck shows only what works.** Music, stats and the mixer are on an example page, at `/example` on the `https` address, until they are real.
- **Starter pages instead of choosing programs.** Choosing comes with the editor in Phase 3.
- **The PC page stays on plain `http`**, and opens only on the PC itself.
- **The connection and video test page is gone**, because it worked without pairing. Phase 6 can take the video back from commit `11ff8d2`.
- **Two files:** `deck.json` for pages and actions, `devices.json` for paired iPads.
- **While Windows is locked, only the volume and sleep work.**

### Decided while building

- **Setting up needs two codes.** The first opens the page about the certificate over plain `http`. The second pairs over `https`. They are apart because
  plain `http` can be read and changed on the way, so the pairing code must never pass through it.
- **The setup page notices by itself that the certificate works**: it tries to load a picture over `https`.
- **The pairing code** has 6 digits, works once, lasts 5 minutes and locks after 5 wrong tries. It exists only after pressing Add an iPad.
- **The key is in the iPad's storage and in the address.** The storage is tried first. So an old Home Screen icon can pair again and keep working.
- **The iPad gets names of actions, never their contents.** Saving pages can't change an action either, so editing in Phase 2 can't make a new one.
- **Moving and renaming tiles also needs permission from the PC**, as section 4 of the plan says. It is for one iPad and isn't saved.
- **Pages are saved a moment after each change**, and sent again if the connection dropped. With two iPads editing at once, the last one wins.
- **A file that can't be read is renamed and kept.** The PC page says so. Without `devices.json`, nobody is paired.
- **Keys follow the keyboard layout.** Windows is asked where a character is, so that shortcuts work on a French keyboard too.
- **Programs that run as administrator:** rustydeck looks before every shortcut, and says so, because Windows drops the keys without a word.
- **Typing in a macro waits for the right window.** “New note” types only after Notepad is really in front, and into a new note.
- **Opening an app again:** “Notepad” goes to the open window. The other programs are simply opened again, and most then show the window they have.
- **The screen stays on** while the deck is open.
- **Sleep has no question before it**, as in the plan. The iPad can't wake the PC up again.

### Results

The owner did the whole test list with version 0.4.0 on their PC and iPad, and said that **everything works fine**: pairing and a wrong code, a Private tab that
gets no deck, opening things, “New note”, copy and paste, the volume, a locked PC, sleep, editing, restarting the PC, and removing the iPad.

They asked for two things. **A folder closes when something in it worked** (version 0.4.1, which the owner tried and confirmed). **Choosing the wallpaper**, on the
iPad and on the PC page, is now in Phase 3.

| Checked automatically | Where |
|---|---|
| Pairing, wrong, locked and expired codes, refused devices, removal, all also after a restart | Linux |
| Setup page, Home Screen start with an empty storage, an old icon after pairing again | Linux, in Chromium. Not in Safari |
| Every kind of action arrives in the right order, and the question before shutting down | Linux, with a pretend PC |
| Editing with permission, saving, a second iPad, lost connections | Linux |
| Real keys, real text with accents and emoji, bringing windows to the front, opening Notepad | Real Windows on GitHub's PC, and Wine, which imitates Windows |
| The whole Windows program: pairing, and the “New note” button | Wine, with Chromium |

**Not on the owner's list, and not tried anywhere:** the Lock PC and Shut down buttons for real; noticing a program that runs as administrator; Discord, Steam
and Spotify; the music keys; installing the certificate through the new setup page, because the owner's iPad had it already.

## Phase 1

### Decided by the owner before building

- **The mixer has a fifth fader, Mic.** rustymix 0.5.0 shows one. The plan only knew Game, Chat, Media and Aux.
- **Swiping is split by direction.** Sideways changes the page, also when the finger starts on a tile. Up and down can be a tile's own action.
- **One design stays close to rustymix, two are bolder** and share only the icon's charcoal, white and coral.

### Decided while building

- **Exception to sideways swiping:** dials, the seek bar and the Game-Chat balance keep the finger, because they need sideways movement themselves.
  Upright faders don't: sideways on them changes the page.
- **Values never jump.** A fader moves along with the finger from where it was, and a tap doesn't change it. rustymix does the same with its number boxes.
- **Upright has its own arrangement.** It is made from the sideways one by itself, and can then be edited apart from it. Phase 2's saved layouts need room for both.
- **A moved tile pushes others to the nearest free place.** If they don't fit, the move is refused.
- **The theme is changed in edit mode** (System, Light, Dark), until there is a page for settings.

### The owner's choice

**Glass**, with its own mixer and its side panel for editing. Console (the icon as a real-looking control desk) and Blocks (flat colour with huge
numbers) were removed. They are still in the history, in commit `0e7e37a`.

### Results

Asked what bothered them on the iPad with version 0.2.0, the owner answered **nothing**. The choices offered were: not smooth, touch went wrong, and hard
to read or reach, which includes the keyboard. They weren't asked about each point below one by one.

| Checked automatically with real touch events, in Chromium and in Edge on Windows |
|---|
| Tap, hold, swipe up and down, sideways to change page |
| Two faders at once |
| Move, resize, undo, rename, duplicate, delete |
| Nothing overlaps or is cut off, light and dark, sideways and upright |

Version 0.3.0 is Glass alone, without the bar on top. It was checked automatically, but the owner hasn't tried it yet.

## Phase 0

### Results

The iPad column comes only from the owner's tests: iPad Pro (1366x1024), iPadOS 27, Safari 27.3.1, rustydeck 0.1.1, over Wi-Fi.

| Question | Automated | On the iPad |
|---|---|---|
| Page opens through the PC's name | Yes | Yes |
| Page opens through the PC's number | Yes | Yes |
| Full screen from the Home Screen | Not possible there | Yes. Only the iPad's own clock and battery line stays at the top, so the page gets 1366x992 points. The icon is right |
| Key after `#` survives Add to Home Screen | Not possible there | Yes |
| Storage survives | Reload: yes | In Safari: yes. Not shared with the Home Screen. Closing and reopening the Home Screen app: yes |
| Reconnects after the PC program restarts | Yes | Yes |
| Reconnects after Wi-Fi off and on, and after PC sleep | Simulated only | Yes, both |
| Round trip | Under 1 ms on the same machine, which says nothing about Wi-Fi | Median 10 to 17 ms, slowest 22 ms |
| WebRTC video over plain `http` | Chromium: yes, 720p at 30 per second | **Yes**, 720p at 30 per second, none dropped, in Safari and from the Home Screen |
| WebCodecs over plain `http` | Not tested | Reported as available, which the plan didn't expect. Not used yet |
| `https` with our own certificate | Works, certificate checks out | **Yes**, no warning, video too, in Safari and from the Home Screen |
| Wake Lock over `https` | Not tested | **Yes**, the screen stayed on for 3 minutes with Auto-Lock at 2 |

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

- **`https` from now on** (owner's choice). Both worked equally well, but only `https` keeps the screen on and encrypts the traffic.
  Plain `http` remains for installing the certificate. Phase 2 builds the guided setup and switches the rest of plain `http` off.
- **Svelte** for the pages: small, and has dragging and animation built in.
- **Ports 47800 (`http`) and 47801 (`https`)**, fixed, because the Home Screen icon remembers the address.
- **The PC's `.local` name is the address.** Windows answers for it by itself on private networks, and it worked on the owner's network.
  The number works only over plain `http`.
- **No cable connection for now** (owner's choice). It is in the ideas for later. What is known: a Wi-Fi only iPad most likely gives
  Safari no network over a plain USB-C cable ([Apple forum](https://developer.apple.com/forums/thread/821159)). A USB-C to Ethernet
  adapter on the iPad, plugged into the router, should work with the same address. Neither was tested.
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
