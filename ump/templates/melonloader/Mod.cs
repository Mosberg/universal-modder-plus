using MelonLoader;

[assembly: MelonInfo(typeof({{ModName}}.Mod), "{{ModName}}", "0.1.0", "{{Author}}")]
[assembly: MelonGame(null, null)] // any game; set ("Company", "Product") from um scan to restrict it

namespace {{ModName}}
{
    public class Mod : MelonMod
    {
        public override void OnInitializeMelon()
        {
            AgentBridge.Start(msg => LoggerInstance.Msg(msg));
            AgentBridge.On("test", json => { TestAction(); return "{\"ok\":true}"; });
            // HarmonyLib patches in this assembly are applied by MelonLoader automatically.
            LoggerInstance.Msg("{{ModName}} loaded");
        }

        public override void OnUpdate() { AgentBridge.Pump(); }

        public override void OnSceneWasLoaded(int buildIndex, string sceneName)
        {
            LoggerInstance.Msg($"scene loaded: {sceneName} ({buildIndex})");
        }

        public override void OnDeinitializeMelon() { AgentBridge.Stop(); }

        internal void TestAction() { LoggerInstance.Msg("test action ran"); }
    }
}
