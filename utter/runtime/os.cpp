// Linux system calls, start-up, memory, printing and threads, without a C library.
#include "os.hpp"
#include <stdarg.h>

static inline long sys(long n, long a = 0, long b = 0, long c = 0, long d = 0, long e = 0, long f = 0) {
  long r;
  register long r10 asm("r10") = d;
  register long r8 asm("r8") = e;
  register long r9 asm("r9") = f;
  asm volatile("syscall" : "=a"(r) : "a"(n), "D"(a), "S"(b), "d"(c), "r"(r10), "r"(r8), "r"(r9) : "rcx", "r11", "memory");
  return r;
}
enum {
  READ = 0,
  WRITE = 1,
  OPEN = 2,
  CLOSE = 3,
  MMAP = 9,
  MREMAP = 25,
  MADVISE = 28,
  CLONE = 56,
  EXIT = 60,
  ARCH_PRCTL = 158,
  FUTEX = 202,
  AFFINITY = 204,
  CLOCK = 228,
  EXIT_GROUP = 231,
  ACCESS = 21
};

// ---------------------------------------------------------------- memory blocks
extern "C" {
void* memcpy(void* to, const void* from, size_t n) {
  u8* d = (u8*)to;
  const u8* s = (const u8*)from;
  // Small sizes: two overlapping moves.
#define EDGES(T)                                               \
  {                                                            \
    T a, b;                                                    \
    __builtin_memcpy_inline(&a, s, sizeof(T));                 \
    __builtin_memcpy_inline(&b, s + n - sizeof(T), sizeof(T)); \
    __builtin_memcpy_inline(d, &a, sizeof(T));                 \
    __builtin_memcpy_inline(d + n - sizeof(T), &b, sizeof(T)); \
    return to;                                                 \
  }
  typedef u8 b16 __attribute__((ext_vector_type(16)));
  typedef u8 b32 __attribute__((ext_vector_type(32)));
  if (n <= 64) {
    if (n >= 32) EDGES(b32)
    if (n >= 16) EDGES(b16)
    if (n >= 8) EDGES(u64)
    if (n >= 4) EDGES(u32)
    if (n) {
      u8 a = s[0], b = s[n / 2], c = s[n - 1];
      d[0] = a;
      d[n / 2] = b;
      d[n - 1] = c;
    }
    return to;
  }
#undef EDGES
  if (n <= 1024) {
    size_t i = 0;
    b32 x, end;
    __builtin_memcpy_inline(&end, s + n - 32, 32);
    for (; i + 32 < n; i += 32) {
      __builtin_memcpy_inline(&x, s + i, 32);
      __builtin_memcpy_inline(d + i, &x, 32);
    }
    __builtin_memcpy_inline(d + n - 32, &end, 32);
    return to;
  }
  void* r = to;
  asm volatile("rep movsb" : "+D"(to), "+S"(from), "+c"(n) : : "memory");
  return r;
}
void* memset(void* to, int v, size_t n) {
  void* r = to;
  u8* d = (u8*)to;
  u64 w = 0x0101010101010101ull * (u8)v;
  if (n < 8) {
    for (size_t i = 0; i < n; i++) {
      d[i] = (u8)v;
      asm volatile("" : : : "memory");
    }
    return r;
  }
  if (n <= 256) {
    for (size_t i = 0; i + 8 < n; i += 8) {
      __builtin_memcpy_inline(d + i, &w, 8);
      asm volatile("" : : : "memory");
    }
    __builtin_memcpy_inline(d + n - 8, &w, 8);
    return r;
  }
  asm volatile("rep stosb" : "+D"(to), "+c"(n) : "a"(v) : "memory");
  return r;
}
void* memmove(void* to, const void* from, size_t n) {
  u8* d = (u8*)to;
  const u8* s = (const u8*)from;
  if (d <= s || d >= s + n) return memcpy(to, from, n);
  typedef u8 b32 __attribute__((ext_vector_type(32)));
  while (n >= 32) {
    n -= 32;
    b32 t;
    __builtin_memcpy_inline(&t, s + n, 32);
    __builtin_memcpy_inline(d + n, &t, 32);
  }
  while (n >= 8) {
    n -= 8;
    u64 t;
    __builtin_memcpy_inline(&t, s + n, 8);
    __builtin_memcpy_inline(d + n, &t, 8);
  }
  while (n--) {
    d[n] = s[n];
    asm volatile("" : : : "memory");
  }
  return to;
}
int memcmp(const void* a, const void* b, size_t n) {
  const u8 *p = (const u8*)a, *q = (const u8*)b;
  size_t i = 0;
  for (; i + 8 <= n; i += 8) {
    u64 x, y;
    __builtin_memcpy_inline(&x, p + i, 8);
    __builtin_memcpy_inline(&y, q + i, 8);
    if (x != y) return __builtin_bswap64(x) < __builtin_bswap64(y) ? -1 : 1;
  }
  for (; i < n; i++)
    if (p[i] != q[i]) return p[i] - q[i];
  return 0;
}
int bcmp(const void* a, const void* b, size_t n) { return memcmp(a, b, n); }
void rust_eh_personality() {}  // named by Rust's library, never reached: nothing unwinds
size_t strlen(const char* s) {
  size_t n = 0;
  while (s[n]) {
    n++;
    asm volatile("" : : : "memory");
  }
  return n;
}
}

void* os_map(size_t bytes) {
  long p = sys(MMAP, 0, (long)bytes, 3, 0x22 | 0x4000 /* private, anonymous, no reserve */, -1, 0);
  return p < 0 && p > -4096 ? 0 : (void*)p;
}
// A block is preceded by 64 bytes that hold its size class.
static Lock s_mem;
static void* s_free[48];
static u8 *s_at = 0, *s_end = 0;
void* os_alloc(size_t bytes) {
  int c = 7;
  while (((size_t)1 << c) < bytes + 64) c++;
  size_t n = (size_t)1 << c;
  s_mem.take();
  u8* p = (u8*)s_free[c];
  if (p)
    s_free[c] = *(void**)(p + 64);
  else if (n >= 1 << 20) {
    p = (u8*)os_map(n);
    if (p && n >= 4 << 20) sys(MADVISE, (long)p, n, 14);  // large pages: fewer to set up and to look up
  }
  else {
    if (s_at + n > s_end) {
      s_at = (u8*)os_map(4 << 20);
      s_end = s_at ? s_at + (4 << 20) : 0;
    }
    p = s_at;
    if (p) s_at += n;
  }
  s_mem.give();
  if (!p) {
    complain("%s\n", SAY("out of memory"));
    os_exit(3);
  }
  *(int*)p = c;
  return p + 64;
}
/// A larger block with the same contents; `used` bytes matter. Large ones move without being copied.
void* os_grow(void* q, size_t used, size_t bytes) {
  u8* p = (u8*)q - 64;
  int c = *(int*)p, n = c;
  while (((size_t)1 << n) < bytes + 64) n++;
  if (n == c) return q;
  if (c >= 20) {
    long r = sys(MREMAP, (long)p, (long)1 << c, (long)1 << n, 1);
    if (r > 0 || r < -4096) {
      *(int*)r = n;
      if (n >= 22) sys(MADVISE, r, (long)1 << n, 14);
      return (u8*)r + 64;
    }
  }
  void* t = os_alloc(bytes);
  memcpy(t, q, used);
  os_free(q);
  return t;
}
void os_free(void* q) {
  if (!q) return;
  u8* p = (u8*)q - 64;
  int c = *(int*)p;
  s_mem.take();
  *(void**)q = s_free[c];
  s_free[c] = p;
  s_mem.give();
}

// ---------------------------------------------------------------- files and printing
int os_open(const char* path, bool write, bool append) {
  return (int)sys(OPEN, (long)path, (write ? 0x241 & ~(append ? 0x200 : 0) : 0) | (append ? 0x400 : 0) | 0x80000, 0644);
}
i64 os_read(int fd, void* p, size_t n) {
  size_t got = 0;
  while (got < n) {
    long r = sys(READ, fd, (long)p + got, n - got);
    if (r == -4) continue;
    if (r < 0) return r;
    if (!r) break;
    got += r;
  }
  return got;
}
i64 os_read_some(int fd, void* p, size_t n) {
  for (;;) {
    long r = sys(READ, fd, (long)p, n);
    if (r != -4) return r;
  }
}
bool os_write(int fd, const void* p, size_t n) {
  while (n) {
    long r = sys(WRITE, fd, (long)p, n);
    if (r == -4) continue;
    if (r <= 0) return false;
    p = (const u8*)p + r;
    n -= r;
  }
  return true;
}
bool os_close(int fd) { return sys(CLOSE, fd) == 0; }
bool os_exists(const char* path) { return sys(ACCESS, (long)path, 0) == 0; }
extern "C" const char* g_says[] = {
#include "says.inc"
};
const char* os_error(int c) {
  switch (c < 0 ? -c : c) {
    case 2:
      return SAY("no such file or folder");
    case 13:
    case 1:
      return SAY("permission denied");
    case 21:
      return SAY("it is a folder");
    case 28:
      return SAY("the disk is full");
    case 30:
      return SAY("the disk is read-only");
    case 20:
      return SAY("a folder on the way is a file");
    case 24:
      return SAY("too many open files");
  }
  return SAY("the system refused");
}
static int put(char* o, size_t cap, int at, const char* s, int n, int width, char pad) {
  for (int i = n; i < width; i++) {
    if ((size_t)at + 1 < cap) o[at] = pad;
    at++;
  }
  for (int i = 0; i < n; i++) {
    if ((size_t)at + 1 < cap) o[at] = s[i];
    at++;
  }
  return at;
}
static int digits(char* end, u64 v, int base) {
  int n = 0;
  do {
    *--end = "0123456789abcdef"[v % base];
    v /= base;
    n++;
  } while (v);
  return n;
}
static int vformat(char* o, size_t cap, const char* f, va_list a) {
  int at = 0;
  for (; *f; f++) {
    if (*f != '%') {
      at = put(o, cap, at, f, 1, 0, ' ');
      continue;
    }
    int width = 0, prec = 6;
    char pad = ' ';
    bool wide = false;
    f++;
    if (*f == '0') pad = '0';
    while (*f >= '0' && *f <= '9') width = width * 10 + *f++ - '0';
    if (*f == '.') {
      prec = 0;
      f++;
      while (*f >= '0' && *f <= '9') prec = prec * 10 + *f++ - '0';
    }
    while (*f == 'l' || *f == 'z') {
      wide = true;
      f++;
    }
    char t[400];
    char* e = t + sizeof t;
    if (*f == 's') {
      const char* s = va_arg(a, const char*);
      at = put(o, cap, at, s, (int)strlen(s), width, ' ');
    } else if (*f == 'c') {
      char c = (char)va_arg(a, int);
      at = put(o, cap, at, &c, 1, width, ' ');
    } else if (*f == 'd') {
      i64 v = wide ? va_arg(a, i64) : va_arg(a, int);
      int n = digits(e, v < 0 ? -(u64)v : v, 10);
      if (v < 0) {
        n++;
        e[-n] = '-';
      }
      at = put(o, cap, at, e - n, n, width, pad);
    } else if (*f == 'u' || *f == 'x') {
      u64 v = wide ? va_arg(a, u64) : va_arg(a, u32);
      int n = digits(e, v, *f == 'x' ? 16 : 10);
      at = put(o, cap, at, e - n, n, width, pad);
    } else if (*f == 'f') {
      double v = va_arg(a, double);
      bool neg = v < 0;
      if (neg) v = -v;
      if (!(v < 1e18)) {
        at = put(o, cap, at, v != v ? "nan" : neg ? "-huge" : "huge", v != v ? 3 : neg ? 5 : 4, width, ' ');
        continue;
      }
      u64 p = 1;
      for (int i = 0; i < prec; i++) p *= 10;
      u64 whole = (u64)v, part = (u64)((v - (double)whole) * (double)p + 0.5);
      if (part >= p) {
        part -= p;
        whole++;
      }
      int n = 0;
      if (prec) {
        for (int i = 0; i < prec; i++) {
          *(e - ++n) = '0' + part % 10;
          part /= 10;
        }
        *(e - ++n) = '.';
      }
      n += digits(e - n, whole, 10);
      if (neg) *(e - ++n) = '-';
      at = put(o, cap, at, e - n, n, width, pad);
    } else
      at = put(o, cap, at, "%", 1, 0, ' ');
  }
  if (cap) o[(size_t)at < cap ? at : cap - 1] = 0;
  return at;
}
int format(char* o, size_t cap, const char* f, ...) {
  va_list a;
  va_start(a, f);
  int n = vformat(o, cap, f, a);
  va_end(a);
  return n;
}
static char s_out[1 << 16];
static size_t s_outn = 0;
void print_flush() {
  if (s_outn && !os_write(1, s_out, s_outn)) {
    s_outn = 0;
    os_exit(1);
  }
  s_outn = 0;
}
void print_raw(const void* p, size_t n) {
  if (s_outn + n > sizeof s_out) {
    print_flush();
    if (n > sizeof s_out / 2) {
      if (!os_write(1, p, n)) os_exit(1);
      return;
    }
  }
  memcpy(s_out + s_outn, p, n);
  s_outn += n;
}
static void vsay(int fd, const char* f, va_list a) {
  char t[4096];
  va_list b;
  va_copy(b, a);
  int n = vformat(t, sizeof t, f, a);
  char* p = t;
  if (n >= (int)sizeof t) {
    p = (char*)os_alloc(n + 1);
    vformat(p, n + 1, f, b);
  }
  va_end(b);
  if (fd == 1)
    print_raw(p, n);
  else {
    print_flush();
    os_write(fd, p, n);
  }
  if (p != t) os_free(p);
}
void print(const char* f, ...) {
  va_list a;
  va_start(a, f);
  vsay(1, f, a);
  va_end(a);
}
void complain(const char* f, ...) {
  va_list a;
  va_start(a, f);
  vsay(2, f, a);
  va_end(a);
}
void os_exit(int code) {
  print_flush();
  sys(EXIT_GROUP, code);
  __builtin_unreachable();
}

// ---------------------------------------------------------------- time and threads
double now_ms() {
  long t[2];
  sys(CLOCK, 1, (long)t);
  return t[0] * 1e3 + t[1] * 1e-6;
}
double os_epoch() {
  long t[2];
  sys(CLOCK, 0, (long)t);
  return t[0] + t[1] * 1e-9;
}
int os_cpus() {
  u64 m[16] = {};
  long n = sys(AFFINITY, 0, sizeof m, (long)m);
  int c = 0;
  for (long i = 0; i < n / 8; i++) c += __builtin_popcountll(m[i]);
  return c > 0 ? c : 1;
}
void os_sleep_on(u32* at, u32 seen) { sys(FUTEX, (long)at, 128, seen, 0); }
void os_wake(u32* at, int n) { sys(FUTEX, (long)at, 129, n); }
// Thread-local storage sits just below the address in fs. The runtime keeps a few bytes there, all starting at zero.
static void* tls_block(u8* top) {
  u8* t = (u8*)((u64)top & ~(u64)63) - 64;
  *(void**)t = t;
  return t;
}
bool os_thread(void (*fn)(void*), void* arg) {
  const size_t N = 8 << 20;
  u8* s = (u8*)os_map(N);
  if (!s) return false;
  u8* tls = (u8*)tls_block(s + N);
  void** sp = (void**)(((u64)tls - 4096) & ~(u64)63);
  sp[0] = (void*)fn;
  sp[1] = arg;
  long r;
  const long flags =
      0x100 | 0x200 | 0x400 | 0x800 | 0x10000 | 0x40000 | 0x80000;  // memory, files, signals, thread group, fs register
  register long r10 asm("r10") = 0;
  register long r8 asm("r8") = (long)tls;
  asm volatile(
      "syscall\n test %%rax,%%rax\n jnz 1f\n xor %%ebp,%%ebp\n mov (%%rsp),%%rax\n mov 8(%%rsp),%%rdi\n call *%%rax\n mov "
      "$60,%%eax\n xor %%edi,%%edi\n syscall\n1:"
      : "=a"(r)
      : "a"((long)CLONE), "D"(flags), "S"(sp), "d"(0L), "r"(r10), "r"(r8)
      : "rcx", "r11", "memory");
  return r > 0;
}

bool same_word(const char* a, const char* b, bool ic) {
  for (;; a++, b++) {
    char x = *a, y = *b;
    if (ic) {
      if (x >= 'A' && x <= 'Z') x += 32;
      if (y >= 'A' && y <= 'Z') y += 32;
    }
    if (x != y) return false;
    if (!x) return true;
  }
}
bool parse_number(const char* s, double& v) {
  bool neg = *s == '-';
  if (neg) s++;
  double r = 0, p = 1;
  bool any = false;
  while (*s >= '0' && *s <= '9') {
    r = r * 10 + (*s++ - '0');
    any = true;
  }
  if (*s == '.') {
    s++;
    while (*s >= '0' && *s <= '9') {
      r = r * 10 + (*s++ - '0');
      p *= 10;
      any = true;
    }
  }
  v = (neg ? -r : r) / p;
  return any && !*s;
}

// ---------------------------------------------------------------- start
alignas(64) static u8 s_tls[256];
extern "C" [[noreturn]] void ut_boot(long* sp) {
  sys(ARCH_PRCTL, 0x1002, (long)tls_block(s_tls + sizeof s_tls));
  os_exit(main((int)sp[0], (char**)(sp + 1)));
}
asm(".globl _start\n_start:\n xor %ebp,%ebp\n mov %rsp,%rdi\n and $-64,%rsp\n call ut_boot\n");
