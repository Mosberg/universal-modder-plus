using Terraria.ModLoader;

namespace {{ModName}}
{
    public class {{ModName}} : Mod
    {
    }

    // Main-thread pump for the agent bridge (AGENT_BRIDGE_PORT=7878 before launch to turn it on).
    public class BridgeSystem : ModSystem
    {
        public override void Load()
        {
            if (Terraria.Main.dedServ) return;
            AgentBridge.Start(msg => Mod.Logger.Info(msg));
            AgentBridge.On("observe", json =>
            {
                var p = Terraria.Main.LocalPlayer;
                return p == null || !p.active ? "{\"ok\":true,\"inWorld\":false}"
                    : "{\"ok\":true,\"inWorld\":true,\"x\":" + (int)p.position.X + ",\"y\":" + (int)p.position.Y +
                      ",\"life\":" + p.statLife + "}";
            });
        }

        public override void Unload() { AgentBridge.Stop(); }

        public override void PostUpdateEverything() { AgentBridge.Pump(); }
    }

    // A chat command makes the test one line: type /{{mod_id}}test in game.
    public class TestCommand : ModCommand
    {
        public override CommandType Type => CommandType.Chat;
        public override string Command => "{{mod_id}}test";
        public override string Description => "Runs {{ModName}}'s test action";

        public override void Action(CommandCaller caller, string input, string[] args)
        {
            Mod.Logger.Info("test action ran");
            caller.Reply("{{ModName}}: test action ran");
        }
    }
}
