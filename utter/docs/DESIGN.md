# How Utter works

```
sentences ──► tree ──► checks and steps ──► optimizer ──► x86-64 code ─┐
 (8 languages)  │        (types, meaning)                              ├─► one program file
                └──► sentences of any other language     runtime image ─┘
```

| Part | Where | Written in |
|---|---|---|
| Reading and writing sentences | `compiler/syntax/`, `grammar/` | Blood, text |
| From trees to steps | `compiler/lower/` | Blood |
| Optimizer | `compiler/ir/` | Blood |
| Machine code and program file | `compiler/x86/`, `compiler/link/` | Blood |
| What finished programs carry: memory, texts, tables, worlds, meshes | `player/` | Blood |
| Light, materials, sky, film: the steps of a picture | `renderer/` | Utter's own formulas |
| What both sides agree on | `contract/` | Blood |
| Libraries | `lib/` | Utter |

## One meaning, many wordings

`compiler/syntax/ops.blood` lists every construct without a word of any human language. Each `grammar/*.txt` gives those constructs a wording, and the same file is used to read and to write. Adding a language means writing one grammar, the messages, and the phrases of the libraries; the compiler refuses a grammar that misses a construct.

- **All readings are found.** Those that cannot mean anything, such as the square root of a text, are dropped. If two are left that mean different things, the program is refused and both are shown. A fluent guess is the worst failure a language like this can have.
- **Writing is proven.** Every translated sentence is read back. If the plain wording would be misread, parentheses are added.
- **Meaning has a number.** `utter check` prints a hash of the program with all wording removed. Translations have the same hash.
- **Numbers differ by country.** `1.000` is refused where it could mean one or one thousand. Devanagari digits and full-width punctuation work. Contractions (`del`, `du`, `zum`) and inflected articles are understood.
- **Hidden text is refused.** Invisible direction marks can make a program look different from what it does.
- **Omissions are pointed out.** In studies most mistakes in natural-language programs are things left unsaid, so the compiler notes things with no count, no shape or no camera.
- **Messages** are written in English where they arise. A test finds every message in the source and fails if one has no translation.

## The compiler

Your sentences are compiled for each kind of value they are used with. Two kinds of code come out of the same steps:

- **One value at a time, 64-bit**, for everything that runs in order.
- **16 at a time, 32-bit**, for rules for each thing, shapes, colors, light and sound. Conditions become masks, and loops run until the last of the 16 is done. For AVX2 every step is cut into two halves of 8.

The optimizer works on single-assignment form with block parameters. It folds constants, shares repeated work, moves work out of loops, delays work until the path that needs it, copies small calculations into their callers, unfolds small recursive ones once, and keeps numbers in registers until the first call they must outlast. **Every rewrite is exact:** none may change a single bit of a result.

**Loops over lists.** A loop that does the same with every item of some lists of numbers works on 8 items at once, or 4 with AVX2 only. The loop as written stays behind the wide one. The program looks at the lengths and addresses first and takes the wide loop only if nobody could notice a difference; the last items, short lists, missing items and overlaps go through the plain one. Sums stay one at a time, because adding in another order rounds differently.

A calculation that makes a list hands it over instead of copying it. Temporary texts and lists lie in one region that is given back after each statement, so there is no garbage collector and no pause.

The steps of a picture are formulas in `renderer/`. The same optimizer turns them into code for the processor, 8 or 16 pixels at a time, together with the shapes and colors of your program, and can turn them into code for graphics cards.

The player is compiled once, when Utter itself is built. `utter build` puts the new code and its tables behind a copy of it, and the player loads them to fixed addresses when it starts. No linker is needed.

## Safety

- Items, characters and entries that do not exist, endless recursion, and full memory stop the program with a message and the line.
- Nothing else can refer to a list's memory, so a list cannot be used after it is gone.
- A program can open files only if it says so in a sentence, and cannot reach the network at all.

## Time in games

60 ticks a second. In a rule for each thing, everyone sees the others as they were when the tick began and changes only itself. Changes to shared numbers are added as whole numbers, so the order of threads cannot matter; setting a shared number from many things at once is an error.

Neighbours are found through a grid rebuilt every tick, and all neighbour questions in a rule share one pass. Sine, cosine, exponent, logarithm and powers are Utter's own, which is why AVX2 and AVX-512 agree to the last bit.

## Pictures

- **Geometry.** Formulas become meshes, meshes become clusters of up to 128 triangles in a hierarchy of detail. For each cluster, the version whose error is under one pixel is drawn. Edges between clusters are locked while simplifying, and a test checks that every version of a mesh is closed.
- **Visibility.** A software rasterizer stores only which triangle covers each pixel; shading happens once per visible pixel. What the last frame hid is tested again, so nothing pops in late.
- **Shadows.** Four nested maps. Still scenery is kept between frames; only tiles touched by moving things are redrawn.
- **Leaves** become fewer and larger with distance, so that a crown keeps its area.
- **Light.** Precomputed sky with clouds, a grid of places that know the light around them, fog cells lit by sun and lamps, lamps sorted into cells, rooms drawn behind windows by formula.
- **Reuse.** Each picture is made from a smaller one, a part of a pixel aside from the last, and what was gathered before. A still gathers 16 rounds, so it does not depend on how one got there.
- **Fine structure.** Materials add bumps in four sizes, each as steep as the others. The next finer one comes in when a pixel is small enough for it.

A picture depends only on the program, the time and the settings. That makes image tests possible and lets many machines render parts of one film.

## Next, in order

1. **Graphics cards.** The rules are already free of side effects for each thing. The processor must stay the authority for the state of a game, because division and square root on graphics cards are not exact across vendors.
2. **Native speakers** for every grammar.
3. **Finer geometry made while the program runs**, from the same formulas, wherever the eye comes close.
4. **Characters.** Skeletons and animation. This is where rules stop being enough and recorded data, and so size, comes in.
5. **Rigid bodies**, then **networking**, which exact determinism makes much easier: send inputs, not states.
6. **ARM and other systems.**
