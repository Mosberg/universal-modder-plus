// {{ModName}}: version.dll proxy. The game loads it from its own folder, it forwards the real exports
// (exports.h) and starts the mod on a separate thread. Hard rules: never in a game with anti-cheat,
// never to bypass DRM or ownership checks; ask before putting it in the game folder.
#include <windows.h>
#include <MinHook.h>
#include <cstdarg>
#include <cstdio>
#include <cstdint>
#include <vector>
#include "exports.h"

static FILE *g_log = nullptr;

static void Log(const char *fmt, ...)
{
    if (!g_log) return;
    va_list args;
    va_start(args, fmt);
    vfprintf(g_log, fmt, args);
    va_end(args);
    fputc('\n', g_log);
    fflush(g_log);
}

// Find a byte pattern ("48 8B 05 ?? ?? ?? ?? 48 85 C0") in the main module. Patterns survive small updates
// better than fixed addresses; check each matches exactly once (skills/patch-day).
static uint8_t *FindPattern(const char *pattern)
{
    std::vector<int> bytes;
    for (const char *p = pattern; *p;) {
        if (*p == ' ') { ++p; continue; }
        if (*p == '?') { bytes.push_back(-1); p += (p[1] == '?') ? 2 : 1; continue; }
        bytes.push_back(static_cast<int>(strtoul(p, const_cast<char **>(&p), 16)));
    }
    auto *base = reinterpret_cast<uint8_t *>(GetModuleHandleW(nullptr));
    auto *dos = reinterpret_cast<IMAGE_DOS_HEADER *>(base);
    auto *nt = reinterpret_cast<IMAGE_NT_HEADERS *>(base + dos->e_lfanew);
    size_t size = nt->OptionalHeader.SizeOfImage, n = bytes.size();
    for (size_t i = 0; i + n <= size; ++i) {
        size_t j = 0;
        while (j < n && (bytes[j] < 0 || base[i + j] == bytes[j])) ++j;
        if (j == n) return base + i;
    }
    return nullptr;
}

// Example hook. Find the target in Ghidra/IDA, write its signature, then enable the block in ModMain.
// using GameFn = void(__fastcall *)(void *self, float dt);
// static GameFn g_original = nullptr;
// static void __fastcall Detour(void *self, float dt) { g_original(self, dt); /* your code after it */ }

static DWORD WINAPI ModMain(LPVOID)
{
    char path[MAX_PATH];
    GetModuleFileNameA(nullptr, path, MAX_PATH);
    if (char *slash = strrchr(path, '\\')) strcpy_s(slash + 1, MAX_PATH - (slash + 1 - path), MOD_NAME ".log");
    fopen_s(&g_log, path, "w");
    Log("%s loaded into the game process", MOD_NAME);

    if (MH_Initialize() != MH_OK) { Log("MinHook init failed"); return 0; }
    // if (auto *target = FindPattern("48 89 5C 24 ?? 57 48 83 EC 20")) {
    //     MH_CreateHook(target, reinterpret_cast<void *>(&Detour), reinterpret_cast<void **>(&g_original));
    //     MH_EnableHook(target);
    //     Log("hooked at +0x%llx", (unsigned long long)(target - (uint8_t *)GetModuleHandleW(nullptr)));
    // } else Log("pattern not found: game updated? (skills/patch-day)");
    (void)&FindPattern;
    return 0;
}

BOOL APIENTRY DllMain(HMODULE module, DWORD reason, LPVOID)
{
    if (reason == DLL_PROCESS_ATTACH) {
        DisableThreadLibraryCalls(module);
        // Keep DllMain tiny (loader lock): do the work on a thread.
        if (HANDLE t = CreateThread(nullptr, 0, ModMain, nullptr, 0, nullptr)) CloseHandle(t);
    } else if (reason == DLL_PROCESS_DETACH) {
        MH_Uninitialize();
        if (g_log) fclose(g_log);
    }
    return TRUE;
}
