// The order of the story, and why each line is there. Text lives in src/ui/i18n/{en,hi}.js; this file holds everything else. build.mjs turns both into docs/SCRIPT.md and into the list that synth.py reads.
// A line: [key, trigger, intent, opts?]   opts.pace: 1 is normal, .9 slower.  opts.gap: seconds of silence the director wants after it.  opts.fx: a variation of the character's sound ('whisper', 'inside').
export const SPEAKERS = {
  dadhichi: 'Seer, dead a day. Lives in the bone. Dry, warm, never explains twice. Does not say he is proud of her; says it by making fun of how she stands. Calls her Arani when it matters and child when it hurts.',
  arani: 'Twenty-four, his student, a tracker. Says what she sees. When she is afraid she gets more exact, not louder. Was twelve when the river stopped.',
  tvashtr: 'The maker. A vast man speaking softly so that nothing else breaks. He talks about his work because he cannot talk about his son, and then he does.',
  vritra: 'Made of grief, twelve years old, the size of a mountain. Not wicked. Short words, long breath. He is holding on.',
  shushna: 'Drought. He has never left anybody. Dry, close, almost kind.',
  yantra: 'A door that can think. Counts. Worries about its maker.',
  indra: 'Never seen. Thunder that has had twelve years to think.',
};
export const SCENES = [
  { id: 'prologue', title: 'Prologue: the last account', where: 'Black, then ember light. Painted relief in the style of the Baori murals, moved by firelight', cine: 'prologue (70 s)', note: 'Dadhichi tells it as he would tell it to children. Every sentence lands on an image: seven daughters as seven rivers, the fire, the serpent lying down. The last line is not narration any more. He is talking to her, and we cut to her face.', lines: [
    ['pro.dad.01', 'Cine start, after 3 s of river sound that then stops', 'We should love the rivers before we hear they are gone. Daughters, not resources.', { gap: 1.6 }],
    ['pro.dad.02', 'Image: the smith at the fire', 'State the wound once, flat. "Grow" is the word that made Vritra. He will hear it again in chapter 3 from the man who said it.', { gap: 1.2 }],
    ['pro.dad.03', 'Image: the thing in the fire opens its eyes', 'The whole game in one sentence. Refuse the word evil early, so that the ending is not a twist.', { gap: 1.4 }],
    ['pro.dad.04', 'Image: coils settle on the three horns', 'He lay down. That is all he did.', { gap: 2 }],
    ['pro.dad.05', 'Image: a storm goes to the mountain and does not come back', 'Twelve years of drought, and the king of the gods is missing. No blame.', { gap: 1.4 }],
    ['pro.dad.06', 'Image: an old man sits down in a river and closes his eyes', 'The greatest sacrifice in the story, told as a small household matter. He undersells it because he means it.', { gap: 1.6 }],
    ['pro.dad.07', 'Cut to Arani, dusk, at the edge of the clearing', 'Narrator becomes teacher in the space of a breath. Gameplay begins on "The light is going".', { gap: .5 }],
  ] },
  { id: 'ch1_wake', title: 'Chapter 1, the clearing', where: 'Dadhichi\'s ashram, dusk. Arani has sat at the edge since the pyre burned down', note: 'The tutorials are an argument between two people who love each other and will not say so.', lines: [
    ['ch1.dad.01', 'Control given; 2 s later. With tut.move', 'He is dead and he is nagging her. First laugh, first lump in the throat.'],
    ['ch1.ara.01', 'Straight after', 'She is not surprised. She is angry with him.'],
    ['ch1.dad.02', 'Straight after', 'He will not argue the point. He wants her on her feet.'],
    ['ch1.dad.03', 'After 4 m of walking, if the camera has not been raised. With tut.look', 'Teach the camera with an observation about grief. Chapter 4 cashes it in.'],
  ] },
  { id: 'bone_wakes', title: 'The bone wakes', where: 'The ash pit', cine: 'bone_wakes (18 s), on ch1.fire interact', note: '', lines: [
    ['ch1.dad.04', 'She stands over the ash', 'Let her be horrified for exactly one second, then move.'],
    ['ch1.ara.02', 'Her fingers close on it', 'The first thing she has felt in a day.', { pace: .92 }],
    ['ch1.dad.05', 'She lifts it; the copper wire lights', 'Tenderness, disguised as a complaint about grip.'],
  ] },
  { id: 'ch1_bells', title: 'Three bells', where: 'The old banyan', note: 'Throw, then recall. The recall is the emotional centre of the whole design: he comes back.', lines: [
    ['ch1.dad.06', 'Near the banyan. With tut.throw', 'Permission to be angry with him.'],
    ['ch1.dad.07', 'Bone is lodged and she walks toward it, or 2 s after the first throw. With tut.recall', 'Expect me. She has to trust that he will come.'],
    ['ch1.ara.03', 'First catch', 'She is not talking about the throw.', { pace: .9 }],
    ['ch1.dad.08', 'Straight after', 'Neither is he. He tells her the price here, lightly, and she does not hear it until the forge.'],
  ] },
  { id: 'ch1_husks', title: 'The field stands up', where: 'The dry field below the clearing', note: 'Lines play over a fight: each is under four seconds and none is needed to win.', lines: [
    ['ch1.dad.09', 'Encounter ch1.husks start', 'Quiet, because she has not looked behind her yet.'],
    ['ch1.dad.10', '1.5 s later. With tut.light', 'Name the enemy as thirst, not as people.'],
    ['ch1.dad.11', 'First melee wind-up of the second wave. With tut.parry', 'The parry, taught as their old habit.'],
    ['ch1.dad.12', 'She is hit twice, or the third wave. With tut.dodge', 'The one joke he allows himself in a fight.'],
  ] },
  { id: 'ch1_agni', title: 'Agni answers', where: 'Back at the fire', note: 'She asks; she is given. Nobody takes power from a god in this game.', lines: [
    ['ch1.dad.13', 'ch1.fire, second interact. With tut.agni', 'He has been through that fire. He can introduce her.'],
    ['ch1.dad.14', 'When the Agneya has lit the gate lamp', 'Sarasvati is a person and a grave. He hears her not answering, and answers that.'],
  ] },
  { id: 'ch1_river', title: 'The dry river', where: 'The bed of the Sarasvati', note: 'Walking. No enemies for the first forty metres. Leave real gaps.', lines: [
    ['ch1.ara.04', '12 m into the riverbed', 'The first thing she volunteers. It is the quiet that hurts.', { gap: 1.8 }],
    ['ch1.dad.15', 'After a pause of 1.8 s', 'A teacher\'s question. He knows the answer.'],
    ['ch1.ara.05', 'Straight after', 'Plant. The last line of the game is this line.', { pace: .92 }],
  ] },
  { id: 'riverbed_reveal', title: 'The mountain is held', where: 'The bend, Trikakud above the dust', cine: 'riverbed_reveal (14 s)', note: 'Vritra\'s coil slides one length. Nothing else moves.', lines: [
    ['ch1.ara.06', 'The coil slides', 'Exact, and therefore frightened.'],
    ['ch1.dad.16', 'Straight after', 'Held, as a child holds something. The word comes back in vritra.hold.'],
    ['ch1.ara.07', 'After a beat', 'The size of it.'],
    ['ch1.dad.17', 'Straight after', 'He does not say yes to "kill". He says reach.'],
  ] },
  { id: 'ch1_diya', title: 'Lamps', where: 'The roadside diya; then the far rim', note: '', lines: [
    ['ch1.dad.18', 'First diya. With tut.diya', 'The checkpoint, explained as something a worried elder would say.'],
    ['ch1.ara.08', 'ch1.lamps, lamps seen ahead', 'Somebody is still hoping. End the chapter on it.', { pace: .94 }],
  ] },
  { id: 'baori_reveal', title: 'Chapter 2, the well', where: 'The rim of the Baori, blue hour', cine: 'baori_reveal (16 s)', note: 'The camera goes over the edge and keeps going down.', lines: [
    ['ch2.ara.01', 'Camera reaches the third level', 'What people will do for water.'],
    ['ch2.dad.01', 'Camera reaches the pool', 'The royal joke. Who is remembered, and for what.'],
  ] },
  { id: 'ch2_rim', title: 'The rule of the pool', where: 'First landing', note: '', lines: [
    ['ch2.dad.02', 'First flight of stairs', 'The villain arrives as someone who suffers.'],
    ['ch2.dad.03', 'First fire-pillar. With tut.pillar', 'The plan: bait a thirsty thing with the only thing it can drink.'],
  ] },
  { id: 'ch2_gallery', title: 'The murals', where: 'The queen\'s pavilion, lit only by the Agneya', note: 'She reads the official version of her own story on a wall. He knows what is missing.', lines: [
    ['ch2.ara.02', 'Agneya lights serpent_relief', 'She has started to doubt the picture.'],
    ['ch2.dad.04', 'After 1 s', 'He nearly tells her.'],
    ['ch2.ara.03', 'Straight after', 'She never misses it.'],
    ['ch2.dad.05', 'After a pause of 1.5 s', 'He changes the subject, and she lets him. Tvashtr answers her, one chapter later.', { pace: .95 }],
  ] },
  { id: 'shushna_intro', title: 'Shushna comes down', where: 'The pool', cine: 'shushna_intro (16 s)', note: '', lines: [
    ['shushna.kindling', 'He unfolds from the dust beneath the fourth pillar', 'Arani means fire-stick. He knows her name and turns it into food.'],
    ['shushna.stayed', 'He circles', 'Cruel because he believes it. Drought is the only thing that never left her.', { pace: .95 }],
    ['ch2.ara.04', 'She sets her feet', 'Four words. Bar rises on them.'],
  ] },
  { id: 'shushna_fight', title: 'Shushna', where: 'The pool', note: 'dad.06 once, before the first ribs open. The rest are barks: see cues.js.', lines: [
    ['ch2.dad.06', 'boss:open {part: ribs}, first time, or 25 s into the fight', 'Tells the player what to do. Also: he can feel that she will be sorry for it.'],
    ['shushna.flame', 'boss:cue grasp, at most twice', 'Begging. Not taunting.'],
    ['shushna.thirst', 'boss:phase 2', 'His philosophy. It is wrong, and it is not stupid.'],
    ['shushna.mouthful', 'boss:outro reach, he gets to the water', 'The fight ends with him getting what he wanted, and it ends him.', { pace: .9 }],
  ] },
  { id: 'ch2_after', title: 'Afterwards', where: 'The pool, steam', note: 'Do not rush this. Combat music is gone; one drip.', lines: [
    ['ch2.ara.05', '3 s after boss:end', 'She has just learned something she did not want to.'],
    ['ch2.dad.07', 'After a beat', 'The thesis, given as advice for later.'],
    ['ch2.dad.08', 'ch2.water prompt appears', 'An oath, not a power-up.'],
    ['ch2.ara.06', 'Her hand goes in', 'She promises the water, and she does not yet know it will cost him.', { pace: .93 }],
  ] },
  { id: 'pool_rises', title: 'The water rises', where: 'Up the stairs, with the water behind', cine: 'pool_rises (12 s), then play', note: '', lines: [
    ['ch2.ara.07', 'The first step goes under', 'The only time in the game that she sounds twelve.', { pace: 1.06 }],
    ['ch2.dad.09', 'Straight after', 'He is dead and made of bone, and worried about swimming. End the chapter on a laugh.'],
  ] },
  { id: 'gopuram_reveal', title: 'Chapter 3, somebody is hammering', where: 'The elephant avenue, dead of night', cine: 'gopuram_reveal (14 s), mostly silent', note: 'One hammer stroke every four seconds from here until ch3.ara.06. It is the heartbeat of the chapter.', lines: [
    ['ch3.dad.01', 'Third elephant pair, on a hammer stroke', 'He and Tvashtr were friends. Hear it.'],
    ['ch3.ara.01', 'Straight after', 'A practical question.'],
    ['ch3.dad.02', 'After the next stroke', 'The saddest joke in the script. Play it dry.'],
  ] },
  { id: 'ch3_halls', title: 'The half-made hall', where: 'Bronzes lit from behind', note: '', lines: [
    ['ch3.ara.02', 'She passes the third bronze', 'Discovery.'],
    ['ch3.dad.03', 'Straight after', 'He has known since the first one.'],
    ['ch3.dad.04', 'The bell behind the bars. With tut.through', 'The mechanic that wins the next fight, and a line about Tvashtr.'],
  ] },
  { id: 'yantra_intro', title: 'The doorkeeper', where: 'The court', cine: 'yantra_intro (14 s)', note: 'It is not hostile. It has a job.', lines: [
    ['yantra.halt', 'It stands up; five metres of bronze', 'Procedure.'],
    ['ch3.ara.03', 'She does not raise the bone; she shows it', 'It asked what she carries. This is the truth.'],
    ['yantra.weigh', 'Straight after; the halberd lifts on "Three"', 'The fight is the scale. It counts beats in its attacks as well.'],
  ] },
  { id: 'yantra_end', title: 'Weighed', where: 'The court', note: '', lines: [
    ['yantra.true', 'boss:outro bow', 'It kneels. Even the door is worried about him.'],
  ] },
  { id: 'tvashtr_confession', title: 'The confession', where: 'The forge, where the sanctum should be', cine: 'tvashtr_confession (80 s)', note: 'Tvashtr never looks straight at her until tva.06. Keep the hammer in his hand. Long gaps.', lines: [
    ['ch3.tva.01', 'She holds out the bone', 'He recognises a friend by his forearm.', { gap: 1.5 }],
    ['ch3.tva.02', 'He turns back to the wall', 'He has never told a person.', { gap: 1.8 }],
    ['ch3.tva.03', 'He looks at the fire', 'The prologue from the inside. He does not say who did it. The Codex does.', { gap: 1.4 }],
    ['ch3.tva.04', 'He opens and closes his hand', 'The true cause of the drought: a father who could not let go made a child who cannot.', { gap: 2 }],
    ['ch3.ara.04', 'She makes herself say it', 'She will not trick him.'],
    ['ch3.tva.05', 'He sets the hammer down', 'He has been ready for twelve years, and hoping.', { gap: 1.2 }],
    ['ch3.tva.06', 'He looks at her at last', 'If she remembers one thing from this temple, it is the age.', { gap: 2 }],
    ['ch3.ara.05', 'He reaches for the bone; she does not let go', 'She has understood.'],
    ['ch3.dad.05', 'In her hand', 'She is named for the fire-stick. He chose the question long ago.', { pace: .94, gap: 2 }],
    ['ch3.dad.06', 'She gives him up', 'The last thing he says to her at full voice. Not goodbye. Posture.', { pace: .92 }],
  ] },
  { id: 'reforge', title: 'The reforging', where: 'The forge', cine: 'reforge (45 s), three hammer blows in play', note: 'Tvashtr\'s terms between the blows. On the third blow every bell in the temple rings, and Dadhichi is silent from here.', lines: [
    ['ch3.tva.07', 'After the first blow', 'The terms of the old treaty, as a father\'s panic.'],
    ['ch3.tva.08', 'After the third blow', 'Tells her when to go. And what he hopes.'],
    ['ch3.tva.09', 'She lifts the vajra. With tut.vayu', 'The Vayavya. He is not coming back to this anvil.'],
  ] },
  { id: 'ch3_gate', title: 'The north gate', where: 'The gate, wind', note: '', lines: [
    ['ch3.ara.06', '4 s after the hammer stops; he does not answer', 'Two silences. She asks about the second because she cannot ask about the first.'],
  ] },
  { id: 'ch4_stair', title: 'Chapter 4, the stair', where: 'The windstair, before dawn', note: 'She talks to somebody who is not there. Nobody answers, and the player waits for it.', lines: [
    ['ch4.ara.01', 'The coil slides past the second terrace', 'A tracker reading an animal. It is a diagnosis.'],
    ['ch4.ara.02', 'The ledge', 'How far she has come, and how small it was.'],
    ['ch4.ara.03', '5 s later if the player stays', 'Leave 3 s of wind after it. He does not.', { pace: .94 }],
  ] },
  { id: 'summit_reveal', title: 'The ring', where: 'The summit, the sky colourless', cine: 'summit_reveal (12 s)', note: '', lines: [
    ['ch4.dad.01', 'She is looking at her feet. One breath, almost the wind', 'The only thing he says after the forge. It may not be him. Callback to ch1.dad.03.', { fx: 'whisper' }],
  ] },
  { id: 'vritra_intro', title: 'Vritra', where: 'The ring of seven mouths', cine: 'vritra_intro (20 s)', note: 'He uncoils like someone being woken.', lines: [
    ['vritra.who', 'His eye opens. Also fired by vritra.js', 'A child\'s first question. The wrong answer is in it.'],
    ['vritra.hold', 'After 1.5 s', 'He explains himself completely, and it is a good reason.'],
  ] },
  { id: 'vritra_fight', title: 'The fight', where: 'The ring', note: 'vritra.* lines are fired by src/game/boss/vritra.js. Arani answers from the chapter.', lines: [
    ['vritra.drink', 'First river opens, boss:phase 2', 'Fear of losing things.'],
    ['ch4.ara.04', '1 s after it', 'She corrects him, and herself.'],
    ['indra.kind', 'Yawn cine: after the second thunder inside him', 'The king of the gods, who came to kill him, asks for mercy for him.', { fx: 'inside' }],
    ['vritra.enough', 'boss:phase 3', 'Twelve-year-olds say this at the end of very long days.', { pace: .92 }],
  ] },
  { id: 'sandhya', title: 'Neither day nor night', where: 'The ring, the sky goes white-gold', cine: 'sandhya (no cut; control stays)', note: 'The game gets out of the way. One throw.', lines: [
    ['vritra.sandhya', 'Sandhya begins', 'He understands what his father did. So do we.', { pace: .92 }],
    ['ch4.ara.05', 'The player is holding aim; foam gathers', 'She says to him what nobody said to her.', { pace: .9 }],
    ['vritra.thanks', 'He bows his head, 2 s after the throw lands', 'Tvashtr\'s only condition, met.', { pace: .9 }],
  ] },
  { id: 'release', title: 'The release', where: 'The mountain', cine: 'release (40 s), verse.release on screen', note: 'RV 1.32.2 appears in Devanagari, IAST and translation as the seven rivers go.', lines: [
    ['vritra.last', 'The long exhale; stone runs up the coils', 'His answer to vritra.hold, word for word.', { pace: .88 }],
    ['ch4.ara.06', 'First rain on her face', 'Petrichor. She was twelve.', { pace: .92 }],
  ] },
  { id: 'epilogue', title: 'Chapter 5, the river', where: 'Naimisha, some weeks later, morning', cine: 'epilogue (35 s)', note: 'Narration has passed from Dadhichi to her. Green field, full river, a second sitting place by the fire.', lines: [
    ['ep.ara.01', 'The ashram, smoke from the hearth', 'She kept her word. A plough is how you know he will live.', { gap: 1.6 }],
    ['ep.ara.02', 'Far thunder; her back straightens', 'Callback to "Stand up straight, child".', { gap: 1.6 }],
    ['ep.ara.03', 'Night, remembered', 'The quiet was the wound.', { gap: 1 }],
    ['ep.ara.04', 'The river; hold; cut to black on the sound', 'The last line of the game. "Like someone in the next room."', { pace: .92 }],
  ] },
  { id: 'barks', title: 'Arani in a fight', where: 'Anywhere', note: 'Fired by src/ui/i18n/cues.js. Rare on purpose: a line heard twice in one fight is a line too many.', lines: [
    ['bark.ara.fight.1', 'encounter:start, 60%', 'Ready.'], ['bark.ara.fight.2', 'encounter:start, 60%', 'Tracker.'], ['bark.ara.catch.1', 'vajra:catch perfect, 25%', 'To him. After the forge it means something else.'], ['bark.ara.parry.1', 'player:parry, 20%', 'Dry satisfaction. She is his student.'],
    ['bark.ara.clear.1', 'encounter:end, 70%', 'An instruction to herself.'], ['bark.ara.clear.2', 'encounter:end, 70%', 'No triumph over thirst.'], ['bark.ara.low.1', 'health under a quarter', 'Refusal.'], ['bark.ara.low.2', 'health under a quarter', 'In his manner.'], ['bark.ara.wake.1', 'After a death', 'So is she.'], ['bark.ara.rudra.1', 'rudra:start', 'She wants Indra to hear.'],
  ] },
];
const SP = { dad: 'dadhichi', ara: 'arani', tva: 'tvashtr', vritra: 'vritra', shushna: 'shushna', yantra: 'yantra', indra: 'indra' };
export const speakerOf = (k) => { const p = k.split('.'); return SP[p[0]] || SP[p[1]] || 'narrator'; };
export const LINES = SCENES.flatMap((s) => s.lines.map(([key, trigger, intent, o = {}]) => ({ key, scene: s.id, speaker: speakerOf(key), trigger, intent, pace: o.pace || 1, gap: o.gap || 0, fx: o.fx || null })));
