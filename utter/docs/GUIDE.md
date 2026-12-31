# The Utter language

Every program on this page is run by the test suite, and what it prints is compared with what is shown here.

- [First steps](#first-steps)
- [Values](#values)
- [Choices and loops](#choices-and-loops)
- [Your own sentences](#your-own-sentences)
- [Lists](#lists)
- [Tables](#tables)
- [Texts](#texts)
- [Input, files and stopping](#input-files-and-stopping)
- [How sentences are read](#how-sentences-are-read)
- [Mistakes](#mistakes)
- [Games](#games)
- [Several files and libraries](#several-files-and-libraries)
- [Other languages](#other-languages)
- [Tools](#tools)
- [Limits](#limits)

## First steps

Put this in `first.utter` and run it with `utter run first.utter`:

```utter
[ A note for people. Utter skips everything in square brackets. ]
Say "Hello!".
Let total be 0.
For each n from 1 to 10:
    Increase total by n.
Say "The sum is " followed by total followed by ".".
```
```text
Hello!
The sum is 55.
```

- A sentence ends with a full stop.
- A line that ends with a colon needs lines below it that begin further to the right. A single action may also follow on the same line: `3 times: say "ho".`
- Capital letters do not matter in names and sentences.
- `utter phrases` lists all 220 sentence forms of the language.

## Values

| Kind | Example |
|---|---|
| number | `12`, `-0.5`, `30 percent`, `90 degrees`, `2 minutes` |
| text | `"Hello"` |
| yes or no | `yes`, `whether 3 is greater than 2` |
| position | `(1, 2, 3)`; also used for directions, speeds, sizes and colors |
| list | `a list of 1, 2 and 3` |
| table | `an empty table from texts to numbers` |

All numbers are 64-bit floating point. Whole numbers are exact up to 9,007,199,254,740,992. A unit turns a number into meters, seconds or radians, so `90 degrees` is 1.5707963….

```utter
There is a number called score that starts at 10.
There is a text called player that starts as "Ann".
Let lives be 3.
score becomes score times 2.
Increase score by 5.
Decrease lives by 1.
Say player followed by ": " followed by score followed by ", lives: " followed by lives.
Let place be (1, 2, 3) plus (0, 10, 0).
Say place.
Say the y of place.
Say the length of (3, 4, 0).
Say 2 to the power of 10.
Say 17 modulo 5.
Say -1 modulo 5.
Say the whole part of -2.5.
Say 0.1 plus 0.2.
Say 3.14159 with 2 decimals.
```
```text
Ann: 25, lives: 2
(1, 12, 3)
12
5
1024
2
4
-3
0.30000000000000004
3.14
```

- `Let … be …` makes a name for the rest of its block. "There is a … called …" makes one that the whole program can use, and it may stand anywhere in the file.
- A name keeps its kind: a number cannot become a text.
- `modulo` takes the sign of the divisor, and `the whole part` rounds down.
- Dividing by zero gives infinity, as usual for floating point.

## Choices and loops

```utter
For each n from 1 to 15:
    If n modulo 15 is 0:
        Say "both".
    Otherwise, if n modulo 5 is 0:
        Say "five".
    Otherwise, if n is greater than 12, say n.
Let left be 40.
As long as left is greater than 1:
    left becomes the whole part of (left divided by 2).
    If left is 5, go on with the next round.
    Say left.
2 times: say "ho".
For each n from 10 down to 1:
    If n is less than 8, leave the loop.
    Say n.
For each n from 0 to 30 in steps of 15: say n.
Say either, when left is 1, "done" or else "not yet".
```
```text
five
five
13
14
both
20
10
2
1
ho
ho
10
9
8
0
15
30
done
```

Counting needs whole numbers. Conditions compare with `is`, `is not`, `is greater than`, `is less than`, `is at least`, `is at most` and `is between … and …`. They join with `and` and `or`, and turn around with `it is not true that …`.

## Your own sentences

There are three kinds. Names in parentheses stand for what is filled in.

```utter
[ A calculation that is one formula ]
To find "(x) squared", use x times x.
[ A calculation in steps. It ends at its first answer. ]
To find "the factorial of (n)":
    If n is at most 1, the answer is 1.
    The answer is n times the factorial of (n minus 1).
[ A decision ]
To decide whether "(n) is even", check whether n modulo 2 is 0.
[ An action ]
To "greet (name) (count) times":
    count times: say "Hello " followed by name.
[ A calculation that makes a list ]
To find "the halvings of (n)":
    Let steps be a list of n.
    As long as n is greater than 1:
        n becomes the whole part of (n divided by 2).
        Add n to steps.
    The answer is steps.

Say 7 squared plus 1.
Say the factorial of 10.
If 10 is even, say "10 is even".
Greet "Ann" 2 times.
Say the halvings of 20.
```
```text
50
3628800
10 is even
Hello Ann
Hello Ann
(20, 10, 5, 2, 1)
```

- Your sentence works with any kind of value that makes sense in it. Utter compiles a version for each kind it is used with.
- Numbers, texts and positions are handed over as copies. A list or table is handed over itself, so an action can change it.
- A sentence may use itself. One that never ends is stopped with a message, not a crash.

## Lists

Items are numbered from 1.

```utter
This program uses the library "lists".
Let xs be a list of 5, 3, 9 and 1.
Add 7 to xs.
Say xs.
Say item 2 of xs.
Say the last item of xs.
Say the length of xs.
Item 2 of xs becomes 30.
Remove item 1 of xs.
Insert 100 at place 1 of xs.
Say xs.
Say xs in order.
Say xs in reverse.
If xs contains 9, say "nine is at place " followed by the place of 9 in xs.
For each x in xs: say x times 2.
Let ys be xs.
Empty xs.
Say the length of xs followed by " and " followed by the length of ys.
Let rows be an empty list of lists of numbers.
Add a list of 1 and 2 to rows.
Add a list of 3 to rows.
Say item 2 of item 1 of rows.
Say the numbers from 1 to 4.
```
```text
(5, 3, 9, 1, 7)
3
7
5
(100, 30, 9, 1, 7)
(1, 7, 9, 30, 100)
(7, 1, 9, 30, 100)
nine is at place 3
200
60
18
2
14
0 and 5
2
(1, 2, 3, 4)
```

- `Let ys be xs` makes a copy. Two names never stand for the same list.
- `For each … in …` goes over the items that are there when the loop begins, even if the loop changes the list.
- Using an item that does not exist ends the program with a message that names the line.

## Tables

```utter
Let ages be an empty table from texts to numbers.
The entry for "Ann" in ages becomes 31.
The entry for "Bob" in ages becomes 25.
The entry for "Ann" in ages increases by 1.
Say ages.
Say the entry for "Cid" in ages, or 0 if there is none.
If ages has an entry for "Bob", remove the entry for "Bob" from ages.
Add 1 to the entry for "Ann" in ages.
For each name in ages: say name followed by " is " followed by the entry for name in ages.
Say the keys of ages.
```
```text
(Ann: 32, Bob: 25)
0
Ann is 33
(Ann)
```

Keys are numbers, positions, texts or yes/no. A table keeps the order in which its entries were added.

## Texts

Texts are Unicode. Places in them count characters, not bytes.

```utter
This program uses the library "texts".
Let line be "  naïve café ☕ ".
Let clean be line without spaces around it.
Say the length of clean.
Say character 3 of clean.
Say the part of clean from 1 to 5.
Say clean in capital letters.
Say the place of "café" in clean.
Say clean with "naïve" replaced by "small".
Say "a,b,,c" split at ",".
Say the items of (a list of "x", "y" and "z") joined by " + ".
If "12.5" can be read as a number, say the number written in "12.5" plus 1.
Say "7" pushed right to 4 followed by "|".
Say the words of "to be or not".
```
```text
12
ï
naïve
NAÏVE CAFÉ ☕
7
small café ☕
(a, b, , c)
x + y + z
13.5
   7|
(to, be, or, not)
```

- `followed by` joins texts and turns other values into text by itself.
- A text may go over several lines. To put `"` into a text, use another pair of quotation marks around it: `“She said "yes".”`. `« »`, `„ “` and `「 」` work too. `a new line` is the text that ends a line.

## Input, files and stopping

```utter
This program may read files.
This program may write files.
Let sum be 0.
As long as there is more input:
    Let line be the next line of input.
    If line can be read as a number, increase sum by the number written in line.
Say sum.
Write "one" to the file "notes.txt".
Add ", two" to the file "notes.txt".
Say the text of the file "notes.txt".
If the file "missing.txt" exists, say "found", otherwise say "not there".
Say the words given to the program.
Make sure that sum is at least 0.
End the program.
```
```text
42
one, two
not there
(first, second)
```

- Without "This program may read files" or "… may write files", a program cannot open files. No program can use the network or start other programs.
- `Stop the program because "…"` prints the reason and ends with exit code 1. `End the program` ends with exit code 0.
- Words on the command line come after `--`: `utter run notes.utter -- first second`.

## How sentences are read

**One meaning, or a mistake.** Utter looks for every way to read a sentence. If two readings mean different things, it shows both and stops. Parentheses settle it:

```mistake
Let age be 20.
Let member be yes.
If it is not true that age is less than 18 and member is true, say "welcome".
```
```text
program.utter:3: This sentence has more than one meaning. Add parentheses to choose one.
  It could mean:
    • If (it is not true that ((age is less than 18) and (member is true))), say "welcome".
    • If ((it is not true that (age is less than 18)) and (member is true)), say "welcome".
```

- `times` and `divided by` bind closer than `plus` and `minus`. Both go from left to right.
- A phrase that follows a value belongs to the one right before it: `pi divided by 6 in degrees` is `pi divided by (6 in degrees)`. Write `(pi divided by 6) in degrees` for the other.
- Parts of a sentence are worked out in the order in which they are written.
- `either, when …, … or else …` reaches as far as it can. Put it in parentheses to end it earlier.
- `utter explain FILE` prints the program with every step in parentheses, so you can see how it was read.

## Mistakes

Mistakes are found before the program runs whenever that is possible, and are explained in the program's own language with the file and the line:

```mistake
Let age be 30.
Say agge plus 1.
```
```text
program.utter:2: I do not understand this sentence.
    Say ⟦?⟧ agge plus 1
  I understood it up to the mark. Next I expected one of:
    0…9 · a · age · an · character · either · item · its · minus · no · pi · the · whether · yes
```

```mistake
Sea edad igual a 30.
Edad pasa a ser "treinta".
```
```text
program.utter:2: esto contiene un número, así que no puede pasar a ser un texto: "treinta"
```

What can only be noticed while running stops the program with exit code 1 and a message such as `there is no item 7; the items are numbered 1 to 5`.

## Games

A game is a world of things with rules, a look, and a camera. This is a whole one:

```utter
This game is called "Fountain".
The seed is 5.
The time of day is 18:30.
There is fog with a visibility of 500 meters.
The height of the ground is 2 times the noise at (the point divided by 30).
The color of the ground is (0.1, 0.13, 0.06).

A drop is a kind of thing.
There are 500 drops.
Each drop has a speed that starts at a random number between 6 and 9.
At the start, for each drop:
    Its position becomes (0, 1, 0).
    Its velocity becomes (a random number between -2 and 2, its speed, a random number between -2 and 2).

Every tick, for each drop:
    It moves by its velocity per second.
    Its velocity increases by (0, -9.81, 0) per second.
    If the y of its position is less than 0:
        Its position becomes (0, 1, 0).
        Its velocity becomes (a random number between -2 and 2, its speed, a random number between -2 and 2).

A drop is at most 0.3 meters big.
The shape of a drop is a ball of radius 0.12.
The color of a drop is (0.3, 0.5, 0.9).
The roughness of a drop is 0.1.

The camera is at (0, 4, -14) and looks at (0, 3, 0).
The bloom is 0.6.
The sound is the sine of (the time times 440 times 2 times pi) times 0.1.

After 5 seconds, it must be true that the highest speed of all drops is at most 9.
It must always be true that the number of all drops is 500.
The game must fit in 2 megabytes.
```

```
utter run  fountain.utter -- --at 3 --out fountain.png
utter test fountain.utter
```

**World.** x points right, y up, z forward; one unit is a meter. `There is a city 1200 meters wide with buildings up to 170 meters tall` builds one from the seed. There are also sentences for water, clouds, fog, wet streets, exposure and bloom.

**Things.** Every kind has a position, a velocity and a heading. `Each drop has a …` adds more. A thing is `it`; its properties are `its …`. Things are numbered from 1.

**Rules.** There are 60 ticks a second. In a rule for each thing, everyone sees the others as they were when the tick began and changes only itself. That is why the result is the same with any number of processor cores. Things may add to a shared number, but not set it.

**Neighbours.** `the number of ants within 3 meters`, `the average velocity of birds within 5 meters`, `the position of the nearest car within 14 meters`, `the push from birds within 5 meters`. All questions about the same kind in one rule share one search.

**Looks.** A shape is a formula. It is made from `a ball of radius …`, `a box of size …` and `a cylinder of …`. Shapes are combined with `joined with`, `cut by`, `overlapped with` and `a smooth union of … and … by …`, and placed with `moved by`, `turned by`, `scaled by`, `mirrored along` and `repeated every`. The library "shapes" has more. `the point` is the place being asked about, so colors, roughness and glow can differ from place to place. Say how large a thing can be with `is at most … big`.

**Models.** A kind can be made of parts: `A person has a part called jacket.` Shape, color, roughness, metalness and glow are then said for each part (`The shape of the jacket of a person is …`); what is said about the whole kind holds for parts that say nothing themselves. `The material of the jacket of a person is cloth` takes one of these words: plain, skin, cloth, leather, hair, eye, paint, glass, metal, leaf, wood, stone, rubber, water. `The finest detail of the jacket of a person is 2 millimeters` says how small the smallest fold is. Shapes are written for the model at rest: feet at height 0, looking along z.

*Variants.* `A person comes in 12 variants.` In shapes, looks, bones and growth `the variant` counts from 0, so that people differ. Each thing has `its variant`, which rules may change.

*Bones.* `A person has a bone called left shin from (0.1, 0.5, 0) to (0.1, 0.08, 0) that hangs on the left thigh.` Formulas move them: `The left shin of a person is turned by (…, 0, 0) degrees`, `The pelvis of a person is shifted by (0, …, 0)`. Skin follows the bones near it; `The hair of a person follows the head` ties a whole part to one bone.

*Growth.* `The hair of a person grows on its skin where …, in the direction …, … centimeters long and … millimeters wide, with 120 strands to a square centimeter.` There `the point` is the place on the strand, `the surface direction` that of the skin at its root, `the way along` goes from 0 at the root to 1 at the tip, and `the strand` is a random number from 0 to 1 that belongs to the strand. `examples/models.utter` has all of this in one small plant.

**Lights.** `Each firefly shines with color (1, 0.8, 0.2) as far as 6 meters.`

**Input.** `the key "W" is held`. There is no window, so keys come from a recorded file (`--keys`), with lines like `0.5 + W`.

**Checks.** `After … it must be true that …`, `It must always be true that …`, `The game must fit in …` and `A frame must take less than …` are run by `utter test`.

**Output.** Run a built game with `--help` to see its options: one picture or many, raw video on standard output, a sound file, timings, or a number that stands for the state of the world.

## Several files and libraries

```
This program continues in the file "enemies.utter".
This program uses the library "statistics".
```

Files are looked up from the folder of the file that names them, and may each be in a different human language. The 17 libraries are described in [LIBRARIES.md](LIBRARIES.md); `utter libraries NAME --to ja` prints one in Japanese.

## Other languages

The same program can be written in English, Spanish, French, German, Portuguese, Hindi, Japanese or Chinese, and `utter translate FILE --to LANG` turns one into another. The language of a file is recognized by itself.

```utter
Para hallar "el doble de (x)", usa x por 2.
Sea lista igual a una lista de 1,5, 2 y 10.
Para cada x en lista: di el doble de x.
```
```text
3
4
20
```

```utter
「(x)の二乗」を求めるには、xかけるxを使う。
1から3までの各nについて：nの二乗と言う。
```
```text
1
4
9
```

- Names that you invent are kept in a translation, not translated. Phrases from the libraries are translated.
- Numbers follow the habits of each language: `1.5` in English, `1,5` in Spanish, French, German and Portuguese. Where the comma is taken, a semicolon separates the parts of a position. Hindi digits are understood.
- `utter check FILE` prints a number that stands for the meaning. A translation has the same number.

## Tools

| Command | What it does |
|---|---|
| `utter new NAME [--game] [--to LANG]` | begins a project |
| `utter run FILE [-- OPTIONS]` | builds and runs |
| `utter build FILE -o NAME` | makes a program |
| `utter test FILE` | runs the checks and budgets of a program |
| `utter check FILE` | reports mistakes only |
| `utter format FILE` | lays the text out evenly; the meaning stays the same |
| `utter explain FILE` | reads the program back with every step in parentheses |
| `utter translate FILE --to LANG` | the same program in another language |
| `utter phrases --to LANG` | every sentence form of a language |
| `utter libraries [NAME] [--to LANG]` | the libraries, or one of them |
| `utter serve` | answers an editor |

`utter build` makes a program for any x86-64 processor with AVX2. It contains the code twice, once with AVX2 and once with AVX-512, and picks when it starts. `--cpu native`, `v3` or `v4` keeps one of them, which halves the size. `run` and `test` use `native`.

`utter serve` speaks the Language Server Protocol over standard input and output: mistakes while typing, suggestions, explanations of a sentence, jumping to where a name comes from, an outline, and formatting. Set it as the server command for `.utter` files in an editor that supports language servers.

## Limits

- Programs run on x86-64 Linux with AVX2 (Intel since 2013, AMD since 2015).
- Ordinary code runs on one processor core. Rules for each thing, neighbours, and drawing use all of them.
- Lists can hold lists up to 9 levels deep.
- There is no network access, no way to start other programs, and no way to call code written in other languages.
