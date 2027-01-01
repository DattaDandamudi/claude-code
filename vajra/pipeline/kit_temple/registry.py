"""Piece table: name -> (generator, contract size W,H,D or None, options)."""
import tk, importlib
MODS = ['pieces_a', 'pieces_b', 'pieces_c', 'pieces_d', 'towers']
def _find(name):
    for m in MODS:
        try: M = importlib.import_module(m)
        except ModuleNotFoundError as e:
            if e.name == m: continue
            raise
        if hasattr(M, name): return getattr(M, name)
    raise KeyError(name)
def gen(name, lod): tk.Q.lod = lod; g = _find(name)(); tk.Q.lod = 0; return g
ORDER = 'pillar_square pillar_turned pillar_yali bracket beam_3 beam_6 ceiling_lotus roof_slab_6 plinth_3 plinth_corner wall_3 wall_niche_3 wall_jali_3 door_3 door_grand cornice_3 parapet_3 kakshasana_3 stair_3 stair_grand_9 floor_3a floor_3b floor_3c torana gopuram shikhara_main shikhara_small deepa_stambha dhvaja_stambha forge_hearth bellows anvil bell_large bell_large_clapper bell_small bell_small_clapper lamp_hanging diya rubble_a rubble_b rubble_c broken_pillar_a broken_pillar_b'.split()
def empties(name):
    """Local empties of a piece: suffix -> (x, y, z)."""
    try: return dict(_find(name + '_empties')())
    except KeyError: return {}
