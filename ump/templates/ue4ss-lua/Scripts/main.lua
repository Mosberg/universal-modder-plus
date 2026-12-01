-- {{ModName}}: UE4SS Lua mod. Docs: https://docs.ue4ss.com (Lua API: RegisterHook, FindFirstOf, LoopAsync, ...).
local MOD = "[{{ModName}}] "
local function log(msg) print(MOD .. tostring(msg) .. "\n") end

-- The vertical slice: make this do the one thing the mod is about, then prove it in game.
local function test_action()
    local pc = FindFirstOf("PlayerController")
    if pc and pc:IsValid() then
        log("test action ran; player controller: " .. pc:GetFullName())
    else
        log("test action ran; no player controller yet (still in a menu?)")
    end
end

RegisterKeyBind(Key.F8, function()
    -- Key callbacks run off the game thread: hop onto it before touching UObjects.
    ExecuteInGameThread(test_action)
end)

-- Example hook. Find real function paths with UE4SS's Live View or an object dump.
-- RegisterHook("/Script/Engine.PlayerController:ClientRestart", function(self, newPawn)
--     log("pawn restarted")
-- end)

-- File-drop bridge: UE4SS Lua has no sockets, so an outside agent writes one JSON command per line to
-- bridge/in.txt and reads replies from bridge/out.txt. See knowledge/techniques/
-- driving-a-game-from-a-mod-side-command-file-lab-profile-wake.md for the pattern.
local dir = debug.getinfo(1, "S").source:match("^@(.*[\\/])Scripts[\\/]") or ""
local IN, OUT = dir .. "bridge/in.txt", dir .. "bridge/out.txt"

local commands = {
    ping = function() return '{"ok":true,"pong":true}' end,
    test = function() test_action(); return '{"ok":true}' end,
}

local function reply(line)
    local f = io.open(OUT, "a")
    if f then f:write(line .. "\n"); f:close() end
end

LoopAsync(250, function()
    local f = io.open(IN, "r")
    if not f then return false end
    local body = f:read("*a")
    f:close()
    if body == nil or body == "" then return false end
    local clear = io.open(IN, "w"); if clear then clear:close() end
    for line in body:gmatch("[^\r\n]+") do
        local cmd = line:match('"cmd"%s*:%s*"([^"]+)"')
        local fn = cmd and commands[cmd]
        if fn then
            ExecuteInGameThread(function() reply(fn(line)) end)
        else
            reply('{"ok":false,"error":"unknown cmd: ' .. tostring(cmd) .. '"}')
        end
    end
    return false -- keep looping
end)

log("loaded")
