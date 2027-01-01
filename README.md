# Talecast for the Xeneon Edge

An iCUE widget for the Corsair Xeneon Edge. It shows and controls the book playing in [Talecast](https://github.com/Purzifal/talecast) on the same PC. It has the player with moving
words, the library, chapters, reading voices and speed.

## Installing it

You need iCUE 5.47 or later, and a Talecast that includes the Xeneon Edge link.

1. In iCUE, open your Xeneon Edge and go to its widgets.
2. Press **+** above the list of widgets, and choose `talecast.icuewidget`, which you can download from [Releases](https://github.com/Purzifal/talecast-xeneon-edge/releases).
3. iCUE asks to let it use `localhost:7890`. That is Talecast on your own PC. The widget uses nothing else.
4. Add **Talecast** to a screen at the **XL** size. It is made only for that size.

## Using it

- If Talecast is closed, the widget waits and connects by itself when you open it.
- The sound comes from Talecast, not from the widget, so your headphones and media keys work as
  usual. The volume slider is the same one as in Talecast.
- To keep Talecast ready without its window, turn on **Keep Talecast in the system tray** in its Settings.
  Pressing play on the Edge then works even though the window is closed.
- Swipe up and down to move through the library.
- While Talecast is syncing books, a bar at the top of the library shows how far it is. Green is the current book, and
  orange is all of them. This needs Talecast 0.2.1 or later.
- To see each series together under its name, press **Sort** in the library and choose **Collections**. The button then says Collections.
- In the library, tap a book to choose it, and tap it again or press the white button to play it.
- Tap any word to jump to it. Drag the slider to move within the chapter.

If you changed `port` in Talecast's `settings.json`, change it in `widget/widget.js` and `widget/manifest.json`
too, then package it again.

## What is here

- `widget/` is the widget: a web page, its style, its script and its icon. Nothing needs compiling.
- `pack.ps1` checks it and makes `talecast.icuewidget`. It needs Node.js, and uses Corsair's own
  `icuewidget-cli`, which is downloaded the first time.

Talecast's side of the connection is `src/edge.rs` and the "xeneon edge" part of `src/page.html` in the Talecast project.

## Licence

Free for everyone, with public source code, and never for sale. You may use, change and share it, at home or at work, if
you never charge for it, keep the source public under the same licence, and link back here. See the [licence](LICENSE).
Versions up to 0.1.7 were released under the GPL 3.0.

It is not made or endorsed by Corsair.
