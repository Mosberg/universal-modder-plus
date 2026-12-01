// {{ModName}}: a ReShade add-on that draws a Dear ImGui panel in ReShade's overlay.
// ReShade owns the graphics-API hooks, device resets and resizes; the add-on only draws.
// Never load ReShade or add-ons into a game with anti-cheat online (hard rules).
#define ImTextureID ImU64 // must match ReShade's ImGui build
#include <imgui.h>
#include <reshade.hpp>

extern "C" __declspec(dllexport) const char *NAME = "{{ModName}}";
extern "C" __declspec(dllexport) const char *DESCRIPTION = "{{ModName}}: built with AI assistance (universal-modder-plus).";

static bool g_enabled = true;
static float g_value = 1.0f;
static unsigned long long g_frames = 0;

static void on_present(reshade::api::command_queue *, reshade::api::swapchain *, const reshade::api::rect *,
                       const reshade::api::rect *, uint32_t, const reshade::api::rect *)
{
    ++g_frames; // per-frame work goes here (read game state, drive effects)
}

static void draw_panel(reshade::api::effect_runtime *)
{
    ImGui::Checkbox("Enabled", &g_enabled);
    ImGui::SliderFloat("Value", &g_value, 0.0f, 2.0f);
    ImGui::Text("Frames presented: %llu", g_frames);
    if (ImGui::Button("Test action"))
        reshade::log::message(reshade::log::level::info, "{{ModName}}: test action ran");
}

BOOL APIENTRY DllMain(HMODULE module, DWORD reason, LPVOID)
{
    switch (reason)
    {
    case DLL_PROCESS_ATTACH:
        if (!reshade::register_addon(module))
            return FALSE; // ReShade missing or an incompatible version
        reshade::register_event<reshade::addon_event::present>(on_present);
        reshade::register_overlay("{{ModName}}", draw_panel);
        reshade::log::message(reshade::log::level::info, "{{ModName}} loaded");
        break;
    case DLL_PROCESS_DETACH:
        reshade::unregister_addon(module);
        break;
    }
    return TRUE;
}
