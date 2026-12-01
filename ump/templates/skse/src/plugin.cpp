#include "PCH.h"

namespace {
    void SetupLog() {
        auto dir = SKSE::log::log_directory();
        if (!dir) return;
        auto path = *dir / "{{ModName}}.log";
        auto sink = std::make_shared<spdlog::sinks::basic_file_sink_mt>(path.string(), true);
        auto logger = std::make_shared<spdlog::logger>("global", std::move(sink));
        logger->set_level(spdlog::level::info);
        logger->flush_on(spdlog::level::info);
        spdlog::set_default_logger(std::move(logger));
    }

    // The vertical slice: make this do the one thing the mod is about, then prove it in game.
    void OnDataLoaded() {
        SKSE::log::info("data loaded");
        if (auto* console = RE::ConsoleLog::GetSingleton()) {
            console->Print("{{ModName}} loaded");
        }
    }
}

SKSEPluginLoad(const SKSE::LoadInterface* skse) {
    SKSE::Init(skse);
    SetupLog();
    SKSE::log::info("{{ModName}} 0.1.0 loading");

    SKSE::GetMessagingInterface()->RegisterListener([](SKSE::MessagingInterface::Message* msg) {
        if (msg->type == SKSE::MessagingInterface::kDataLoaded) OnDataLoaded();
    });
    return true;
}
