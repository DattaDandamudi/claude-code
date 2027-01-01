"""Text to the phonemes Kokoro was trained on. English gets an Indian-English mapping (retroflex t and d, a soft v, tapped r, pure long e and o), because Hindi-trained voices are at home in those sounds;
names never go through the English rules at all. Hindi goes through espeak's Hindi rules, with corrections where those delete the wrong schwa."""
import re, logging
logging.getLogger('phonemizer').setLevel(logging.ERROR)

# Names and Sanskrit words, as an Indian narrator says them. Written in the symbols of the Hindi voices.
NAMES = {
    'arani': 'ˈʌɾəɳi', 'tvashtr': 'tʋˈʌʂʈɾɪ', 'dadhichi': 'dədʰˈiːʧi', 'vritra': 'ʋɾˈɪtɾə', 'shushna': 'ʃˈʊʂɳə', 'indra': 'ˈɪndɾə', 'agni': 'ˈʌɡni', 'varuna': 'ʋˈʌɾʊɳə', 'sarasvati': 'səɾˈʌsʋətiː',
    'gurudev': 'ɡˈʊɾʊdˌeːʋ', 'soma': 'sˈoːmə', 'vajra': 'ʋˈʌʤɾə', 'ashram': 'ˈaːʃɾəm',
}
# English words that the mapping below leaves unclear: a listener model heard 'choir' and 'wade' when these ended in a retroflex t
WORDS = {'quiet': 'kwˈIət', 'weight': 'wˈeːt'}
HI = {  # word: phonemes. Filled by looking at every word of the script (synth.py words)
    'अरणि': 'ˈʌɾəɳɪ', 'त्वष्टा': 'tʋˈʌʂʈaː', 'वज्र': 'ʋˈʌɟɾə', 'दधीचि': 'dədʰˈiːcɪ', 'माँगना': 'mˈaːŋɡnaː', 'माँगने': 'mˈaːŋɡneː', 'पहुँचना': 'pəhˈũncnaː', 'पहुँचने': 'pəhˈũncneː', 'विनय': 'ʋˈɪnəj', 'बावड़ी': 'bˈaːʋəɽˌi',
}
E2M = [('a^ɪ', 'I'), ('a^ʊ', 'W'), ('d^ʒ', 'ʤ'), ('t^ʃ', 'ʧ'), ('e^ɪ', 'A'), ('ɔ^ɪ', 'Y'), ('ə^ʊ', 'Q'), ('o^ʊ', 'O'), ('d^z', 'ʣ'), ('t^s', 'ʦ')]
_be = {}
def espeak(text, lang):
    import espeakng_loader
    from phonemizer.backend.espeak.wrapper import EspeakWrapper
    from phonemizer.backend import EspeakBackend
    if lang not in _be:
        EspeakWrapper.set_library(espeakng_loader.get_library_path())
        try: EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
        except Exception: pass
        _be[lang] = EspeakBackend({'en': 'en-gb', 'hi': 'hi'}[lang], preserve_punctuation=True, with_stress=True, tie='^', language_switch='remove-flags')
    return _be[lang].phonemize([text])[0].strip()

def tidy(p):
    for a, b in E2M: p = p.replace(a, b)
    return p.replace('^', '').replace('͡', '').replace('-', '')

def indian(p, level=2):
    """level 0: as espeak. 1: vowels, v and r. 2: also retroflex t and d. 3: also w as v, and th as a dental stop; true to many speakers, but it turned 'one' into 'von' and 'they' into 'day', which is a caricature we do not want."""
    p = re.sub('a(?!ː)', 'æ', p)
    if level >= 1:
        for a, b in (('A', 'eː'), ('Q', 'oː'), ('O', 'oː'), ('ɹ', 'ɾ'), ('v', 'ʋ'), ('ɒ', 'ɔ'), ('ɐ', 'ə'), ('ɪəɹ', 'ɪəɾ')): p = p.replace(a, b)
    if level >= 3:
        for a, b in (('w', 'ʋ'), ('θ', 'tʰ'), ('ð', 'd̪')): p = p.replace(a, b)
    if level >= 2: p = re.sub(r't(?!ʰ)', 'ʈ', p); p = re.sub(r'd(?!̪)', 'ɖ', p); p = p.replace('̪', '')
    return p

def en(text, level=2):
    """Word by word for the names, in one piece for everything between them, so that sentence rhythm survives."""
    toks = re.split(r"([A-Za-z']+)", text); out, buf, marks = [], '', []
    for t in toks:
        k = t.lower()
        if k in NAMES or k in WORDS: buf += '\u0001'; marks.append(NAMES.get(k) or ('\u0002' + WORDS[k]))
        else: buf += t
    parts = re.split('(\u0001)', buf); i = 0
    for p in parts:
        if p == '\u0001':
            m = marks[i]; i += 1; out.append(m.lstrip('\u0002'))
        elif re.search('[A-Za-z]', p):
            lead = re.match(r'^[^A-Za-z]*', p).group(0); tail = re.search(r'[^A-Za-z]*$', p).group(0); mid = p[len(lead):len(p) - len(tail)]
            out.append(lead + indian(tidy(espeak(mid, 'en')), level) + tail)
        else: out.append(p)
    p = re.sub(r'\s+', ' ', ''.join(out)).strip()
    return re.sub(r'(?<![^\s])I(?=\s)', 'ˌI', p)   # 'I' alone keeps a little weight, or it vanishes at the head of a sentence

def hi(text):
    text = text.replace('।', '.').replace('\u200d', ''); out = []
    for t in re.split(r'([\u0900-\u097F]+)', text):
        if t in HI: out.append('\u0001' + HI[t])
        else: out.append(t)
    res, run = [], ''
    def flush():
        nonlocal run
        if re.search('[\u0900-\u097F]', run):
            lead = re.match(r'^[^\u0900-\u097F]*', run).group(0); tail = re.search(r'[^\u0900-\u097F]*$', run).group(0)
            res.append(lead + tidy(espeak(run[len(lead):len(run) - len(tail)], 'hi')) + tail)
        else: res.append(run)
        run = ''
    for t in out:
        if t.startswith('\u0001'): flush(); res.append(t[1:])
        else: run += t
    flush(); p = re.sub(r'\s+', ' ', ''.join(res)).strip()
    return p.replace('ɽ', 'r.')   # espeak writes the flap of बड़ा as r and a full stop, and that is the spelling the Hindi voices learned: with the proper symbol a listener model hears मोजो for मोड़ो
