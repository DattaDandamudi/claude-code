# Utter

A programming language for 3D games in which the program is plain sentences, in English, Spanish, French, German, Portuguese, Hindi, Japanese or Chinese. It compiles to one small native program with its own renderer. There is no engine, no asset files and no window: everything runs headless and comes out as pictures, raw video frames, sound files and test results.

```
A firefly is a kind of thing.
There are 400 fireflies.
Every tick, for each firefly: it moves by its direction times its pace per second.
Each firefly shines with color (1, 0.8, 0.2) as far as 6 meters.
```

This is a working first version, not a finished product. **It cannot build GTA VI in 100 MB, and neither can anything else**: that game needs at least 212 GB, about 2,100 times more, and the best measured asset compression reaches about 5 to 20 times ([sources](docs/RESEARCH.md)). What fits in very little space is anything a rule can describe. The 1.2 km city in `examples/harbor.utter` is 32 sentences and a 0.33 MB program.

![The same city at dusk](docs/pictures/harbor.jpg)
![and at 21:30](docs/pictures/harbor_night.jpg)

More: [coast](docs/pictures/coast.jpg), [flock](docs/pictures/flock.jpg).

## Use it

Needs Linux on x86-64, Rust, `clang++` 18 or later, and `lld`.

```
cargo build --release
./target/release/utter run  examples/harbor.utter -- --out city.png
./target/release/utter test examples/flock.utter
./target/release/utter translate examples/harbor.utter --to ja
./target/release/utter explain examples/harbor.utter      # every step in parentheses
./target/release/utter phrases --to hi                    # every sentence form in Hindi
```

A built program has its own options (`--help`): picture size and quality, `--frames`, `--stream` for piping video to ffmpeg, `--keys` for recorded input, `--sound`, `--test`, `--bench`, `--hash`.

## What it does today

| Area | Included |
|---|---|
| Language | About 110 sentence and phrase forms in each of 8 languages. A sentence with two meanings is an error that shows both, never a guess. |
| Behaviour | Rules for each thing, neighbour queries, shared numbers, functions, key input, checks at a time or on every tick. |
| Geometry | Shapes from formulas, turned into meshes with Nanite-style automatic detail and occlusion culling. |
| World | Cities, palms, street lamps, terrain, water, all from the seed and your formulas. |
| Light | Physical sky and sun by time of day, soft shadows, volumetric fog lit by lamps, wet streets, screen-space reflections, bloom, filmic tone mapping. |

## Measured

On 4 cores of a 2.3 GHz Xeon, no GPU, 1280×720, one sample per pixel. Reproduce with `--bench` and `bench/run.sh`.

| Scene | Triangles placed | Drawn | Frame |
|---|---|---|---|
| City at dusk, 600 cars, 259 lamps | 79,273,770 | 163,515 | 85 ms |
| Coast | 1,224,748 | about 50,000 | 68 ms |
| Flock, 4,000 birds | 143,081,024 | about 70,000 | 54 ms |

That is 12 to 19 pictures a second: **not real time.** Real time at this quality needs a GPU backend, which does not exist yet.

Rules run faster than hand-written plain C++ with the same algorithm and threads (each thing looks at about 21 neighbours):

| Things | C++ | Utter | |
|---|---|---|---|
| 10,000 | 1.28 ms | 0.54 ms | 2.4× |
| 100,000 | 16.9 ms | 5.9 ms | 2.9× |
| 1,000,000 | 213 ms | 98 ms | 2.2× |

The smallest size varies most between runs (2.4× and 2.8× in two). Expert C++ with hand-written vector instructions would probably close that gap (not measured); Utter's advantage is that you never write it. Reading and checking the city program takes 0.2 ms and compiling it about 0.45 s.

## Tested

`cargo test --release` (under a minute on 4 cores) covers:

- 8,000 random sentences written and read back in every language with the meaning unchanged.
- The same game written by hand in all 8 languages reaches the same world state.
- World and pictures are bit-identical for any number of threads, for AVX2 and AVX-512 builds, and whatever frames came before.
- Arithmetic, neighbour counts, input, sound, size and time budgets, and mistakes that must be refused.

## Not there yet

- **GPU.** Drawing is on the CPU only. Nothing here has run on a graphics card or a console.
- **Native review of the languages.** I wrote all the grammars; no native speaker has checked them. Machine-translated programs are correct but can sound stiff, and names you invent are not translated. Errors about meaning, as opposed to wording, are in English only.
- **Characters.** No skeletons, animation, faces or speech.
- **Physics.** Things move and push each other by your rules; there are no rigid bodies, joints or vehicles. In the example city there are no traffic lights, so about 8 of the 600 cars are driving through another at any moment.
- **Light.** No bounced light beyond an approximation, lamps cast no shadows, and reflections show only what is on screen.
- **Also missing:** networking, saved games, streaming of very large worlds, tilt and roll (things turn only left and right), windows and live input, ARM (untested).

[How it works](docs/DESIGN.md) · [Research and sources](docs/RESEARCH.md)
