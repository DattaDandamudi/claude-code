// What ships, per file. Measured reasons, largest first. `cap`: the largest map side that stays (levels above it are cut off, the rest is bit for bit the same).
// `split`: [images, side]: what lies above that side goes to textures/tops_<id>.bin and arrives right after the first picture. `sharp`: 4096 maps the loader shows at 4096 from the medium preset on (faces).
// `colors`: COLOR_0 of the kits is data (AO, wear, dirt) and keeps 6 bits; its fourth channel is read by nobody. `uv`: texture coordinates of the kits in steps of 2^-13 m, a quarter of a texel. `parts`: which pieces go to which file (first match wins, 'x' = not used by the game).
export const CAP = 2048; // every preset but one reads at most 2048; the materials repeat every 1 to 4 m, so 2048 is 500 to 2000 texels a metre, which is more than a 1440p frame resolves at the camera's 2.5 m
export const MODELS = {
  hero_arani: { split: [[/^skin_(col|nrm)$/, 2048], [/^(cloth|leather|scarf)_(col|nrm|orm)$/, 1024]] },
  // encoded anew from the painted maps, UASTC level 2, RDO 2 (orm of the bone 4): w_(asthi|vajra)_(nrm|orm); ETC1S q 255: skin_col
  vajra: { split: [[/^w_(asthi|vajra)_/, 1024]] }, anim_humanoid: {}, enemy_husk: { split: [[/^husk_(col|nrm|arm)$/, 1024]] }, enemy_brute: {}, enemy_spitter: {}, boss_shushna: { cap: [[/^shushna_shushna_net_/, 1024]] }, boss_yantra: {},
  vritra_head: { sharp: /^vritra_head_(col|nrm)$/ }, vritra_body: {},
  nature: { parts: [['x', /^tree_[ab]$/], ['', /./]], cap: [[/^nature_(wood_tree_[ab]|sapling_a)_col$/, 1024]], split: [[/^nature_(boulder_[abc]|scree)_(col|nrm)$/, 1024]] }, // the trees had 1550 texels a metre, the sapling 1520 nature_cliffs: {},
  // who places what was read from the four built chapters (pieces per chapter)
  kit_ashram: { colors: 6, uv: 13, parts: [['x', /^banyan_pillar$/], ['__b', /^(baskets|bell_hang_[abc]|cart|cot|firewood|manuscripts|pots_[ab]|water_trough_dry)$/], ['', /./]] },
  kit_baori: { colors: 6, uv: 13, parts: [['__b', /^(bell_post|broken_ring_[ab]|cairn|lamp_pillar|rim_edge_5|rim_wall_5)$/], ['__d', /^(ring_center|ring_segment|river_mouth|stair_wind_5|chhatri)$/], ['', /./]] },
  kit_temple: { colors: 6, uv: 13, parts: [['__a', /^diya$/], ['__b', /^(torana|lamp_hanging|rubble_[abc]|broken_pillar_[ab])$/], ['__d', /^(pillar_square|pillar_turned|beam_6|shikhara_small)$/], ['x', /^(bell_small|bell_small_clapper|plinth_corner)$/], ['', /./]] },
  kit_statues: { sharp: /^statues_[ab]_nrm$/, split: [[/^ash_(col|nrm)$/, 2048]], rename: { __a: (n) => n.replace('statues_b', 'ash') }, parts: [['x', /^kirtimukha_panel$/], ['__a', /^rishi_seated_embers$/], ['', /./]] },
};
/** Standalone maps nothing in the game asks for (no material, no GLB, no script names them). */
export const UNUSED = /^(mud_wet|skin_ash_crack|serpent_scales|cloth_silk)_(col|nrm|arm)$|^trim_height$/;
