using BepInEx;
using BepInEx.Configuration;
using BepInEx.Logging;
using HarmonyLib;
using UnityEngine;

namespace {{ModName}}
{
    [BepInPlugin(MyPluginInfo.PLUGIN_GUID, MyPluginInfo.PLUGIN_NAME, MyPluginInfo.PLUGIN_VERSION)]
    public class Plugin : BaseUnityPlugin
    {
        internal static ManualLogSource Log;
        internal static ConfigEntry<KeyCode> TestKey;
        Harmony harmony;

        void Awake()
        {
            Log = Logger;
            TestKey = Config.Bind("Debug", "TestKey", KeyCode.F8, "Runs the test action (also: bridge command 'test').");
            harmony = new Harmony(MyPluginInfo.PLUGIN_GUID);
            harmony.PatchAll(typeof(Patches));

            AgentBridge.Start(msg => Log.LogInfo(msg));
            AgentBridge.On("observe", json => "{\"ok\":true,\"scene\":\"" +
                AgentBridge.Escape(UnityEngine.SceneManagement.SceneManager.GetActiveScene().name) +
                "\",\"time\":" + Time.time.ToString(System.Globalization.CultureInfo.InvariantCulture) + "}");
            AgentBridge.On("test", json => { TestAction(); return "{\"ok\":true}"; });

            Log.LogInfo($"{MyPluginInfo.PLUGIN_NAME} {MyPluginInfo.PLUGIN_VERSION} loaded");
        }

        void Update()
        {
            AgentBridge.Pump();
            if (Input.GetKeyDown(TestKey.Value)) TestAction();
        }

        void OnDestroy()
        {
            AgentBridge.Stop();
            harmony?.UnpatchSelf();
        }

        // The vertical slice: make this do the one thing the mod is about, then prove it in game.
        internal static void TestAction()
        {
            Log.LogInfo("test action ran");
        }
    }

    static class Patches
    {
        // Example: run code after a game method. Find the real target in the decompile (ilspycmd), then:
        // [HarmonyPostfix, HarmonyPatch(typeof(SomeGameClass), "SomeMethod")]
        // static void AfterSomeMethod(SomeGameClass __instance) { Plugin.Log.LogInfo("SomeMethod ran"); }
    }
}
