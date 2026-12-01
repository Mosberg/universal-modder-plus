package {{java_pkg}};

import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class {{ModName}} implements ModInitializer {
    public static final String MOD_ID = "{{mod_id}}";
    public static final Logger LOG = LoggerFactory.getLogger(MOD_ID);

    @Override
    public void onInitialize() {
        AgentBridge.start(LOG::info);
        AgentBridge.on("test", json -> {
            LOG.info("test action ran");
            return "{\"ok\":true}";
        });
        // Requests are answered on the server thread, after each tick (single player runs an integrated server).
        ServerTickEvents.END_SERVER_TICK.register(server -> AgentBridge.pump());
        LOG.info("{{ModName}} loaded");
    }
}
