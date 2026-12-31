#!/bin/sh
# Time per tick, in milliseconds: Utter against hand-written C++ doing the same work. Needs clang++. Usage: bench/run.sh [COUNT...]
cd "$(dirname "$0")/.." || exit 1; D=$(mktemp -d); trap 'rm -rf "$D"' EXIT; cargo build --release -q || exit 1
clang++ -std=c++20 -O3 -march=native -Wno-invalid-feature-combination bench/crowd.cpp -o "$D/ref" -pthread || exit 1
printf '%-9s %-8s %-11s %-11s %-7s %s\n' things threads "C++ ms" "Utter ms" faster neighbours
N="$#"; for n in ${@:-10000 100000 1000000}; do half=$(python3 -c "print(round(($n**.5)*.7,1))"); sed "s/COUNT/$n/g; s/HALF/$half/g" bench/crowd.utter > "$D/c.utter"; ./target/release/utter build "$D/c.utter" -o "$D/c" 2>/dev/null || exit 1
  for t in 1 $(nproc); do [ "$N" = 0 ] && [ "$n" = 1000000 ] && [ $t = 1 ] && continue # slow; name the count to include it
    set -- $("$D/ref" "$n" "$t" "$half"); u=$("$D/c" --test --threads "$t" | sed -n 's/.*ticks, \([0-9.]*\) ms each.*/\1/p'); printf '%-9s %-8s %-11s %-11s %-7s %s\n' "$n" "$t" "$1" "$u" "$(python3 -c "print(f'{$1/$u:.1f}x')")" "$2"; done; done
