# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [1.1.3] - trial build (not released)

### Changed
- **The five steps stay; the look is new** (the approved draft's design language): flat panels with hairline
  borders, a near-black with a very slight violet cast whose lighter shades turn faintly violet (not grey), one
  soft lavender accent, the main action in ivory, no glass, no glow in the interface.
- **Top bar:** menus (File, Edit, View, Playback, Help), the piece's title with an unsaved-changes dot,
  undo / redo and a settings pop-up (theme, language, interface sounds — moved out of the step list). The video
  is made on the last step, as before.
- **Step 3 ends in a transport and a timeline:** previous / next note, a round play button, time, the current
  bar and tempo; then the ruler, the video parts (intro screens · score · outro screens), the markers (tempo
  words, rit. lines, repeats, diamonds), the tempo map with its diamonds and the recording's waveform, with a
  playhead; a click jumps there. The tempo tools (diamond, tempo list, start tempo, music offset, recording
  check) sit in the timeline's bar; the video and its settings are side by side above.
- **The playhead can be dragged:** it has a grip and a wide grab area, the score follows while dragging (music
  pauses and goes on where it is let go), and hovering the timeline shows the time a click would go to.
- **Step 4's player** is one bar: a round play button, the time, and a scrub track made of the video's parts
  (intro screens, the piece, outro screens) that fill as the video goes, with their names — or only a sign when
  a part is narrow — and the time under the pointer.
- **Step 1, laid out again:** score and music on the left, with the saved projects under them as a tall list
  (name and when it was saved, the count beside the title; it showed two projects at a time); on the right, the
  video format in two columns over the colour screen, whose choices sit in two columns beside the picker.
- **A tempo mark glows for two bars** (from its note to the start of the bar after next).
- **The step list is as wide as its longest name**, so no language spills out of it; long labels on the
  background tab and the staff buttons wrap instead of being cut.
- **The cursor line is off by default** (switch it on in step 3's View tab); saved projects keep their own setting.
- **The window opens maximized.**
- **"Embers" is now "Glitter"** (it is the same soft, rising effect; the name fits it better).
- **Signs where words do not fit:** a marker or a short video part shows its sign (♩ ↘ 𝄆 ◆, T / ▶) when its name
  has no room, and the page-bar actions of step 3 (templates, strip image, save) and the timeline tools are
  icons — the full names are in the tooltips.

- **Inter** for text and numbers (equal-width digits, open zero); Noto for Japanese and Chinese.
- Trial build: its own name and profile ("Eqo Partitura 1.1.3", portable exe only, no Start-menu shortcut), so it
  runs beside the installed app without touching it; it starts from a copy of the installed app's settings and
  uses the same saved projects.

### Added
- **Sparks:** a new atmosphere effect beside haze and glitter. Sparks rise from below like the glitter, but each
  one is a thin, short, warm streak instead of a soft dot — kept dim and quiet, so it stays behind the music
  (30 % by default).
  Same in the preview and the video; its own switch and strength. Haze, glitter and sparks are one line each on
  step 2.

### Fixed
- **A tempo mark crossed by a slur** no longer keeps glowing with the slur in the video and the preview of step 4:
  a slur's wide box lit whatever text lay under it; slurs and ties are now lit on a layer of their own.
- **One sound per click** on the video format buttons (a click on a label also clicks its input: two sounds).
- **Dense passages no longer stutter in the preview.** The halo of the lit notes was a CSS filter on each lit
  element of the whole score drawing; it is now drawn on one canvas behind the score, the same way the video
  draws it (a blurred shadow of each shape in its staff's colour). Measured on a dense prelude over 10 s of
  playback: frames over 33 ms went from about 120 to 3.

## [1.1.2] - 2026-12-08

### Added
- **Every symbol of the MuseScore palettes** is drawn: all fermata shapes (very short, short, angled, normal,
  long, square, very long, curlew, above and below), stress / unstress, spiccato, open string, thumb position,
  Haydn turn, shake, vertical turn, schleifer, caesura, segno and coda, metric modulations ("♩ = ♩") and 22ma.
  The music signs come from the Leland and Bravura fonts (SIL Open Font License 1.1).
- **Each kind of symbol glows in its own way** — the same in the preview and the video: dynamics strike as hard
  as they are loud (soft ones bloom in), accents punch, staccato sparks, ornaments pulse once per note, tremolos
  flicker, fermatas swell and settle over the hold, the light climbs an arpeggio from the bottom note to the top,
  hairpins, pedals, 8va and text lines fill with the playhead (rit. lines with slow ripples that slow down,
  accel. with quick ones), tempo marks and words shine once, segno / coda / D.C. / Fine pulse like a beacon,
  breath marks and caesuras fade out like a breath.
- **Lines of the "Lines" palette:** rit. / accel. lines and text lines with their own style (solid, dashed,
  dotted, with or without hooks), above or below the staff.
- **Repeats, voltas (1. / 2. endings), D.C., D.S., Fine and To Coda are played** in the order MuseScore plays
  them: at a repeat sign the camera glides back to where the repeat starts, a first ending is skipped the
  second time through, after a D.C. / D.S. the music stops at Fine or jumps to the Coda. The score stays one
  line with every bar once. A "Play repeats" switch in the timing settings (shown only when the score has
  repeats) turns it off.
- **Type a slider's value:** a click on the value of a slider (note size, fermatas, scale, opacity, volume…)
  opens a small field; Enter sets the exact value.
- **37 languages:** Slovak, Croatian, Slovenian, Bulgarian, Lithuanian and Latvian join the language menu. On
  first start a Serbo-Croatian or Bosnian system language opens the app in Croatian.

### Fixed
- **rit. / 8va / pedal lines vanished while they glowed** (a straight line has no height, and the glow was laid
  over its box) and came back afterwards; they now stay and the light runs along them.
- **A rit. line ending at the end of a bar** ran on to the next bar and over "Tempo I"; it now ends before the
  barline (or a clef / key / time change, or a word in its way), as in MuseScore.
- **A bass clef in the treble staff:** VexFlow puts an invisible copy of a clef change into the other staff; the
  dark theme and the video painted it white.
- **Beams of 64th / 32nd notes after an 8th** (Mariage d'Amour) were broken into stubs that looked like dotted
  notes; they are drawn whole, as in MuseScore.
- **The first pedal mark was black in the video (dark theme):** the video took its picture of the score while the
  preview was lighting that pedal at 0:00; the preview's glow paint is no longer in that picture.
- **Export page:** the "New project" button (it left the app in a broken state) is gone; Back sits left of Save,
  as on the other pages.
- **Tempo marks with brackets** ("Moderato (♩ = 80)") lost their brackets; the words and the metronome mark of
  one tempo mark ("Più lento (♩ = 60)") now light up at the same moment.
- **Text between the piano staves** (dynamics, words) no longer sits on the barline that joins the two staves:
  the barline is broken around the text, as in MuseScore.
- **Notes after a D.C. al Fine** lost their symbols: the score is now read in the written order.

## [1.1.1] - 2026-12-07

### Fixed
- **The app sometimes did not open:** at start the page reached the window late or never (the app read its own
  files with a network request), so the app stayed hidden and every later click did nothing while that hidden
  copy lived on. The files are now read straight from the app package.
- **Slurs between the hands drawn across the whole score:** MuseScore reuses slur number 1 for slurs open at
  the same time in both hands and leaves out an end of some slurs that cross from one hand to the other, so OSMD
  paired the wrong ends and drew slurs thousands of pixels long (Prelude in C minor, BWV 847: up to 1942 px, lit
  long before their notes). Slurs are now paired from the XML (same voice first; between voices only within two
  bars), loose ends are dropped, and the slurs between voices or staves are drawn by the app from note to note,
  on the side MuseScore bends them to and over (or under) the notes in between instead of through them.
- **The end of a rall. / rit. line in a MuseScore score:** MuseScore does not hold a fermata under the dashed
  line, and the tempo is back where it was once the line ends. The app held the short fermata at the end of
  the C minor Prelude and kept the slower tempo, so the last chord came 0.35 s late and the piece ran 2.5 s
  long; the last chord now comes with the recording (C minor and C major Preludes, WTC I).
- **rit. / accel. written as plain text in a MuseScore score** no longer change the tempo: MuseScore plays only
  its gradual tempo changes (the ones with a dashed line), so a recording of the score ran ahead of the video after
  each such word (Mariage d'Amour: nine plain "rit."). Words from other programs still count.
- **Short and long fermatas** hold as in MuseScore 4 (angled ×1.5, normal ×2, square ×3, very short / very long
  ×1.25 / ×4 — scaled with the fermata setting); before, every fermata held like a normal one. Mariage d'Amour now
  stays within 5 ms of its recording from the first note to the last.
- **Tempo marks with the note as a music-font character** (MuseScore 4.7: "Coda. A tempo, sempre più forte (♩ = 182)",
  "Più mosso (♩ = 176)"): the brackets were empty and the pieces stacked; they are now on one line with the note drawn in.
- **Taskbar icon (Windows):** Windows takes it from the Start-menu shortcut that carries the app's ID; a shortcut
  made while the portable .exe ran pointed at its temporary copy (deleted on quit), so the icon was blank. The app
  now makes or repairs that shortcut at start, pointing at the .exe the user started, with its icon.
- **Automatic note size fits exactly:** it also works without the keyboard and the live info (a large note size
  no longer cuts the score off at the top or bottom), keeps a small margin above and below, and fills the free
  room to within a few pixels — the same in the preview and the video.

### Added
- **31 languages** (was 10): Dutch, Polish, Czech, Hungarian, Romanian, Swedish, Norwegian, Danish, Finnish,
  Greek, Ukrainian, Arabic, Hebrew, Persian, Hindi, Thai, Vietnamese, Indonesian, Malay, Korean and Traditional
  Chinese join Turkish, English, German, French, Spanish, Italian, Portuguese, Russian, Japanese and Simplified
  Chinese — every text in the app. Arabic, Hebrew and Persian lay the app out right to left (the score, the seek
  bar and colour codes still run left to right). On first start the app opens in the system's language when it
  has it. Each language now lives in its own file (`src/locales/`).
- **Half-height video sizes** (page 1 · Video format): 32:9, 9:8, 2:1, 8:3 and 8:5 — each is exactly the top or
  bottom half of 16:9, 9:16, 1:1, 4:3 and 4:5 at the chosen resolution, so two of them stacked make one full video
  (2:1 at 1080p is 1080×540; two of them, 1080×1080).
- **50 FPS** among the frame rates.
- **Recording check** (page 3 · Tempo map, once a music track is in): the app listens to the recording, finds
  every note of the score in it and shows where the notes and the music drift apart — a chart along the piece
  and one line per place with the bars, how much, and why (a fermata held longer or shorter, a rit. / accel.
  played differently, a tempo mark, the tempo of a passage, or the music offset). It runs once by itself when a
  score and a recording are both loaded and only speaks up when they drift apart. "Follow the recording" then
  makes the notes take their timing from the recording, note by note (the tempo map stays; "Undo" goes back);
  saved with the project and used for the video. Tested on the C minor Prelude (WTC I) and Mariage d'Amour: both
  agree with their recordings, and a wrong fermata or a tempo 5–9 % off is found in the right bars.
- **Update check:** a few seconds after start (once a day at most) the app asks the project's GitHub Releases
  for newer versions and, if there are any, lists the versions you don't have yet with a button to the download
  page ("Later" / "Skip this version"). Only that one anonymous request is made; nothing about you or your files
  is sent.
- **Suggested colour pairs** (page 1 · colour): eleven pairs of matching colours for the two staves, left of the
  saved colours.
- **Installer for Windows (Eqo-Partitura-Setup.exe):** installs with one click for the current user (no
  administrator rights), with Start-menu and desktop shortcuts; the installed app starts without unpacking
  itself every time. The portable Eqo-Partitura.exe stays available.

### Changed
- **Interface sounds remade:** soft tuned wooden taps (pentatonic, so repeated clicks never clash), a gentle
  breath between the steps and a two-note bell when a video is ready, with a touch of room — instead of the plain
  bleeps.
- **Faster start:** the portable .exe unpacks the app on every start; it now uses a ZIP package (unpacks in
  about 6 s instead of 15 s on a test machine; the .exe is 153 MB instead of 117 MB), and only 13 of Chromium's
  own language packs are packed (they cover system menus only; every text of the app is in all 31 languages).

## [1.1.0] - 2026-11-24

### Added
- **Piano keyboard (optional, page 3 · View):** a keyboard along the bottom of the video. The keys of the notes
  sounding right now are pressed in the glow colour of their staff. Tied notes keep the key down, and a repeated
  note is let go a moment early so it is seen again. A 16:9 video always shows the whole piano (88 keys); narrower
  formats show whole octaves around the piece (at least four,
  never past 88 keys); every C is marked with its octave (C4 = middle C). The score stays centred and moves only as far as it must to clear the keyboard and the live info in its corner (while a score is taller than the free room, its notes are drawn smaller so it fits; the chosen note size is kept and comes back when there is room). The same in
  the preview, the page-4 preview and the video (it fades in and out with the score).
- **Undo / redo** for the settings: <kbd>Ctrl</kbd>+<kbd>Z</kbd>, <kbd>Ctrl</kbd>+<kbd>Y</kbd> (or
  <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd>), up to 100 steps. It covers colours, theme, note size, tempo,
  diamonds, fermatas, background placement, effects and live info.
- **Autosave:** a project saved once is saved again quietly every two minutes while it has changes.
- **Look templates (page 3 · Templates):** save the current look under a name and apply it to another piece.
  A template holds colours, theme, note size, playhead, keyboard, effects, background placement and a
  ready-made pattern, and live info.
- **Tap tempo (page 3 · Timing):** tap along with the recording (button or <kbd>T</kbd>). "Set" makes the
  result the start tempo at the beginning, or a tempo diamond at the playhead further on.
- **Render progress on the taskbar** (yellow while paused), and a Windows notification when the video is ready
  or the render fails while the window is in the background.

- **Tempo list (page 3 · Tempo map · List):** every diamond with its bar and time: change its tempo, delete it,
  or jump to it. The start tempo is the first line. "All tempos" changes them all at once by a percentage (a
  recording 5 % faster than the score: 105); "Read again from the score" brings back the written tempos, and
  all diamonds can be deleted in one go (Ctrl+Z brings them back).

- **Fingerings (page 3 · View, on by default):** the fingerings of the score are drawn as written (above the
  upper voice, below the lower one, as MuseScore does); the switch turns them off. Bar numbers are never drawn.

### Changed
- **Page 3 settings in one compact card with tabs** (Tempo map · Timing · View · Video info): one category at a
  time, laid out across the width, so the preview gets more room. The last tab used is remembered.
- **Tempo marks on one line:** a tempo mark of words and a metronome mark ("Più mosso (♩ = 176)") is drawn on one
  line in the font of its words, as in MuseScore; before, its pieces were stacked ("Più mosso (" under "= 176)").
- **Live info in MuseScore's text font** (Edwin, the font of the words in the score) instead of Cormorant.
- **Tempo map strip shows the tempo curve:** the strip next to "◆ Diamond" draws the tempo over the whole piece
  with a line where the playhead is; click or drag on it to go there. Before, it drew a marker per diamond, so
  a score with hundreds of tempos (a played-in tempo) turned it into one solid bar. Over the score a diamond's
  label is shown only where it has room; the others are small diamonds (hover shows the tempo).
- **New render animation, in three states:** before the render the rings breathe calmly; while rendering they
  are cut into equal arcs that turn in opposite directions ring by ring (symmetric through the centre) and fill
  with the accent from the centre as the video progresses; when it is done they slow down, close into full rings
  and draw together into a small emblem of five rings while one pulse of the accent runs outwards (about 1 s).
- **Speed is a count, once a second:** the live speed is the number of note heads struck in the last whole
  second of the music (each note of a chord and both hands count, a tied note only where it is struck). It
  changes once a second, so it can be read; before, it was measured over the last two seconds and kept changing.
- **Live info reads on light pictures:** on a light background (the light score theme, a beige or white picture)
  the type turns dark with a light shadow. The video measures the corner twice a second.
- **Keyboard drawn in depth:** front faces, bevelled black keys and their shadows; every edge on a whole pixel,
  all white keys equally wide and every black key centred on its joint, so it is even and sharp at any size.
  The keys are painted once and each frame only copies the pressed ones, so the keyboard barely slows the render
  (720p24 test: 143 s → 99 s; 93 s without the keyboard).
- Short confirmations (undo, autosave, templates, tap tempo) appear as a small message at the bottom that goes
  by itself, instead of a dialog.

### Fixed
- **Taskbar icon (Windows):** a button pinned to the taskbar pointed at the temporary copy the portable .exe
  runs from and showed a blank icon; it now points at the .exe itself, with its icon (pin it again once).
- **A recording drifting away from the notes in scores that spell tempo changes out** with written (often
  hidden) tempos, as MuseScore scores with a played-in tempo do: a word such as "poco rit." or "accel." over
  those tempos slowed the video down or sped it up a second time, so after each one the notes ran ahead of the
  music (Chopin's Ballade No. 1: 0.5 s by the middle). Such words now give way to the written tempos, as
  MuseScore plays them; a word with its own dashed line and no tempos under it still changes the tempo.
  Checked against MuseScore's own tempo map and two recordings: every note within a few milliseconds.

## [1.0.1] - 2026-11-22

### Changed
- **Five steps:** Basics · Background · Settings · Preview · Export. The finished-video preview has its own page
  (4), and the Export page (5) shows the render animation large in the middle, the percentage under it, and the
  render buttons bottom right: pause, cancel and start. Page names and next / back buttons in all 10 languages.
- **New app logo:** the purple bass clef alone, on a transparent background (no black square) — window,
  taskbar, exe and Linux icons.
- **New splash (16:9, 3.5 s):** the Echo Masterworks logo appears in the centre, slides to the left and the
  wordmark builds up beside it. Drawn on one canvas filling the window, all pictures decoded before it starts.
- **New look: "Diapason · Sahne".** Editorial headings, numbered sections with thin rules, flat panels and
  capsule controls around the content; Studio violet only as a flat accent. No neon anywhere (no glow, halo or
  coloured shadow) and no corner frames on hover.
- More room: a slim sidebar (66 px: step numbers with short names), a slim title line instead of the top bar.
  Every page fits the window without scrolling (page 2 panel: switches and sliders in pairs).
- Red and green with a meaning: buttons that remove, stop or throw away (clear, delete, cancel the render, don't
  save) are red; buttons that keep or make (save, apply, start the render) are green. Muted tones, no glow.
- **Beamed notes glow by halves:** each note lights its own part of the beam — up to halfway to its neighbours —
  for its own duration, so two notes share a beam equally (before, the whole beam was lit for the whole group).
  The same in the preview and in the video.
- The video bitrate is chosen automatically again (from size and frame rate); the choice on page 1 is gone.
- The stage around the video frame is a dark surface with a fine grid instead of black, so the frame stands out
  (also with the dark score theme).
- Light theme: panels a shade darker, secondary text stronger — easier to read.
- Numbers use the interface font (Montserrat, equal-width digits) instead of a separate monospace face.
- The interface starts in English; once a language is chosen, the app keeps it.
- The colour picker is a square with sharp corners, so the colours in its corners can be picked too.
- Render: a new animation, the Echo spiral — rings whose halves turn against each other in a wave while a render
  runs, filling with violet as the render progresses. It rests as calm concentric rings.
- Interface font is now Montserrat (the Echo Masterworks typeface since 2026-11-22).
- The music file is chosen on the Basics page (score, saved projects and music in one row; video format on the
  left, a large colour screen on the right); volume and timing stay on the Background page.

### Fixed
- **rit. / rall. / accel. / a tempo** written in the score now change the tempo (like MuseScore 4: rit. and
  rall. slow down to 75 %, accel. speeds up to 133 %, along their dashed line or to the end of the measure; the
  new tempo holds until "a tempo" or the next tempo mark). Before, they were drawn but ignored, so a recording
  drifted away from the notes at the end.
- **Tempo with several marks at the same spot** (e.g. "Andantino" with a hidden 94 and "♩ = 90"): the visible
  metronome mark wins (otherwise the last one), as MuseScore plays it — before, the first one was used and the
  video ran 4 % fast. Tempo changes in the middle of a measure are read too. Checked against a recording of the
  Prelude in C major (BWV 846): the final chord now comes within 0.1 s of the recording (it was 4.6 s early).
- Intro / outro screens: the editor no longer overlaps the list. It opens in the list's place when a screen is
  clicked or added and closes with "Back to list".
- The note under the fermata setting is gone.
- The dashed line of "rall. - - - -" (and of other words with a line, e.g. "cresc. - - -") is drawn into the
  score up to the note where it ends, as in MuseScore; before, only the word was shown. Where stems or beams
  reach that high, the line and its word move up above them instead of crossing the notes.
- The sidebar can jump forward to any step whose way is open (e.g. from page 1 straight to Export once
  everything is set), not only back.
- The render percentage turns white while rendering (it stayed grey).

### Added
- **Ready-made backgrounds** for videos without a picture of their own: hexagons, triangles, grid, dots, waves,
  lines, light and staves — dark Echo patterns made in the video's shape. One click puts the pattern in (full
  opacity, dark score theme); it is saved with the project like a chosen picture.
- **Video info** (Settings page, optional): live values set in italic serif type in a corner of the video —
  notes played so far ("Notes: 524"), speed in notes per second ("Speed: 5 n/s") and the tempo heard right now
  ("Tempo: ♩ 82", rit. and accel. included). Each can be switched on alone; the corner is the user's choice.
- **F11** switches full screen on and off.
- **Closing with unsaved changes** asks first: Save, Don't save or Cancel. Cancel keeps the app open; Save
  closes it once the project is saved.

## [1.0.0] - 2026-11-20

First stable release of Eqo Partitura · Echo Studio for Windows 10 / 11 (64-bit) and Linux (x86_64).

### Added
- **Eqo Partitura.** The app is now called Eqo Partitura: "Partitura" alone was too easy to confuse with other
  brands and apps. Files: `Eqo-Partitura.exe` and `Eqo-Partitura-x86_64.AppImage`. Saved settings and colours,
  and the projects folder (now `~/.eqo-partitura`), move over from Partitura and Echo Notes automatically.
- **Linux.** `Eqo-Partitura-x86_64.AppImage`: a single file for any current x86_64 distribution. It uses the static
  AppImage runtime, so it needs no libfuse2, and it falls back automatically where the system blocks Chromium's
  sandbox. Window icon and desktop entry are included. GitHub Actions builds it next to the Windows exe and starts
  it once on a virtual display as a check.
- **Open source.** The source code is public under the MIT license. The Partitura / Echo Masterworks names and
  logos stay with the official app.
- **Partitura · Echo Studio.** Echo Notes is now Partitura, the first app of the Echo Studio family, built on the
  Echo Masterworks brand system: the shared Diapason design language (diapason.css, used unchanged) with the
  Studio violet as the only accent, the Diapason serif font, glass bar and cards with the Echo cut corner, the
  signature corner frame, soft spring motion and the Echo interface sounds (switchable). Layout: sidebar with the
  four steps, glass bar with the main action top right, cards, and a glass player bar on the preview page.
  New app icon (neon bass clef), the coloured Echo Masterworks seal in the splash and the render indicator.
  Saved projects and colours move over from Echo Notes automatically.
- Language menu in the Echo look (glass list, keyboard friendly) instead of the native dropdown, whose white list
  was unreadable in the dark theme.
- Smoother: page changes about 2× faster and steady 60 fps preview playback — the design language's
  `::selection` rule no longer runs over the thousands of nodes of the score SVG.
- New look and layout: dark slate windows with thin frames, textured bronze buttons, ✓ / ✗ setting rows
  (light theme: warm parchment). Every page was reorganised: page 1 in two columns (score + projects, video
  format + glow colour), page 2 with a tabbed side panel (background / music / intro-outro), page 3 with the
  transport under the score and tempo / timing / view panels, page 4 with the final preview next to the
  summary, output and render panel. Back / next buttons sit in a bar at the bottom of every page.
  The stylesheet was rewritten from scratch (old, overlapping rules removed). Buttons are coloured by what
  they do: brown = everyday / back, green = next / play / start render, blue = preview / save / export,
  red = clear / delete / cancel; the light theme has its own paler button set.
- Splash screen ("Echo Notes" / "Echo Masterworks") shown for 3 seconds while the app loads.
- Seeking in the preview: seek bar with time display, click a note or drag the strip to start from there,
  ←/→ previous/next note, Shift+←/→ ±5 s, Home/End.
- Glow for everything that belongs to the sounding note: stems and beams of beamed notes, ledger lines, ornaments
  (trill, mordent, turn), accidentals, articulations, fermatas, dynamics, hairpins, trill lines, 8va brackets and
  pedal markings, both in the preview and in the rendered video.
- Fermatas are part of the timing: a fermata note (or rest) is held ×2.0 by default (MuseScore 4's default for a
  normal fermata), adjustable from ×1 to ×6 and saved with the project.
- Always-visible color picker (saturation/value area, hue bar, hex field) with saved colors.
- Every note glows for its own written length (a quarter for one beat, a half for two…), rests glow too, and
  overlapping glows (both hands, held notes under faster ones) stay lit together. Slurs and ties glow over
  their notes; beams, pedals and hairpins over their range. Same in the preview and in the video.
- Two glow colours for two-staff scores (piano etc.): one for the upper staff, one for the lower staff(s).
- Intro and outro screens: ordered lists of screens before and after the score (any number of videos and
  text screens, reorderable). Each screen is a video, a text template, or both (text over the video). Three
  templates (Classic, Modern, Cinematic) with title, composer, opus / catalogue no. and caption, drawn at the
  output resolution so they stay sharp at every size and aspect ratio; the title and composer are filled in
  from the score. The screen videos' own sound is mixed into the final video.
- A screen with both a video and text can play them in order (text first or video first) or together.
- Trills shimmer at a real trill speed (32nd notes at the local tempo), together with their wavy line;
  slurs and ties fill from left to right like running water, following the playhead. Same in the video.
- Text in the notation (tempo, words, 8va, dynamics…) uses Edwin, MuseScore's text font — also in the video
  and the strip image; the rest of the app keeps its font. Measure numbers are no longer drawn.
- New 3.5 s splash: the logo is cut into rings that spin in and lock from the centre, with a bloom, a golden
  light sweep, echo rings and orbiting sparks.
- Smoother start: the splash animates only after the main window has loaded (no stutter), the main window
  fades in once fully drawn (no unstyled flash, no oversized logo), and OSMD (~1.4 MB) loads on demand —
  the start-up script went from 1.7 MB to 0.25 MB. The UI logo is a 5 KB image instead of 350 KB.
- Render page: a preview of the finished video (intro screens → score → outro, with background, effects and
  sound) drawn by the render's own code at a smaller size, with play / pause, seeking and a timeline of the parts.
- Lead-in before the score (2 s, can be switched off): the score fades up and its columns rise into place
  from left to right, the playhead appears, then the music starts — no hard cut into the music. After the
  music the same in reverse: the playhead shrinks, the score is wiped away column by column, fade to black.
- App theme switch in the header: two icon buttons (dark / light) instead of an emoji.
- Dark score theme: notes are painted white directly, so the glow is exactly the chosen colour (it used to
  come out lighter than in the light theme).
- Atmosphere effect for the background: a very light drifting haze and tiny embers, intensity adjustable
  (subtle by default); identical in the preview and the video.
- Haze and embers have separate switches and intensities.
- Pause / resume a running render.
- Reusable Echo Masterworks intro animation (brand/echo-masterworks-intro): logo reveal, an echo ring on every
  hit of the sound, the app name letter by letter; the sound's silence is skipped automatically.
- Light theme reworked with soft greys (it was too bright to read).
- New splash screen: the Echo Masterworks logo with "Echo Notes" and the intro sound; the app opens when the
  sound has finished.
- The preview and the video always last until the music track ends (no more cut-off endings).
- Score strip export can include the background photo, stretched across the strip and softly blurred.
- The score strip is always ONE image from the first to the last measure. PNG is written by a streaming encoder,
  so any length keeps full HD resolution; JPEG / WebP are scaled down only when a strip exceeds their size limits.
- Render screen: animated loader (moves only while rendering), large percentage and estimated time remaining.
- Faster rendering: on CPUs without a GPU video encoder, two (or more, on bigger CPUs) encoders work in
  parallel on alternating 2-second GOPs; same codec, settings and bitrate, so quality is unchanged
  (1080p60 test: 65.7 s → 48.7 s). A GPU encoder is used automatically when the system offers one.

### Fixed (preview & sync)
- Note size: the first view now really is the size the slider shows (OSMD reset the zoom while loading).
  Dragging the slider scales the preview instantly and re-lays out the score once on release, keeping the
  playback position and play state; the play button and number fields no longer shift the layout.
- While the music track plays, the preview follows the music's own clock, so notes and music can no longer
  drift apart or start out of step. Rendered videos were verified separately: notes and audio stay within one
  frame (16.7 ms at 60 fps) from the first to the last beat, with no drift.
- The tempo read from the score is no longer rounded to whole BPM (e.g. 92.5 stays 92.5).
- A beam now stays lit for its whole group, like a pedal mark (before, it glowed only on the first note).
- With a background photo or video, the light score theme no longer washes the media out like a white
  curtain: the theme only colours the notes, the media is shown over black as in the background studio.
- 4-step wizard: settings → background → preview → render.
- Frame-exact MP4 (H.264) / WebM (VP9) rendering with WebCodecs; automatic WebM fallback when H.264 is unavailable.
- Optional music track (MP3, WAV, OGG, M4A, FLAC) with start offset, volume and "extend video to music" option; muxed as AAC (MP4) or Opus (WebM) and played in sync in the preview.
- Compressed `.mxl` support.
- The tempo written in the score is applied automatically; tempo changes become editable tempo diamonds.
- Rendered videos are streamed straight to disk (native "Save as" dialog), so long 4K renders no longer need the whole file in memory; "Show in folder" after rendering.
- HD score-strip export (PNG / JPEG / WebP / SVG) through a save dialog.
- Projects store the music track and its settings as well.
- Themed in-app dialogs instead of the browser's alert/confirm, plus keyboard shortcuts (Space, Home, Ctrl+S, Esc) and drag & drop for background and music files.
- Embedded fonts (Manrope; Noto Sans JP / SC for Japanese / Chinese); the app works fully offline.
- A single portable `Echo Notes.exe` (no installer yet) with a proper multi-size icon, placed at the top of the project folder by `npm run dist:win`.
- Version label in the header, README (EN / TR), MIT license and GitHub Actions workflows.

### Changed
- Security hardening: sandboxed renderer with context isolation and no Node.js access; a minimal preload bridge; IPC that checks the sender and validates every argument; private `app://` scheme with a strict Content-Security-Policy; new windows, external navigation, `<webview>` and permission requests are blocked; no DevTools or menu in release builds.
- Project files are read and written by the main process only.
- Clean folder structure (`electron/`, `src/core`, `src/platform`, `src/ui`, `src/styles`, `build/`, `scripts/`).
- Release packages contain only the built app (no sources, no `node_modules`).

### Fixed
- The OSMD graphical-note lookup now has a working fallback for OSMD 2.x.
- `npm run dev` now starts Electron (it previously started only Vite).
- The custom `app://` scheme is recognised correctly by the IPC sender check.
