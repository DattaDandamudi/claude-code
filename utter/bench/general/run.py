#!/usr/bin/env python3
"""Times six ordinary programs in Utter, C++, Go, JavaScript and Python. All must print the same.
Each is run several times and the fastest run counts (Python once). Needs clang++; go and node are used if they are there.
usage: bench/general/run.py [--no-python] [PROGRAM...]"""
import os, shutil, subprocess, sys, tempfile, time

here = os.path.dirname(os.path.abspath(__file__))
utter = os.path.join(here, "../../target/release/utter")
args = [a for a in sys.argv[1:] if a != "--no-python"]
names = args or ["nbody", "mandel", "matrix", "sieve", "calls", "words"]
with tempfile.TemporaryDirectory() as d:
    subprocess.run(["clang++", "-std=c++20", "-O3", "-march=native", f"{here}/general.cpp", "-o", f"{d}/cpp"], check=True)
    langs = {"Utter": lambda n: [f"{d}/{n}"], "C++": lambda n: [f"{d}/cpp", n]}
    if shutil.which("go"):
        subprocess.run(["go", "build", "-o", f"{d}/go", f"{here}/general.go"], check=True, env={**os.environ, "GO111MODULE": "off"})
        langs["Go"] = lambda n: [f"{d}/go", n]
    if shutil.which("node"):
        langs["JavaScript"] = lambda n: ["node", f"{here}/general.js", n]
    if "--no-python" not in sys.argv:
        langs["Python"] = lambda n: [sys.executable, f"{here}/general.py", n]
    print("| Program | " + " | ".join(langs) + " |\n|---|" + "---|" * len(langs))
    for n in names:
        subprocess.run([utter, "build", f"{here}/{n}.utter", "-o", f"{d}/{n}", "--cpu", "native"], check=True, stderr=subprocess.DEVNULL)
        row, out = [], None
        for l, command in langs.items():
            best = 1e9
            for _ in range(1 if l == "Python" else 5):
                t = time.perf_counter()
                got = subprocess.run(command(n), capture_output=True, text=True, check=True).stdout
                best = min(best, time.perf_counter() - t)
                out = out or got
                assert got == out, (n, l, got, out)
            row.append(f"{best:.2f} s")
        print(f"| {n} | " + " | ".join(row) + " |", flush=True)
