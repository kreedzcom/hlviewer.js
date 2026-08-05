# hlviewer-kz

Fork of [hlviewer.js](https://github.com/skyrim/hlviewer.js) (MIT, Stefan Stojković) with native **KRP** (`.krpz`) replay support for the cs16kz plugin.

Upstream demo: [hlviewer.js live demo](http://skyrim.github.io/hlviewer.js)

## KRPZ replay loading

```javascript
hlv.load('some_file.krpz')           // extension-based (local / static hosting)
hlv.loadKrpzStream('/viewer/replay/stream/<token>')  // opaque URL (no .krpz in path)
hlv.loadKrpzFromBuffer(arrayBuffer)    // prefetched bytes
```

See [docs/KRPZ_Format.md](docs/KRPZ_Format.md) for format details and [NOTICES.md](NOTICES.md) for upstream attribution.

---

# [hlviewer.js](http://skyrim.github.io/hlviewer.js)

HLViewer is a simple to use javascript library for viewing maps  
and playing replays of GoldSrc engine based games entirely in browser.

## Demo ##

You can check out the live demo [here](http://skyrim.github.io/hlviewer.js)

## Screenshot ##

![Screenshot](res/screenshot.jpg)

## Example Usage ##

Download the library from __dist__ directory and include it in your html.
```html
<link rel="stylesheet" href="your/path/to/hlviewer.style">
<script src="your/path/to/hlviewer.min.js"></script>
```
or use a CDN
```html
<link rel="stylesheet" href="https://unpkg.com/hlviewer.js@0.8.3/dist/hlviewer.js.css">
<script src="https://unpkg.com/hlviewer.js@0.8.3/dist/hlviewer.min.js"></script>
```

Create a target element where viewer will later be created.  
Width and height MUST be set.

```html
<div id="hlv-target" style="width:800px; height:600px"></div>
```

This code will initialize the state.

```javascript
var hlv = HLViewer.init('#hlv-target', {
  // paths where files are stored on your server
  paths: {
    base:    '/',
    replays: 'res/replays',
    maps:    'res/maps',
    wads:    'res/wads',
    skies:   'res/skies',
    sounds:  'res/sounds'
  }
})
```

This will load both the replay and the map of that replay (and wad files).

```javascript
hlv.load('some_file.dem')
hlv.load('some_file.krpz') // KZ KRPZ replays from cs16kz
```

See [docs/KRPZ_Format.md](docs/KRPZ_Format.md) for KRPZ replay requirements (footstep sounds on the sounds path, optional `replayCameraMode` config).

This will only load the map (and wad files).

```javascript
hlv.load('some_file.bsp')
```
