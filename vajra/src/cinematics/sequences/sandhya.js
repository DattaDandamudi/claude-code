// Neither day nor night. Not a film: she keeps her hands, the world only holds its breath. The rain stops in the air, one bird is wrong about the hour, and the light comes in flat under the cloud.
export default {
  id: 'sandhya', dur: 4.6, passive: true,
  *run(C) {
    const G = C.G, P = G.player?.pos; C.music('silence', { fade: 1.2 }); G.audio?.graph?.duck?.('hush', { music: -18, amb: -14, hold: 3.4, attack: 0.5, release: 2.5 }); G.events.emit('world:rain', { k: 0 }); C.sfx('chapter_boom', { gain: 0.35, rate: 0.7 }); G.time?.slow?.(0.55, 1.1); yield 1.1;
    if (P) { C.fx('lotus_bloom', { pos: [P.x + 1.2, P.y, P.z - 1], scale: 0.5 }); C.sfx('koel', { pos: [P.x + 14, P.y + 8, P.z - 9], gain: 0.5 }); } yield 1.6; C.sfx('gust', { gain: 0.18, rate: 0.8 }); yield 1.9;
  },
  end(C) { C.music('ch4_sandhya', { fade: 3 }); },
};
