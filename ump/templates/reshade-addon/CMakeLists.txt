cmake_minimum_required(VERSION 3.21)
project({{ModName}} LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)

# Path to a clone of https://github.com/crosire/reshade at the same version as the ReShade the game uses.
set(RESHADE_DIR "" CACHE PATH "ReShade source folder (has include/reshade.hpp and deps/imgui)")
if(NOT EXISTS "${RESHADE_DIR}/include/reshade.hpp")
    message(FATAL_ERROR "Set -DRESHADE_DIR=<reshade repo> (include/reshade.hpp not found)")
endif()

add_library(${PROJECT_NAME} SHARED src/addon.cpp)
target_include_directories(${PROJECT_NAME} PRIVATE "${RESHADE_DIR}/include" "${RESHADE_DIR}/deps/imgui")
# ReShade loads add-ons by extension: .addon64 for 64-bit games, .addon32 for 32-bit.
if(CMAKE_SIZEOF_VOID_P EQUAL 8)
    set_target_properties(${PROJECT_NAME} PROPERTIES SUFFIX ".addon64" PREFIX "")
else()
    set_target_properties(${PROJECT_NAME} PROPERTIES SUFFIX ".addon32" PREFIX "")
endif()
