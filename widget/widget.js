// The Talecast widget. Talecast itself plays the sound. This shows what is playing, and sends what is pressed.

const ADDRESS = "localhost:7890";
const [WIDTH, HEIGHT] = [2560, 720];
const $ = id => document.getElementById(id);
const make = (tag, details) => Object.assign(document.createElement(tag), details);
const coverOf = name => `http://${ADDRESS}/cover?name=${encodeURIComponent(name)}`;

let link = null;
let book = null;    // the book in the player: its name, title, chapters, readers and speeds
let now = null;     // what it is doing: playing, the time, the chapter, the word
let heard = 0;      // when that arrived
let words = null;   // the words being spoken, and the ones after
let library = null;
let selected = "";  // the book chosen in the library

const memory = {
  get: key => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* it is only a preference */ } },
};

function picture(name, kind = "s") {
  const box = make("template", { innerHTML: `<svg class="${kind}"><use href="#i-${name}"/></svg>` });
  return box.content.firstChild;
}

// ----------------------------------------------------------------- talking to Talecast

function connect() {
  link = new WebSocket(`ws://${ADDRESS}/api/edge`);
  link.onopen = () => {
    connected = true;
    book = now = words = library = null;
    $("lines").replaceChildren();
    ask({ do: "library" });
  };
  link.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    hear[message.kind]?.(message);
  };
  link.onclose = () => {
    connected = false;
    setTimeout(connect, 2000);
    // A short break is not worth showing.
    setTimeout(() => { if (!connected) show("waiting"); }, 2500);
  };
}
let connected = false;
let away = false; // whether Talecast's page is unloaded

const ask = message => { if (link.readyState === WebSocket.OPEN) link.send(JSON.stringify(message)); };
/// Presses something in the player. The book is always named, in case Talecast has to open it again.
const press = (what, more) => { if (book) ask({ do: what, name: book.name, ...more }); };

const hear = {
  book(message) {
    const changed = book?.name !== message.name;
    book = message;
    $("title").textContent = book.title;
    if (!changed) return;
    dress();
    showNow();
    $("lines").replaceChildren();
  },
  words(message) {
    words = message;
    drawLines();
  },
  now(message) {
    const started = message.playing && !now?.playing;
    const first = !now;
    away = false;
    now = message;
    heard = performance.now();
    document.documentElement.style.setProperty("--accent", now.accent || "#ffc94d");
    drawNow();
    drawLines();
    if (started || first && library) show("player");
  },
  /// Talecast's page was unloaded after a pause. It comes back when something is pressed.
  gone() {
    if (now) hear.now({ ...now, time: timeNow(), playing: false });
    away = true;
  },
  trouble(message) {
    if ($("app").dataset.view === "library") $("details").textContent = message.text;
    else if (now) hear.now({ ...now, notice: message.text, failed: true });
  },
  library(message) {
    const first = !library;
    library = message;
    drawLibrary();
    if (first) show(now ? "player" : "library");
  },
};

function show(view) {
  if ($("app").dataset.view === view) return;
  closeMenu();
  $("app").dataset.view = view;
  dress();
  if (view === "library") ask({ do: "library" });
  if (view === "player") drawLines();
}
let ticks = 0;
setInterval(() => {
  // Look often only while books are being synced.
  if ($("app").dataset.view === "library" && (library?.matching?.running || ++ticks % 5 === 0)) ask({ do: "library" });
}, 2000);

/// Puts the cover behind everything.
function dress() {
  const inLibrary = $("app").dataset.view === "library";
  const chosen = library?.books.find(b => b.name === selected);
  const name = inLibrary ? chosen?.cover && chosen.name : book?.cover && book.name;
  const url = name ? `url("${coverOf(name)}")` : "";
  if ($("back").style.backgroundImage !== url) $("back").style.backgroundImage = url;
  if (inLibrary || !book) return;
  if (!book.cover) return $("art").style.backgroundImage = "";
  const cover = make("img", { src: coverOf(book.name) });
  cover.onload = () => {
    if (book?.name !== undefined && cover.src !== new URL(coverOf(book.name)).href) return;
    $("art").classList.toggle("tall", cover.naturalHeight > cover.naturalWidth * 1.15);
    $("art").style.backgroundImage = `url("${cover.src}")`;
  };
}

// ----------------------------------------------------------------- player

const clock = seconds => {
  const s = Math.max(0, Math.round(seconds));
  const parts = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60];
  if (!parts[0]) parts.shift();
  return parts.map((p, i) => i ? String(p).padStart(2, "0") : p).join(":");
};

/// The time now, from the last time that was heard. It never runs far ahead by itself.
function timeNow() {
  if (!now) return 0;
  const since = now.playing ? Math.min(1.5, (performance.now() - heard) / 1000) : 0;
  return Math.min(now.end, now.time + since * (now.speed || 1));
}

const text = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
const draw = (id, name) => { const use = $(id).querySelector("use"); if (use.getAttribute("href") !== "#i-" + name) use.setAttribute("href", "#i-" + name); };

function drawNow() {
  text("about", now.about);
  text("notice", now.notice);
  $("notice").classList.toggle("failed", now.failed);
  $("player").classList.toggle("noted", !!now.notice);
  for (const id of ["play", "nowPlay"]) draw(id, now.playing ? "pause" : "play");
  const reader = book?.readers.find(r => r[0] === now.reader);
  if ($("who").dataset.shown !== reader?.[1]) {
    $("who").dataset.shown = reader?.[1];
    $("who").replaceChildren(...reader ? [picture(reader[0] ? "microphone" : "headphones"), reader[1]] : []);
  }
  text("speed", now.speed && now.speed + "x");
  drawVolume();
  drawTime();
}

/// Shows a slider at a place from 0 to 1.
function place(slider, part) {
  slider.querySelector("i").style.transform = `scaleX(${part})`;
  slider.querySelector("b").style.transform = `translateX(${part * slider.clientWidth}px)`;
}

/// Lets a slider be dragged. While it is, `held` is where the finger is, from 0 to 1.
function slidable(slider, moved, done) {
  slider.held = null;
  slider.onpointerdown = event => {
    if (!now) return;
    slider.setPointerCapture(event.pointerId);
    const move = ({ clientX }) => {
      const { left, width } = slider.getBoundingClientRect();
      slider.held = Math.max(0, Math.min(1, (clientX - left) / width));
      moved(slider.held);
    };
    const end = kept => {
      const { held } = slider;
      slider.onpointermove = slider.onpointerup = slider.onpointercancel = slider.held = null;
      done(held, kept);
    };
    move(event);
    slider.onpointermove = move;
    slider.onpointerup = () => end(true);
    slider.onpointercancel = () => end(false);
  };
}

function drawTime() {
  if (!now) return;
  const length = Math.max(1, now.end - now.start);
  const part = $("slider").held ?? Math.max(0, Math.min(1, (timeNow() - now.start) / length));
  place($("slider"), part);
  text("gone", clock(part * length));
  text("left", "\u2212" + clock((1 - part) * length / (now.speed || 1)));
}
setInterval(() => { if (now?.playing && $("app").dataset.view === "player") drawTime(); }, 100);
slidable($("slider"), drawTime, (part, kept) => {
  if (kept) {
    // Stay there until Talecast answers.
    now.time = now.start + part * (now.end - now.start);
    heard = performance.now();
    press("jump", { time: now.time });
  }
  drawTime();
});

function drawVolume() {
  $("loud").hidden = now.volume === undefined;
  const part = $("volume").held ?? (now.muted ? 0 : now.volume / 100);
  place($("volume"), part);
  $("loud").className = !part ? "silent" : part < 0.5 ? "quiet" : "";
}
let sent = 0;
const setVolume = part => {
  now.volume = Math.round(part * 100);
  now.muted = false;
  press("volume", { level: now.volume });
};
slidable($("volume"), part => {
  drawVolume();
  // It is heard while dragging, but not sent more often than is useful.
  if (away || performance.now() - sent < 60) return;
  sent = performance.now();
  setVolume(part);
}, part => { setVolume(part); drawVolume(); });
$("mute").onclick = () => { if (now) press("mute", { on: !now.muted && now.volume > 0 }); };

const playOrPause = () => press("play", { on: !now?.playing });
$("play").onclick = $("nowPlay").onclick = playOrPause;
$("rewind").onclick = () => press("by", { by: -15 });
$("forward").onclick = () => press("by", { by: 30 });
$("before").onclick = () => press("skip", { by: -1 });
$("after").onclick = () => press("skip", { by: 1 });
$("shelf").onclick = () => { selected = book?.name ?? selected; show("library"); drawLibrary(); };

// ----------------------------------------------------------------- moving text

const LINE = 67; // the height of one line

/// Breaks a passage into pieces of at most two lines, after a comma or full stop if possible.
const broken = new Map();
function pieces(passage) {
  const key = passage.join(" ");
  if (broken.has(key)) return broken.get(key);
  const ruler = make("div", { className: "piece" });
  ruler.style.cssText = "visibility:hidden;text-wrap:wrap";
  $("lines").append(ruler);
  const found = [];
  for (let from = 0; from < passage.length;) {
    ruler.replaceChildren(...passage.slice(from, from + 60).flatMap(word => [make("span", { textContent: word }), " "]));
    const spans = [...ruler.children];
    const lines = Math.round((spans.at(-1).offsetTop - spans[0].offsetTop) / LINE) + 1;
    let count = spans.findIndex(s => s.offsetTop - spans[0].offsetTop > LINE * 1.5);
    if (count < 0) count = spans.length;
    if (from + count < passage.length) {
      const pause = passage.slice(from, from + count).findLastIndex(word => /[,;:.!?…—][\"'”’)\]]*$/.test(word)) + 1;
      if (pause > count * 0.35) count = pause;
      // Never leave a word or two alone at the end.
      else if (lines <= 3 && passage.length - from - count < 4) count = Math.ceil((passage.length - from) / 2);
    }
    found.push([from, from + count]);
    from += count;
  }
  ruler.remove();
  if (broken.size > 200) broken.clear();
  broken.set(key, found);
  return found;
}

/// Shows the piece being spoken, with the next one waiting below it.
function drawLines() {
  if (!words || !now || $("app").dataset.view !== "player") return;
  const list = words.passages.flatMap((passage, p) => pieces(passage).map(([from, to]) => ({
    id: [words.chapter, words.passage + p, from].join("."), at: [words.chapter, words.passage + p], from, to, passage, first: p === 0,
  })));
  const word = now.word ?? 0;
  const active = Math.max(0, list.findLastIndex(piece => piece.first && piece.from <= word));
  const shown = list.slice(active, active + 3);
  const old = new Map([...$("lines").children].map(e => [e.dataset.id, e]));
  let top = 0;
  shown.forEach((piece, i) => {
    let box = old.get(piece.id);
    const fresh = !box;
    if (fresh) {
      box = make("div", { className: "piece" });
      box.dataset.id = piece.id;
      box.append(...piece.passage.slice(piece.from, piece.to).flatMap((word, n) => {
        const span = make("span", { textContent: word });
        span.onclick = () => press("word", { at: [...piece.at, piece.from + n] });
        return [span, " "];
      }));
      $("lines").append(box);
    }
    old.delete(piece.id);
    clearTimeout(box.leaving);
    box.leaving = 0;
    const height = box.offsetHeight;
    const [y, size, opacity] = i === 0 ? [0, 1, 1] : i === 1 ? [top + 24, 0.68, 0.36] : [top + 62, 0.68, 0];
    const place = y => {
      box.style.transform = `translateY(${y}px) scale(${size})`;
      box.style.opacity = opacity;
      // Only one line of the next piece is shown.
      box.style.clipPath = `inset(-10px -10px ${i ? height - LINE : -10}px)`;
    };
    if (fresh) {
      // New words begin a little lower and faded.
      box.style.transition = "none";
      place(y + 40);
      box.style.opacity = 0;
      box.offsetHeight;
      box.style.transition = "";
    }
    place(y);
    box.classList.toggle("next", i > 0);
    if (i === 0) {
      top = height;
      [...box.children].forEach((span, n) => {
        const kind = piece.from + n < word ? "said" : piece.from + n === word ? "now" : "";
        if (span.className !== kind) span.className = kind;
      });
    }
  });
  // Words that have been spoken leave at the top.
  for (const box of old.values()) {
    if (box.leaving) continue;
    box.style.transform = "translateY(-80px)";
    box.style.opacity = 0;
    box.leaving = setTimeout(() => box.remove(), 800);
  }
}

// ----------------------------------------------------------------- menus

/// Opens a list of choices. Each has text, maybe a second line and a picture, and what to do.
function openMenu(title, place, items) {
  const menu = $("menu");
  menu.style.cssText = place;
  menu.querySelector("h3").textContent = title;
  $("items").replaceChildren(...items.map(item => {
    const row = make("button", { className: "item" + (item.on ? " on" : "") + (item.small ? " tall" : "") });
    if (item.picture) row.append(make("i", {}));
    if (item.picture) row.firstChild.append(picture(item.picture));
    const name = make("span", { textContent: item.text });
    if (item.small) name.append(make("small", { textContent: item.small }));
    row.append(name);
    if (item.on) row.append(picture("tick"));
    row.onclick = () => { closeMenu(); item.run(); };
    return row;
  }));
  $("app").classList.add("choosing");
  $("items").scrollTop = 0;
  const chosen = $("items").querySelector(".on");
  if (chosen) $("items").scrollTop = chosen.offsetTop - $("items").offsetTop - $("items").clientHeight / 2 + chosen.offsetHeight / 2;
}
function closeMenu() { $("app").classList.remove("choosing"); }
$("dim").onclick = closeMenu;

$("who").onclick = () => openMenu("Who\u2019s reading", "left:792px;bottom:174px", book.readers.map(([value, name]) => ({
  text: name, small: value ? "Trained voice" : book.narrator || "Recording", picture: value ? "microphone" : "headphones",
  on: value === now.reader, run: () => press("reader", { value }),
})));
$("speed").onclick = () => openMenu("Speed", "right:72px;bottom:174px;width:420px;max-height:520px", book.speeds.map(([value, name]) => ({
  text: name, on: value === now.speed, run: () => press("speed", { value }),
})));
$("chapters").onclick = () => { if (book) openMenu("Chapters", "right:72px;top:40px", book.chapters.map(([name, ready], number) => ({
  text: name, on: number === now?.chapter, number, ready, run: () => press("chapter", { number }),
})).filter(c => c.ready)); };

// ----------------------------------------------------------------- library

const compare = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }).compare;
const SORTS = { read: "Recent", added: "Recently added", title: "Title", author: "Author", series: "Collections" };
let sort = SORTS[memory.get("sort")] ? memory.get("sort") : "read";

/// The series and number, from the book's details or else from its title.
function seriesOf(b) {
  if (b.series) return [b.series, b.number];
  const found = `${b.title}: ${b.subtitle}`.match(/([^:(]+?),? (?:book|volume|vol\.?|#) ?(\d+(?:\.\d+)?)\b/i);
  return found ? [found[1].trim(), found[2]] : ["", ""];
}
const surname = author => author.includes(",") ? author : author.split(" ").at(-1) + " " + author;

/// The same for each book, now that the others are known.
function seriesAmong(books) {
  // A first book is often just named after its series, with no number.
  const known = new Set(books.map(b => seriesOf(b)[0].toLowerCase()));
  return b => {
    const name = b.title.split(":")[0].trim();
    const found = seriesOf(b);
    return !found[0] && known.has(name.toLowerCase()) ? [name, "1"] : found;
  };
}

/// The same orders as in Talecast.
function sorted(books) {
  const plain = b => b.title.replace(/^(the|an?) /i, "");
  const title = (a, b) => compare(plain(a), plain(b));
  const last = (a, b) => !a - !b || compare(a, b); // blanks go at the end
  const place = seriesAmong(books);
  const series = (a, b) => {
    const [x, y] = [place(a), place(b)];
    return last(x[0], y[0]) || compare(x[1], y[1]) || title(a, b);
  };
  const when = b => library.places[b.name]?.when ?? 0;
  const orders = {
    title, series,
    author: (a, b) => last(a.author && surname(a.author), b.author && surname(b.author)) || series(a, b),
    added: (a, b) => b.added - a.added || series(a, b),
    read: (a, b) => when(b) - when(a) || series(a, b),
  };
  return [...books].sort(orders[sort]);
}

function duration(seconds) {
  const minutes = Math.round(seconds / 60);
  return (minutes >= 60 ? `${Math.floor(minutes / 60)} h ` : "") + `${minutes % 60} min`;
}

/// How long a book is, or how much is left.
function lengthOf(b) {
  const place = library.places[b.name];
  const total = b.recording ? b.seconds : b.letters / 15; // about how fast a voice reads
  if (b.problem) return "Cannot be opened";
  if (library.matching?.running && library.matching.name === b.name) return "Syncing";
  if (b.seconds == null) return library.ready ? "Looking..." : "Not ready yet";
  if (place?.read >= 1) return "Finished";
  if (b.recording) return duration(place ? total - place.time : total) + (place ? " left" : "");
  return b.letters > 1 ? "Estimated " + (total > 5400 ? Math.round(total / 3600) + " h" : duration(total)) : "";
}

/// Splits a series that has the same book read by different people, so each reader has a collection.
function byReader(group) {
  const reader = b => b.narrator.split(/[,;&]/)[0].trim();
  const title = b => b.title.split(/[:([]/)[0].toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const readers = new Map();
  for (const b of group.books.filter(reader)) readers.set(title(b), (readers.get(title(b)) ?? new Set()).add(reader(b)));
  const twice = [...readers.values()].filter(names => names.size > 1);
  const apart = [...new Set(twice.flatMap(names => [...names]))].sort(compare);
  if (!group.name || !apart.length) return [group];
  const parts = apart.map(name => ({ name: group.name, reader: name, books: group.books.filter(b => reader(b) === name) }));
  const rest = group.books.filter(b => !apart.includes(reader(b)));
  return rest.length ? [...parts, { name: group.name, books: rest }] : parts;
}

/// The books of each series side by side under its name, then those that are not in one.
function collections(books, card) {
  const place = seriesAmong(books);
  const groups = [];
  for (const b of books) {
    const [name] = place(b);
    if (!groups.length || compare(groups.at(-1).name, name)) groups.push({ name, books: [] });
    groups.at(-1).books.push(b);
  }
  return groups.flatMap(byReader).map(({ name, reader, books }) => {
    const group = make("section", {}), title = make("h3", { textContent: name ? name + (reader ? ` (${reader})` : "") : groups.length > 1 ? "Other books" : "" }), row = make("div", {});
    title.append(make("small", { textContent: books.length === 1 ? "1 book" : books.length + " books" }));
    row.append(...books.map(card));
    group.append(title, row);
    return group;
  });
}

/// Shows which book is being synced to its text, and how many are done. Talecast before 0.2.1 does not say.
function drawSyncing() {
  const { running, name, done, finished, waiting } = library.matching ?? {};
  $("syncing").hidden = !running;
  if (!running) return;
  const all = finished + 1 + waiting.length;
  const [title, part, total] = $("syncing").querySelectorAll("b, span");
  title.textContent = "Syncing " + (library.books.find(b => b.name === name)?.title ?? "a book");
  part.textContent = Math.floor(done * 100) + "%";
  total.textContent = `${finished} of ${all} done`;
  $("syncing").querySelector("i").style.width = done * 100 + "%";
  $("syncing").querySelector("u").style.width = finished / all * 100 + "%";
}

function drawLibrary() {
  if (!library) return;
  drawSyncing();
  const books = sorted(library.books);
  if (!library.books.some(b => b.name === selected)) {
    selected = [...books].sort((a, b) => (library.places[b.name]?.when ?? 0) - (library.places[a.name]?.when ?? 0))[0]?.name ?? "";
  }
  text("sort", (sort === "series" ? "" : "Sort: ") + SORTS[sort]);
  // Books are only drawn again if something about them has changed.
  const mark = JSON.stringify([library.books, books.map(lengthOf), sort]);
  if ($("books").dataset.mark !== mark) {
    $("books").dataset.mark = mark;
    const card = b => {
      const box = make("button", { className: "book" });
      box.dataset.name = b.name;
      const about = make("p", {});
      about.append(make("span", { textContent: lengthOf(b) }));
      if (b.recording) about.append(picture("headphones"));
      if (b.text) about.append(picture("pages"));
      box.append(b.cover ? make("img", { className: "cover", src: coverOf(b.name), alt: "" }) : make("div", { className: "cover", textContent: b.title }), about);
      box.onclick = () => { selected === b.name ? $("go").click() : select(b.name); };
      return box;
    };
    $("books").replaceChildren(...sort === "series" ? collections(books, card) : books.map(card));
  }
  select(selected);
  showNow();
}

function select(name) {
  selected = name;
  for (const box of $("books").querySelectorAll(".book")) box.classList.toggle("on", box.dataset.name === name);
  const b = library.books.find(b => b.name === name);
  text("chosen", b?.title ?? "No books yet");
  const [series, number] = b ? seriesOf(b) : [];
  const by = b && [b.author, b.narrator && "read by " + b.narrator].filter(Boolean).join(", ");
  text("details", !b ? "Drop audiobooks and ebooks into the Inbox folder on your PC." : b.problem || [series && series + (number ? ", book " + number : ""), by].filter(Boolean).join(". "));
  $("go").hidden = !b || !!b.problem || b.seconds == null;
  const place = library.places[name];
  const playing = book?.name === name && now?.playing;
  $("go").classList.toggle("playing", !!playing);
  $("go").lastChild.textContent = playing ? "Show" : place && place.read < 1 ? "Continue" : "Play";
  dress();
}

$("go").onclick = () => {
  if ($("go").hidden) return;
  if (book?.name === selected && now) {
    if (!now.playing) playOrPause();
    return show("player");
  }
  $("go").lastChild.textContent = "Opening...";
  ask({ do: "open", name: selected });
};
$("sort").onclick = () => openMenu("Sort by", "right:40px;top:40px;width:560px", Object.entries(SORTS).map(([value, name]) => ({
  text: name, on: value === sort,
  run: () => { sort = value; memory.set("sort", value); drawLibrary(); $("books").scrollTop = 0; },
})));
$("toPlayer").onclick = () => show("player");

/// The book in the player, at the top of the library.
function showNow() {
  $("playing").hidden = !book;
  if (!book) return;
  text("nowTitle", book.title);
  $("nowCover").hidden = !book.cover;
  if (book.cover) $("nowCover").src = coverOf(book.name);
}

/// Lets a list be dragged when touches arrive as a mouse, which is how iCUE may send them.
function draggable(list) {
  let from = null, moved = false, speed = 0, last = 0;
  list.addEventListener("pointerdown", event => {
    moved = false;
    speed = 0;
    if (event.pointerType === "mouse") from = { at: event.clientY, scroll: list.scrollTop };
    last = event.clientY;
  });
  addEventListener("pointermove", event => {
    if (!from) return;
    const by = (event.clientY - from.at) / scale;
    if (Math.abs(by) > 12) moved = true;
    if (moved) list.scrollTop = from.scroll - by;
    speed = (event.clientY - last) / scale;
    last = event.clientY;
  });
  const end = () => {
    if (!from) return;
    from = null;
    const glide = () => {
      if (from || Math.abs(speed) < 0.5) return;
      list.scrollTop -= speed;
      speed *= 0.93;
      requestAnimationFrame(glide);
    };
    if (moved) glide();
  };
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
  // Letting go after a drag is not a press.
  list.addEventListener("click", event => { if (moved) event.stopPropagation(); moved = false; }, true);
}
draggable($("books"));
draggable($("items"));

// ----------------------------------------------------------------- waiting

/// The Talecast icon, with a page turning and the sound following it.
const LOOP = 4, TURN = 1.5; // seconds: one page turns in each loop, then the book rests
const bars = [[56, 30], [92, 62], [128, 92], [164, 62], [200, 30]].map(([x, tall], i) => {
  const bar = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  for (const [name, value] of Object.entries({ x: x - 9, width: 18, rx: 9, fill: i === 2 ? "#ffc94d" : "#cfe8dc" })) bar.setAttribute(name, value);
  $("bars").append(bar);
  return { bar, x, tall };
});
function drawWaiting(t) {
  t %= LOOP;
  const k = Math.max(0, Math.min(1, (t - 0.4) / TURN));
  const angle = Math.PI * (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2), side = Math.cos(angle), lift = Math.sin(angle);
  const x = from => (128 + from * side).toFixed(2);
  // The outer edge comes towards you as it turns, so it looks a little taller.
  $("leaf").setAttribute("d", `M${x(5)} 218C${x(32)} ${200 + 9 * lift} ${x(64)} ${194 + 13 * lift} ${x(96)} ${197 + 12 * lift}V${123 - 3 * lift}C${x(64)} ${119 + 4 * lift} ${x(32)} ${125 + 5 * lift} ${x(5)} 143Z`);
  const shade = Math.min(1, lift * 1.6);
  $("leaf").setAttribute("fill", `rgb(${255 - 62 * shade},${253 - 38 * shade},${246 - 48 * shade})`);
  $("leaf").style.display = k > 0 && k < 1 ? "" : "none";
  const at = 128 + 96 * side, turning = Math.sin(Math.PI * k), round = Math.PI * 2 * t / LOOP;
  bars.forEach(({ bar, x, tall }, i) => {
    const quiet = 0.64 + 0.1 * Math.sin(2 * round - i * 0.9) + 0.06 * Math.sin(3 * round + i * 1.7);
    const wave = 0.75 * Math.sqrt(turning) * Math.exp(-(((x - at) / 40) ** 2));
    const height = Math.max(18, Math.min(100, (tall + 6) * (quiet + wave)));
    bar.setAttribute("height", height);
    bar.setAttribute("y", 66 - height / 2);
  });
}
setInterval(() => { if ($("app").dataset.view === "waiting") drawWaiting(performance.now() / 1000); }, 33);

// ----------------------------------------------------------------- size

/// Fills the XL size. A smaller space only says which size to use.
let scale = 1;
function fit() {
  const small = innerWidth / innerHeight < 3;
  scale = small ? innerWidth / 1700 : Math.min(innerWidth / WIDTH, innerHeight / HEIGHT);
  const app = $("app").style;
  app.width = innerWidth / scale + "px";
  app.height = innerHeight / scale + "px";
  app.transform = `scale(${scale})`;
  $("waitTitle").textContent = small ? "Please use the XL size" : "Waiting for Talecast";
  $("waitText").textContent = small ? "Talecast needs the full width." : "Open Talecast on your PC. This screen connects by itself.";
  if (small) {
    if (link) link.onclose = null, link.close(), link = null;
    connected = false;
    show("waiting");
  } else if (!link) connect();
}
addEventListener("resize", fit);
fit();
