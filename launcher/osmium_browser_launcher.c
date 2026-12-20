/**
 * @file launcher/osmium_browser_launcher.c
 * @description Standalone cross-platform C11 launcher for Awesome-OS Osmium Browser
 * (Sectium Lumi Shell). Zero external dependencies.
 *
 * Launches the bundled `lumi-shell.html` in a **dedicated standalone app window**
 * with an isolated `--user-data-dir` profile (Edge/Chrome/Brave/Chromium `--app=`),
 * never hijacking a tab in your existing browser. Falls back to the OS opener only
 * if no Chromium-compatible runtime is installed on the machine.
 *
 * Flags:
 *   --version          Print version & platform info
 *   --print-shell-path Print resolved path to bundled lumi-shell.html
 *   --print-manifest   Print resolved path to bundled manifest.json
 *   --url <url>        Open an explicit URL in the standalone app window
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

#define OSMIUM_BROWSER_VERSION "0.2.0"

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

static int resolve_relative_file(const char *rel1, const char *rel2, char *out, size_t cap) {
  char dir[4096];
  if (!resolve_exe_dir(dir, sizeof(dir))) return 0;
  snprintf(out, cap, "%s%c%s", dir, PATH_SEP, rel1);
  if (file_exists(out)) return 1;
  if (rel2) {
    snprintf(out, cap, "%s%c%s", dir, PATH_SEP, rel2);
    if (file_exists(out)) return 1;
  }
  return 0;
}

static void to_file_url(const char *path, char *out, size_t cap) {
#if defined(_WIN32)
  char tmp[4096];
  size_t len = strlen(path);
  if (len >= sizeof(tmp)) len = sizeof(tmp) - 1;
  for (size_t i = 0; i < len; i++) tmp[i] = (path[i] == '\\') ? '/' : path[i];
  tmp[len] = '\0';
  snprintf(out, cap, "file:///%s", tmp);
#else
  snprintf(out, cap, "file://%s", path);
#endif
}

static int launch_standalone_app(const char *target_url, const char *profile_dir) {
#if defined(_WIN32)
  const char *candidates[] = {
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
    NULL
  };
  for (int i = 0; candidates[i] != NULL; i++) {
    if (file_exists(candidates[i])) {
      char params[8192];
      snprintf(
        params, sizeof(params),
        "--app=\"%s\" --user-data-dir=\"%s\" --window-size=1280,820 --no-first-run --no-default-browser-check",
        target_url, profile_dir
      );
      HINSTANCE r = ShellExecuteA(NULL, "open", candidates[i], params, NULL, SW_SHOWNORMAL);
      if ((INT_PTR)r > 32) return 1;
    }
  }
  ShellExecuteA(NULL, "open", target_url, NULL, NULL, SW_SHOWNORMAL);
  return 0;
#elif defined(__APPLE__)
  const char *candidates[] = {
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    NULL
  };
  for (int i = 0; candidates[i] != NULL; i++) {
    if (file_exists(candidates[i])) {
      char cmd[8192];
      snprintf(
        cmd, sizeof(cmd),
        "\"%s\" --app=\"%s\" --user-data-dir=\"%s\" --window-size=1280,820 --no-first-run --no-default-browser-check >/dev/null 2>&1 &",
        candidates[i], target_url, profile_dir
      );
      if (system(cmd) == 0) return 1;
    }
  }
  char cmd[4608];
  snprintf(cmd, sizeof(cmd), "open \"%s\" >/dev/null 2>&1 &", target_url);
  (void)system(cmd);
  return 0;
#else
  const char *candidates[] = { "chromium", "chromium-browser", "google-chrome", "brave-browser", "microsoft-edge", NULL };
  for (int i = 0; candidates[i] != NULL; i++) {
    char check[256];
    snprintf(check, sizeof(check), "command -v %s >/dev/null 2>&1", candidates[i]);
    if (system(check) == 0) {
      char cmd[8192];
      snprintf(
        cmd, sizeof(cmd),
        "%s --app=\"%s\" --user-data-dir=\"%s\" --window-size=1280,820 --no-first-run --no-default-browser-check >/dev/null 2>&1 &",
        candidates[i], target_url, profile_dir
      );
      if (system(cmd) == 0) return 1;
    }
  }
  char cmd[4608];
  snprintf(cmd, sizeof(cmd), "xdg-open \"%s\" >/dev/null 2>&1 &", target_url);
  (void)system(cmd);
  return 0;
#endif
}

int main(int argc, char **argv) {
  const char *override_url = NULL;
  for (int i = 1; i < argc; i++) {
    if (strcmp(argv[i], "--version") == 0 || strcmp(argv[i], "-v") == 0) {
      printf("osmium-browser %s (%s-%s) — Standalone Sectium Lumi Shell\n",
             OSMIUM_BROWSER_VERSION, OSMIUM_PLATFORM, OSMIUM_ARCH);
      return 0;
    }
    if (strcmp(argv[i], "--print-shell-path") == 0) {
      char shell_path[4096];
      if (!resolve_relative_file("lumi-shell.html", "shell/lumi-shell.html", shell_path, sizeof(shell_path))) {
        fprintf(stderr, "error: bundled lumi-shell.html not found\n");
        return 1;
      }
      printf("%s\n", shell_path);
      return 0;
    }
    if (strcmp(argv[i], "--print-manifest") == 0) {
      char mf_path[4096];
      if (!resolve_relative_file("manifest.json", "bundle/manifest.json", mf_path, sizeof(mf_path))) {
        fprintf(stderr, "error: bundled manifest.json not found\n");
        return 1;
      }
      printf("%s\n", mf_path);
      return 0;
    }
    if (strcmp(argv[i], "--url") == 0 && i + 1 < argc) {
      override_url = argv[++i];
    }
  }

  char exe_dir[4096];
  char profile_dir[4200];
  if (resolve_exe_dir(exe_dir, sizeof(exe_dir))) {
    snprintf(profile_dir, sizeof(profile_dir), "%s%cprofile", exe_dir, PATH_SEP);
  } else {
    snprintf(profile_dir, sizeof(profile_dir), "osmium-profile");
  }

  if (override_url) {
    printf("[osmium-browser] Opening standalone app window: %s\n", override_url);
    launch_standalone_app(override_url, profile_dir);
    return 0;
  }

  char shell_path[4096];
  if (resolve_relative_file("lumi-shell.html", "shell/lumi-shell.html", shell_path, sizeof(shell_path))) {
    char file_url[4200];
    to_file_url(shell_path, file_url, sizeof(file_url));
    printf("[osmium-browser] Launching standalone Lumi Shell window: %s\n", file_url);
    int app_mode = launch_standalone_app(file_url, profile_dir);
    if (!app_mode) {
      printf("[osmium-browser] Note: no Chromium runtime found; fell back to OS default opener.\n");
    }
    return 0;
  }

  const char *fallback = "https://awesome-os.github.io/cap-sectium-browser/";
  printf("[osmium-browser] Local shell not found; opening %s\n", fallback);
  launch_standalone_app(fallback, profile_dir);
  return 0;
}
