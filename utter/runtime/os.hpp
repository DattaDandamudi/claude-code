// The operating-system layer. Utter programs contain no C library: this file and os.cpp talk to Linux directly.
#pragma once
#include <stddef.h>
#include <stdint.h>

typedef uint32_t u32;
typedef uint64_t u64;
typedef uint8_t u8;
typedef uint16_t u16;
typedef int64_t i64;

extern "C" {
void* memcpy(void* to, const void* from, size_t n);
void* memmove(void* to, const void* from, size_t n);
void* memset(void* to, int v, size_t n);
int memcmp(const void* a, const void* b, size_t n);
size_t strlen(const char* s);
}

// Memory. Blocks are 64-byte aligned, come from power-of-two free lists, and are never returned to the system.
void* os_alloc(size_t bytes);
void os_free(void* p);
void* os_grow(void* p, size_t used, size_t bytes);
void* os_map(size_t bytes);  // fresh zeroed pages, or 0

// Files are plain descriptors.
int os_open(const char* path, bool write, bool append = false);  // <0 on failure
i64 os_read(int fd, void* p, size_t n);                          // fills the buffer unless the file ends
i64 os_read_some(int fd, void* p, size_t n);                     // returns as soon as anything arrives
bool os_write(int fd, const void* p, size_t n);
bool os_close(int fd);
bool os_exists(const char* path);
const char* os_error(int code);

// %d %u %ld %lu %lx %s %c %% %.Nf, with an optional width.
int format(char* out, size_t cap, const char* f, ...);
void print(const char* f, ...);     // standard output, buffered
void complain(const char* f, ...);  // standard error

// ---------------------------------------------------------------- messages
// The texts of grammar/messages.txt for running programs. The compiler puts those of another language in their place.
extern "C" const char* g_says[];
inline constexpr const char* ENGLISH[] = {
#include "says.inc"
};
consteval int which(const char* s) {
  for (int i = 0;; i++) {  // a text that is not there is a mistake while compiling
    int k = 0;
    while (s[k] && s[k] == ENGLISH[i][k]) k++;
    if (s[k] == ENGLISH[i][k]) return i;
  }
}
#define SAY(text) (g_says[which(text)])
void print_raw(const void* p, size_t n);
void print_flush();
[[noreturn]] void os_exit(int code);

double now_ms();
double os_epoch();
int os_cpus();
void os_sleep_on(u32* at, u32 seen);  // returns when *at may have changed
void os_wake(u32* at, int how_many);
// For moments too short to sleep.
struct Lock {
  u32 v = 0;
  void take() {
    while (__atomic_exchange_n(&v, 1, __ATOMIC_ACQUIRE)) __builtin_ia32_pause();
  }
  void give() { __atomic_store_n(&v, 0, __ATOMIC_RELEASE); }
};
bool os_thread(void (*fn)(void*), void* arg);

bool same_word(const char* a, const char* b, bool ignore_case = false);
bool parse_number(const char* s, double& v);  // the whole string must be one number
int main(int argc, char** argv);
