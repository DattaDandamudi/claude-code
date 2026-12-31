"""Random programs, each written twice: in Utter and in Python. Both must print the same.

usage: compare.py UTTER FOLDER FIRST LAST [loops]     (seeds; one program with many statements per seed)

With "loops", the programs are all about loops that work on the items of lists of numbers. The compiler does several
rounds of those at once, which nobody must be able to notice: not from the results, not when two names are the same
list, and not from the place where an item is missing.
"""
import os, random, re, resource, subprocess, sys

# A program that grows without end must not take the machine with it.
resource.setrlimit(resource.RLIMIT_AS, (1 << 30, 1 << 30))

HELP = '''
import math
def num(x):
    x = float(x)
    if not math.isfinite(x): return {"inf": "infinity", "-inf": "-infinity"}.get(repr(x), "not a number")
    if x == 0: return "0"
    m, _, e = ("%r" % abs(x)).partition("e")
    a, _, b = m.partition(".")
    b = "" if b == "0" else b
    digits, point = (a + b).lstrip("0"), len(a) + int(e or 0)
    point -= len(a + b) - len((a + b).lstrip("0"))
    digits = digits.rstrip("0")
    n = len(digits)
    if n <= point <= 21: t = digits + "0" * (point - n)
    elif 0 < point <= 21: t = digits[:point] + "." + digits[point:]
    elif -7 < point <= 0: t = "0." + "0" * -point + digits
    else: t = digits[0] + ("." + digits[1:] if n > 1 else "") + "e" + str(point - 1)
    return "-" * (x < 0) + t
def show(v):
    if isinstance(v, bool): return "yes" if v else "no"
    if isinstance(v, (int, float)): return num(v)
    if isinstance(v, str): return v
    if isinstance(v, dict): return "(" + ", ".join(k + ": " + show(x) for k, x in v.items()) + ")"
    return "(" + ", ".join(map(show, v)) + ")"
def copy(v):
    return [copy(x) for x in v] if isinstance(v, list) else dict(v) if isinstance(v, dict) else v
def say(v): print(show(v))
def whole(x): return float(math.floor(x))
def part(v, a, b): return v[max(0, int(a) - 1):max(0, int(b))]
def place(x, v):
    if isinstance(v, str): return float(v.find(x) + 1)
    return float(v.index(x) + 1) if x in v else 0.0
def has(a, b): return b in a
def pick(i, l): return l[int(whole(abs(i)) % 2)]
def look(m, k, other): return m[k] if k in m else other()
def put(a, b):
    b = dict(b)
    a.clear()
    a.update(b)
def add(a, b): return tuple(x + y for x, y in zip(a, b))
def sub(a, b): return tuple(x - y for x, y in zip(a, b))
def scale(a, k): return tuple(x * k for x in a)
'''
WORDS = ["", "a", "ab", "b", "ban", "naïve", "x,y", "世界", "Zoë", "0", "12"]
KINDS = ["num", "text", "nums", "texts", "pos", "table", "poss", "rows"]
NAMES = {"num": "numbers", "text": "texts", "pos": "positions", "nums": "lists of numbers"}


class Make:
    def __init__(self, seed):
        self.r = random.Random(seed)
        self.u, self.p = [], []
        self.count = 0
        self.funcs = []
        self.acts = []

    def name(self):
        self.count += 1
        c, t = self.count, ""
        while c:
            c, d = divmod(c - 1, 26)
            t = chr(97 + d) + t
        return "v" + t

    def pick(self, scope, kind):
        l = [n for n, k, _ in scope if k == kind]
        return self.r.choice(l) if l else None

    # Every value is a pair: Utter, Python. Everything is in parentheses, so no sentence has two meanings.
    def value(self, kind, scope, deep=0):
        r, v = self.r, self.pick(scope, kind)
        if v and (deep > 2 or r.random() < 0.35):
            return v, f"copy({v})" if kind not in ("num", "text", "pos") else v
        again = lambda k: self.value(k, scope, deep + 1)
        calls = [f for f in self.funcs if f[1] == kind]
        if calls and deep < 3 and r.random() < 0.3:
            n, _, takes, _ = r.choice(calls)
            a = [again(k) for k in takes]
            return "(the " + n + " of " + " with ".join(x[0] for x in a) + ")", f"{n}({', '.join(x[1] for x in a)})"
        return getattr(self, "a_" + kind)(again, deep, scope)

    def a_num(self, v, deep, scope):
        r = self.r
        if deep > 2 or r.random() < 0.2:
            x = r.choice([0, 1, 2, 3, 5, 7, -1, -4, 0.5, 2.25, 10, 63])
            return str(x), repr(float(x))
        k = r.randrange(17)
        a, b = v("num"), v("num")
        if k < 3:
            w, o = [("plus", "+"), ("minus", "-"), ("plus", "+")][k]
            return f"({a[0]} {w} {b[0]})", f"({a[1]} {o} {b[1]})"
        if k == 3:
            return f"(({a[0]} times {b[0]}) kept small)", f"kept({a[1]} * {b[1]})"
        if k == 4:
            return f"({a[0]} divided by (the absolute value of {b[0]} plus 1))", f"({a[1]} / (abs({b[1]}) + 1))"
        if k == 5:
            return f"((the whole part of {a[0]}) modulo 7)", f"(whole({a[1]}) % 7)"
        if k == 6:
            return f"(the larger of {a[0]} and {b[0]})", f"max({a[1]}, {b[1]})"
        if k == 7:
            return f"(the whole part of {a[0]})", f"whole({a[1]})"
        if k == 8:
            c = self.test(v)
            return f"(either, when {c[0]}, {a[0]} or else {b[0]})", f"({a[1]} if {c[1]} else {b[1]})"
        if k == 9:
            p = v("pos")
            i = r.randrange(3)
            return f"(the {'xyz'[i]} of {p[0]})", f"{p[1]}[{i}]"
        if k == 10:
            t = v("text")
            return f"(the length of {t[0]})", f"float(len({t[1]}))"
        if k in (11, 12):
            l = v(r.choice(["nums", "texts", "poss", "rows"]))
            return f"(the length of {l[0]})", f"float(len({l[1]}))"
        if k == 13 and r.random() < 0.3:
            l = v("nums")
            return f"(item ((the whole part of (the absolute value of {a[0]})) modulo 2 plus 1) of ((a list of {b[0]}, 7) followed by {l[0]}))", f"pick({a[1]}, [{b[1]}, 7.0] + {l[1]})"
        if k == 13:
            n = self.pick(scope, "nums")
            if n:
                e = f"(either, when {n} is empty, {b[0]} or else item ((the whole part of (the absolute value of {a[0]})) modulo (the larger of 1 and the length of {n}) plus 1) of {n})"
                return e, f"({b[1]} if not {n} else {n}[int(whole(abs({a[1]})) % len({n}))])"
        if k == 14:
            t, m = v("text"), self.pick(scope, "table")
            if m:
                return f"(the entry for {t[0]} in {m}, or {a[0]} if there is none)", f"look({m}, {t[1]}, lambda: {a[1]})"
        if k == 15:
            t = v("text"), v("texts")
            return f"(the place of {t[0][0]} in {t[1][0]})", f"place({t[0][1]}, {t[1][1]})"
        if k == 16:
            l = v("nums")
            return f"(the last item of ({l[0]} followed by (a list of {a[0]})))", f"({l[1]} + [{a[1]}])[-1]"
        return a

    def a_text(self, v, deep, scope):
        r = self.r
        if deep > 2 or r.random() < 0.3:
            w = r.choice(WORDS)
            return f'"{w}"', repr(w)
        k = r.randrange(9)
        a = v("text")
        if k < 2:
            b = v("text")
            return f"({a[0]} followed by {b[0]})", f"({a[1]} + {b[1]})"
        if k == 2:
            n = v("num")
            return f"({n[0]} as text)", f"show({n[1]})"
        if k == 3:
            x, y = r.randrange(0, 4), r.randrange(0, 6)
            return f"(the part of {a[0]} from {x} to {y})", f"part({a[1]}, {x}, {y})"
        if k == 4:
            return f"({a[0]} in reverse)", f"{a[1]}[::-1]"
        if k == 5:
            l = v("texts")
            return f'(the items of {l[0]} joined by "-")', f'"-".join({l[1]})'
        if k == 6:
            return f'({a[0]} with "a" replaced by "oo")', f'{a[1]}.replace("a", "oo")'
        if k == 7:
            l = v("texts")
            return f"(the last item of ({l[0]} followed by (a list of {a[0]})))", f"({l[1]} + [{a[1]}])[-1]"
        p = v(r.choice(["pos", "nums", "texts"]))
        return f"({p[0]} as text)", f"show({p[1]})"

    def a_pos(self, v, deep, scope):
        r = self.r
        k = r.randrange(6)
        if deep > 2 or k < 2:
            a = [v("num") for _ in range(3)]
            return "(" + ", ".join(x[0] for x in a) + ")", "(" + ", ".join(x[1] for x in a) + ")"
        a, b = v("pos"), v("pos")
        if k == 2:
            return f"({a[0]} plus {b[0]})", f"add({a[1]}, {b[1]})"
        if k == 3:
            return f"({a[0]} minus {b[0]})", f"sub({a[1]}, {b[1]})"
        if k == 4:
            return f"({a[0]} times 0.5)", f"scale({a[1]}, 0.5)"
        l = v("poss")
        return f"(the last item of ({l[0]} followed by (a list of {a[0]})))", f"({l[1]} + [{a[1]}])[-1]"

    def a_list(self, kind, item, v, deep):
        r = self.r
        k = r.randrange(7)
        if deep > 2 or k < 3:
            n = r.randrange(0, 4)
            if n == 0:
                return f"(an empty list of {NAMES[item]})", "[]"
            a = [v(item) for _ in range(n)]
            return "(a list of " + ", ".join(x[0] for x in a) + ")", "[" + ", ".join(x[1] for x in a) + "]"
        a = v(kind)
        if k == 3:
            b = v(kind)
            return f"((the first part of {a[0]}) followed by {b[0]})", f"(part({a[1]}, 1, 6) + {b[1]})"
        if k == 4:
            x, y = r.randrange(0, 4), r.randrange(0, 6)
            return f"(the part of {a[0]} from {x} to {y})", f"part({a[1]}, {x}, {y})"
        if k == 5:
            return f"({a[0]} in reverse)", f"{a[1]}[::-1]"
        if kind == "texts":
            t = v("text")
            return f'({t[0]} split at "a")', f'{t[1]}.split("a")'
        if kind == "nums":
            return f"({a[0]} in order)", f"sorted({a[1]})"
        return a

    def a_nums(self, v, deep, scope):
        return self.a_list("nums", "num", v, deep)

    def a_texts(self, v, deep, scope):
        m = self.pick(scope, "table")
        if m and self.r.random() < 0.1:
            return f"(the keys of {m})", f"list({m})"
        return self.a_list("texts", "text", v, deep)

    def a_poss(self, v, deep, scope):
        return self.a_list("poss", "pos", v, deep)

    def a_rows(self, v, deep, scope):
        return self.a_list("rows", "nums", v, deep)

    def a_table(self, v, deep, scope):
        return "(an empty table from texts to numbers)", "{}"

    def test(self, v):
        r = self.r
        k = r.randrange(9)
        if k < 3:
            a, b = v("num"), v("num")
            w, o = [("is less than", "<"), ("is at least", ">="), ("is", "==")][k]
            return f"({a[0]} {w} {b[0]})", f"({a[1]} {o} {b[1]})"
        if k == 3:
            a, b = v("text"), v("text")
            return f"({a[0]} contains {b[0]})", f"has({a[1]}, {b[1]})"
        if k == 4:
            l = r.choice(["nums", "texts", "poss"])
            a, b = v(l), v(l[:-1] if l != "nums" else "num")
            return f"({a[0]} contains {b[0]})", f"has({a[1]}, {b[1]})"
        if k == 5:
            l = r.choice(["nums", "texts", "poss", "text", "pos", "rows"])
            a, b = v(l), v(l)
            return f"({a[0]} is {b[0]})", f"({a[1]} == {b[1]})"
        if k == 6:
            a = v(r.choice(["nums", "texts", "text", "rows"]))
            return f"({a[0]} is empty)", f"(not {a[1]})"
        a = v("num"), v("num")
        w, o = r.choice([("and", "and"), ("or", "or")])
        return f"(({a[0][0]} is less than 3) {w} ({a[1][0]} is greater than 1))", f"(({a[0][1]} < 3) {o} ({a[1][1]} > 1))"

    def line(self, deep, u, p):
        self.u.append("    " * deep + u)
        if p is not None:
            self.p.append("    " * deep + p)

    def steps(self, n, deep, scope, loops, inputs, answer=None):
        r = self.r
        scope = list(scope)
        for _ in range(n):
            v = lambda k: self.value(k, scope)
            own = [s for s in scope if s[2]]
            k = r.random()
            if self.acts and r.random() < 0.1:
                n, takes = r.choice(self.acts)
                a = []
                for t in takes:
                    mine = [s[0] for s in own if s[1] == t]
                    if t != "table" and (not mine or r.random() < 0.4):
                        # A copy: what a procedure does to a value without a name is lost.
                        x, y = self.name(), v(t)
                        self.line(deep, f"Let {x} be {y[0]}.", f"{x} = {y[1]}")
                        scope.append((x, t, True))
                        own.append((x, t, True))
                        mine = [x]
                    if not mine:
                        break
                    a.append(r.choice(mine))
                if len(a) == len(takes) and len(set(a)) == len(a):
                    self.line(deep, f"{n} {' with '.join(a)}.", f"{n}({', '.join(a)})")
                    continue
            if k < 0.25 or not own:
                kind = r.choice(KINDS)
                a, x = v(kind), self.name()
                self.line(deep, f"Let {x} be {a[0]}.", f"{x} = {a[1]}")
                scope.append((x, kind, True))
            elif k < 0.42:
                x, kind, _ = r.choice(own)
                a = v(kind)
                keep = {"num": "", "text": "", "pos": "", "table": "put"}.get(kind, "[:]")
                self.line(deep, f"{x} becomes {a[0]}.", f"put({x}, {a[1]})" if keep == "put" else f"{x}{keep} = {a[1]}")
                if kind not in ("num", "table", "pos"):
                    self.line(deep, f"{x} becomes (the part of {x} from 1 to 12).", f"{x}{keep} = part({x}, 1, 12)")
                if kind == "pos":
                    self.line(deep, f"If (the length of {x}) is greater than 100000, {x} becomes (1, 2, 3).", f"if math.sqrt(sum(c * c for c in {x})) > 100000: {x} = (1.0, 2.0, 3.0)")
            elif k < 0.6:
                x, kind, _ = r.choice(own)
                item = {"nums": "num", "texts": "text", "poss": "pos", "rows": "nums"}.get(kind)
                if item:
                    a = v(item)
                    how = r.randrange(5)
                    if how < 2:
                        self.line(deep, f"If the length of {x} is less than 9, add {a[0]} to {x}.", f"if len({x}) < 9: {x}.append({a[1]})")
                    elif how == 2:
                        self.line(deep, f"If the length of {x} is between 1 and 9, insert {a[0]} at place 1 of {x}.", f"if 1 <= len({x}) <= 9: {x}.insert(0, {a[1]})")
                    elif how == 3:
                        self.line(deep, f"If it is not true that {x} is empty, remove item (the length of {x}) from {x}.", f"if {x}: del {x}[-1]")
                    else:
                        i = v("num")
                        self.line(deep, f"If it is not true that {x} is empty, item ((the whole part of (the absolute value of {i[0]})) modulo (the length of {x}) plus 1) of {x} becomes {a[0]}.",
                                  f"if {x}: {x}[int(whole(abs({i[1]})) % len({x}))] = {a[1]}")
                elif kind == "table":
                    t, a = v("text"), v("num")
                    self.line(deep, f"The entry for {t[0]} in {x} becomes {a[0]}.", f"{x}[{t[1]}] = {a[1]}")
                elif kind == "num":
                    a = v("num")
                    self.line(deep, f"Increase {x} by {a[0]}.", f"{x} += {a[1]}")
                    self.line(deep, f"{x} becomes ({x} kept small).", f"{x} = kept({x})")
                else:
                    a = v(kind)
                    self.line(deep, f"Say {a[0]}.", f"say({a[1]})")
            elif k < 0.72 and deep < 5:
                c = self.test(v)
                self.line(deep, f"If {c[0]}:", f"if {c[1]}:")
                self.steps(r.randrange(1, 4), deep + 1, scope, loops, inputs, answer)
                if r.random() < 0.5:
                    self.line(deep, "Otherwise:", "else:")
                    self.steps(r.randrange(1, 3), deep + 1, scope, loops, inputs, answer)
            elif k < 0.86 and loops < 2 and deep < 5:
                x, how = self.name(), r.randrange(4)
                if how == 0:
                    a, b = r.randrange(-1, 3), r.randrange(1, 6)
                    self.line(deep, f"For each {x} from {a} to {b}:", f"for {x} in map(float, range({a}, {b + 1})):")
                    inner = scope + [(x, "num", False)]
                elif how == 1:
                    kind = r.choice(["nums", "texts", "poss", "rows"])
                    a = v(kind)
                    self.line(deep, f"For each {x} in {a[0]}:", f"for {x} in copy({a[1]}):")
                    inner = scope + [(x, {"nums": "num", "texts": "text", "poss": "pos", "rows": "nums"}[kind], False)]
                elif how == 2:
                    self.line(deep, f"{r.randrange(1, 4)} times:", f"for _ in range({self.u[-1].split()[0]}):" if False else None)
                    self.p.append("    " * deep + f"for _ in range({self.u[-1].split()[0]}):")
                    inner = scope
                else:
                    self.line(deep, f"Let {x} be 0.", f"{x} = 0.0")
                    n = r.randrange(1, 5)
                    self.line(deep, f"While {x} is less than {n}:", f"while {x} < {n}:")
                    self.line(deep + 1, f"Increase {x} by 1.", f"{x} += 1")
                    inner = scope + [(x, "num", False)]
                self.steps(r.randrange(1, 4), deep + 1, inner, loops + 1, inputs, answer)
                if r.random() < 0.3:
                    c = self.test(v)
                    w = r.choice([("leave the loop", "break"), ("go on with the next round", "continue")])
                    self.line(deep + 1, f"If {c[0]}, {w[0]}.", f"if {c[1]}: {w[1]}")
            elif answer and deep > 1 and k < 0.9:
                c, a = self.test(v), v(answer)
                self.line(deep, f"If {c[0]}, the answer is {a[0]}.", f"if {c[1]}: return {a[1]}")
            else:
                a = v(r.choice(KINDS[:5] + KINDS[6:]))
                self.line(deep, f"Say {a[0]}.", f"say({a[1]})")
        return scope

    def program(self):
        r = self.r
        self.u += ['To find "(x) kept small", use either, when (the absolute value of x) is less than 100000, x or else (the whole part of x) modulo 1009.']
        self.u += ['To find "the first part of (items)", use the part of items from 1 to 6.']
        self.p += ["def kept(x): return x if abs(x) < 100000 else whole(x) % 1009"]
        shared = []
        words = {"num": "a number called {} that starts at 2", "text": 'a text called {} that starts as "ab"',
                 "pos": "a position called {} that starts at (1, 2, 3)", "table": "a table called {} that starts as (an empty table from texts to numbers)",
                 "nums": "a list called {} that starts as (a list of 4, 2)", "texts": 'a list called {} that starts as (a list of "b", "naïve")',
                 "poss": "a list called {} that starts as (an empty list of positions)", "rows": "a list called {} that starts as (a list of (a list of 1, 2), (an empty list of numbers))"}
        start = {"num": "2.0", "text": '"ab"', "pos": "(1.0, 2.0, 3.0)", "table": "{}", "nums": "[4.0, 2.0]", "texts": '["b", "naïve"]', "poss": "[]", "rows": "[[1.0, 2.0], []]"}
        for kind in KINDS:
            x = self.name()
            self.u.append("There is " + words[kind].format(x) + ".")
            self.p.append(f"{x} = {start[kind]}")
            shared.append((x, kind, True))
        for i in range(4):
            takes = [r.choice(KINDS[:5] + KINDS[6:]) for _ in range(r.randrange(1, 4))]
            gives, name = r.choice(KINDS[:5] + KINDS[6:]), "f" + "abcd"[i] + "work"
            inputs = [self.name() for _ in takes]
            self.u.append(f'To find "the {name} of ' + " with ".join(f"({x})" for x in inputs) + '":')
            self.p.append(f"def {name}({', '.join(inputs)}):")
            scope = [(x, k, False) for x, k in zip(inputs, takes)]
            scope = self.steps(r.randrange(2, 6), 1, scope, 1, inputs, gives)
            a = self.value(gives, scope)
            self.line(1, f"The answer is {a[0]}.", f"return {a[1]}")
            self.funcs.append((name, gives, takes, i))
        # What a procedure is given keeps its address in Python only for lists and tables, so only those are changed there.
        for i in range(3):
            takes = [r.choice(KINDS) for _ in range(r.randrange(1, 4))]
            name = "p" + "abc"[i] + "work"
            inputs = [self.name() for _ in takes]
            self.u.append(f'To "{name} ' + " with ".join(f"({x})" for x in inputs) + '":')
            self.p.append(f"def {name}({', '.join(inputs)}):")
            self.p.append("    global " + ", ".join(x for x, _, _ in shared))
            self.steps(r.randrange(3, 7), 1, shared + [(x, k, k not in ("num", "text", "pos")) for x, k in zip(inputs, takes)], 1, inputs)
            self.acts.append((name, takes))
        self.u.append("When the program starts:")
        self.p.append("def main():")
        self.p.append("    global " + ", ".join(x for x, _, _ in shared))
        scope = self.steps(40, 1, shared, 0, [])
        for x, _, _ in scope:
            self.line(1, f"Say {x}.", f"say({x})")
        self.p.append("main()")
        return "\n".join(self.u) + "\n", HELP + "\n".join(self.p) + "\n"


LOOPS = """
def div(a, b):
    if b: return a / b
    return float("nan") if a == 0 or a != a else math.copysign(float("inf"), a) * math.copysign(1.0, b)
def root(x): return math.sqrt(x) if x >= 0 else float("nan")
def low(a, b): return a if a < b else b
def high(a, b): return a if a > b else b
def cut(x): return float(math.floor(x)) if x and math.isfinite(x) else x
def at(l, i):
    if 1 <= i <= len(l): return int(i) - 1
    sys.stdout.flush()
    sys.stderr.write(f"there is no item {num(i)}; " + (f"the items are numbered 1 to {len(l)}" if l else "the list is empty"))
    sys.exit(1)
"""


class Loops:
    def __init__(self, seed):
        self.r = random.Random(seed)

    def value(self, deep, lists, own):
        """A number, and which items of which lists it needs: (list, how far from the counter) or (list, None, item)."""
        r = self.r
        if deep == 0 or r.random() < 0.25:
            k = r.randrange(9)
            if k < 5:
                return self.item(lists)
            if k == 5:
                return "i", "i", []
            if k == 6 and own:
                x = r.choice(own)
                return x, x, []
            if k == 7:
                x = r.choice(lists)
                return f"(item far of {x})", f"{x}[at({x}, far)]", [(x, None)]
            c = r.choice([0.5, 3, 0.1, 2, 1000])
            return r.choice([("s", "s", []), (str(c), str(float(c)), [])])
        a = self.value(deep - 1, lists, own)
        k = r.randrange(12)
        if k < 5:
            b = self.value(deep - 1, lists, own)
            w, o = [("plus", "{} + {}"), ("minus", "{} - {}"), ("times", "{} * {}"), ("divided by", "div({}, {})"), ("plus", "{} + {}")][k]
            return f"({a[0]} {w} {b[0]})", "(" + o.format(a[1], b[1]) + ")", a[2] + b[2]
        if k < 8:
            b = self.value(deep - 1, lists, own)
            w, o = r.choice([("smaller", "low"), ("larger", "high")])
            return f"(the {w} of {a[0]} and {b[0]})", f"{o}({a[1]}, {b[1]})", a[2] + b[2]
        w, o = [("the absolute value of {}", "abs({})"), ("minus {}", "-{}"), ("the square root of (the absolute value of {})", "root(abs({}))"), ("the whole part of {}", "cut({})")][k - 8]
        return f"({w.format(a[0])})", f"({o.format(a[1])})", a[2]

    def item(self, lists):
        r = self.r
        x, d = r.choice(lists), r.choice([0, 0, 0, 0, 1, -1, 2, -3, 7, -9])
        i = "i" if d == 0 else f"(i plus {d})" if d > 0 else f"(i minus {-d})"
        return f"(item {i} of {x})", f"{x}[at({x}, i + {d})]", [(x, d)]

    def program(self):
        r = self.r
        u, p, works = [], [], []
        for w in range(6):
            lists = ["xs", "ys", "zs"]
            u.append(f'To "work{"abcdef"[w]} (xs) and (ys) and (zs) by (s) and (far) from (first) to (last)":')
            p.append(f"def work{w}(xs, ys, zs, s, far, first, last):")
            u.append("    For each i from first to last:")
            p.append("    for i in map(float, range(int(first), int(last) + 1)):")
            own, needs = [], []
            for k in range(r.randrange(1, 4)):
                a = self.value(r.randrange(4), lists, own)
                needs += a[2]
                if r.random() < 0.25:
                    x = "t" + "abc"[k]
                    u.append(f"        Let {x} be {a[0]}.")
                    p.append(f"        {x} = {a[1]}")
                    own.append(x)
                    continue
                t = self.item(lists)
                needs += t[2]
                grows = r.random() < 0.4
                u.append(f"        {t[0][1:-1]} {'increases by' if grows else 'becomes'} {a[0]}.")
                p.append(f"        v = {a[1]}")
                p.append(f"        {t[1]} {'+=' if grows else '='} v")
            works.append(needs)
        u.append("When the program starts:")
        p.append("import sys")
        size = {}
        def fresh(x):
            n = r.choice([0, 1, 5, 8, 9, 16, 17, 18, 25, 33, 40, 64, 70])
            size[x] = n
            a, b = r.choice([1, 3, 0.25, 7]), r.choice([0, 0.1, -20])
            u.append(f"    {x} becomes (an empty list of numbers).")
            u.append(f"    For each k from 1 to {n}: add (k times {a} plus {b}) modulo 13 to {x}.")
            p.append(f"{x} = [(float(k) * {float(a)} + {float(b)}) % 13.0 for k in range(1, {n} + 1)]")
        for x in "abc":
            u.append(f"    Let {x} be an empty list of numbers.")
            fresh(x)
        for turn in range(24):
            w = r.randrange(6)
            if r.random() < 0.4:
                fresh(r.choice("abc"))
            given = dict(zip(["xs", "ys", "zs"], r.choice(["abc", "abc", "bca", "aab", "aba", "baa", "aaa"])))
            low, high, far = r.choice([1, 1, 2, 5, 12]), r.choice([8, 17, 30, 64, 70]), r.choice([1, 2, 4, 8, 20])
            if turn < 23:
                # Only items that are there; the last call may ask for others.
                fits = True
                for x, d in works[w]:
                    n = size[given[x]]
                    if d is None:
                        fits &= far <= n
                    else:
                        low, high = max(low, 1 - d), min(high, n - d)
                if not fits:
                    continue
            s = r.choice([2, -1, 0.3, 0])
            u.append(f'    Work{"abcdef"[w]} {given["xs"]} and {given["ys"]} and {given["zs"]} by {s} and {far} from {low} to {high}.')
            p.append(f'work{w}({given["xs"]}, {given["ys"]}, {given["zs"]}, {float(s)}, {far}, {low}, {high})')
            for x in "abc":
                u.append(f"    Say {x}.")
                p.append(f"say({x})")
        return "\n".join(u) + "\n", HELP + LOOPS + "\n".join(p) + "\n"


def run(command, out):
    """Runs a program with its output in a file; None if it takes or writes too much."""
    small = lambda: resource.setrlimit(resource.RLIMIT_FSIZE, (1 << 22, 1 << 22))
    with open(out, "wb") as f:
        try:
            r = subprocess.run(command, stdout=f, stderr=subprocess.PIPE, timeout=10, preexec_fn=small)
        except subprocess.TimeoutExpired:
            return None
    err = r.stderr.decode(errors="replace")
    if "MemoryError" in err or "File too large" in err or r.returncode == -25:
        return None
    return r.returncode, open(out, encoding="utf-8", errors="replace").read(), err


def same(t):
    """Some numbers have two shortest spellings that are equally close; both are right."""
    return re.sub(r"\d+\.\d+(e-?\d+)?", lambda m: repr(float(m[0])), t)


def main():
    utter, folder, first, last = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
    kind = Loops if "loops" in sys.argv[5:] else Make
    bad = skipped = 0
    for seed in range(first, last):
        u, p = kind(seed).program()
        base = f"{folder}/r{seed}"
        open(base + ".utter", "w").write(u)
        open(base + ".py", "w").write(p)
        want = run([sys.executable, base + ".py"], base + ".want")
        if not want:
            skipped += 1
            continue
        if want[0] and not want[2].startswith("there is no item"):
            print(f"seed {seed}: the Python side fails: {want[2][-300:]}")
            bad += 1
            continue
        b = subprocess.run([utter, "build", base + ".utter", "--cpu", ["v3", "any"][seed % 2], "-o", base], capture_output=True, text=True)
        if b.returncode:
            print(f"seed {seed}: does not build: {b.stderr[:600]}")
            bad += 1
            continue
        got = run([base], base + ".got") or (-1, "", "it runs or writes too long")
        if same(got[1]) != same(want[1]) or got[0] != want[0] or want[2] not in got[2]:
            g, w = got[1].split("\n"), want[1].split("\n")
            i = next((i for i, (a, b) in enumerate(zip(g, w)) if a != b), min(len(g), len(w)))
            print(f"seed {seed}: line {i + 1} differs (exit {got[0]}) {got[2][:300]}\n  got    {' '.join(g[i:i + 1])[:200]}\n  wanted {' '.join(w[i:i + 1])[:200]}")
            bad += 1
            continue
        for end in ["", ".utter", ".py", ".got", ".want"]:
            os.remove(base + end)
    print(f"{last - first - bad - skipped} of {last - first} programs agree, {skipped} were too long")
    sys.exit(bad > 0)


main()
