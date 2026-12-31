# Utter

A programming language of plain sentences, in English, Spanish, French, German, Portuguese, Hindi, Japanese or Chinese. Its own compiler turns them into one small native program. For games it brings its own renderer: no engine, no asset files and no window. Everything runs headless and comes out as pictures, raw video, sound files and test results.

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

**It cannot build GTA VI in 100 MB, and nothing else can either.** That game needs at least 212 GB, about 2,100 times more, and the best measured asset compression reaches about 5 to 20 times ([sources](docs/RESEARCH.md)). What fits in very little space is anything a rule can describe. The 1.2 km city below is 32 sentences and a 2.6 MB program.

![The city at dusk](docs/pictures/harbor.jpg)
![and at 21:30](docs/pictures/harbor_night.jpg)

More: [coast](docs/pictures/coast.jpg), [flock](docs/pictures/flock.jpg), [shapes and patterns](docs/pictures/gallery.jpg).

## Start

Utter is written in [Blood](https://github.com/anomalyco/blood) and in itself; there is no other language in it. Building it needs Linux on x86-64, Blood 0.0.28, and the Clang that Blood uses:

```
BLOOD_JOBS=2 blood build utter.main -o build/utter --release
BLOOD_JOBS=2 blood build player.main -o build/player --release --lto thin
build/utter pack . -o utter
```

The result, `utter`, is one file that needs only the C library every Linux has. Copy it wherever you like. It makes programs without any other compiler or linker.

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
| Pictures | Shapes from formulas with automatic levels of detail, a town of real houses with shops, trees and street furniture in real measurements, materials with fine structure at every distance, bounced light, clouds, physical sky, soft shadows, fog lit by lamps, puddles, reflections, bloom, film colors. |

## How fast it is

Nothing is "faster than anything", and Utter is not either. These times were taken on a 2.3 GHz Xeon with 4 cores **while other programs were running**, so they show the proportions and not the best that is possible (`bench/`).

| Program | Utter | written by hand in Blood |
|---|---|---|
| nbody: planets | 0.09 s | 0.08 s |
| mandel: fractal | 0.10 s | 0.08 s |
| matrix: 500×500 product | 0.05 s | 0.04 s |
| sieve: primes to 20 million | 0.47 s | 0.46 s |
| calls: Fibonacci of 40 | 0.30 s | 0.44 s |
| words: counting in a table | 2.21 s | 0.43 s |

Texts and tables are the weak spot. Rules for 100,000 things at once, each looking at about 21 neighbors: 26 ms against 60 ms on one thread, 11 ms against 31 ms on four. Utter works on 16 things at a time here; the program in Blood does not.

**Pictures** are drawn by the processor alone. A still of the town at 1600×900 takes 1 to 5 seconds with everything that has to be built first, on the busy machine above. Real time at that size has not been measured on a quiet machine or an i7 yet, so it is not promised here.

## How it is tested

```
blood test compiler        # reading, writing, machine code, program files
blood test player          # memory, texts, tables, worlds, meshes
blood test -k tests.       # finished programs, as a person would use them
```

- Random sentences written and read back in every language with the meaning unchanged.
- Random programs whose results a second way of calculating knows, and random loops over lists, including missing items and one list under two names.
- Every library program, translated into all 8 languages, printing the same results.
- Every program and every output in the guide and the library reference.
- Worlds and pictures that are identical to the last bit for any number of threads and for AVX2 and AVX-512.
- Meshes without holes: whatever a camera chooses, every edge is used once in each direction.
- Mistakes that must be refused, and their messages in all languages.

## What is missing

- **Graphics cards.** Drawing is on the processor only. The drawing steps can be turned into code for graphics cards and gave the same pictures in a simulated one, but they are not connected yet and have never run on a real card or a console.
- **Native review of the languages.** I wrote all grammars, library phrases and messages; no native speaker has checked them. Translated programs keep their meaning but can sound stiff. Command-line help and the descriptions of libraries are in English only.
- **Other systems.** x86-64 Linux with AVX2 only: no Windows, macOS or ARM.
- **Characters.** People with bones, clothes and faces are being made and are not in this version. No speech.
- **Physics.** Things move and push each other by your rules. There are no rigid bodies, joints or vehicles. The cars of the example city do not obey its traffic lights yet and drive through each other at crossings.
- **Light.** Bounced light is an approximation from a coarse grid, and reflections show only what is on screen.
- **Blood is young.** Its version 0.0.28 may change in ways that break this code.
- **Also missing:** networking, saved games, streaming of very large worlds, tilt and roll (things turn only left and right), windows and live input, a debugger, calling other languages, and several cores for ordinary code.
- **Use by others.** Nobody but its author has written programs in Utter yet, and the language server has been tested only with a scripted editor.
