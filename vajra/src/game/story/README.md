# Writing beats

Owner: story (`src/game/quest.js`, `dialogue.js`, `state.js`, this folder). Everything here is checked by `tools/tests/story*.test.mjs`.

A chapter file exports its world and its story side by side:

```js
// src/world/chapters/ch1.js
export default { id: 1, build(G) {...}, enter(G) {...}, leave(G) {...} };      // the place
export const beats = [                                                         // the story (default.beats is accepted too)
  { id: 'ch1_wake', checkpoint: 'ashram_fire', pos: [0, 0, 34], yaw: Math.PI, mood: 'ch1_dusk',
    setup(S) { /* only when the game starts here: continue, death, chapter select, ?beat= */ },
    async run(S) {
      S.objective('obj.ch1.fire'); await S.reach('fire_circle'); await S.say('ch1.dad.01');
      await S.interact('bone_stand'); S.give('asthi');
    } },
  { id: 'ch1_bells', async run(S) {...} },
];
```

Beats run in order, then the next chapter's. When the last beat of chapter N ends, the engine makes N+1 the current chapter and waits for its world to be built before its first beat runs.

## Fields of a beat
| field | meaning |
|---|---|
| `id` | unique in the game, start it with `chN_` |
| `checkpoint` | string id, or `{id, pos, yaw}`. The player comes back here. The first beat of every chapter should have one, and so should the beat of every large fight. Without it, a death goes back to the nearest earlier beat that has one. |
| `pos`, `yaw` | where she stands after a restart. Missing: `layout.SPAWNS[checkpoint]`, then a trigger or interactable called `checkpoint`, then the chapter spawn. |
| `mood` | lighting set at once on a restart. Missing: the chapter's own mood. |
| `setup(S)` | makes the world look as if the earlier beats had happened: gate open, lamps lit, pool up. Called on restarts, before `run`, never in normal flow. May be async. |
| `gives` | `{form:'asthi', unlock:['agni']}`. Optional: what the player owns after this beat. Without it the engine reads the `S.give('..')` and `S.unlock('..')` calls in the text of `run`. Used to equip her when a later beat is started directly. |

On a restart the engine has already done this before `setup`: abandoned the old run, ended the encounter and the boss, called the vajra back, set form and astras, reset triggers and interactables that were used after the checkpoint, filled her prana, put her at `pos`, set `mood`. You only restore what your own code changed.

**`run` must be re-entrant**: set state, do not toggle it (`gate.open(true)`, not `gate.toggle()`).

## S
Awaited calls return promises. When the player dies, quits, loads, or the beat is over, every pending and every later awaited call rejects with `S.Abort`, so `run` simply stops. Do not swallow it: in a `catch`, rethrow when `e instanceof S.Abort` (or `e.name === 'Abort'`). Calls that return nothing do nothing once the beat is over, so late callbacks are harmless.

| call | does |
|---|---|
| `await S.say(key, {pos})` | a story line: voice and subtitle. Lines queue in order. Resolves when it has been spoken, or skipped. Works without recordings. `key` is the text key and the voice key. |
| `S.bark(key, {cooldown = 20, pos})` | a remark. Dropped if a story line is running or it was said less than `cooldown` seconds ago. Never blocks. An array picks one that was not just used. |
| `S.objective(key \| null, {at, n, total})` | the goal line. Stays until changed. `n`, `total` (or `vars: {...}`) fill the numbers in texts such as `obj.ch1.bells.n`. `at`: `[x,y,z]` or a trigger or interactable id, for the compass. Without it, the thing you wait for next is the goal. |
| `await S.reach(id)` | until she is inside that trigger. Also true if she already ran through it since the checkpoint. Also accepts `{pos:[x,y,z], r}`, no trigger needed. |
| `await S.interact(id)` | switches the interactable on, waits until she uses it, and puts its switch back as it was. Counts an earlier use of a `once` interactable since the checkpoint. |
| `await S.encounter(spec)` | `G.enemies.encounter(spec)`, resolves when the last one falls. |
| `await S.boss(id, opts)` | `G.boss.fight(id, opts)`, resolves `{id, time}` on victory. Retries start at the phase she had reached (on Tapas at the first). |
| `await S.cine(id)` | `G.cine.play(id)`. A missing or broken sequence is logged and skipped. Control comes back by itself. |
| `await S.wait(sec)` | game time. Never `setTimeout`. |
| `await S.until(fn, {max, hint})` | polled every fixed step. `max` seconds: gives up quietly and resolves `false`. `hint`: what the player has to do, one of the action names, for the bot and the log (see below). |
| `await S.tutorial(key, doneFn, {action, max})` | a teaching card until `doneFn()` is true (without `doneFn`: 6 s). With tutorials switched off it returns at once, so never use it as a gate: follow it with `S.until` when the player must really have done it. |
| `S.give(form)` | `'none' \| 'asthi' \| 'vajra'`. Saved. |
| `S.unlock(astra)` | `'agni' \| 'varuna' \| 'vayu' \| 'rudra'`. Saved. |
| `S.checkpoint(id, {pos, yaw})` | a checkpoint inside a beat, here and now. After a death this beat runs again from its top with `S.resumed === id`, so check it: `if (S.resumed !== 'lamp_3') {...}`. |
| `S.mood(name, sec)` | `G.world.mood`. |
| `await S.fade(k, sec)` | 1 is black, 0 is clear. Always cleared again by the engine on a restart. |
| `S.control(on)` | her hands. Given back by the engine at the end of the beat. |
| `S.next(id?)` | ends this beat now and goes on with the next one (or with `id`). |

Also there:
| call | does |
|---|---|
| `S.G`, `S.Abort`, `S.beat`, `S.resumed` | `resumed` is `null` in normal flow, else the id of the checkpoint the game came back to. |
| `S.fresh` | the chapter was begun here, from *New game* or the chapter list. `resumed` is then the beat's own checkpoint, as it is after a death, so an opening scene asks `if (!S.resumed \|\| S.fresh)`. |
| `S.on(event, fn)` | like `G.events.on`, removed when the beat ends. |
| `S.cleanup(fn)` | called once when the beat ends in any way (done, death, skip). For handles you opened: lights, loops, effects. |
| `S.spawnTask(async () => {...})` | a second thread that dies with the beat. Errors are logged, `Abort` is not. |
| `S.first(...promises)`, `S.all(...)` | race and all, safe with Abort. |
| `await S.walk(pos, {speed, yaw})` | she walks there by herself. |
| `S.teleport(pos, yaw)` | hide it behind a fade. |
| `S.flag(name)`, `S.flag(name, v)` | read or write a value in the save. |
| `S.music(name, opts)`, `S.sfx(id, opts)` | `G.audio`, null-checked. |

`hint` and `action` for `until` and `tutorial`: `move look dodge jump sprint light heavy throw recall guard parry lockOn astra:agni astra:varuna astra:vayu rudra wait`, and `go:x,y,z` (walk there), `hit:x,y,z` (strike what is there), `aim:x,y,z` (throw at it), `use:<interactable id>`. They cost nothing and they are how `tools/bot.mjs` finishes your beat. With `S.until(fn)` and no hint the bot walks to `S.objective(.., {at})`.

## Words and scenes
- Lines, their triggers and pauses: `docs/SCRIPT.md`. `await S.say(key)` ends when the line ends in the language that is playing; put the pause the script asks for after it with `S.wait(sec)`.
- Goals are `obj.chN.<name>` (with `.n` variants: `S.objective('obj.ch1.bells.n', { n: 1, total: 3 })`), teaching cards `tut.<name>`. The bot lists every key that `src/ui/i18n/en.js` does not have.
- Scenes the script names: `prologue bone_wakes riverbed_reveal baori_reveal shushna_intro pool_rises gopuram_reveal yantra_intro tvashtr_confession reforge summit_reveal vritra_intro sandhya release epilogue`. While `G.cine` is missing, or does not know the name, `S.cine` returns at once, so gameplay must not depend on something that only the cinematic does.
- After the reforging Dadhichi does not speak, except `ch4.dad.01`.
- `vritra.who .drink .enough .sandhya .thanks` are said by the boss. Do not say them again in the beat.

## Rules that keep the game finishable
1. Every trigger, interactable and encounter id you wait for must exist once the chapter is built. The engine logs `[quest] waiting for "x", which does not exist` after 2 s.
2. Do not wait for something the player can destroy, outrun or already have. `S.reach` and `S.interact` handle "already". `S.until` does when its test looks at state (`lamps.every(l => l.lit)`) and not at events.
3. `G.setChapter` is called by the engine only. Do not call it.
4. No `setTimeout`, `requestAnimationFrame` or `Date.now` for story timing.
5. A fight needs room: arena radius 9 or more, spawns inside it.
6. Wherever she can fall, she must be able to get out again on foot (the dry pool is 3 m deep, she jumps 1.1 m), or the boss or a trigger lifts her out.

## Running it
- A road whose time has not come is shut with a `Bar` (`src/world/chapters/bar.js`): a wall of dust that rises as she comes near, holds only her, and says the goal again through `G.quest.remind()`. Set it at the top of the beat and after every step that opens it, so that it is right after a death too. Without one she walks past the fights that the next beat waits for.
- `node tools/bot.mjs --restless 1` plays and quits, pauses, photographs, restarts and dies at every checkpoint and at odd moments; `--from` takes the id of any checkpoint.
- In the browser `?beat=ch2_lamps` starts there. If that beat has no checkpoint, the nearest earlier one is used and the beats between are fast-forwarded.
- Console: `G.quest.list()`, `G.quest.goto('ch3_gate')`, `G.quest.skip()` (fast-forward this beat: lines and cutscenes are skipped, fights are won, triggers and interactables are fired so your handlers still run), `G.quest.debugState()`.
- `node tools/bot.mjs --from ch2_rim --to ch2_pool` plays it with real buttons and says where it got stuck, which wait nobody could satisfy, what it bumped into and how each fight went, with a picture per beat. `--no-render` is the fast way, `--skip-fights` faster still, `--list` names the beats.
- A run is quick once it has a browser slot: chapter 3 to the credits, fifteen minutes of play with both bosses, took under two minutes here. `node tools/bot.mjs --node` needs no slot, but plays the stand-in story on bare ground: it checks the runner, the fights and the bot, not your chapter.
- A death takes 1.45 s from the blow to free hands. Your `setup` runs inside that time, behind the black: keep it under 0.2 s and never `await` a fade or a line in it.

## Around it
- `G.quest`: `begin(chapter)`, `resume()`, `restart()`, `goto(beatId)`, `stop()`, `skip()`, `skipFight()`, `canSkipFight`, `objective {key, at}`, `target {pos, kind, id}`, `deaths`. (`begin`, not `start`: `start()` is the system hook.)
- `G.state`: `current`, `newGame({difficulty, slot})`, `continue({slot})`, `startChapter(n)`, `pause()`, `resume()`, `restart()`, `toMenu()`, `credits()`, `photo(on)`, `setDifficulty(d)`, `canContinue`, `chapterMax`, `loading`. Call the ones that start play inside the click or key that asks for them: they take the pointer lock. The roll of names is the UI's; emit `credits:end` when it is over or skipped.
- `G.dialogue`: `say`, `bark`, `skip()`, `clear()`, `speaking`, `current`, `history [{key, speaker, text, chapter, t, bark}]`, `text(key)`, `speaker(key)`.

## Events
`quest:update {id, step, textKey, at, vars}`  `quest:done {id}`  `quest:beat {id, chapter, index, resumed}`  `quest:target {pos, kind, id} | {pos:null}`  `tutorial:show {key, action}`  `tutorial:done {key}`  `checkpoint {id, pos, beat}`  `dialogue:line {speaker, name, key, vo, dur, text, bark, pos}`  `dialogue:end {key, skipped, cut}`  `dialogue:idle`  `fade {k, sec}`  `chapter:loading {chapter, on}`  `game:loading {on, chapter, why}`  `quest:finished`  `assist:offer {deaths, kind}`
