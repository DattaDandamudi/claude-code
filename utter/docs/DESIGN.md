# How Utter works

## One meaning, many wordings

`src/ops.rs` lists every construct of the language without a word of any human language. Each `grammar/*.txt` gives those constructs a wording. The same file is used to read and to write, so adding a language means writing one text file; the compiler refuses a grammar that misses a construct.

- **All readings are found.** If two survive with different meanings, the program is rejected and both are shown with parentheses. A fluent guess is the worst failure a language like this can have.
- **Writing is proven.** Every translated sentence is read back. If the plain wording would be misread, parentheses are added.
- **Meaning has a number.** `utter check` prints a hash of the program with all wording removed. Translations have the same hash.
- **Country differences are handled.** `1.000` is refused where it could mean one or one thousand. Devanagari digits and full-width punctuation work. Contractions (`del`, `du`, `zum`) and inflected articles are understood.
- **Safety.** Invisible text-direction characters, which can make a program look different from what it does, are refused. A program cannot reach files or the network.
- **Omissions are pointed out.** In studies most mistakes in natural-language programs are things left unsaid, so the compiler notes things with no count, no shape or no camera.

## Time

60 ticks a second. In a rule "for each" thing, everyone sees the others as they were when the tick began and changes only itself. Changes to shared numbers are added as whole numbers, so the order of threads cannot matter; setting a shared number from many things at once is an error. Names must be introduced before they are used, so nothing can loop forever.

## Speed

Rules become C++ that works on 16 things at a time, compiled by clang. Neighbours are found through a grid rebuilt every tick, and all neighbour questions in a rule share one pass. Fast-math is off and sine, cosine, exponent and logarithm are Utter's own, which is why AVX2 and AVX-512 builds agree to the last bit.

## Pictures

- **Geometry.** Formulas become meshes, meshes become clusters of up to 128 triangles in a hierarchy of detail. Per cluster, the version whose error is under one pixel is drawn. Edges between clusters are locked while simplifying, which is meant to rule out cracks. No automatic test looks for cracks yet; the nearest one compares automatic detail with drawing every triangle.
- **Visibility.** A software rasteriser stores only which triangle covers each pixel; shading happens once per visible pixel. What the last frame hid is tested again, so nothing pops in late.
- **Shadows.** Four nested maps. Still scenery is kept between frames; only tiles touched by moving things are redrawn.
- **Light.** Precomputed sky, 160×90×64 fog cells lit by sun and lamps, lamps sorted into cells, rooms drawn behind windows by formula.

A picture depends only on the program, the time, and the settings. That makes image tests possible and lets many machines render parts of one film.

## Next, in order

1. **GPU backend.** The generated rules are already side-effect free per thing. The CPU must stay the authority for game state, because GPU division and square root are not exact across vendors.
2. **Reuse of samples between frames.** The largest quality gain per millisecond, at the cost of pictures depending on earlier ones, so it should stay optional.
3. **Bounced light and shadowed lamps.**
4. **Characters.** Skeletons and animation. This is where rules stop being enough and recorded data, and so size, comes in.
5. **Rigid bodies**, then **networking**, which exact determinism makes much easier: send inputs, not states.
6. **Native speakers** for every grammar.
