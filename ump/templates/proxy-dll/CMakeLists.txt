cmake_minimum_required(VERSION 3.21)
project({{ModName}} LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 20)

include(FetchContent)
# MinHook for function hooks (BSD-2). Pin a commit you reviewed.
FetchContent_Declare(minhook GIT_REPOSITORY https://github.com/TsudaKageyu/minhook.git GIT_TAG master)
FetchContent_MakeAvailable(minhook)

add_library(proxy SHARED src/dllmain.cpp)
set_target_properties(proxy PROPERTIES OUTPUT_NAME "version" PREFIX "")
target_link_libraries(proxy PRIVATE minhook)
target_compile_definitions(proxy PRIVATE MOD_NAME="{{ModName}}" WIN32_LEAN_AND_MEAN)
if(MSVC)
    target_compile_options(proxy PRIVATE /W4)
    set_property(TARGET proxy PROPERTY MSVC_RUNTIME_LIBRARY "MultiThreaded") # no VC++ redist needed
endif()
