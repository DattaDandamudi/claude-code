// Values, mathematics and thing storage for compiled Utter code.
#include "rt.hpp"

extern "C" size_t num_format(double v, int decimals, u8* out);
extern "C" bool num_parse(const u8* p, size_t n, double& out);

// ---------------------------------------------------------------- stopping with a reason
static int s_argc;
static char** s_argv;
[[noreturn]] static void fail(const char* where, const char* f, const Text* t = 0, double a = 0, i64 b = 0) {
  u8 n[401];
  n[num_format(a, -1, n)] = 0;
  complain("%s: ", where);
  for (; *f; f++) {
    if (*f == '#')
      complain("%s", (const char*)n);
    else if (*f == '@')
      complain("%ld", b);
    else
      complain("%c", *f);
  }
  if (t) {
    print_flush();
    os_write(2, t->d, t->bytes);
  }
  complain("\n");
  os_exit(1);
}
void rt_stop(const Text* why, const char* where) { fail(where, "", why); }
void rt_fail_index(double i, i64 n, const char* where) {
  fail(where, n ? SAY("there is no item #; the items are numbered 1 to @") : SAY("there is no item #; the list is empty"), 0, i, n);
}
void rt_fail_thing(double i, i64 n, const char* where) {
  fail(where, n ? SAY("there is no number #; they are numbered 1 to @") : SAY("there is no number #; there are none"), 0, i, n);
}
void rt_fail_deep(const char* where) { fail(where, SAY("this calculation uses itself too many times; it may never end")); }
void rt_fail_answer(const char* where) { fail(where, SAY("this calculation ended without an answer")); }
void rt_fail_step(double i, const char* where) { fail(where, SAY("a step of # would never get to the end"), 0, i); }
void rt_fail_whole(double i, const char* where) { fail(where, SAY("counting needs whole numbers, but this is #"), 0, i); }
void rt_quit() { os_exit(0); }
void rt_fail_check(const char* where, const char* what) {
  complain("%s: %s%s\n", where, SAY("this should be true, but it is not"), what);
  os_exit(1);
}

// ---------------------------------------------------------------- the arena
// In the data segment, not the zeroed one, so the compiler can fill it in inside the file.
__attribute__((section(".data"))) Game g_game = {};
u8* g_arena;
u8* g_stack_low;
static u8 *s_arena, *s_arena_end;
static void* arena(size_t n) {
  u8* p = g_arena;
  n = (n + 15) & ~(size_t)15;
  if (n > (size_t)(s_arena_end - p)) {
    complain("%s\n", SAY("out of memory"));
    os_exit(3);
  }
  g_arena = p + n;
  return p;
}
static bool temporary(const void* p) { return (const u8*)p >= s_arena && (const u8*)p < s_arena_end; }
// Memory of variables. Only the main thread makes and frees texts, lists and tables, so small blocks need no lock.
// 16 bytes before each block hold its size in steps of 16, or 0 for a block of os_alloc.
static void* s_pool[33];
static u8 *s_new, *s_new_end;
static void* keep(size_t bytes) {
  size_t k = (bytes + 31) / 16;
  if (k > 32) {
    u8* p = (u8*)os_alloc(bytes);
    *(size_t*)(p - 16) = 0;
    return p;
  }
  void* p = s_pool[k];
  if (p) {
    s_pool[k] = *(void**)p;
    return p;
  }
  if (s_new + k * 16 > s_new_end) {
    s_new = (u8*)os_alloc((256 << 10) - 64);
    s_new_end = s_new + (256 << 10) - 64;
  }
  p = s_new + 16;
  s_new += k * 16;
  *(size_t*)((u8*)p - 16) = k;
  return p;
}
static void drop(void* p) {
  if (!p) return;
  size_t k = *(size_t*)((u8*)p - 16);
  if (!k) return os_free(p);
  *(void**)p = s_pool[k];
  s_pool[k] = p;
}
static void* room(size_t n, i64 owned) { return owned ? keep(n) : arena(n); }
void rt_begin(int argc, char** argv) {
  s_argc = argc;
  s_argv = argv;
  size_t n = (size_t)1 << 40;
  while (!(s_arena = (u8*)os_map(n)) && n > 1 << 20) n >>= 1;
  if (!s_arena) {
    complain("%s\n", SAY("out of memory"));
    os_exit(3);
  }
  s_arena_end = s_arena + n;
  g_arena = s_arena;
  u8 here;
  g_stack_low = &here - (6 << 20);  // Linux gives the first thread 8 MB
  g_random = (u64)g_info.seed * 0x9e3779b97f4a7c15ull + 0x2545f4914f6cdd1dull;
}

// ---------------------------------------------------------------- text
static i64 count_chars(const u8* p, i64 n) {
  i64 c = 0;
  for (i64 i = 0; i < n; i++) c += (p[i] & 0xc0) != 0x80;
  return c;
}
static Text* text_room(i64 bytes) {
  Text* t = (Text*)arena(sizeof(Text) + bytes + 1);
  t->bytes = bytes;
  t->cap = 0;
  t->d[bytes] = 0;
  return t;
}
static Text* text_of(const u8* p, i64 n) {
  Text* t = text_room(n);
  memcpy(t->d, p, n);
  t->chars = count_chars(p, n);
  return t;
}
static Text* text_of(const char* s) { return text_of((const u8*)s, strlen(s)); }
static i64 byte_at(const Text* t, i64 c) {  // where character c (from 0) begins
  if (t->chars == t->bytes) return c;
  i64 i = 0;
  for (; c > 0 && i < t->bytes; c--) do
      i++;
    while (i < t->bytes && (t->d[i] & 0xc0) == 0x80);
  return i;
}
Text* rt_num_text(double v) {
  if (v == (double)(i64)v && v < 1e15 && v > -1e15) {  // whole numbers, the usual case
    u8 b[24];
    int n = 24;
    i64 w = (i64)v;
    u64 u = w < 0 ? -w : w;
    do {
      b[--n] = '0' + u % 10;
      u /= 10;
    } while (u);
    if (w < 0) b[--n] = '-';
    Text* t = text_room(24 - n);
    for (int i = n; i < 24; i++) t->d[i - n] = b[i];
    t->chars = t->bytes;
    return t;
  }
  u8 b[400];
  return text_of(b, num_format(v, -1, b));
}
Text* rt_fixed(double v, double dec) {
  u8 b[400];
  return text_of(b, num_format(v, dec > 0 ? dec < 300 ? (int)dec : 300 : 0, b));
}
Text* rt_join(const Text* a, const Text* b) {
  Text* t = text_room(a->bytes + b->bytes);
  memcpy(t->d, a->d, a->bytes);
  memcpy(t->d + a->bytes, b->d, b->bytes);
  t->chars = a->chars + b->chars;
  return t;
}
Text* rt_vec_text(double x, double y, double z) {
  Text *c = text_of(", "), *t = rt_join(text_of("("), rt_num_text(x));
  t = rt_join(rt_join(t, c), rt_num_text(y));
  return rt_join(rt_join(rt_join(t, c), rt_num_text(z)), text_of(")"));
}
static Text* text_own(const Text* s, i64 cap) {
  if (cap < 15) cap = 15;
  Text* t = (Text*)keep(sizeof(Text) + cap + 1);
  t->bytes = s->bytes;
  t->chars = s->chars;
  t->cap = cap;
  memcpy(t->d, s->d, s->bytes + 1);
  return t;
}
void rt_append(Text** slot, const Text* b) {
  Text* a = *slot;
  i64 n = a->bytes + b->bytes;
  if (n > a->cap) {
    Text* t = text_own(a, n * 2 + 32);
    if (b == a)
      b = t;
    else
      a->cap ? drop(a) : (void)0;
    *slot = a = t;
  }
  i64 add = b->bytes, chars = b->chars;
  memcpy(a->d + a->bytes, b->d, add);
  a->bytes = n;
  a->chars += chars;
  a->d[n] = 0;
}
i64 rt_compare(const Text* a, const Text* b) {
  i64 n = mn(a->bytes, b->bytes);
  int c = memcmp(a->d, b->d, n);
  return c ? (c < 0 ? -1 : 1) : a->bytes < b->bytes ? -1 : a->bytes > b->bytes;
}
static void clip(double& from, double& to, i64 n) {
  if (!(from >= 1)) from = 1;
  if (!(to <= (double)n)) to = (double)n;
}
Text* rt_part(const Text* t, double from, double to) {
  clip(from, to, t->chars);
  if (!(from <= to)) return text_of("");
  i64 a = byte_at(t, (i64)from - 1), b = byte_at(t, (i64)to);
  return text_of(t->d + a, b - a);
}
Text* rt_char(const Text* t, double i, const char* where) {
  if (!(i >= 1 && i < (double)t->chars + 1))
    fail(where, t->chars ? SAY("there is no character #; the text has @") : SAY("there is no character #; the text is empty"), 0, i,
         t->chars);
  return rt_part(t, i, i);
}
static i64 find_bytes(const Text* t, const Text* w, i64 from) {
  if (!w->bytes) return from <= t->bytes ? from : -1;
  // 32 places at a time: where both the first and the last byte fit, look at the rest.
  typedef u8 b32 __attribute__((ext_vector_type(32)));
  i64 n = w->bytes, i = from;
  b32 a = w->d[0], z = w->d[n - 1];
  for (; i + n + 31 <= t->bytes; i += 32) {
    b32 x, y;
    memcpy(&x, t->d + i, 32);
    memcpy(&y, t->d + i + n - 1, 32);
    for (u32 m = (u32)__builtin_ia32_pmovmskb256((__attribute__((vector_size(32))) char)((x == a) & (y == z))); m; m &= m - 1) {
      i64 j = i + __builtin_ctz(m);
      if (!memcmp(t->d + j, w->d, n)) return j;
    }
  }
  for (; i + n <= t->bytes; i++)
    if (t->d[i] == w->d[0] && !memcmp(t->d + i, w->d, n)) return i;
  return -1;
}
double rt_find(const Text* t, const Text* w) {
  i64 i = find_bytes(t, w, 0);
  return i < 0 ? 0 : (double)(count_chars(t->d, i) + 1);
}
// Upper and lower case for Latin, Greek and Cyrillic letters.
static u32 change_case(u32 c, bool up) {
  if (c < 128) return up ? (c >= 'a' && c <= 'z' ? c - 32 : c) : (c >= 'A' && c <= 'Z' ? c + 32 : c);
  if (up) {
    if ((c >= 0xe0 && c <= 0xfe && c != 0xf7) || (c >= 0x3b1 && c <= 0x3c9 && c != 0x3c2) || (c >= 0x430 && c <= 0x44f))
      return c - 32;
    if (c >= 0x450 && c <= 0x45f) return c - 80;
    if (c == 0xff) return 0x178;
  } else {
    if ((c >= 0xc0 && c <= 0xde && c != 0xd7) || (c >= 0x391 && c <= 0x3a9) || (c >= 0x410 && c <= 0x42f)) return c + 32;
    if (c >= 0x400 && c <= 0x40f) return c + 80;
    if (c == 0x178) return 0xff;
  }
  if (c >= 0x100 && c <= 0x177 && c != 0x130 && c != 0x131 && c != 0x138 && c != 0x149) {
    bool odd = (c >= 0x139 && c <= 0x148) != (bool)(c & 1);
    return up ? (odd ? c - 1 : c) : (odd ? c : c + 1);
  }
  return c;
}
static u32 decode(const u8* d, i64 n, i64& i) {
  u32 c = d[i++];
  if (c < 0xc0) return c;
  int more = c >= 0xf0 ? 3 : c >= 0xe0 ? 2 : 1;
  c &= 0x3f >> more;
  while (more-- && i < n) c = c << 6 | (d[i++] & 0x3f);
  return c;
}
static i64 encode(u8* o, u32 c) {
  if (c < 0x80) {
    o[0] = c;
    return 1;
  }
  if (c < 0x800) {
    o[0] = 0xc0 | c >> 6;
    o[1] = 0x80 | (c & 63);
    return 2;
  }
  if (c < 0x10000) {
    o[0] = 0xe0 | c >> 12;
    o[1] = 0x80 | (c >> 6 & 63);
    o[2] = 0x80 | (c & 63);
    return 3;
  }
  o[0] = 0xf0 | c >> 18;
  o[1] = 0x80 | (c >> 12 & 63);
  o[2] = 0x80 | (c >> 6 & 63);
  o[3] = 0x80 | (c & 63);
  return 4;
}
static Text* recase(const Text* t, bool up) {
  Text* r = text_room(t->bytes * 2 + 4);
  i64 o = 0;
  for (i64 i = 0; i < t->bytes;) o += encode(r->d + o, change_case(decode(t->d, t->bytes, i), up));
  r->bytes = o;
  r->chars = t->chars;
  r->d[o] = 0;
  return r;
}
Text* rt_upper(const Text* t) { return recase(t, true); }
Text* rt_lower(const Text* t) { return recase(t, false); }
static bool blank(u8 c) { return c == ' ' || (c >= 9 && c <= 13); }
Text* rt_trim(const Text* t) {
  i64 a = 0, b = t->bytes;
  while (a < b && blank(t->d[a])) a++;
  while (b > a && blank(t->d[b - 1])) b--;
  return text_of(t->d + a, b - a);
}
Text* rt_replace(const Text* t, const Text* a, const Text* b) {
  if (!a->bytes) return text_of(t->d, t->bytes);
  i64 n = 0;
  for (i64 i = 0; (i = find_bytes(t, a, i)) >= 0; i += a->bytes) n++;
  Text* r = text_room(t->bytes + n * (b->bytes - a->bytes));
  i64 o = 0, i = 0;
  for (;;) {
    i64 j = find_bytes(t, a, i), e = j < 0 ? t->bytes : j;
    memcpy(r->d + o, t->d + i, e - i);
    o += e - i;
    if (j < 0) break;
    memcpy(r->d + o, b->d, b->bytes);
    o += b->bytes;
    i = j + a->bytes;
  }
  r->chars = count_chars(r->d, r->bytes);
  return r;
}
static bool number_in(const Text* t, double& v) {
  i64 a = 0, b = t->bytes;
  while (a < b && blank(t->d[a])) a++;
  while (b > a && blank(t->d[b - 1])) b--;
  return num_parse(t->d + a, b - a, v);
}
double rt_parse(const Text* t, const char* where) {
  double v;
  if (!number_in(t, v)) {
    fail(where, SAY("this is not a number: "), t);
  }
  return v;
}
i64 rt_is_number(const Text* t) {
  double v;
  return number_in(t, v);
}
double rt_code(const Text* t, const char* where) {
  if (!t->bytes) fail(where, SAY("an empty text has no first character"));
  i64 i = 0;
  return decode(t->d, t->bytes, i);
}
Text* rt_from_code(double c, const char* where) {
  if (!(c >= 1 && c < 0x110000) || (c >= 0xd800 && c < 0xe000)) fail(where, SAY("there is no character with the code #"), 0, c);
  u8 b[4];
  return text_of(b, encode(b, (u32)c));
}

// ---------------------------------------------------------------- lists and tables
static i64 size_of(Type t) { return (t & 15) == T_VEC ? 24 : 8; }
static bool is_ref(Type t) { return (t & 15) >= T_TEXT; }
static Type value_type(const Table* t) { return t->type >> 8; }
static Type key_type(const Table* t) { return t->type >> 4 & 15; }
static void* copy(const void* v, Type t, i64 owned);
static void copy_item(u8* to, const u8* from, Type t, i64 owned) {
  if (is_ref(t))
    *(void**)to = copy(*(void* const*)from, t, owned);
  else
    memcpy(to, from, size_of(t));
}
static List* list_make(Type item, i64 cap, i64 owned) {
  List* l = (List*)room(sizeof(List), owned);
  *l = {0, cap, cap ? (u8*)room(cap * size_of(item), owned) : 0, item, owned};
  return l;
}
static Table* table_make(Type type, i64 cap, i64 owned) {
  Table* t = (Table*)room(sizeof(Table), owned);
  i64 slots = 16;
  while (slots < cap * 2) slots *= 2;
  *t = {0, 0, cap, (Entry*)room(cap * sizeof(Entry), owned), (int*)room(slots * 4, owned), slots, type, owned};
  memset(t->index, 0, slots * 4);
  return t;
}
static u64 mix(u64 a, u64 b) {
  unsigned __int128 r = (unsigned __int128)a * b;
  return (u64)r ^ (u64)(r >> 64);
}
static u64 word(const u8* p) {
  u64 w;
  memcpy(&w, p, 8);
  return w;
}
static u64 hash_key(i64 key, Type kt) {
  const u64 A = 0xa0761d6478bd642full, B = 0xe7037ed1a0b428dbull;
  if (kt != T_TEXT) {
    double d;
    memcpy(&d, &key, 8);
    if (d == 0) d = 0;
    memcpy(&key, &d, 8);
    return mix((u64)key ^ A, B) | 1;
  }
  const Text* t = (const Text*)key;
  const u8* p = t->d;
  i64 n = t->bytes;
  u64 h = A ^ (u64)n, last = 0;
  if (n >= 8) {
    for (i64 i = 0; i + 8 < n; i += 8) h = mix(h ^ word(p + i), B);
    last = word(p + n - 8);
  } else if (n >= 4) {
    u32 x, y;
    memcpy(&x, p, 4);
    memcpy(&y, p + n - 4, 4);
    last = x | (u64)y << 32;
  } else if (n)
    last = p[0] | p[n / 2] << 8 | p[n - 1] << 16;
  return mix(h ^ last, B) | 1;
}
static bool same_key(i64 a, i64 b, Type kt) {
  if (kt == T_TEXT) return ((const Text*)a)->bytes == ((const Text*)b)->bytes && !memcmp(((const Text*)a)->d, ((const Text*)b)->d, ((const Text*)a)->bytes);
  double x, y;
  memcpy(&x, &a, 8);
  memcpy(&y, &b, 8);
  return x == y;
}
static void index_put(Table* t, i64 e) {
  i64 s = t->data[e].hash & (t->slots - 1);
  while (t->index[s]) s = (s + 1) & (t->slots - 1);
  t->index[s] = (int)e + 1;
}
static i64 table_find(const Table* t, i64 key, u64 h) {
  for (i64 s = h & (t->slots - 1); t->index[s]; s = (s + 1) & (t->slots - 1)) {
    const Entry& e = t->data[t->index[s] - 1];
    if (e.hash == h && same_key(e.key, key, key_type(t))) return t->index[s] - 1;
  }
  return -1;
}
static i64 table_add(Table* t, i64 owned_key, u64 h) {
  if (t->used == t->cap) {  // make room, and forget removed entries
    i64 cap = t->len * 2 + 8;
    Table* n = table_make(t->type, cap, t->owned);
    for (i64 i = 0; i < t->used; i++)
      if (t->data[i].hash) {
        n->data[n->used] = t->data[i];
        index_put(n, n->used++);
      }
    if (t->owned) {
      drop(t->data);
      drop(t->index);
    }
    t->data = n->data;
    t->index = n->index;
    t->cap = cap;
    t->slots = n->slots;
    t->used = n->used;
    if (t->owned) drop(n);
  }
  Entry& e = t->data[t->used];
  e.hash = h;
  e.key = owned_key;
  memset(e.value, 0, 24);
  index_put(t, t->used);
  t->len++;
  return t->used++;
}
static void* copy(const void* v, Type t, i64 owned) {
  if (t == T_TEXT) {
    const Text* s = (const Text*)v;
    return owned ? (void*)text_own(s, s->bytes) : text_of(s->d, s->bytes);
  }
  if ((t & 15) == T_LIST) {
    const List* s = (const List*)v;
    List* l = list_make(s->item, s->len, owned);
    l->len = s->len;
    i64 z = size_of(s->item);
    if (is_ref(s->item))
      for (i64 i = 0; i < s->len; i++) copy_item(l->data + i * z, s->data + i * z, s->item, owned);
    else
      memcpy(l->data, s->data, s->len * z);
    return l;
  }
  const Table* s = (const Table*)v;
  Table* n = table_make(s->type, s->len + 4, owned);
  for (i64 i = 0; i < s->used; i++) {
    const Entry& e = s->data[i];
    if (!e.hash) continue;
    i64 k = table_add(n, key_type(s) == T_TEXT ? (i64)copy((void*)e.key, T_TEXT, owned) : e.key, e.hash);
    copy_item(n->data[k].value, e.value, value_type(s), owned);
  }
  return n;
}
void* rt_own(const void* v, Type t) { return copy(v, t, 1); }
static void* lasting(void* v, Type t, const u8* mark, i64 answer) {
  bool here = temporary(v) && (const u8*)v >= mark;
  if (!here && (temporary(v) ? answer || t == T_TEXT : t == T_TEXT && !((Text*)v)->cap)) return v;
  if (!here) return copy(v, t, 0);
  if ((t & 15) == T_LIST) {
    List* l = (List*)v;
    if (is_ref(l->item))
      for (i64 i = 0; i < l->len; i++) ((void**)l->data)[i] = lasting(((void**)l->data)[i], l->item, mark, answer);
  }
  if ((t & 15) == T_TABLE) {
    Table* m = (Table*)v;
    for (i64 i = 0; i < m->used; i++) {
      Entry& e = m->data[i];
      if (!e.hash) continue;
      if (key_type(m) == T_TEXT) e.key = (i64)lasting((void*)e.key, T_TEXT, mark, answer);
      if (is_ref(value_type(m))) *(void**)e.value = lasting(*(void**)e.value, value_type(m), mark, answer);
    }
  }
  return v;
}
/// A list made in temporary memory may still refer to variables. This gives the same value without such references,
/// so that it outlasts them. Memory from `mark` on belongs to the calculation that asks and may be changed. What is
/// older belongs to whoever called it: that is copied, except in an answer, which goes back there.
void* rt_temp(const void* v, Type t, const void* mark, i64 answer) { return lasting((void*)v, t, (const u8*)mark, answer); }
static void free_items(void* v, Type t) {
  if ((t & 15) == T_LIST) {
    List* l = (List*)v;
    if (is_ref(l->item))
      for (i64 i = 0; i < l->len; i++) rt_free(((void**)l->data)[i], l->item);
    l->len = 0;
  }
  if ((t & 15) == T_TABLE) {
    Table* m = (Table*)v;
    for (i64 i = 0; i < m->used; i++)
      if (m->data[i].hash) {
        if (key_type(m) == T_TEXT) rt_free((void*)m->data[i].key, T_TEXT);
        if (is_ref(value_type(m))) rt_free(*(void**)m->data[i].value, value_type(m));
      }
    m->len = m->used = 0;
    memset(m->index, 0, m->slots * 4);
  }
}
void rt_free(void* v, Type t) {
  if (!v || temporary(v)) return;
  if (t == T_TEXT) {
    if (((Text*)v)->cap) drop(v);
    return;
  }
  free_items(v, t);
  if ((t & 15) == T_LIST)
    drop(((List*)v)->data);
  else {
    drop(((Table*)v)->data);
    drop(((Table*)v)->index);
  }
  drop(v);
}
void rt_clear(void* v, Type t) { free_items(v, t); }
void* rt_empty(Type t, i64 owned) {
  static const Text none = {0, 0, 0, {}};
  if (t == T_TEXT) return (void*)&none;
  return (t & 15) == T_LIST ? (void*)list_make(t >> 4, 0, owned) : (void*)table_make(t, 8, owned);
}
/// A variable takes a new value. Lists and tables keep their address, so everything that refers to the variable sees the change.
void rt_assign(void** slot, const void* v, Type t) {
  void* old = *slot;
  if (old == v) return;
  if (t == T_TEXT) {
    Text* o = (Text*)old;
    const Text* s = (const Text*)v;
    if (o->cap >= s->bytes && o->cap <= s->bytes * 4 + 64) {
      memmove(o->d, s->d, s->bytes + 1);
      o->bytes = s->bytes;
      o->chars = s->chars;
      return;
    }
    *slot = text_own(s, s->bytes);
    rt_free(o, t);
    return;
  }
  rt_adopt(old, copy(v, t, 1), t);
}
/// The list or table in `box` becomes `n`, which was made for it.
void rt_adopt(void* box, void* n, Type t) {
  if ((t & 15) == T_LIST) {
    List x = *(List*)box;
    *(List*)box = *(List*)n;
    *(List*)n = x;
  } else {
    Table x = *(Table*)box;
    *(Table*)box = *(Table*)n;
    *(Table*)n = x;
  }
  rt_free(n, t);
}
void rt_refill(void* box, const void* v, Type t) { rt_assign(&box, v, t); }
void rt_keep(void* box, const void* v, Type t) {
  void* n = copy(v, t, 1);
  memcpy(box, n, (t & 15) == T_LIST ? sizeof(List) : sizeof(Table));
  drop(n);
}
i64 rt_equal(const void* a, const void* b, Type t) {
  if (t == T_TEXT) return !rt_compare((const Text*)a, (const Text*)b);
  auto same = [](const u8* x, const u8* y, Type t) -> bool {
    if (is_ref(t)) return rt_equal(*(void* const*)x, *(void* const*)y, t);
    if (t == T_TRUTH) return *(const i64*)x == *(const i64*)y;
    for (int i = 0; i < size_of(t) / 8; i++)
      if (((const double*)x)[i] != ((const double*)y)[i]) return false;
    return true;
  };
  if ((t & 15) == T_LIST) {
    const List *x = (const List*)a, *y = (const List*)b;
    if (x->len != y->len) return 0;
    i64 z = size_of(x->item);
    for (i64 i = 0; i < x->len; i++)
      if (!same(x->data + i * z, y->data + i * z, x->item)) return 0;
    return 1;
  }
  const Table *x = (const Table*)a, *y = (const Table*)b;
  if (x->len != y->len) return 0;
  for (i64 i = 0; i < x->used; i++)
    if (x->data[i].hash) {
      i64 j = table_find(y, x->data[i].key, x->data[i].hash);
      if (j < 0 || !same(x->data[i].value, y->data[j].value, value_type(x))) return 0;
    }
  return 1;
}
struct Build {
  Text* t = 0;
  void add(const Text* s) {
    if (!t)
      t = text_own(s, s->bytes * 2 + 64);
    else
      rt_append(&t, s);
  }
  Text* done() {
    Text* r = text_of(t->d, t->bytes);
    drop(t);
    return r;
  }
};
static Text* show_item(const u8* p, Type t) {
  const double* d = (const double*)p;
  switch (t & 15) {
    case T_NUM:
      return rt_num_text(d[0]);
    case T_VEC:
      return rt_vec_text(d[0], d[1], d[2]);
    case T_TRUTH:
      return (Text*)g_game.words[*(const i64*)p ? 0 : 1];
  }
  return rt_show(*(void* const*)p, t);
}
Text* rt_show(const void* v, Type t) {
  if (t == T_TEXT) return (Text*)v;
  u8* mark = g_arena;
  Build b;
  b.add(text_of("("));
  if ((t & 15) == T_LIST) {
    const List* l = (const List*)v;
    for (i64 i = 0; i < l->len; i++) {
      if (i) b.add(text_of(", "));
      b.add(show_item(l->data + i * size_of(l->item), l->item));
      g_arena = mark;
    }
  } else {
    const Table* m = (const Table*)v;
    bool first = true;
    for (i64 i = 0; i < m->used; i++)
      if (m->data[i].hash) {
        if (!first) b.add(text_of(", "));
        first = false;
        b.add(show_item((const u8*)&m->data[i].key, key_type(m)));
        b.add(text_of(": "));
        b.add(show_item(m->data[i].value, value_type(m)));
        g_arena = mark;
      }
  }
  b.add(text_of(")"));
  return b.done();
}
void rt_reserve(List* l) {
  if (l->len < l->cap) return;
  i64 z = size_of(l->item), cap = l->cap * 2 + 7;
  if (l->owned && l->data && !*(size_t*)(l->data - 16)) {
    l->data = (u8*)os_grow(l->data, l->len * z, cap * z);
    *(size_t*)(l->data - 16) = 0;
  } else {
    u8* d = (u8*)room(cap * z, l->owned);
    if (l->len) memcpy(d, l->data, l->len * z);
    if (l->owned) drop(l->data);
    l->data = d;
  }
  l->cap = cap;
}
u8* rt_grow(List* l) {
  i64 z = size_of(l->item);
  rt_reserve(l);
  u8* p = l->data + l->len++ * z;
  memset(p, 0, z);
  return p;
}
u8* rt_insert(List* l, double at, const char* where) {
  if (!(at >= 1 && at < (double)l->len + 2)) fail(where, SAY("the place # does not exist; it can be 1 to @"), 0, at, l->len + 1);
  rt_grow(l);
  i64 z = size_of(l->item), i = (i64)at - 1;
  memmove(l->data + (i + 1) * z, l->data + i * z, (l->len - 1 - i) * z);
  memset(l->data + i * z, 0, z);
  return l->data + i * z;
}
void rt_remove(List* l, double at, const char* where) {
  if (!(at >= 1 && at < (double)l->len + 1)) rt_fail_index(at, l->len, where);
  i64 z = size_of(l->item), i = (i64)at - 1;
  if (is_ref(l->item)) rt_free(((void**)l->data)[i], l->item);
  memmove(l->data + i * z, l->data + (i + 1) * z, (l->len - 1 - i) * z);
  l->len--;
}
static void add_all(List* to, const List* l, i64 a, i64 b) {
  i64 z = size_of(l->item);
  for (i64 i = a; i < b; i++) copy_item(rt_grow(to), l->data + i * z, l->item, 0);
}
List* rt_slice(const List* l, double from, double to) {
  clip(from, to, l->len);
  List* r = list_make(l->item, 0, 0);
  if (from <= to) {
    r = list_make(l->item, (i64)to - (i64)from + 1, 0);
    add_all(r, l, (i64)from - 1, (i64)to);
  }
  return r;
}
List* rt_chain(const List* a, const List* b) {
  List* r = list_make(a->item, a->len + b->len, 0);
  add_all(r, a, 0, a->len);
  add_all(r, b, 0, b->len);
  return r;
}
List* rt_sorted(const List* l) {
  List* r = (List*)copy(l, T_LIST | l->item << 4, 0);
  if (l->item == T_TEXT) {
    // Equal texts look alike, so any order of equals is the same result.
    sort((Text**)r->data, r->len, [](Text* a, Text* b) { return rt_compare(a, b) < 0; });
  } else
    sort((double*)r->data, r->len, [](double a, double b) { return a < b || (b != b && a == a); });
  return r;
}
double rt_place(const List* l, const void* item) {
  List one = {1, 1, (u8*)item, l->item, 0}, x = one;
  i64 z = size_of(l->item);
  for (i64 i = 0; i < l->len; i++) {
    x.data = l->data + i * z;
    if (rt_equal(&x, &one, T_LIST | l->item << 4)) return (double)(i + 1);
  }
  return 0;
}
u8* rt_entry(Table* t, i64 key, i64 make, const char* where) {
  u64 h = hash_key(key, key_type(t));
  i64 e = table_find(t, key, h);
  if (e >= 0) return t->data[e].value;
  if (!make) {
    fail(where, SAY("there is no entry for "), show_item((const u8*)&key, key_type(t)));
  }
  e = table_add(t, key_type(t) == T_TEXT ? (i64)copy((void*)key, T_TEXT, t->owned) : key, h);
  if (is_ref(value_type(t))) *(void**)t->data[e].value = rt_empty(value_type(t), t->owned);
  return t->data[e].value;
}
List* rt_reversed(const List* l) {
  List* r = list_make(l->item, l->len, 0);
  i64 z = size_of(l->item);
  for (i64 i = l->len; i-- > 0;) copy_item(rt_grow(r), l->data + i * z, l->item, 0);
  return r;
}
const u8* rt_look(const Table* t, i64 key) {
  i64 e = table_find(t, key, hash_key(key, key_type(t)));
  return e < 0 ? 0 : t->data[e].value;
}
i64 rt_has(const Table* t, i64 key) { return table_find(t, key, hash_key(key, key_type(t))) >= 0; }
void rt_drop(Table* t, i64 key) {
  i64 e = table_find(t, key, hash_key(key, key_type(t)));
  if (e < 0) return;
  Entry& x = t->data[e];
  if (t->owned) {
    if (key_type(t) == T_TEXT) rt_free((void*)x.key, T_TEXT);
    if (is_ref(value_type(t))) rt_free(*(void**)x.value, value_type(t));
  }
  i64 last = t->slots - 1, s = x.hash & last;
  while (t->index[s] != (int)e + 1) s = (s + 1) & last;
  x.hash = 0;
  t->len--;
  // Close the gap: entries further along must stay reachable from where their search begins.
  for (i64 n = s;;) {
    n = (n + 1) & last;
    if (!t->index[n]) break;
    i64 home = t->data[t->index[n] - 1].hash & last;
    if (((n - home) & last) >= ((n - s) & last)) {
      t->index[s] = t->index[n];
      s = n;
    }
  }
  t->index[s] = 0;
}
List* rt_keys(const Table* t) {
  List* l = list_make(key_type(t), t->len, 0);
  for (i64 i = 0; i < t->used; i++)
    if (t->data[i].hash) copy_item(rt_grow(l), (const u8*)&t->data[i].key, key_type(t), 0);
  return l;
}
List* rt_split(const Text* t, const Text* by) {
  List* l = list_make(T_TEXT, 0, 0);
  if (!by->bytes) {
    for (i64 i = 0; i < t->bytes;) {
      i64 a = i;
      decode(t->d, t->bytes, i);
      Text* c = text_of(t->d + a, i - a);
      *(Text**)rt_grow(l) = c;
    }
    return l;
  }
  for (i64 i = 0;;) {
    i64 j = find_bytes(t, by, i), e = j < 0 ? t->bytes : j;
    Text* c = text_of(t->d + i, e - i);
    *(Text**)rt_grow(l) = c;
    if (j < 0) return l;
    i = j + by->bytes;
  }
}
Text* rt_glue(const List* l, const Text* by) {
  Build b;
  b.add(text_of(""));
  u8* mark = g_arena;
  for (i64 i = 0; i < l->len; i++) {
    if (i) b.add(by);
    b.add(show_item(l->data + i * size_of(l->item), l->item));
    if (mark > (const u8*)by) g_arena = mark;
  }
  return b.done();
}

// ---------------------------------------------------------------- the outside world
void rt_say(const Text* t) {
  print_raw(t->d, t->bytes);
  print_raw("\n", 1);
}
void rt_say_num(double v) {
  u8* m = g_arena;
  rt_say(rt_num_text(v));
  g_arena = m;
}
static Text* read_all(int fd, i64& err) {
  Vec<u8> b;
  for (;;) {
    b.reserve(b.n + (1 << 16));
    err = os_read(fd, b.d + b.n, b.cap - b.n);
    if (err <= 0) break;
    b.n += err;
  }
  Text* t = err < 0 ? 0 : text_of(b.d, b.n);
  b.drop();
  return t;
}
Text* rt_read_file(const Text* path, const char* where) {
  int f = os_open((const char*)path->d, false);
  i64 err = f;
  Text* t = f < 0 ? 0 : read_all(f, err);
  if (f >= 0) os_close(f);
  if (!t) {
    complain("%s: %s%s: %s\n", where, SAY("cannot read "), (const char*)path->d, os_error((int)err));
    os_exit(1);
  }
  return t;
}
void rt_write_file(const Text* path, const Text* t, i64 append, const char* where) {
  int f = os_open((const char*)path->d, true, append);
  if (f < 0 || !os_write(f, t->d, t->bytes) || !os_close(f)) {
    complain("%s: %s%s: %s\n", where, SAY("cannot write "), (const char*)path->d, os_error(f));
    os_exit(1);
  }
}
i64 rt_file_exists(const Text* path) { return os_exists((const char*)path->d); }
static u8 s_in[1 << 16];
static i64 s_inat = 0, s_inn = 0;
static int next_byte() {
  if (s_inat == s_inn) {
    print_flush();
    s_inat = 0;
    s_inn = os_read_some(0, s_in, sizeof s_in);
    if (s_inn <= 0) {
      s_inn = 0;
      return -1;
    }
  }
  return s_in[s_inat++];
}
i64 rt_more_input() {
  int c = next_byte();
  if (c >= 0) s_inat--;
  return c >= 0;
}
Text* rt_input() {
  Vec<u8> b;
  for (int c; (c = next_byte()) >= 0 && c != '\n';) b.push((u8)c);
  if (b.n && b[b.n - 1] == '\r') b.n--;
  Text* t = text_of(b.d, b.n);
  b.drop();
  return t;
}
List* rt_words() {
  List* l = list_make(T_TEXT, s_argc, 0);
  for (int i = 1; i < s_argc; i++) {
    Text* t = text_of(s_argv[i]);
    *(Text**)rt_grow(l) = t;
  }
  return l;
}
double rt_clock() { return os_epoch(); }
u64 g_random;
double rt_random() {
  u64 z = (g_random += 0x9e3779b97f4a7c15ull);
  z = (z ^ z >> 30) * 0xbf58476d1ce4e5b9ull;
  z = (z ^ z >> 27) * 0x94d049bb133111ebull;
  return (double)((z ^ z >> 31) >> 11) * 0x1p-53;
}

// ---------------------------------------------------------------- double-precision mathematics
// The classic Sun polynomials (fdlibm), written out so that no system library can change the result.
static double floor_(double x) { return __builtin_floor(x); }
static double k_sin(double x, double y) {
  double z = x * x, v = z * x,
         r = 8.33333333332248946124e-03 +
             z * (-1.98412698298579493134e-04 +
                  z * (2.75573137070700676789e-06 + z * (-2.50507602534068634195e-08 + z * 1.58969099521155010221e-10)));
  return x - ((z * (0.5 * y - v * r) - y) - v * -1.66666666666666324348e-01);
}
static double k_cos(double x, double y) {
  double z = x * x,
         r = z *
             (4.16666666666666019037e-02 +
              z * (-1.38888888888741095749e-03 +
                   z * (2.48015872894767294178e-05 +
                        z * (-2.75573143513906633035e-07 + z * (2.08757232129817482790e-09 + z * -1.13596475577881948265e-11)))));
  double h = 0.5 * z, w = 1.0 - h;
  return w + (((1.0 - w) - h) + (z * r - x * y));
}
static int reduce(double x, double& a, double& b) {  // x - n * pi/2, accurate for |x| up to about a million
  double n = floor_(x * 6.36619772367581382433e-01 + 0.5), r = x - n * 1.57079632673412561417e+00,
         w = n * 6.07710050650619224932e-11;
  double t = r;
  w = n * 6.07710050630396597660e-11;
  r = t - w;
  w = n * 2.02226624879595063154e-21 - ((t - r) - w);
  a = r - w;
  b = (r - a) - w;
  return (int)((i64)n & 3);
}
static double circular(double x, int turn) {
  if (!(x > -1e15 && x < 1e15)) return 0.0 / 0.0;
  double a, b;
  int q = (reduce(x, a, b) + turn) & 3;
  double r = q & 1 ? k_cos(a, b) : k_sin(a, b);
  return q & 2 ? -r : r;
}
double rt_sin(double x) { return circular(x, 0); }
double rt_cos(double x) { return circular(x, 1); }
static double scale2(double v, int k) {
  auto p = [](int k) {
    u64 b = (u64)(k + 1023) << 52;
    double d;
    memcpy(&d, &b, 8);
    return d;
  };
  if (k > 1023) {
    v *= p(1023);
    k -= 1023;
    if (k > 1023) k = 1023;
  }
  if (k < -1022) {
    v *= p(-1022 + 53);
    k += 1022 - 53;
    if (k < -1022) {
      v *= p(-1022 + 53);
      k += 1022 - 53;
      if (k < -1022) k = -1022;
    }
  }
  return v * p(k);
}
static double exp_parts(double hi, double lo) {  // e^(hi + lo)
  if (hi != hi) return hi;
  if (hi > 709.782712893384) return 1.0 / 0.0;
  if (hi < -745.2) return 0;
  double n = floor_(hi * 1.44269504088896338700 + 0.5), a = hi - n * 6.93147180369123816490e-01,
         b = n * 1.90821492927058770002e-10 - lo;
  double x = a - b, t = x * x;
  double c =
      x - t * (1.66666666666666019037e-01 +
               t * (-2.77777777770155933842e-03 +
                    t * (6.61375632143793436117e-05 + t * (-1.65339022054652515390e-06 + t * 4.13813679705723846039e-08))));
  return scale2(1.0 - ((b - (x * c) / (2.0 - c)) - a), (int)n);
}
double rt_exp(double x) { return exp_parts(x, 0); }
static void log_parts(double x, double& hi, double& lo) {  // for x > 0 and finite
  i64 b;
  int k = 0;
  if (x < 2.2250738585072014e-308) {
    x *= 0x1p54;
    k = -54;
  }
  memcpy(&b, &x, 8);
  k += (int)(b >> 52) - 1023;
  b = (b & 0xfffffffffffffll) | 0x3ff0000000000000ll;
  double m;
  memcpy(&m, &b, 8);
  if (m > 1.4142135623730951) {
    m *= 0.5;
    k++;
  }
  double f = m - 1, s = f / (2 + f), z = s * s;
  double r =
      z * (6.666666666666735130e-01 +
           z * (3.999999999940941908e-01 +
                z * (2.857142874366239149e-01 +
                     z * (2.222219843214978396e-01 +
                          z * (1.818357216161805012e-01 + z * (1.531383769920937332e-01 + z * 1.479819860511658591e-01))))));
  double hf = 0.5 * f * f;
  // log(m) = f - (hf - s * (hf + r)); keep the leading part in few bits so that the products below stay exact.
  double h = f - hf;
  i64 hb;
  memcpy(&hb, &h, 8);
  hb &= ~0xffffffffll;
  memcpy(&h, &hb, 8);
  double l = (f - h) - hf + s * (hf + r);
  double kh = k * 6.93147180369123816490e-01, kl = k * 1.90821492927058770002e-10 + l;
  hi = kh + h;
  lo = (__builtin_fabs(kh) >= __builtin_fabs(h) ? (kh - hi) + h : (h - hi) + kh) + kl;
  double sum = hi + lo;
  lo -= sum - hi;
  hi = sum;
}
double rt_log(double x) {
  if (x != x || x < 0) return 0.0 / 0.0;
  if (x == 0) return -1.0 / 0.0;
  if (x > 1.7976931348623157e308) return x;
  double h, l;
  log_parts(x, h, l);
  return h + l;
}
double rt_pow(double a, double b) {
  if (b == floor_(b) && b >= -1024 && b <= 1024) {  // whole powers by repeated squaring
    double r = 1, x = a;
    for (int n = (int)(b < 0 ? -b : b); n; n >>= 1) {
      if (n & 1) r *= x;
      x *= x;
    }
    return b < 0 ? 1 / r : r;
  }
  if (a == 0) return b > 0 ? 0 : 1.0 / 0.0;
  if (a < 0) {
    if (b != floor_(b)) return 0.0 / 0.0;
    double r = rt_pow(-a, b);
    return floor_(b / 2) * 2 == b ? r : -r;
  }
  if (a != a || b != b) return a + b;
  if (a > 1.7976931348623157e308) return b > 0 ? a : 0;
  double h, l;
  log_parts(a, h, l);
  double p = b * h;
  if (!(p < 1e6 && p > -1e6)) return p > 0 ? 1.0 / 0.0 : 0;
  // The exact error of b * h, by splitting both into halves.
  double c = 134217729.0 * b, bh = c - (c - b), bl = b - bh;
  c = 134217729.0 * h;
  double hh = c - (c - h), hl = h - hh;
  return exp_parts(p, ((bh * hh - p) + bh * hl + bl * hh) + bl * hl + b * l);
}
static double arctan(double x) {  // x >= 0
  static const double hi[] = {0, 4.63647609000806093515e-01, 7.85398163397448278999e-01, 9.82793723247329054082e-01,
                              1.57079632679489655800e+00};
  static const double lo[] = {0, 2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17,
                              6.12323399573676603587e-17};
  if (x > 1e18) return hi[4];
  int i = 0;
  if (x >= 2.4375) {
    i = 4;
    x = -1 / x;
  } else if (x >= 1.1875) {
    i = 3;
    x = (x - 1.5) / (1 + 1.5 * x);
  } else if (x >= 0.6875) {
    i = 2;
    x = (x - 1) / (x + 1);
  } else if (x >= 0.4375) {
    i = 1;
    x = (2 * x - 1) / (2 + x);
  }
  double z = x * x, w = z * z;
  double a =
      z * (3.33333333333329318027e-01 +
           w * (1.42857142725034663711e-01 +
                w * (9.09088713343650656196e-02 +
                     w * (6.66107313738753120669e-02 + w * (4.97687799461593236017e-02 + w * 1.62858201153657823623e-02)))));
  double b = w * (-1.99999999998764832476e-01 +
                  w * (-1.11111104054623557880e-01 +
                       w * (-7.69187620504482999495e-02 + w * (-5.83357013379057348645e-02 + w * -3.65315727442169155270e-02))));
  return i ? hi[i] - ((x * (a + b) - lo[i]) - x) : x - x * (a + b);
}
double rt_atan2(double y, double x) {
  if (x != x || y != y) return x + y;
  double ax = __builtin_fabs(x), ay = __builtin_fabs(y);
  double r = ax == 0 && ay == 0 ? 0
             : ay > ax          ? 1.57079632679489655800 - (arctan(ax / ay) - 6.12323399573676603587e-17)
                                : arctan(ay / ax);
  if (x < 0) r = 3.14159265358979311600 - (r - 1.2246467991473531772e-16);
  return y < 0 ? -r : r;
}

// ---------------------------------------------------------------- lanes and things
void rt_parallel(void (*fn)(i64), i64 count) {
  parallel((int)count, [&](int i) { fn(i); });
}
void rt_fill(float* a, i64 n, double v) {
  for (i64 i = 0; i < n; i++) a[i] = (float)v;
}
void rt_integrate(float* pos, const float* vel, i64 stride, i64 n) {
  parallel((int)((n + 4095) / 4096), [&](int c) {
    for (i64 i = c * 4096ll; i < mn<i64>((c + 1) * 4096ll, n); i += 16)
      for (int k = 0; k < 3; k++) store(pos + k * stride + i, load(pos + k * stride + i) + load(vel + k * stride + i) * TICK);
  });
}
UT_INLINE vi alive_at(const float* alive, i64 j, i64 n) { return (load(alive + j) > 0) & (iota() + (int)j < (int)n); }
double rt_sum(const float* a, const float* alive, i64 n) {
  double t = 0;
  for (i64 i = 0; i < n; i += 1024) {
    vf s = F(0);
    for (i64 j = i; j < mn(i + 1024, n); j += 16) s += sel(alive_at(alive, j, n), load(a + j), F(0));
    t += hsum(s);
  }
  return t;
}
// The largest (sign 1) or smallest (sign -1); 0 if there is nothing.
double rt_most(const float* a, const float* alive, i64 n, double sign) {
  vf m = F(-__builtin_inff()), s = F((float)sign);
  for (i64 j = 0; j < n; j += 16) m = vmax(m, sel(alive_at(alive, j, n), load(a + j) * s, F(-__builtin_inff())));
  float v[16], best = -__builtin_inff();
  store(v, m);
  for (float x : v) best = x > best ? x : best;
  return best == -__builtin_inff() ? 0 : best * sign;
}
double rt_count(const float* alive, i64 n) {
  i64 t = 0;
  for (i64 j = 0; j < n; j += 16) t += __builtin_popcount(bits(alive_at(alive, j, n)));
  return (double)t;
}
double rt_average(const float* a, const float* alive, i64 n) {
  double c = rt_count(alive, n);
  return c > 0 ? rt_sum(a, alive, n) / c : 0;
}
void rt_noise(const V3* p, vf* o) { *o = noise(*p); }
void rt_rough(const V3* p, vf* o) { *o = fbm(*p); }
void rt_lane_pow(const vf* ab, vf* o) { *o = vpow(ab[0], ab[1]); }
void rt_lane_atan2(const vf* yx, vf* o) { *o = vatan2(yx[0], yx[1]); }
void rt_ground(const V3* p, vf* o) { *o = ground_height(*p); }
void rt_street(const vf* q, V3* o) { *o = street_near(V3{q[0], q[1], q[2]}, q[3]); }

void rt_lane_item(const List* l, const vf* at, vf* out, const char* where) {
  float i[16], o[3][16] = {};
  int on[16];
  store(i, at[0]);
  memcpy(on, at + 1, 64);
  bool triple = l->item == T_VEC;
  for (int k = 0; k < 16; k++) {
    if (!on[k]) continue;
    if (!(i[k] >= 1 && i[k] < (float)l->len + 1)) rt_fail_index(i[k], l->len, where);
    i64 n = (i64)i[k] - 1;
    if (l->item == T_TRUTH)
      o[0][k] = ((const i64*)l->data)[n] != 0;
    else
      for (int c = 0; c < (triple ? 3 : 1); c++) o[c][k] = (float)((const double*)l->data)[triple ? n * 3 + c : n];
  }
  for (int c = 0; c < (triple ? 3 : 1); c++) out[c] = load(o[c]);
}

// A uniform grid, rebuilt every tick with a counting sort. Neighbours end up next to each other in memory, so a
// query reads a few straight runs.
static int cell_of(float v, int n) { return !(v > 0) ? 0 : v >= (float)n ? n - 1 : (int)v; }  // "not a number" lands in cell 0
void rt_grid(Grid* g, float size, i64 n, const float* pos, const float* alive, int* id, const Column* cols, i64 nc, i64 stride) {
  const float *x = pos, *z = pos + 2 * stride;
  float lx = 1e30f, hx = -1e30f, lz = 1e30f, hz = -1e30f;
  for (i64 i = 0; i < n; i++)
    if (alive[i] > 0) {
      lx = mn(lx, x[i]);
      hx = mx(hx, x[i]);
      lz = mn(lz, z[i]);
      hz = mx(hz, z[i]);
    }
  if (hx < lx) lx = hx = lz = hz = 0;
  const float LIM = 1e6f;
  lx = fclamp(lx, -LIM, LIM);
  hx = fclamp(hx, -LIM, LIM);
  lz = fclamp(lz, -LIM, LIM);
  hz = fclamp(hz, -LIM, LIM);
  while ((double)((hx - lx) / size + 1) * ((hz - lz) / size + 1) > 4.0 * n + 4096) size *= 1.5f;
  float inv = 1 / size;
  int nx = (int)((hx - lx) * inv) + 1, nz = (int)((hz - lz) * inv) + 1;
  g->x0 = lx;
  g->z0 = lz;
  g->inv = inv;
  g->nx = nx;
  g->nz = nz;
  g->starts.zero((size_t)nx * nz + 2);
  g->start = g->starts.d;
  g->cell.resize(n + 16);
  int* cell = g->cell.d;
  parallel((int)((n + 8191) / 8192), [&](int c) {
    for (i64 i = c * 8192ll; i < mn<i64>((c + 1) * 8192ll, n); i++)
      cell[i] = alive[i] > 0 ? cell_of((z[i] - lz) * inv, nz) * nx + cell_of((x[i] - lx) * inv, nx) : -1;
  });
  int* s = g->start + 1;
  for (i64 i = 0; i < n; i++)
    if (cell[i] >= 0) s[cell[i]]++;
  int t = 0;
  for (i64 i = 0; i < (i64)nx * nz; i++) {
    int c = s[i];
    s[i] = t;
    t += c;
  }
  for (i64 i = 0; i < n; i++)
    if (cell[i] >= 0) id[s[cell[i]]++] = (int)i;  // s[c] now ends cell c, so start[c] begins it
  g->start[(size_t)nx * nz + 1] = t;
  parallel((int)nc, [&](int c) {
    const float* f = cols[c].from;
    float* o = cols[c].to;
    for (int i = 0; i < t; i++) o[i] = f[id[i]];
  });
}
