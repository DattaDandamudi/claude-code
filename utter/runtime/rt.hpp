// Everything compiled Utter code may call. Names start with rt_; src/lower.rs is the only caller.
#pragma once
#include "game.hpp"

// ---------------------------------------------------------------- values
// A type is one number: 1 number, 2 position (three numbers), 3 truth, 4 text, 5 + item << 4 list,
// 6 + key << 4 + value << 8 table.
typedef i64 Type;
enum { T_NUM = 1, T_VEC = 2, T_TRUTH = 3, T_TEXT = 4, T_LIST = 5, T_TABLE = 6 };
struct Text {
  i64 bytes, chars, cap;
  u8 d[];
};  // UTF-8
struct List {
  i64 len, cap;
  u8* data;
  Type item;
  i64 owned;
};  // items lie next to each other
struct Entry {
  u64 hash;
  i64 key;
  u8 value[24];
};  // hash 0: removed
struct Table {
  i64 len, used, cap;
  Entry* data;
  int* index;
  i64 slots;
  Type type;
  i64 owned;
};  // keeps the order of insertion

// Who owns what: variables, list items and table entries own their data on the heap. Every other text, list or
// table is temporary. It lives in the arena, which each statement winds back when it ends.
extern "C" {
extern u8* g_arena;      // next free byte
extern u8* g_stack_low;  // recursion must stay above this address
extern u64 g_random;

void* rt_own(const void* v, Type t);   // a lasting copy
void* rt_temp(const void* v, Type t, const void* mark, i64 answer);  // the same value, safe from changes to variables until the statement ends
void rt_free(void* v, Type t);
void* rt_empty(Type t, i64 owned);
void rt_assign(void** slot, const void* v, Type t);
void rt_adopt(void* box, void* n, Type t);
void rt_refill(void* box, const void* v, Type t);  // new contents for a list or table that stays where it is
void rt_keep(void* box, const void* v, Type t);    // first contents for a shared list or table
i64 rt_equal(const void* a, const void* b, Type t);

Text* rt_num_text(double v);
Text* rt_vec_text(double x, double y, double z);
Text* rt_show(const void* v, Type t);
Text* rt_fixed(double v, double decimals);
Text* rt_join(const Text* a, const Text* b);
void rt_append(Text** slot, const Text* b);
i64 rt_compare(const Text* a, const Text* b);
Text* rt_part(const Text* t, double from, double to);
Text* rt_char(const Text* t, double i, const char* where);
double rt_find(const Text* t, const Text* what);
Text* rt_upper(const Text* t);
Text* rt_lower(const Text* t);
Text* rt_trim(const Text* t);
Text* rt_replace(const Text* t, const Text* a, const Text* b);
List* rt_split(const Text* t, const Text* by);
Text* rt_glue(const List* l, const Text* by);
double rt_parse(const Text* t, const char* where);
i64 rt_is_number(const Text* t);
double rt_code(const Text* t, const char* where);
Text* rt_from_code(double c, const char* where);

u8* rt_grow(List* l);      // room for one more item, all zero
void rt_reserve(List* l);  // the same without taking it
u8* rt_insert(List* l, double at, const char* where);
void rt_remove(List* l, double at, const char* where);
void rt_clear(void* v, Type t);
List* rt_slice(const List* l, double from, double to);
List* rt_chain(const List* a, const List* b);
List* rt_sorted(const List* l);
List* rt_reversed(const List* l);
double rt_place(const List* l, const void* item);
u8* rt_entry(Table* t, i64 key, i64 make, const char* where);  // address of the value; make: add it if missing
i64 rt_has(const Table* t, i64 key);
const u8* rt_look(const Table* t, i64 key);  // address of the value, or 0
void rt_drop(Table* t, i64 key);
List* rt_keys(const Table* t);

void rt_say(const Text* t);
void rt_say_num(double v);
Text* rt_read_file(const Text* path, const char* where);
void rt_write_file(const Text* path, const Text* t, i64 append, const char* where);
i64 rt_file_exists(const Text* path);
Text* rt_input();
i64 rt_more_input();
List* rt_words();
double rt_clock();
double rt_random();

[[noreturn]] void rt_stop(const Text* why, const char* where);
[[noreturn]] void rt_fail_index(double i, i64 len, const char* where);
[[noreturn]] void rt_fail_thing(double i, i64 len, const char* where);
[[noreturn]] void rt_fail_deep(const char* where);
[[noreturn]] void rt_fail_answer(const char* where);
[[noreturn]] void rt_fail_step(double i, const char* where);
[[noreturn]] void rt_fail_whole(double i, const char* where);
[[noreturn]] void rt_quit();
[[noreturn]] void rt_fail_check(const char* where, const char* what);

// ---------------------------------------------------------------- double-precision mathematics, the same bits on every machine
double rt_sin(double x);
double rt_cos(double x);
double rt_exp(double x);
double rt_log(double x);
double rt_pow(double a, double b);
double rt_atan2(double y, double x);

// ---------------------------------------------------------------- lanes and things
struct Column {
  const float* from;
  float* to;
};
struct Grid {
  float x0, z0, inv;
  int nx, nz, pad;
  int* start;
  Vec<int> starts, cell;
};
void rt_grid(Grid* g, float size, i64 n, const float* pos, const float* alive, int* id, const Column* cols, i64 nc, i64 stride);
void rt_parallel(void (*fn)(i64), i64 count);
void rt_fill(float* a, i64 n, double v);
void rt_integrate(float* pos, const float* vel, i64 stride, i64 n);
double rt_sum(const float* a, const float* alive, i64 n);
double rt_most(const float* a, const float* alive, i64 n, double sign);
double rt_count(const float* alive, i64 n);
double rt_average(const float* a, const float* alive, i64 n);
void rt_noise(const V3* p, vf* out);
void rt_rough(const V3* p, vf* out);
void rt_lane_item(const List* l, const vf* index_and_mask, vf* out, const char* where);
void rt_lane_pow(const vf* ab, vf* out);
void rt_lane_atan2(const vf* yx, vf* out);
void rt_ground(const V3* p, vf* out);
void rt_street(const vf* p_heading, V3* out);
void rt_begin(int argc, char** argv);
}
