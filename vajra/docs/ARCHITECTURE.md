# Architecture and contracts

Plain ES modules, no bundler. three r180 (WebGL2), three-mesh-bvh 0.9.1, three-gpu-pathtracer 0.0.23, vendored under `vendor/`
and mapped by the import map in `index.html` (`three`, `three/addons/`, `three-mesh-bvh`, `three-gpu-pathtracer`, `xatlas-web`).
Units: metres, seconds, radians, Y up. Player starts south and travels north, which is **-Z**. Right-handed.
Browser targets: Chrome, Edge, Firefox, Safari 17+. Desktop first, touch playable. No external network at runtime: every asset is a
relative URL. No eval, alert/prompt, window.open, service worker or download links. Audio, fullscreen and pointer lock start only
inside a user gesture and must tolerate refusal.

## The one shared object: G
Every system gets `G`. Never import another system's instance; go through `G` or events.
```
G.events    on(type,fn)->off  once  emit(type,payload)            core/events.js
G.settings  get(k) set(k,v) all  schema  'settings:changed' event  core/settings.js
G.time      {t, dt, real, frame, scale, fixed:1/60}  hitstop(sec) slow(scale,sec)
G.rng       seeded(): 0..1   G.rng.range(a,b) .pick(arr) .fork(seed)
G.assets    load progress, model(id) kit(kitId,piece) texture(id) audio(id) json(id)   core/assets.js
G.input     actions: down(a) pressed(a) released(a) axis('move'|'look')->{x,y} buffer(a,ms) device rumble()   core/input.js
G.save      read() write(patch) clear() slots                       core/save.js
G.scene G.camera   three objects
G.render    the Pipeline (below)     G.mat  material library (below)
G.physics   static capsule/ray world (below)     G.layout  world/layout.js     G.world  level streaming (below)
G.player G.combat G.enemies G.boss G.quest G.dialogue G.cine G.fx G.weather G.audio G.ui
G.harness   true under ?harness=1: no menus, no pointer lock, deterministic stepping
```

## Systems
`src/systems.js` lists `[id, modulePath]` in update order. `main.js` imports each in its own try/catch, so a broken or missing module logs
`[boot] <id> failed` and the rest runs: **always null-check other systems** (`G.audio?.play(...)`). A system module:
```js
export default class Foo {
  static id = 'foo';                 // becomes G.foo
  constructor(G) {}                  // no awaits, no cross-system use
  async init() {}                    // load and build; systems init in list order
  start() {}                         // after all init
  fixedUpdate(h) {}                  // 60 Hz simulation. Physics, combat, AI, timers live here
  update(dt) {}                      // once per rendered frame, dt already scaled by time.scale
  lateUpdate(dt) {}                  // camera, attachments, bones
  onChapter(id, prev) {}             // 1..4
  debugState() { return {} }         // small JSON for the harness and bot
}
```
All methods optional. No per-frame allocations in hot paths; reuse module-level temporaries.

## Events (type: payload). Emit these, listen to these, add more freely but list them at the top of your file.
```
game:state {state,prev}            boot|menu|playing|paused|cinematic|dead|photo|credits
chapter:enter {id}   checkpoint {id,pos}   quest:update {id,step,textKey}   quest:done {id}
player:spawn  player:step {foot,surface,pos,speed}  player:jump player:land {speed} player:dodge player:roll
player:attack {name,stage}  player:hurt {dmg,hp,dir}  player:die  player:heal  player:parry {source}  player:guard {on}
stats {hp,maxHp,tejas,maxTejas,ojas,maxOjas}
vajra:throw {pos,dir}  vajra:stick {pos,normal,surface}  vajra:recall  vajra:catch {perfect}  vajra:reforged
astra:cast {id,pos,dir}  astra:unlock {id}   rudra:start  rudra:end
combat:hit {source,target,dmg,type,point,dir,crit,killed,blocked}     type: slash|blunt|pierce|fire|water|wind|lightning
enemy:spawn {e}  enemy:alert {e}  enemy:telegraph {e,kind,time}  enemy:death {e,pos}   encounter:start {id}  encounter:end {id}
boss:start {id,name}  boss:phase {id,phase}  boss:hp {id,hp,maxHp}  boss:stagger  boss:roar  boss:end {id}
dialogue:line {speaker,key,vo,dur}  dialogue:end    cine:start {id}  cine:end {id,skipped}
diya:lit {pos,count}  interact:prompt {key,action}|null   shake {amp,freq,dur,pos?}  flash {color,intensity,dur}  world:rain {k}
settings:changed {key,value}  save:written   ui:sound {id}
```

## Render pipeline (`src/render/pipeline.js`, G.render)
Linear HDR, RGBA16F. Render size = output size x `renderScale`; temporal upscaling brings it to the output (up to 3840x2160).
Per frame:
1. `shadow`: 4-cascade directional shadow atlas (2x2 in one depth texture) for the key light (sun or moon). One extra spot/point shadow slot for hero lights.
2. `opaque`: scene layer 0 into the G-buffer MRT, using three materials patched by `render/materials/patch.js`:
   - rt0 `color`: direct + emissive + diffuse IBL (no specular IBL); a = ambient fraction (0..1 of luminance that came from ambient)
   - rt1 `normalRough`: view-space normal octahedral xy, roughness, metalness
   - rt2 `velocity`: xy = uv(now)-uv(prev) without jitter, z = baked AO, w = material flags (0 default, 1 skin, 2 foliage, 3 wet/water, 4 emissive/no-AO)
   - rt3 `specF`: rgb = split-sum specular F (F0*A+B), a = specular occlusion
   - `depth`: DepthTexture, standard (not reversed) z
3. stage `water`: water writes the same MRT, reading copies of colour and depth for refraction.
4. stage `lighting`: SSAO/GTAO, ray-traced shadow/GI, reflections (SSR, then BVH ray tracing, then sky/env) -> composite into `hdr`.
5. stage `atmosphere`: sky, clouds, volumetric light and fog composite.
6. stage `transparent`: layer 1 (particles, trails, lightning, glows) forward into `hdr`, depth-tested, soft-particle depth available.
7. `taa`: jittered temporal AA + upscaling to output size -> `ctx.hdrOut`.
8. stage `post`: motion blur, DoF, bloom, flares, exposure, grade + tonemap, grain, sharpen -> screen.
A pass is a class registered from its own file by listing it in `src/render/passes/index.js` (each imported in try/catch):
```js
export default class CloudsPass {
  static id='clouds'; static stage='atmosphere'; static order=10;
  constructor(pipeline, G) {}
  enabled(q) { return q.clouds>0 }      // q = resolved quality object
  resize(w,h,outW,outH) {}
  render(ctx) {}                         // draw with ctx.fs(material, target|null)
  dispose() {}
}
```
`ctx`: `{renderer, camera, G, q, dt, frame, time, jitter, res:Vector2, outRes, color, normalRough, velocity, specF, depth, hdr (current, ping-pong through ctx.swap()),
hdrPrev, depthPrev, viewMatrix, projMatrix, invProj, invView, viewProj, prevViewProj (unjittered), prevInvViewProj, sun:{dir,color,intensity,isMoon}, shadow:{map, matrices[4], splits, glsl}, env:{tex, glsl, sh},
blueNoise, wetness, fs(material,target)}`. Shared GLSL (depth/normal reconstruct, noise, shadow and env sampling, phase functions) is exported from `render/glsl/common.js`.
Full-screen materials are `RawShaderMaterial`/`ShaderMaterial` GLSL3 through `render/fullscreen.js`.
Lighting state: `G.render.env.set({sunDir, sunColor, sunIntensity, moon..., ambientTint, fogDensity, fogColor, exposureBias, cloudCover, haze, wetness, gradeLut|grade}, seconds)` tweens between moods;
chapter files only call this. The moods live in `src/world/moods.js`.
Quality presets `low|medium|high|ultra|cinematic` live in `src/render/quality.js`. Ray tracing is `q.rt: 0 off | 1 reflections | 2 +shadows/AO | 3 +one-bounce GI`.
Ray-traced scene: any static mesh with `userData.rt=true` (optional `userData.rtProxy=BufferGeometry`, `userData.rtColor`, `userData.rtEmissive`) is gathered by the RT pass into one BVH in textures.

## Materials (`src/render/materials/library.js`, G.mat)
`G.mat.get(name, opts?)` returns a cached patched MeshStandard/PhysicalMaterial. `G.mat.patch(material, opts)` patches your own (skinning, instancing, morphs all supported).
Names (textures in `assets/textures/<name>_{col,nrm,arm}.ktx2`, parameters in `assets/textures/materials.json`):
stone: sandstone_buff sandstone_red sandstone_blocks granite_dark schist_carved gneiss_cliff rock_scree trim_sandstone trim_red trim_granite trim_bronze;
ground: dust_ground cracked_mud river_pebbles dry_grass_ground moss_ground mud_wet snow; organic: wood_old bark_banyan thatch bone; made: plaster_lime terracotta cloth_cotton cloth_silk leather;
metal: bronze_aged brass gold copper iron. In GLBs a material called `M_<name>` is swapped for `G.mat.get('<name>')` by the asset loader. Other names are kept and patched.
Global uniforms every patched material reads: `uWetness uRainRipple uSnow uDust uTime uWind(vec3)`.
Vertex colour COLOR_0 on kit pieces is data, not colour: r = baked AO, g = convex edge wear, b = cavity/dirt.

## Trim sheet (one sculpted 4096x4096 set shared by trim_* materials): 4 m wide, tiles in U; rows by V **from the top**, each 0.5 m tall (1/8)
row0 lotus-petal moulding | row1 elephant procession | row2 creeper scroll | row3 kirtimukha masks with garlands | row4 four thin 0.125 m bands: beads, diamonds, rope, small petals |
row5 geese (hamsa) procession | row6-7 one 1 m row with four 1 m tiles: lotus medallion, jali lattice, blossom diaper, pilaster niche.
In UV with v up: row n spans v from 1-(n+1)/8 to 1-n/8. Kit meshes map mouldings onto these rows.

## Kits (`assets/models/<kit>.glb`, meshopt compressed)
Each piece is a root node `<piece>` with children `<piece>_LOD0`, `_LOD1`, `_LOD2` and `<piece>_COL` (low-poly collider, ramps in place of small steps, also the ray-tracing proxy).
Pivot at the centre of the base, front facing +Z. UV0 is in metres (1 unit = 1 m) for tiling materials, or trim-sheet UV for trim_*. Empties named `<piece>.lamp.NN`, `.fx.NN`, `.socket.NN` mark lights and mounts.
Sizes are W x H x D.
- `kit_temple`: pillar_square 0.9x4.5x0.9; pillar_turned 0.9x4.5x0.9; pillar_yali 1.4x4.5x1.8; bracket 2.0x0.6x2.0; beam_3 3x0.6x0.7; beam_6 6x0.6x0.7; ceiling_lotus 6x0.8x6; roof_slab_6 6x0.6x6;
  plinth_3 3x1.5x1.2; plinth_corner; wall_3 3x4.5x0.8; wall_niche_3; wall_jali_3; door_3 (opening 1.6x2.7); door_grand 6x7x1.6; cornice_3 3x0.8x1.2; parapet_3 3x1.4x1; stair_3 3x1.5x2.7; stair_grand_9 9x1.5x2.7;
  floor_3a floor_3b floor_3c 3x0.3x3; torana 6x7x1.2; gopuram 20x32x12 (passage 4x6 through Z); shikhara_main 18x44x18; shikhara_small 5x13x5; deepa_stambha 2.4x9x2.4 (lamp empties); dhvaja_stambha 1x12x1;
  forge_hearth 7x5x5; bellows 2x2.4x3; anvil 1.2x0.8x0.8; bell_large bell_small lamp_hanging diya 0.09; rubble_a rubble_b rubble_c broken_pillar_a broken_pillar_b
- `kit_baori`: tier_flight 10x4x2.5 (one bay of the diamond stair pattern: twin mirrored flights of 0.2 m steps meeting at a landing, 1.25 m ledge at top); tier_corner 2.5x4x2.5; tier_plain 5x4x2.5; pavilion 24x24x7 (four storeys of
  pillared balconies for the north face, walkable at each 4 m); chhatri 4x5x4; rim_wall_5 5x1.1x0.6; lamp_pillar 1x3.4x1; pool_edge_5 5x0.5x0.8; pool_spout; ring_segment (22.5 degrees of the summit ring, inner r 14, outer r 32, 0.8 thick, carved);
  river_mouth 8x10x9 (makara-mouthed gate whose open jaws are the channel); stair_wind_5 5x3x5.4; bell_post 0.6x3.2x0.6; cairn; broken_ring_a broken_ring_b
- `kit_ashram`: hut_a 6x5x6; hut_b 5x4x7; yajna_kunda 3x0.9x3; dadhichi_seat 3x1.2x2; lean_to; fence_3; gate_bamboo; well; pots_a pots_b; baskets; cot; firewood; manuscripts; water_trough_dry; bone_stand (holds the weapon); bell_tree_frame; boat_wreck 3x2x11;
  banyan 34x22x34 (aerial roots, LODs, leaf cards); banyan_root_a banyan_root_b; deer_bones; cart
- `kit_statues`: elephant_guard 1.8x2.4x3; lion_yali 1.4x2.6x2; makara_head; kirtimukha_panel 3x3x0.6; dvarapala_relief 2x4x0.8; rishi_seated_embers (Dadhichi, 1.3 m, for the ember shader); serpent_relief 6x4x0.5; lotus_pedestal; indra_relief 4x5x0.7; tvashtr_face 14x10x5 (half-emerged from rock)
- `nature`: boulder_a boulder_b boulder_c rocks_small_a rocks_small_b cliff_a cliff_b cliff_c scree_a dead_tree_a dead_tree_b dead_branch_a shrub_dry_a shrub_dry_b grass_dry_a grass_dry_b grass_green_a fern_a sapling_a flower_a roots_a stump_a

## Characters
All humanoids share the Quaternius UAL skeleton (`/opt/tools/ual`, 53 joints, names `DEF-hips`, `DEF-spine.001` ...; GLTFLoader strips the dots: `DEF-spine001`). Meshes are bound to it with the UAL bone
rest orientations kept and joint positions moved to fit the body, so every clip plays on every body (rotation tracks, plus hips translation scaled by `userData.hipScale`).
- `hero_arani.glb`: extra sockets `socket_hand_R`, `socket_hand_L`, `socket_back`, `socket_hip`; chains `braid_01..08`, `scarf_a_01..08`, `scarf_b_01..08`, `skirt_*` for secondary motion; morphs `blink`, `brow_down`, `jaw_open`, `mouth_smile`, `mouth_frown`.
- `vajra.glb`: nodes `asthi` (bone form) and `vajra` (reforged), haft along +Y, grip at origin, 0.95 m.
- `enemy_husk.glb` (Shushka husk: gaunt cracked-clay raider, curved iron blade node `weapon`), `enemy_brute.glb` (2.6 m, stone gada), `enemy_spitter.glb` (viper-spitter: 3 m serpent, own bones `s_00..s_15`, `jaw`),
  `boss_shushna.glb` (3.4 m Parcher, humanoid), `boss_yantra.glb` (5 m bronze automaton, rigid parts on the same skeleton), `vritra_head.glb` (bones `head jaw hood_l hood_r tongue_01..04`, throat emissive) + `vritra_body` (a 4 m tiling body ring for spline deformation).
- `anim_humanoid.glb`: all clips. UAL clips keep their names. New clips (in place unless `_RM`): `Atk_L1 Atk_L2 Atk_L3 Atk_H1_Charge Atk_H1_Release Atk_Sprint Atk_Air Throw_Aim Throw_Release Recall_Reach Recall_Catch Dodge_F Dodge_B Dodge_L Dodge_R Guard_Loop
  Guard_Hit Parry Hurt_F Hurt_B Hurt_Heavy Knockdown GetUp Death_F Cast_Agni Cast_Varuna Cast_Vayu Rudra_Start Run_Fwd Strafe_L Strafe_R Walk_Back Kneel_Take Offer_Bone Climb_Ledge Husk_Idle Husk_Walk Husk_Run Husk_Atk_A Husk_Atk_B Husk_Lunge Husk_Hurt Husk_Death
  Brute_Idle Brute_Walk Brute_Slam Brute_Sweep Brute_Charge Brute_Hurt Brute_Death Yantra_Idle Yantra_Walk Yantra_Stomp Yantra_Chop Yantra_Spin Yantra_Kneel`. Event times live in `assets/models/anim_events.json`: `{clip:{dur,loop,hit:[t0,t1],cancel:t,sound:[...],steps:[...]}}`.

## Physics (`src/core/physics.js`)
`addStatic(geometry, matrix, {surface, id})  removeStatic(id)  build()`; `moveCapsule(body, h)` with body `{pos (feet), vel, radius, height, onGround, normal, surface}` (slides, steps 0.35 m, slope limit 50 degrees, no tunnelling at 30 m/s);
`raycast(origin, dir, max) -> {point, normal, distance, surface, id}|null`; `ground(x,z,yHint) -> {y,normal,surface}`; `sphereCast`; `overlapCapsule`. Static geometry is chunked into per-chapter BVHs. Terrain is included through `G.world.terrain`.
Combatants: `G.combat.register(d)`, `d={id,team:'player'|'asura'|'prop',pos,radius,height,hp,maxHp,alive,poise,takeHit(hit)->{killed,blocked,parried}}`; hits: `G.combat.strike({source,team,shape:{type:'sphere'|'capsule'|'arc'|'cone',...},dmg,type,poise,dir,once})`.

## World (`src/world/world.js`)
`G.world.terrain.heightAt(x,z)`, `.normalAt`, `.surfaceAt`; `G.world.place('kit_temple/pillar_square', {pos,rotY,scale,chapter,collide=true,rt=true,tint})` collects instances; `commit(chapter)` builds InstancedMesh batches per chunk with LOD and frustum culling;
`G.world.light({type:'fire'|'diya'|'point'|'spot'|'slag', pos, color, intensity, radius, flicker, shadow, chapter})` goes through a pool that keeps the best N real lights and shows the rest as emissive + fog glow;
`G.world.water({...})`; `G.world.trigger({id,shape,once,onEnter})`; `G.world.interact({id,pos,radius,key,action,onUse})`; `G.world.spawnPoint(id)`.
Chapter files: `src/world/chapters/chN.js` export `{id, build(G), enter(G), leave(G)}`. Everything about where things are lives in `src/world/layout.js`: read it, do not duplicate its numbers.

## Audio (G.audio): `play(id,{pos,gain,rate,bus})`, `loop(id,{pos,gain})->handle.stop(fade)`, `music.state(name,{intensity})`, `vo(key)->Promise`. Ids in `assets/audio/manifest.json`.
## FX (G.fx): `burst(id,{pos,dir,normal,color,scale,count})`, `attach(id,object3D|()=>pos,opts)->handle.stop()`, `lightning(from,to,opts)`, `trail(object3D,opts)`, `decal(id,{pos,normal,size})`, `shockwave(pos,opts)`.
## UI (G.ui): DOM over canvas in `#ui`. `toast(key)`, `subtitle({speaker,key,dur})`, `prompt`, `objective(key)`, `bossBar`, `screen(id)`. Every string comes from `src/ui/i18n/{en,hi}.js` by key: `t('key',{vars})`.

## Harness and tools
`node tools/shot.mjs --chapter 2 --cam "x,y,z,tx,ty,tz" --q high --size 960x540 --accum 8 --t 3 --out shots/x.png [--eval "js"] [--off clouds,bloom] [--only-systems world,render]` prints page errors, warnings and G debugState.
It takes a lock so only two browsers render at once (this machine has 4 cores and a software GPU: 1-10 s per frame). Prefer 640x360 while iterating, `--q medium`, and few shots. Software-GPU frame times say nothing about real GPUs: count draw calls, triangles,
texture reads and bytes. In page: `window.__H = {ready, step(n), render(accum), setCam(...), state(), teleport(chapter|pos), errors}`.
Blender: `/opt/tools/blender/blender -b -P script.py` (4.5 LTS, MPFB add-on enabled, MakeHuman CC0 asset pack at `/opt/tools/mhassets.zip`). KTX: `LD_LIBRARY_PATH=/opt/tools/ktx/lib /opt/tools/ktx/bin/toktx`. `gltfpack`/`gltf-transform` through npx. Python 3 has numpy, scipy, Pillow, soundfile. ffmpeg is on PATH.
Look at your own renders with the Read tool before claiming anything looks good. Keep generator scripts in `pipeline/` so every asset can be rebuilt. Scratch goes in the scratchpad, not the repo.

## Budgets (high preset, 1440p render on an RTX 3060-class GPU at 60 fps; low must hold 30 fps on integrated graphics at 720p)
Triangles on screen <= 3 M (shadow passes included 6 M); draw calls <= 900; textures <= 900 MB; JS per frame <= 5 ms; total download <= 130 MB, first playable <= 45 MB; each file <= 24 MB. Number of shipped files < 230.

## Ownership
Edit only the files your brief says you own. Need something elsewhere? Use the contract as written, null-check, and report the gap. Never `git commit`, `git add`, switch branches or reformat others' files. Only CC0, public-domain, MIT, Apache or OFL sources; log every third-party item in
`docs/credits/<your-id>.md` (name, author, URL, licence). Do not spend the user's paid credits: no Higgsfield, ElevenLabs or other paid connector.
Run Blender only through `tools/bl.sh your_script.py [-- args]`: it queues behind a lock (three at once, two threads each). Keep each command under about a minute: split big jobs, bake at low samples while iterating, run long ones in the background.

# Gameplay contracts (wave 2)
## Animator (`src/game/anim.js`, owned by the player specialist, used by player, enemies, bosses)
```
const an = new Animator(G, root, {clips?, events?, hipScale?})      // defaults: anim_humanoid.glb + anim_events.json
an.play(name, {fade=.15, loop=false, speed=1, layer='base'|'upper'|'full', weight=1, onEnd}) -> handle {time, done, stop(fade)}
an.locomotion({idle,walk,run,sprint}, metresPerSecond, {strafeAngle})   // phase-synced blend, foot speed matched
an.on('hit0'|'hit1'|'cancel'|'step'|'sound'|'end', fn(clip,data))   an.window(clip,'hit')->bool   an.update(dt)   an.setLod(k)
```
## Player (G.player): `{pos, vel, yaw, state, hp, maxHp, tejas, ojas, control:bool, sockets:{handR,handL,back,hip}, root, animator, lockTarget, invulnerable}`; `setControl(on)`, `teleport(pos,yaw)`,
`action(clip,{rootMotion,cancelInto,faceDir,turnRate,moveScale,layer,onHit,onEnd})->handle|null` (null when the state machine refuses), `takeHit(hit)`, `heal(n)`, `addTejas(n)`, `addOjas(n)`, `canAct()`.
## Combat (G.combat, G.vajra, G.astra): `G.vajra.{form:'none'|'asthi'|'vajra', state:'hand'|'aim'|'flight'|'stuck'|'recall', object, pos, setForm(f), throwAt(dir), recall()}`; `G.combat.pickTarget({pos,dir,maxDist,cone})`; `G.astra.unlock(id)`, `.cast(id)`.
## Enemies: `G.enemies.spawn(type,{pos,yaw,elite,asleep})->e`; `await G.enemies.encounter({id, arena:{x,z,r}, waves:[{at:'start'|'cleared'|seconds, spawns:[{type,pos:[x,y,z]}...]}], seal:true})`; `clear()`; attack tokens limit simultaneous attackers by difficulty.
## Bosses: `src/game/boss/boss.js` loads `./shushna.js`, `./yantra.js`, `./vritra.js` (default export class with `static id`, `constructor(G,opts)`, `async load()`, `start()`, `fixedUpdate(h)`, `update(dt)`, `dispose()`, `debugState()`). `await G.boss.fight(id,{arena,phase})` resolves on victory.
## Story: each chapter file also exports `beats`, run by `G.quest`:
```js
export const beats = [ { id:'ch1_wake', checkpoint:'ashram_fire', async run(S) {
  S.mood('ch1_dusk', 0); await S.cine('prologue'); S.objective('obj.ch1.fire'); await S.reach('fire_circle'); await S.say('ch1.dad.01'); await S.interact('bone_stand'); S.give('asthi');
  await S.encounter({...}); S.unlock('agni'); await S.boss('shushna'); } }, ... ];
```
`S`: `G, mood(name,sec), objective(key|null), say(key)->Promise (voice + subtitle), bark(key), reach(triggerId), interact(id), encounter(spec), boss(id,opts), cine(id), wait(sec), until(fn), give(form), unlock(astra), tutorial(key,doneFn), checkpoint(id), fade(k,sec), control(on), next()`.
Every awaited call rejects with `S.Abort` when the player dies, quits or a load happens; the engine then restarts from the last checkpoint beat, so `run` must be re-entrant: set state, do not toggle it. A beat with `checkpoint` must fully describe the world it starts in (`setup(S)` optional).
Clocks: only game time (`fixedUpdate`), never setTimeout, so pause, slow motion and the harness work.
Harness: `await __H.play(seconds)` steps the simulation and lets promises settle between steps (`step(n)` does not); `shot.mjs --play s`. Bot input through `G.input.script`.
## Cinematics: `src/cinematics/sequences/<id>.js` default export `{id, dur, skippable, tracks|async run(C)}`; `await G.cine.play(id)`. Ids: prologue, bone_wakes, riverbed_reveal, baori_reveal, shushna_intro, pool_rises, gopuram_reveal, yantra_intro, tvashtr_confession, reforge, summit_reveal, vritra_intro, yawn, sandhya, release, epilogue.
