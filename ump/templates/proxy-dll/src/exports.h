#pragma once
// Forward every export of the real version.dll, so the game keeps working with this proxy in its folder.
// 64-bit games: System32. 32-bit games: change the path to C:\\Windows\\SysWOW64.
// The forwards use MSVC linker pragmas: build with Visual Studio (cmake -A x64), not MinGW.
#if defined(_MSC_VER)
#define UM_SYS "C:\\Windows\\System32\\version."
#define UM_FWD(name) __pragma(comment(linker, "/export:" #name "=" UM_SYS #name))
#elif defined(UM_SYNTAX_CHECK_ONLY)
#define UM_FWD(name)
#else
#error "Build the proxy with MSVC: the export forwards are MSVC linker pragmas"
#endif
UM_FWD(GetFileVersionInfoA)
UM_FWD(GetFileVersionInfoByHandle)
UM_FWD(GetFileVersionInfoExA)
UM_FWD(GetFileVersionInfoExW)
UM_FWD(GetFileVersionInfoSizeA)
UM_FWD(GetFileVersionInfoSizeExA)
UM_FWD(GetFileVersionInfoSizeExW)
UM_FWD(GetFileVersionInfoSizeW)
UM_FWD(GetFileVersionInfoW)
UM_FWD(VerFindFileA)
UM_FWD(VerFindFileW)
UM_FWD(VerInstallFileA)
UM_FWD(VerInstallFileW)
UM_FWD(VerLanguageNameA)
UM_FWD(VerLanguageNameW)
UM_FWD(VerQueryValueA)
UM_FWD(VerQueryValueW)
