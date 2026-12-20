/**
 * @file launcher/osmium_browser_launcher.c
 * @description Standalone cross-platform C11 launcher for Awesome-OS Osmium Browser
 * (Sectium Lumi Shell). Zero external dependencies.
 *
 * Flags:
 *   --version          Print version & platform info
 *   --print-shell-path Print resolved path to bundled lumi-shell.html
 *   --url <url>        Open an explicit URL instead of the bundled Lumi shell
 *
 * Copyright 2027 AwesomeOs contributors. Apache-2.0 License.
 */
#if !defined(_WIN32) && !defined(_POSIX_C_SOURCE)
  #define _POSIX_C_SOURCE 200809L
#endif
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#if defined(_WIN32)
  #define WIN32_LEAN_AND_MEAN
  #include <windows.h>
  #include <shellapi.h>
  #define PATH_SEP '\\'
  #define OSMIUM_PLATFORM "win32"
#elif defined(__APPLE__)
  #include <mach-o/dyld.h>
  #include <unistd.h>
  #define PATH_SEP '/'
  #define OSMIUM_PLATFORM "darwin"
#else
  #include <unistd.h>
  #define PATH_SEP '/'
  #define OSMIUM_PLATFORM "linux"
#endif

#if defined(__aarch64__) || defined(_M_ARM64)
  #define OSMIUM_ARCH "arm64"
#else
  #define OSMIUM_ARCH "x64"
#endif

#define OSMIUM_BROWSER_VERSION "0.1.0"

static int resolve_exe_dir(char *out, size_t cap) {
  if (!out || cap < 4) return 0;
#if defined(_WIN32)
  DWORD n = GetModuleFileNameA(NULL, out, (DWORD)cap);
  if (n == 0 || n >= cap) return 0;
#elif defined(__APPLE__)
  uint32_t sz = (uint32_t)cap;
  if (_NSGetExecutablePath(out, &sz) != 0) return 0;
#else
  ssize_t n = readlink("/proc/self/exe", out, cap - 1);
  if (n <= 0 || (size_t)n >= cap) return 0;
  out[n] = '\0';
#endif
  char *slash = strrchr(out, PATH_SEP);
#if defined(_WIN32)
  char *alt = strrchr(out, '/');
  if (alt && (!slash || alt > slash)) slash = alt;
#endif
  if (slash) *slash = '\0';
  return 1;
}

static int file_exists(const char *path) {
  FILE *f = fopen(path, "rb");
  if (!f) return 0;
  fclose(f);
  return 1;
}

static int resolve_shell_path(char *out, size_t cap) {
  char dir[4096];
  if (!resolve_exe_dir(dir, sizeof(dir))) return 0;

  snprintf(out, cap, "%s%clumi-shell.html", dir, PATH_SEP);
  if (file_exists(out)) return 1;

  snprintf(out, cap, "%s%cshell%clumi-shell.html", dir, PATH_SEP, PATH_SEP);
  if (file_exists(out)) return 1;

  return 0;
}

static void open_target_url(const char *target) {
#if defined(_WIN32)
  ShellExecuteA(NULL, "open", target, NULL, NULL, SW_SHOWNORMAL);
#elif defined(__APPLE__)
  char cmd[4608];
  snprintf(cmd, sizeof(cmd), "open \"%s\" >/dev/null 2>&1 &", target);
  (void)system(cmd);
#else
  char cmd[4608];
  snprintf(cmd, sizeof(cmd), "xdg-open \"%s\" >/dev/null 2>&1 &", target);
  (void)system(cmd);
#endif
}

int main(int argc, char **argv) {
  const char *override_url = NULL;
  for (int i = 1; i < argc; i++) {
    if (strcmp(argv[i], "--version") == 0 || strcmp(argv[i], "-v") == 0) {
      printf("osmium-browser %s (%s-%s) — Sectium Lumi Shell\n",
             OSMIUM_BROWSER_VERSION, OSMIUM_PLATFORM, OSMIUM_ARCH);
      return 0;
    }
    if (strcmp(argv[i], "--print-shell-path") == 0) {
      char shell_path[4096];
      if (!resolve_shell_path(shell_path, sizeof(shell_path))) {
        fprintf(stderr, "error: bundled lumi-shell.html not found\n");
        return 1;
      }
      printf("%s\n", shell_path);
      return 0;
    }
    if (strcmp(argv[i], "--url") == 0 && i + 1 < argc) {
      override_url = argv[++i];
    }
  }

  if (override_url) {
    printf("[osmium-browser] Opening %s\n", override_url);
    open_target_url(override_url);
    return 0;
  }

  char shell_path[4096];
  if (resolve_shell_path(shell_path, sizeof(shell_path))) {
    char file_url[4200];
#if defined(_WIN32)
    snprintf(file_url, sizeof(file_url), "%s", shell_path);
#else
    snprintf(file_url, sizeof(file_url), "file://%s", shell_path);
#endif
    printf("[osmium-browser] Launching Lumi Shell: %s\n", shell_path);
    open_target_url(file_url);
    return 0;
  }

  const char *fallback = "https://awesome-os.github.io/cap-sectium-browser/";
  printf("[osmium-browser] Local shell not found; opening %s\n", fallback);
  open_target_url(fallback);
  return 0;
}
