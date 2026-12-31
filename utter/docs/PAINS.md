# What game makers have suffered from, and what Utter does about it

Each row says how things stand today: **gone** (cannot happen, or nobody has to do it), **partly**, or **not yet**.

| The pain | How it is usually | In Utter | Today |
|---|---|---|---|
| Waiting for builds | 79 % of 537 studios wait more than 10 minutes ([survey, 2023](https://gamedevreports.substack.com/p/griffin-gaming-partners-and-renderedvc)) | The city of 32 sentences becomes a finished program in about 20 milliseconds, measured on a busy machine. The steps that make pictures are compiled once, when Utter itself is packed. | gone |
| Stutter from shaders | They are compiled while you play, just before they are needed ([Epic](https://www.unrealengine.com/en-US/tech-blog/game-engines-and-shader-stuttering-unreal-engines-solution-to-the-problem)) | Every step of the picture is finished machine code inside the program before it starts. Nothing is compiled while it runs. | gone |
| Importing and converting assets | Models, textures and sounds come from other programs in other formats | There are no assets. Shapes, materials and sounds are sentences. | gone |
| Levels of detail, texture coordinates, baked light | Made or set up for each model | Made by the compiler and the player. There is nothing to switch on. | gone |
| Memory errors | Crashes, corrupted worlds, security holes | A sentence cannot reach memory. A missing item stops the program with a message and the line. | gone |
| Pauses for collecting garbage | Pictures are dropped when memory is cleaned up | There is no garbage collector. | gone |
| Several cores | Races and locks | Everyone sees the others as they were when the tick began, so the order of threads cannot matter. | gone |
| Bugs that cannot be repeated | "Out of sync" was the most stubborn bug of Age of Empires ([its programmers](https://www.gamedeveloper.com/programming/1500-archers-on-a-28-8-network-programming-in-age-of-empires-and-beyond)) | The same program, seed and keys give the same world to the last bit, on any number of threads and with AVX2 or AVX-512. | gone |
| Testing by playing | People walk through levels again and again | `After 20 seconds, it must be true that …` is a sentence of the game, and `utter test` runs it. | gone |
| Games that grow too large or too slow | Noticed at the end | `The game must fit in 4 megabytes.` and `A frame must take less than 16 milliseconds.` are checked. | gone |
| One language for programmers | Designers wait for programmers | The game is written in the words of eight human languages, and one can be translated into another without changing its meaning. | partly: no native speaker has checked the wordings |
| Merging binary files | Two people cannot work on one level | Everything is text, one sentence for one fact. | gone |
| People, faces, animation | Scans, motion capture, months of work | Bodies, clothes and bones as sentences | not yet: being made |
| Saved games that break after an update | The format follows the code | The whole state is known to the compiler by name. | not yet |
| Changing a game while it runs | Restart, walk back to the place | The state can be carried over by name. | not yet |
| Going back in time to see why something happened | Logs and luck | Exact repetition makes it possible. | not yet |
| Playing together over a network | A second program inside the program | Only keys have to be sent, because all worlds stay the same. | not yet |
| Graphics cards, consoles, other systems | Years of adaptation | | not yet: x86-64 Linux, processor only |

Most problems in a study of 200 projects had to do with people and not with technology ([Politowski and others](https://arxiv.org/abs/2009.02440)). No language takes those away.

## About "a thousand times"

- **Less to write and to wait for: yes, in places.** A picture that needs no import, no levels of detail, no baking and no shader compiling saves whole days, not percents.
- **A thousand times faster than native code: no, and nobody can.** Programs in C++, Blood or Utter run on the same processor. Good code already uses a large part of what it can do. What can be won is work that is not done at all: triangles smaller than a pixel, hidden houses, light that has not changed since the last picture. In Harbor City 653 million triangles are placed and about 0.7 million are drawn.
- **Quality** is judged by eye, picture by picture. [README](../README.md#what-is-missing) says what is missing.
