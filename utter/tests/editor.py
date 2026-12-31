"""Talks to `utter serve` as an editor would, and checks the answers. Usage: editor.py UTTER FOLDER"""
import json, os, subprocess, sys

utter, folder = sys.argv[1:3]
p = subprocess.Popen([utter, "serve"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
count = 0


def send(method, params, answer=True):
    global count
    m = {"jsonrpc": "2.0", "method": method, "params": params}
    if answer:
        count += 1
        m["id"] = count
    b = json.dumps(m).encode()
    p.stdin.write(b"Content-Length: %d\r\n\r\n" % len(b) + b)
    p.stdin.flush()


def get():
    size = 0
    while (h := p.stdout.readline().strip()):
        if h.lower().startswith(b"content-length:"):
            size = int(h.split(b":")[1])
    return json.loads(p.stdout.read(size))


def ask(method, params):
    send(method, params)
    r = get()
    assert r["id"] == count, r
    return r["result"]


def uri(name):
    return "file://" + os.path.join(folder, name).replace(" ", "%20")


def shown(name):
    r = get()
    assert r["method"] == "textDocument/publishDiagnostics" and r["params"]["uri"] == uri(name), (r, uri(name))
    return r["params"]["diagnostics"]


def close(name):
    send("textDocument/didClose", {"textDocument": {"uri": uri(name)}}, False)
    return shown(name)


def open_(name, text):
    send("textDocument/didOpen", {"textDocument": {"uri": uri(name), "languageId": "utter", "version": 1, "text": text}}, False)
    return shown(name)


def change(name, text):
    send("textDocument/didChange", {"textDocument": {"uri": uri(name)}, "contentChanges": [{"text": text}]}, False)
    return shown(name)


def at(name, line, col):
    return {"textDocument": {"uri": uri(name)}, "position": {"line": line, "character": col}}


r = ask("initialize", {"processId": None, "rootUri": None, "capabilities": {}})
assert r["capabilities"]["hoverProvider"] and r["serverInfo"]["name"] == "utter"
send("initialized", {}, False)

# Mistakes appear with their place and go away again. Columns count halves of UTF-16.
bad = 'Say "Hello 🙂".\nLet total be 4.\nIncrease total bye 3.\n'
d = open_("a b.utter", bad)
assert len(d) == 1 and d[0]["range"]["start"] == {"line": 2, "character": 15}, d
assert d[0]["range"]["end"] == {"line": 2, "character": 20} and d[0]["severity"] == 1
assert change("a b.utter", bad.replace("bye", "by")) == []
d = change("a b.utter", 'Say "🙂" to total.')
assert d[0]["range"]["start"] == {"line": 0, "character": 12}, d  # "to" could go on with "the power of"


# What can come next.
def next_words(name, text):
    change(name, text)
    line = text.count("\n")
    here = at(name, line, len(text.split("\n")[-1].encode("utf-16-le")) // 2)
    v = ask("textDocument/completion", here)
    for w in v:
        assert w["textEdit"]["range"]["end"] == here["position"]
    return {w["label"] for w in v}


w = next_words("a b.utter", "There is a number called speed that starts at 3.\nWhen the program starts:\n    Let total be 5.\n    Increase total ")
assert "by" in w, w
w = next_words("a b.utter", "There is a number called speed that starts at 3.\nWhen the program starts:\n    Let total be 5.\n    Increase total by s")
assert "speed" in w and "by" not in w and all(x.lower().startswith("s") for x in w), w
w = next_words("a b.utter", "When the program starts:\n    Let total be 5.\n    Say t")
assert "total" in w and "the" in w, w
w = next_words("a b.utter", "Th")
assert "There" in w and "The" in w, w

# What a sentence means, in the language of the program and in English.
text = "Sea total igual a 2 más 3 por 4.\nSi total es mayor que 3:\n    Sea doble igual a total por 2.\n    Di doble.\n"
assert open_("es.utter", text) == [], text
d = change("es.utter", text.replace("igual a 2", "2"))
assert d[0]["message"].startswith("No entiendo") and d[0]["range"]["start"]["character"] == 10, d
assert change("es.utter", text) == []
h = ask("textDocument/hover", at("es.utter", 0, 4))["contents"]["value"]
assert "2 más (3 por 4)" in h and "2 plus (3 times 4)" in h, h
h = ask("textDocument/hover", at("es.utter", 3, 6))["contents"]["value"]
assert "doble" in h and "?" not in h, h

# Where a name comes from, also in another file.
open_("part.utter", 'To find "the double of (x)", use x times 2.\n')
main = 'This program continues in the file "part.utter".\nThere is a number called speed that starts at 3.\nSay the double of speed.\n'
assert open_("main.utter", main) == []
r = ask("textDocument/definition", at("main.utter", 2, 22))
assert r["uri"] == uri("main.utter") and r["range"]["start"]["line"] == 1, r
r = ask("textDocument/definition", at("main.utter", 2, 10))
assert r["uri"] == uri("part.utter") and r["range"]["start"]["line"] == 0, r
r = ask("textDocument/documentSymbol", {"textDocument": {"uri": uri("main.utter")}})
assert len(r) == 3 and r[1]["kind"] == 13, r

# A mistake in a file that is used is shown there.
send("textDocument/didChange", {"textDocument": {"uri": uri("part.utter")}, "contentChanges": [{"text": 'To find "the double of (x)", use x tims 2.\n'}]}, False)
assert len(shown("part.utter")) == 1
send("textDocument/didSave", {"textDocument": {"uri": uri("main.utter")}}, False)
got = {}
for _ in range(2):
    r = get()["params"]
    got[r["uri"]] = len(r["diagnostics"])
assert got == {uri("main.utter"): 0, uri("part.utter"): 1}, got

close("part.utter")
# Another file does not disturb the mistakes of this one, and closing takes them away.
assert len(change("a b.utter", "Sayy 5.")) == 1
assert open_("c.utter", "Say 5.") == [] and close("c.utter") == []
assert close("a b.utter") == []

# Layout.
change("a b.utter", 'when the program starts:\n  let x   be 5.   [ five ]\n\n\n\n  say   "a   b".')
r = ask("textDocument/formatting", {"textDocument": {"uri": uri("a b.utter")}, "options": {}})
assert r[0]["newText"] == 'When the program starts:\n    Let x be 5. [ five ]\n\n    Say "a   b".\n', r

# Unfinished and strange texts never stop it.
for t in ["", ".", '"', "[", "Say", "Say ", ":", "When the program starts:", "\n\n:\n  .", "a" * 5000, "(" * 300, "Say " + "(" * 300, "🙂"]:
    send("textDocument/didChange", {"textDocument": {"uri": uri("a b.utter")}, "contentChanges": [{"text": t}]}, False)
    shown("a b.utter")
    for m in ["completion", "hover", "definition", "documentSymbol", "formatting"]:
        ask("textDocument/" + m, at("a b.utter", 0, len(t)))
send("no/such", {})
assert get()["error"]["code"] == -32601
ask("shutdown", None)
send("exit", None, False)
assert p.wait() == 0
print("the editor is content")
