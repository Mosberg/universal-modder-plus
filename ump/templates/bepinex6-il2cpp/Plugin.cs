using System;
using BepInEx;
using BepInEx.Logging;
using BepInEx.Unity.IL2CPP;
using HarmonyLib;
using UnityEngine;

namespace {{ModName}}
{
    [BepInPlugin(MyPluginInfo.PLUGIN_GUID, MyPluginInfo.PLUGIN_NAME, MyPluginInfo.PLUGIN_VERSION)]
    public class Plugin : BasePlugin
    {
        internal static ManualLogSource Logger;

        public override void Load()
        {
            Logger = Log;
            new Harmony(MyPluginInfo.PLUGIN_GUID).PatchAll(typeof(Patches));

            AgentBridge.Start(msg => Logger.LogInfo(msg));
            AgentBridge.On("observe", json => "{\"ok\":true,\"scene\":\"" +
                AgentBridge.Escape(UnityEngine.SceneManagement.SceneManager.GetActiveScene().name) + "\"}");
            AgentBridge.On("test", json => { TestAction(); return "{\"ok\":true}"; });

            // IL2CPP has no Update() on a plugin: inject a MonoBehaviour (AddComponent registers the type).
            AddComponent<Pump>();
            Logger.LogInfo($"{MyPluginInfo.PLUGIN_NAME} {MyPluginInfo.PLUGIN_VERSION} loaded");
        }

        public override bool Unload()
        {
            AgentBridge.Stop();
            return true;
        }

        internal static void TestAction()
        {
            Logger.LogInfo("test action ran");
        }
    }

    public class Pump : MonoBehaviour
    {
        public Pump(IntPtr ptr) : base(ptr) { }

        void Update()
        {
            AgentBridge.Pump();
            if (Input.GetKeyDown(KeyCode.F8)) Plugin.TestAction();
        }
    }

    static class Patches
    {
        // IL2CPP gotchas: methods can be stripped or inlined; patch what the dump (Cpp2IL/Il2CppDumper) shows exists.
        // [HarmonyPostfix, HarmonyPatch(typeof(SomeGameClass), nameof(SomeGameClass.SomeMethod))]
        // static void AfterSomeMethod(SomeGameClass __instance) { Plugin.Logger.LogInfo("SomeMethod ran"); }
    }
}
