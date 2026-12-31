# The libraries

All 17 are written in Utter itself, in `lib/`, and are part of the compiler. Every phrase exists in all 8 languages: `utter libraries lists --to hi` prints them in Hindi.

Parentheses mark what you fill in. The examples are run by the test suite.

| Library | What it is for |
|---|---|
| [mathematics](#mathematics) | Rounding, whole numbers, powers and angles. Angles are in radians, as everywhere in Utter; "30 degrees" converts. |
| [statistics](#statistics) | What lists of numbers have to say. |
| [lists](#lists) | Working with lists of anything. |
| [texts](#texts) | Reading, cutting and laying out texts. |
| [chance](#chance) | Randomness. The same seed gives the same results on every machine. |
| [easing](#easing) | Movement with character. Each takes a share of the way from 0 to 1 and gives the share to show. |
| [geometry](#geometry) | Directions, distances and places in space. |
| [shapes](#shapes) | More shapes. Like a ball or a box they are centered on their thing; use "moved by", "turned by" and so on to place them. |
| [colors](#colors) | Colors are red, green and blue from 0 to 1, as amounts of light. |
| [patterns](#patterns) | Patterns for ground, colors and shapes, worked out at any place instead of stored in pictures. |
| [motion](#motion) | Forces, throws, turning and steering. |
| [music](#music) | Tones, envelopes and beats for "the sound is …". Everything lies between -1 and 1. |
| [grids](#grids) | Maps made of lines of text, such as "#..#": every character is a place, and "#" is a wall. A place is (column, row, 0), counted from 1. |
| [data](#data) | Tables, settings and JSON as texts. |
| [dates](#dates) | Days, months and clocks. A date is (year, month, day); days are counted from the first of January 1970, which is day 0. |
| [codes](#codes) | Bytes, checksums and base 64. |
| [matrices](#matrices) | Tables of numbers as lists of rows, equations, polynomials and spectra. |

## mathematics

```utter
This program uses the library "mathematics".
Say 2.5 rounded. Say 7.32 rounded to a multiple of 0.25.
Say 12 kept between 0 and 10.
Say the greatest common divisor of 84 and 36.
Say the prime factors of 360.
Say (pi divided by 6) in degrees.
If 97 is a prime number, say "97 is prime".
```
```text
3
7.25
10
12
(2, 2, 2, 3, 3, 5)
29.999999999999996
97 is prime
```

```phrases
(x) rounded
(x) rounded up
(x) rounded to a multiple of (step)
(x) kept between (low) and (high)
the sign of (x)
the share of (x) on the way from (low) to (high)
(x) carried from (low), (high) to (new low), (new high)
the cube root of (x)
the logarithm of (x) to the base (base)
the tangent of (angle)
the arctangent of (x)
the arcsine of (x)
the arccosine of (x)
the hyperbolic sine of (x)
the hyperbolic cosine of (x)
(angle) in degrees
the greatest common divisor of (m) and (n)
the least common multiple of (m) and (n)
the factorial of (n)
the number of ways to choose (k) from (n)
the prime factors of (n)
the prime numbers up to (n)

(n) is whole
(n) is even
(n) is odd
(n) is divisible by (d)
(n) is a prime number
```

## statistics

```utter
This program uses the library "statistics".
Let xs be a list of 2, 4, 4, 4, 5, 5, 7 and 9.
Say the mean of xs. Say the median of xs. Say the standard deviation of xs.
Say the running sums of xs.
Say the slope of the line through (a list of 1, 2 and 3) and (a list of 2, 4 and 6).
```
```text
5
4.5
2
(2, 6, 10, 14, 19, 24, 31, 40)
2
```

```phrases
the sum of (numbers)
the mean of (numbers)
the largest of (numbers)
the smallest of (numbers)
the quantile (share) of (numbers)
the median of (numbers)
the variance of (numbers)
the standard deviation of (numbers)
the correlation between (xs) and (ys)
the slope of the line through (xs) and (ys)
the height at zero of the line through (xs) and (ys)
the running sums of (numbers)
the moving means of (numbers) over (count)
```

## lists

```utter
This program uses the library "lists".
Let xs be a list of 3, 1, 3 and 2.
Say xs without repeats.
Say the first 2 of xs.
Say xs in groups of 3.
Say how often 3 is among xs.
Swap places 1 and 2 of xs. Say xs.
```
```text
(3, 1, 2)
(3, 1)
((3, 1, 3), (2))
2
(1, 3, 3, 2)
```

```phrases
the numbers from (low) to (high)
a list with (count) times (value)
the first (count) of (items)
the last (count) of (items)
(items) without repeats
how often (value) is among (items)
the places of (value) among (items)
the items shared by (left) and (right)
the items of (left) missing in (right)
(items) in groups of (count)
all items of (lists)
(items) turned by (count) places
the place for (value) in the ordered (items)

swap places (one) and (other) of (items)
```

## texts

```utter
This program uses the library "texts".
Say the words of "to be or not to be".
Say "=" repeated 10 times.
Say 255 written in base 16.
Say "key=value" before "=".
Say the number of changes from "kitten" to "sitting".
If "utter.txt" ends with ".txt", say "a text file".
```
```text
(to, be, or, not, to, be)
==========
ff
key
3
a text file
```

```phrases
(text) repeated (count) times
(text) filled up to (width)
(text) pushed right to (width)
(text) centered in (width)
the words of (text)
the lines of (text)
how often (piece) occurs in (text)
(text) before (mark)
(text) after (mark)
(text) with a capital at the start
(number) written in base (base)
the number (text) in base (base)
(text) wrapped at (width)
the number of changes from (first) to (second)

(text) starts with (start)
(text) ends with (end)
```

## chance

```utter
This program uses the library "chance".
The seed is 4.
Let xs be a list of 1, 2, 3, 4 and 5.
Say a roll of a die with 6 sides.
Say xs in random order.
Say one of xs.
If a chance of 30 percent comes true, say "lucky", otherwise say "not this time".
```
```text
1
(2, 3, 4, 1, 5)
5
not this time
```

```phrases
a roll of a die with (sides) sides
a normal random number around (middle) with spread (spread)
a random direction in the plane
a random direction
a random place in a ball of radius (radius)
one of (items)
(items) in random order
a place drawn by the weights (weights)

a chance of (share) comes true
```

## easing

```utter
This program uses the library "easing".
For each i from 0 to 4:
    Let t be i divided by 4.
    Say t easing in and out followed by "  " followed by t bouncing.
```
```text
0  0
0.15625  0.47265625
0.5  0.765625
0.84375  0.97265625
1  1
```

```phrases
(t) easing in
(t) easing out
(t) easing in and out
(t) easing very softly
(t) pulling back first
(t) overshooting
(t) springing
(t) there and back
(t) bouncing
```

## geometry

```utter
This program uses the library "geometry".
Say the dot product of (1, 2, 3) and (4, 5, 6).
Say the cross product of (1, 0, 0) and (0, 1, 0).
Say (1, -1, 0) reflected by a wall facing (0, 1, 0).
Say the distance from (0, 3, 0) to the line from (-5, 0, 0) to (5, 0, 0).
```
```text
32
(0, 0, 1)
(1, 1, 0)
3
```

```phrases
the dot product of (u) and (v)
the cross product of (u) and (v)
the angle between (u) and (v)
the middle of (p) and (q)
the part of (v) along (axis)
(v) reflected by a wall facing (normal)
(v) rotated by (angle) around (axis)
the way with heading (heading) and climb (climb)
the place nearest to (p) between (start) and (end)
the distance from (p) to the line from (start) to (end)
the normal of the triangle (p), (q), (r)
the area of the triangle (p), (q), (r)
the way from (start) toward (heading) to the ball at (center) of radius (radius)
the way from (start) toward (heading) to the plane through (place) facing (normal)
the curve from (p) by (q) and (r) to (s) at (t)
the path through (p), (q), (r), (s) at (t)

(p) lies in the box from (low) to (high)
```

## shapes

```utter
This program uses the library "shapes".
A lamp is a kind of thing.
There is 1 lamp.
A lamp is at most 3 meters big.
The shape of a lamp is a rod from (0, 0, 0) to (0, 2, 0) of radius 0.05 joined with (a ring of radius 0.4 and thickness 0.06 moved by (0, 2, 0)).
The camera is at (0, 1.5, -5) and looks at (0, 1.2, 0).
```

```phrases
a ring of radius (radius) and thickness (thickness)
a rod from (start) to (end) of radius (radius)
a box of size (size) with edges rounded by (radius)
a pipe of radius (radius), thickness (thickness) and height (height)
a slab of thickness (thickness)
waves of height (height) and length (length)
a cone of radius (radius) and height (height)
a pillar with (count) sides, radius (radius) and height (height)
(shape) grown by (amount)
(shape) hollowed to a shell of (thickness)
(first) softly cut by (second) over (width)
the soft overlap of (first) and (second) over (width)
```

## colors

```utter
This program uses the library "colors".
Say (1, 0.5, 0) written for the web.
Say the color written as "#ff8800".
Say the brightness of (1, 1, 1).
```
```text
#ffbc00
(1, 0.24620132670783548, 0)
1
```

```phrases
the color with hue (hue), strength (strength) and brightness (brightness)
the rainbow at (share)
the brightness of (color)
the gray of (color)
(color) with its strength times (factor)
the light of the screen value (value)
the screen value of the light (light)
the glow of a body at (heat) kelvin
the even blend from (first) to (second) by (share)
the eye value of (color)
the color of the eye value (value)
the color written as (text)
(color) written for the web
```

## patterns

```utter
This program uses the library "patterns".
A tile is a kind of thing.
There is 1 tile.
A tile is at most 4 meters big.
The shape of a tile is a box of size (4, 0.2, 4).
The color of a tile is the marble at (the point times 2).
The camera is at (0, 4, -5) and looks at (0, 0, 0).
```

```phrases
the layered noise at (place) with (count) layers
the ridged noise at (place) with (count) layers
the swirled noise at (place) bent by (amount)
the fixed chance of (place)
the cell of (place)
the seed of the cell (cell)
the stones at (place)
the checkers at (place)
the stripes at (x) with soft edges of (width)
the bricks at (place) with joints of (width)
the wood at (place)
the marble at (place)
(height) in steps of (step)
```

## motion

```utter
This program uses the library "motion".
Let speed be the throw from (0, 0, 0) to (10, 0, 0) in 2 seconds with gravity 9.81.
Say speed.
Say the place 1 after a throw from (0, 0, 0) at speed with gravity 9.81.
Say 0 going to 10 by at most 3.
```
```text
(5, 9.81, 0)
(5, 4.905, 0)
3
```

```phrases
the spring from (place) at (speed) to (goal) with stiffness (stiffness)
(value) after (seconds) of closing in on (goal) by half every (half)
(value) going to (goal) by at most (step)
(place) walking to (goal) by at most (step)
the turn from (heading) to (goal)
(heading) turning to (goal) by at most (step)
the speed to jump (height) with gravity (gravity)
the throw from (start) to (goal) in (seconds) with gravity (gravity)
the place (seconds) after a throw from (start) at (speed) with gravity (gravity)
(speed) bounced off a wall facing (normal) keeping (share)
(speed) slowed by (share) per second
(speed) at most (top) fast
the steering from (place) at (speed) toward (goal) with top speed (top)
the steering from (place) at (speed) to stop at (goal) with top speed (top), braking within (radius)
the steering from (place) at (speed) away from (danger) with top speed (top)
(place) wrapped into a world of (size)
```

## music

```utter
This program uses the library "music".
Say the frequency of note 69.
The sound is a chord of 220, 277.18 and 329.63 times (a pluck every 0.5 fading in 0.2) times 0.3.
```

```phrases
a tone of (frequency)
a square tone of (frequency)
a saw tone of (frequency)
a triangle tone of (frequency)
a chord of (low), (middle) and (high)
a hiss
the frequency of note (note)
a swell from (start) lasting (length)
a pluck every (step) fading in (half)
a drum every (step)

it is beat (beat) of (count) at (tempo) per minute
```

## grids

```utter
This program uses the library "grids".
Let map be a list of "#######", "#..#..#", "#.#...#", "#...#.#" and "#######".
Let way be the shortest way from (2, 2, 0) to (6, 4, 0) on map.
Say the length of way followed by " places".
For each line in map with "o" at way: say line.
```
```text
9 places
#######
#o.#..#
#o#ooo#
#ooo#o#
#######
```

```phrases
the mark at (place) on (map)
the places of (mark) on (map)
(map) with (mark) at (places)
the shortest way from (start) to (goal) on (map)
a maze of (width) by (height)
a cave of (width) by (height) with walls on (share)
the cheapest way from (start) to (goal) along (roads)
a table with (start)

(place) is free on (map)

dig (place) into (map)
```

## data

```utter
This program uses the library "data".
Let rows be the rows of the spreadsheet "name,age
Ann,31
Bob,25".
Say item 2 of rows.
Let entries be the entries of the json “{"a": 1, "b": [2, 3]}”.
Say entries.
```
```text
(Ann, 31)
(a: 1, b.1: 2, b.2: 3)
```

```phrases
the rows of the spreadsheet (text)
(rows) as a spreadsheet
the settings in (text)
the entries of the json (text)
the hex number (text)
(text) in json quotes
(entries) as json
```

## dates

```utter
This program uses the library "dates".
Say the date in "2024-02-28".
Say (the date 2 days after (2024, 2, 28)) written as a date.
Say the days from (2024, 1, 1) to (2024, 12, 25).
If 2024 is a leap year, say "leap year".
Say 3725 written as a time.
```
```text
(2024, 2, 28)
2024-03-01
359
leap year
01:02:05
```

```phrases
the number of days in month (month) of (year)
the day number of (date)
the date of day (number)
the date (count) days after (date)
the days from (first) to (second)
the weekday of (date)
today
(number) with (count) digits
(date) written as a date
the date in (text)
(seconds) written as a time

(year) is a leap year
```

## codes

```utter
This program uses the library "codes".
Say the bytes of "Hé".
Say (the bytes of "Hello") in base 64.
Say the fingerprint of "abc".
Say the checksum of "123456789".
```
```text
(72, 195, 169)
SGVsbG8=
ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad
3421780262
```

```phrases
the bytes of (text)
the characters of (text)
the text of the bytes (bytes)
(bytes) in base 64
the bytes behind the base 64 text (text)
the checksum of (text)
the fingerprint of (text)
(word) rolled by (count)
the bits of the root (degree) of (number)
(middle) rooted by (degree)
```

## matrices

```utter
This program uses the library "matrices".
Let m be a list of (a list of 2 and 1) and (a list of 1 and 3).
Say the determinant of m.
Say the solution of m times what equals (a list of 3 and 5).
Say the product of the matrices m and (the inverse of m).
```
```text
5
(0.8, 1.4)
((1, 0), (-1.1102230246251565e-16, 1.0000000000000002))
```

```phrases
the unit matrix of size (n)
the product of the matrices (left) and (right)
(matrix) flipped over its diagonal
(rows) solved from the left
the solution of (matrix) times what equals (right)
the inverse of (matrix)
the determinant of (matrix)
the polynomial (parts) at (x)
the spectrum of (samples)
```
