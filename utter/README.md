# Utter

A programming language of plain sentences, in English, Spanish, French, German, Portuguese, Hindi, Japanese or Chinese. Its own compiler turns them into one small native program in a few milliseconds. For games it brings its own renderer: no engine, no asset files and no window. Everything runs headless and comes out as pictures, raw video, sound files and test results.

```utter
To find "the shortest of (words)":
    Let best be item 1 of words.
    For each word in words:
        If the length of word is less than the length of best, best becomes word.
    The answer is best.

Say the shortest of (a list of "engine", "sky" and "harbor").
```
```text
sky
```

```
A firefly is a kind of thing.
There are 400 fireflies.
Every tick, for each firefly: it moves by its direction times its pace per second.
Each firefly shines with color (1, 0.8, 0.2) as far as 6 meters.
```

**It cannot build GTA VI in 100 MB, and nothing else can either.** That game needs at least 212 GB, about 2,100 times more, and the best measured asset compression reaches about 5 to 20 times ([sources](docs/RESEARCH.md)). What fits in very little space is anything a rule can describe. The 1.2 km city below is 32 sentences and a 1.1 MB program.

![The city at dusk](docs/pictures/harbor.jpg)
![and at 21:30](docs/pictures/harbor_night.jpg)

More: [coast](docs/pictures/coast.jpg), [flock](docs/pictures/flock.jpg), [shapes and patterns](docs/pictures/gallery.jpg).

## Start

Building Utter itself needs Linux on x86-64, Rust, `clang++` 18 or later, and `lld`:

```
cargo build --release
```

The result, `target/release/utter`, is one file that needs only the C library every Linux has. Copy it wherever you like. It makes programs without any other compiler or linker, and those programs need nothing at all.

```
utter new hello                                   # a first program in a new folder
utter run hello/hello.utter
utter run  examples/harbor.utter -- --out city.png
utter test examples/flock.utter                   # run a game's own checks
utter translate examples/harbor.utter --to ja     # the same program in Japanese
```

**[The language](docs/GUIDE.md)** · **[The libraries](docs/LIBRARIES.md)** · [How it works](docs/DESIGN.md) · [Research and sources](docs/RESEARCH.md)

## What it does

| Area | Included |
|---|---|
| Language | 220 sentence forms in each of 8 languages. A sentence with two meanings is an error that shows both, never a guess. Mistakes are explained in the language of the program. |
| General programming | Numbers, texts, positions, lists, tables, your own sentences, recursion, files, input. 17 libraries, from statistics and dates to JSON, matrices and path finding. |
| Compiler | Its own optimizer, x86-64 code for AVX2 and AVX-512, and program writer. No LLVM. |
| Tools | Formatter, translator, project starter, and a language server for editors. |
| Game rules | Rules for each thing on all processor cores, neighbour questions, key input, checks at a time or on every tick, budgets for size and frame time. |
| Pictures | Shapes from formulas with Nanite-style automatic detail, a city generator, terrain, water, physical sky, soft shadows, volumetric fog lit by lamps, wet streets, screen-space reflections, bloom, filmic tones. |

## How fast it is

Measured on a 2.3 GHz Xeon with 4 cores. Nothing is "faster than anything", and Utter is not either: it is ahead of C++ in some programs and behind in others.

**Six ordinary programs**, side by side in one run (best of 5, Python once; `bench/general/run.py`). C++ is clang 18 with `-O3 -march=native`; Go 1.27.5, Node 22.

| Program | Utter | C++ | Go | JavaScript | Python |
|---|---|---|---|---|---|
| nbody: planets | 0.10 s | 0.07 s | 0.09 s | 0.79 s | 6.69 s |
| mandel: fractal | 0.10 s | 0.09 s | 0.09 s | 0.12 s | 2.98 s |
| matrix: 500×500 product | 0.04 s | 0.03 s | 0.08 s | 0.21 s | 4.54 s |
| sieve: primes to 20 million | 0.52 s | 0.53 s | 0.49 s | 0.61 s | 2.42 s |
| calls: Fibonacci of 40 | 0.28 s | 0.40 s | 0.39 s | 0.79 s | 8.71 s |
| words: counting in a table | 1.03 s | 1.57 s | 1.56 s | 1.47 s | 2.34 s |

`words` varies a lot between runs (0.86 to 1.51 s in Utter, 0.79 to 1.83 s in C++), and `sieve` depends on memory too, so treat both as ties. Utter checks every item number; the C++ here does not.

**Rules for many things at once**, against plain C++ with the same algorithm and threads. Each thing looks at about 21 neighbours (`bench/run.sh`).

| Things | Threads | C++ | Utter | |
|---|---|---|---|---|
| 10,000 | 1 | 4.07 ms | 1.05 ms | 3.9× |
| 10,000 | 4 | 1.56 ms | 0.43 ms | 3.6× |
| 100,000 | 1 | 52.2 ms | 19.1 ms | 2.7× |
| 100,000 | 4 | 21.3 ms | 7.4 ms | 2.9× |
| 1,000,000 | 4 | 294 ms | 123 ms | 2.4× |

Utter works on 16 things at a time here; the C++ does not. C++ written by an expert with vector instructions would probably close the gap (not measured).

**Pictures**, without a graphics card, 1280×720, one sample per pixel, 4 threads (`--bench`):

| Scene | Triangles placed | Drawn | Frame |
|---|---|---|---|
| City, 600 cars, 259 lamps | 79,273,770 | 163,507 | 85 to 115 ms |
| Coast | 1,224,748 | about 50,000 | 67 to 85 ms |
| Flock, 4,000 birds | 143,081,024 | about 69,000 | 53 to 66 ms |

That is 9 to 19 pictures a second: **not real time.** Real time at this quality needs a graphics card, and Utter cannot use one yet.

**Compiling** the city program takes about 3 ms, from text to finished file.

## How it is tested

`cargo test --release` takes about a minute on 4 cores and covers:

- Random sentences written and read back in every language with the meaning unchanged.
- Random programs against the same programs in Python, and random loops over lists, including missing items and one list under two names.
- Compiled code against clang on random code, and every instruction form against a disassembler.
- Every library program, translated into all 8 languages, printing the same results.
- Every program and every output in the guide and the library reference.
- Worlds and pictures that are identical to the last bit for any number of threads and for AVX2 and AVX-512.
- Meshes without holes in every level of detail.
- Mistakes that must be refused, and their messages in all languages.

## What is missing

- **Graphics cards.** Drawing is on the processor only. Nothing has run on a graphics card or a console.
- **Native review of the languages.** I wrote all grammars, library phrases and messages; no native speaker has checked them. Translated programs keep their meaning but can sound stiff. Command-line help and the descriptions of libraries are in English only.
- **Other systems.** x86-64 Linux with AVX2 only: no Windows, macOS or ARM.
- **Characters.** No skeletons, animation, faces or speech.
- **Physics.** Things move and push each other by your rules. There are no rigid bodies, joints or vehicles. The example city has no traffic lights, so cars drive through each other at crossings.
- **Light.** Bounced light is an approximation, lamps cast no shadows, and reflections show only what is on screen.
- **Also missing:** networking, saved games, streaming of very large worlds, tilt and roll (things turn only left and right), windows and live input, a debugger, calling other languages, and several cores for ordinary code.
- **Use by others.** Nobody but its author has written programs in Utter yet, and the language server has been tested only with a scripted editor.
