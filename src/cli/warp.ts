import { loadRelayState, saveRelayState, type RelayState } from "../relay/egress";
import { loadConfig } from "../daemon/state";
import { isStrictSecurity } from "../security/policy";
import { getWarpController, type WarpController } from "../relay/warp";
import { createLogger, type Logger } from "../logger";

const log = createLogger({ prefix: "warp" });

function usage(): void {
  console.log(`bansos warp <command>

Commands:
  on / off           enable or disable the WARP egress lane
  status [--json]    show engine status, config, and proactive summary
  hop                force a /64 rotation right now
  setup              install the wgcf + wireproxy binaries (auto-run on first need)
  proactive on|off   toggle proactive /64 rotation (default on)
  stop               stop the wireproxy tunnel
`);
}

async function runStrictWarp(cmd: string | undefined, state: RelayState): Promise<number> {
  switch (cmd) {
    case "status": {
      console.log("enabled: off (locked by strict security mode)");
      const warp = state.warp;
      if (warp) {
        console.log(`autoHop: ${warp.autoHop !== false ? "on" : "off"}`);
        console.log(`proactive: ${warp.proactive !== false ? "on" : "off"}`);
        console.log(`maxHops: ${warp.maxHops ?? 2}`);
      }
      return 0;
    }
    case "help":
    case "-h":
    case undefined:
      usage();
      console.log("\nWARP mutation is disabled while security.mode is strict.");
      return 0;
    default:
      console.error(`bansos warp ${cmd}: rejected by strict security mode`);
      return 1;
  }
}

function warpConfig(state: RelayState) {
  const w = state.warp ?? { enabled: false };
  return {
    enabled: w.enabled,
    autoHop: w.autoHop !== false,
    proactive: w.proactive !== false,
    maxHops: w.maxHops ?? 2,
    proxyUrl: w.proxyUrl,
  };
}

async function warpController(): Promise<WarpController> {
  return getWarpController(
    (level, msg, meta) => log[level](msg, meta),
    () => {
      const s = loadRelayState();
      return {
        enabled: s.warp?.enabled ?? false,
        autoHop: s.warp?.autoHop !== false,
        proactive: s.warp?.proactive !== false,
        maxHops: s.warp?.maxHops ?? 2,
        proxyUrl: s.warp?.proxyUrl,
      };
    },
  );
}

export async function runWarp(argv: string[], security = loadConfig().security): Promise<number> {
  const cmd = argv[0];
  const state = loadRelayState();

  if (isStrictSecurity(security)) {
    return runStrictWarp(cmd, state);
  }

  const wconfig = warpConfig(state);

  switch (cmd) {
    case "on": {
      if (wconfig.enabled) {
        console.log("WARP already enabled");
        return 0;
      }
      saveRelayState({ ...state, warp: { ...state.warp, enabled: true } });
      console.log("WARP enabled — traffic to OpenCode will use the /64 hop lane");
      return 0;
    }
    case "off": {
      if (!wconfig.enabled) {
        console.log("WARP already disabled");
        return 0;
      }
      saveRelayState({ ...state, warp: { ...state.warp, enabled: false } });
      console.log("WARP disabled — direct egress restored");
      return 0;
    }
    case "status": {
      const json = argv.includes("--json");
      const ctrl = await warpController();
      const view = ctrl.view();
      if (json) {
        console.log(JSON.stringify(view, null, 2));
      } else {
        console.log(`enabled: ${view.enabled ? "on" : "off"}`);
        console.log(`active:  ${view.active ? "yes" : "no"}`);
        console.log(`running: ${view.running ? "yes" : "no"}`);
        console.log(`installed: ${view.installed ? "yes" : "no"}`);
        console.log(`autoHop: ${view.autoHop ? "on" : "off"}`);
        console.log(`proactive: ${view.proactive ? "on" : "off"}`);
        console.log(`maxHops: ${view.maxHops}`);
        console.log(`customProxy: ${view.customProxy ? "yes" : "no"}`);
        console.log(`policy:  ${view.proactiveDetail}`);
        if (view.lastIp) console.log(`lastIp: ${view.lastIp}`);
        if (view.lastError) console.log(`lastError: ${view.lastError}`);
      }
      return 0;
    }
    case "hop": {
      const ctrl = await warpController();
      console.log("Rotating WARP /64…");
      const res = await ctrl.hop();
      if (res.ok) {
        console.log(`Hop successful: ${res.ip ?? "new egress"} (samePrefix: ${res.samePrefix ? "yes" : "no"}${res.burnt ? ", burnt: yes" : ""})`);
      } else {
        console.error(`Hop failed: ${res.error}`);
        return 1;
      }
      return 0;
    }
    case "setup": {
      console.log("Installing wgcf + wireproxy…");
      const ctrl = await warpController();
      const paths = await ctrl.setupBinaries((msg) => log.info(msg));
      console.log("Done.");
      console.log(`wgcf:    ${paths.wgcfPath}`);
      console.log(`wireproxy: ${paths.wireproxyPath}`);
      return 0;
    }
    case "proactive": {
      const sub = argv[1];
      if (sub !== "on" && sub !== "off") {
        usage();
        console.error("\nproactive requires \"on\" or \"off\"");
        return 1;
      }
      const enabled = sub === "on";
      const warp = { ...(state.warp ?? { enabled: false }), proactive: enabled };
      saveRelayState({ ...state, warp });
      console.log(`Proactive /64 rotation ${enabled ? "enabled" : "disabled"}`);
      return 0;
    }
    case "stop": {
      const ctrl = await warpController();
      await ctrl.stop();
      console.log("WARP tunnel stopped");
      return 0;
    }
    case "help":
    case "-h":
    case undefined:
      usage();
      return 0;
    default:
      console.error(`bansos warp: unknown command "${cmd}"`);
      usage();
      return 1;
  }
}