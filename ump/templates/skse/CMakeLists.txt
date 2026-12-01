cmake_minimum_required(VERSION 3.21)
project({{ModName}} VERSION 0.1.0 LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 23)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(CommonLibSSE CONFIG REQUIRED)

# Generates the plugin's SKSE version data and links CommonLibSSE.
add_commonlibsse_plugin(${PROJECT_NAME}
    AUTHOR "{{Author}}"
    SOURCES src/plugin.cpp)
target_precompile_headers(${PROJECT_NAME} PRIVATE src/PCH.h)
